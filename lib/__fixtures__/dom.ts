import { vi } from 'vitest';
import type { ContentScriptContext } from '#imports';
import { textOf } from '../text';

/** jsdom lays nothing out: innerText reads as the lines of textOf, enough for the readers that ask for it. */
export function polyfillInnerText() {
  Object.defineProperty(HTMLElement.prototype, 'innerText', {
    configurable: true,
    get(this: HTMLElement) {
      return textOf(this);
    },
  });
}

/** jsdom has no Web Locks: one queue per name, like the browser's own. */
export function stubLocks() {
  const last = new Map<string, Promise<void>>();
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: {
      request: async (name: string, run: () => Promise<unknown>) => {
        const before = last.get(name);
        let release = () => {};
        last.set(
          name,
          new Promise<void>((resolve) => {
            release = resolve;
          }),
        );
        try {
          await before;
          return await run();
        } finally {
          release();
        }
      },
    },
  });
}

type Async = (...args: unknown[]) => Promise<unknown>;

/** Chrome's typings end with the callback overload, so a plain spy expects no promise back: this one does. */
export const spyAsync = <T extends object>(api: T, method: keyof T & string) =>
  vi.spyOn(api as unknown as Record<string, Async>, method);

/** A parsed page, as a board would serve it. */
export const pageOf = (html: string, title = '') => {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.title = title;
  return doc;
};

/** The open tab's document becomes this page. A fresh body: observers on the last one see nothing of it. */
export function openPage(url: string, html: string, title = '') {
  vi.stubGlobal('location', new URL(url));
  const body = document.createElement('body');
  body.innerHTML = html;
  document.documentElement.replaceChild(body, document.body);
  document.title = title;
}

/** The shadow roots the code makes closed, so a test can look inside: call it before they are made. */
export function shadowRoots() {
  const attach = vi.spyOn(Element.prototype, 'attachShadow');
  return () => attach.mock.results.map((r) => r.value as ShadowRoot);
}

/** A content script's context without WXT's machinery: listeners go when the test ends. */
export function fakeContext() {
  const abort = new AbortController();
  const invalidated: Array<() => void> = [];
  const ctx = {
    isValid: true,
    addEventListener: (target: EventTarget, type: string, handler: EventListener) => {
      target.addEventListener(type, handler, { signal: abort.signal });
    },
    onInvalidated: (cb: () => void) => {
      invalidated.push(cb);
    },
  };
  return {
    ctx: ctx as unknown as ContentScriptContext,
    end: () => {
      abort.abort();
      for (const cb of invalidated) {
        cb();
      }
    },
  };
}
