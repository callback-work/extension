import { browser } from '#imports';
import type { Browser } from '#imports';
import { CALLBACK_MATCHES, isCallback } from './bridge';
import { known } from './store';

/** Where Callback opens when the extension hasn't met it yet: the dev server while developing. */
const DEFAULT_ORIGIN = import.meta.env.DEV ? 'http://localhost:5173' : 'https://callback.app';

type Tab = Browser.tabs.Tab & { url: string };

async function callbackTabs(): Promise<Tab[]> {
  const tabs = await browser.tabs.query({ url: CALLBACK_MATCHES });
  return tabs.filter((t): t is Tab => t.url !== undefined && isCallback(new URL(t.url)));
}

export async function isCallbackOpen() {
  const tabs = await callbackTabs();
  return tabs.length > 0;
}

/** A Callback tab already open is reused: a second one would be one more copy of the data to keep in step. */
export async function openCallback(path = '/today') {
  const app = await known.getValue();
  const origin = app?.origin ?? DEFAULT_ORIGIN;
  const tabs = await callbackTabs();
  const tab = tabs.find((t) => new URL(t.url).origin === origin) ?? tabs.at(0);
  const url = `${tab ? new URL(tab.url).origin : origin}/#${path}`;
  if (tab?.id === undefined) {
    await browser.tabs.create({ url });
  } else {
    await browser.tabs.update(tab.id, { url, active: true });
    await browser.windows.update(tab.windowId, { focused: true });
  }
  // The popup closes; the background (a notification clicked) has no window.
  globalThis.close?.();
}
