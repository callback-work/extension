import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { spyAsync } from './__fixtures__/dom';
import { CALLBACK_MATCHES } from './bridge';
import { known } from './store';
import { isCallbackOpen, openCallback } from './tabs';

/** Tabs open in the fake browser, found by Chrome for Callback's sites: those match any port. */
async function openTabs(...urls: string[]) {
  const tabs = await Promise.all(urls.map(async (url) => fakeBrowser.tabs.create({ url })));
  return { tabs, query: spyAsync(fakeBrowser.tabs, 'query').mockResolvedValue(tabs) };
}

async function knowOrigin(origin: string) {
  await known.setValue({ space: 'own', resume: null, saved: [], origin, at: '' });
}

describe('open Callback tabs', () => {
  it('count only Callback’s own ports', async () => {
    const { query } = await openTabs('http://localhost:3000/');

    await expect(isCallbackOpen()).resolves.toBe(false);
    expect(query).toHaveBeenCalledExactlyOnceWith({ url: CALLBACK_MATCHES });
  });

  it('include a Callback tab', async () => {
    await openTabs('http://localhost:3000/', 'https://callback.app/#/today');

    await expect(isCallbackOpen()).resolves.toBe(true);
  });
});

describe('openCallback()', () => {
  beforeEach(() => {
    vi.spyOn(globalThis, 'close').mockImplementation(() => {});
  });

  it('opens a new tab where Callback last was', async () => {
    await openTabs();
    await knowOrigin('http://localhost:4173');
    const create = vi.spyOn(fakeBrowser.tabs, 'create');

    await openCallback('/vacancies/1');

    expect(create).toHaveBeenCalledExactlyOnceWith({ url: 'http://localhost:4173/#/vacancies/1' });
    expect(globalThis.close).toHaveBeenCalledOnce();
  });

  it('opens the dev server before Callback was met', async () => {
    await openTabs();
    const create = vi.spyOn(fakeBrowser.tabs, 'create');

    await openCallback();

    expect(create).toHaveBeenCalledExactlyOnceWith({ url: 'http://localhost:5173/#/today' });
  });

  it('reuses the open tab of the known origin and brings its window up', async () => {
    const { tabs } = await openTabs('http://localhost:5173/#/today', 'https://callback.app/');
    await knowOrigin('https://callback.app');
    const update = vi.spyOn(fakeBrowser.tabs, 'update');
    const focus = vi.spyOn(fakeBrowser.windows, 'update');

    await openCallback('/tracker');

    expect(update).toHaveBeenCalledExactlyOnceWith(tabs[1]?.id, {
      url: 'https://callback.app/#/tracker',
      active: true,
    });
    expect(focus).toHaveBeenCalledExactlyOnceWith(tabs[1]?.windowId, { focused: true });
  });

  it('takes any Callback tab when none is of the known origin', async () => {
    const { tabs } = await openTabs('http://localhost:5173/#/today');
    const update = vi.spyOn(fakeBrowser.tabs, 'update');

    await openCallback('/help');

    expect(update).toHaveBeenCalledExactlyOnceWith(tabs[0]?.id, {
      url: 'http://localhost:5173/#/help',
      active: true,
    });
  });
});
