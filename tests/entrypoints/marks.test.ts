import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { HH_VACANCY, LINKEDIN_LD, TELEGRAM_JOB, telegramPost } from '@/lib/__fixtures__/boards';
import { openPage, shadowRoots } from '@/lib/__fixtures__/dom';
import type * as I18n from '@/lib/i18n';
import type * as Store from '@/lib/store';
import type { Known } from '@/lib/store';
import type * as Marks from '@/entrypoints/marks';

const RESUME = { title: 'Frontend', text: 'React, Redux, TypeScript, Vitest, опыт 3 года' };
const HH_LIST = `
<div class="serp">
  <div class="card"><h2><a href="/vacancy/111">Frontend</a></h2><p>Яндекс</p></div>
  <div class="card"><h2><a href="/vacancy/222">Backend</a></h2><p>Ozon</p></div>
</div>`;

let marks: typeof Marks;
let store: typeof Store;
let i18n: typeof I18n;
let roots: () => ShadowRoot[];
/** What the page's IntersectionObserver was told to watch, and how to show it the cards. */
let seen: (el: Element) => void;
/** The script's MutationObservers: stopped with the test, so none outlives the page. */
let mutations: MutationObserver[];

const app = (over: Partial<Known> = {}): Known => ({
  space: 'own',
  resume: RESUME,
  saved: [],
  origin: 'https://callback.app',
  at: '',
  ...over,
});

/** The marks on the page, by what their pills say. */
const pills = () =>
  roots()
    .filter((r) => r.host.isConnected && r.host.tagName === 'CALLBACK-MARK')
    .map((r) => r.querySelector('button')!);
const pillTexts = () => pills().map((p) => p.textContent);
const pop = () =>
  roots()
    .map((r) => r.querySelector<HTMLElement>('.pop'))
    .find(Boolean)!;
const answer = (url: string, html: string) =>
  ({ ok: true, url, text: async () => html }) as unknown as Response;

describe('marks in job lists', () => {
  beforeEach(async () => {
    delete (globalThis as { callbackMarks?: boolean }).callbackMarks;
    // The script's own timers (a look again after the page changed, the pause between pages) end with the test.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    mutations = [];
    vi.stubGlobal(
      'MutationObserver',
      class extends MutationObserver {
        constructor(cb: MutationCallback) {
          super(cb);
          mutations.push(this);
        }
      },
    );
    roots = shadowRoots();
    const observers: Array<(entries: Array<Partial<IntersectionObserverEntry>>) => void> = [];
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: (entries: Array<Partial<IntersectionObserverEntry>>) => void) {
          observers.push(cb);
        }

        observe() {}
      },
    );
    seen = (target) => {
      for (const cb of observers) {
        cb([{ isIntersecting: true, target }]);
      }
    };
    // Fresh modules each test: the script runs once a page, and the details layer is one a page. They take the
    // browser from the globals when loaded, and those are put back after each test.
    vi.stubGlobal('browser', fakeBrowser);
    vi.stubGlobal('chrome', fakeBrowser);
    vi.resetModules();
    marks = await import('@/entrypoints/marks');
    store = await import('@/lib/store');
    i18n = await import('@/lib/i18n');
  });

  afterEach(() => {
    vi.useRealTimers();
    for (const o of mutations) {
      o.disconnect();
    }
  });

  it('stay off a site that is no board', async () => {
    const read = vi.spyOn(store.known, 'getValue');
    openPage('https://example.com/jobs', HH_LIST);
    await marks.default.main();

    expect(read).not.toHaveBeenCalled();
    expect(document.querySelector('callback-mark')).toBeNull();
  });

  it('say nothing without a resume to score by', async () => {
    openPage('https://hh.ru/search/vacancy', HH_LIST);
    await store.known.setValue(app({ resume: null }));
    const fetch = vi.spyOn(globalThis, 'fetch');
    await marks.default.main();
    seen(document.querySelector('.card')!);

    expect(document.querySelector('callback-mark')).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('come once when the script is injected twice', async () => {
    openPage('https://hh.ru/search/vacancy', HH_LIST);
    await store.known.setValue(app());
    await Promise.all([marks.default.main(), marks.default.main()]);

    expect(document.querySelectorAll('callback-mark')).toHaveLength(2);
  });

  it('show a job already in Callback, and read the others’ pages as they come in sight', async () => {
    openPage('https://spb.hh.ru/search/vacancy?text=react', HH_LIST);
    await store.known.setValue(
      app({ saved: [{ url: 'https://hh.ru/vacancy/111', id: 'v1', score: 74 }] }),
    );
    const fetch = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(answer('https://spb.hh.ru/vacancy/222', HH_VACANCY));
    await marks.default.main();
    const { m } = i18n;

    expect(pillTexts()).toStrictEqual([`74 ${m.outOf} · ${m.markSaved}`, m.markWait]);
    expect(
      document.querySelectorAll('.card')[0]?.querySelector('h2 + callback-mark'),
    ).not.toBeNull();

    seen(document.querySelectorAll('.card')[1]!);

    await vi.waitFor(() => {
      expect(pillTexts()[1]).toMatch(new RegExp(`^≈\\d+ ${m.outOf}$`));
    });
    expect(fetch).toHaveBeenCalledExactlyOnceWith('https://spb.hh.ru/vacancy/222', {
      credentials: 'include',
      redirect: 'follow',
    });
    await expect(store.listReads.getValue()).resolves.toHaveProperty(['https://hh.ru/vacancy/222']);
  });

  it('pause when the board wants a person', async () => {
    openPage('https://hh.ru/search/vacancy', HH_LIST);
    await store.known.setValue(app());
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      answer('https://hh.ru/account/login?backurl=%2Fvacancy%2F111', ''),
    );
    await marks.default.main();
    seen(document.querySelectorAll('.card')[0]!);

    await vi.waitFor(() => {
      expect(pillTexts()).toStrictEqual([i18n.m.markPaused, i18n.m.markPaused]);
    });
  });

  it('pause after three pages in a row with no job on them', async () => {
    const list = Array.from(
      { length: 4 },
      (_, i) => `<div class="card"><h2><a href="/vacancy/${i + 1}">Job</a></h2></div>`,
    ).join('');
    openPage('https://hh.ru/search/vacancy', `<div>${list}</div>`);
    await store.known.setValue(app());
    const fetch = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async (url) => answer(url as string, '<h1>Вакансия в архиве</h1>'));
    await marks.default.main();
    for (const card of document.querySelectorAll('.card')) {
      seen(card);
    }
    // Two pauses between the pages.
    await vi.advanceTimersByTimeAsync(3000);

    expect(pillTexts()).toStrictEqual(Array.from({ length: 4 }, () => i18n.m.markPaused));
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('skip the job of the page itself', async () => {
    openPage(
      'https://hh.ru/vacancy/222',
      `<div class="similar">${HH_LIST.replace('/vacancy/111', '/vacancy/333')}</div>`,
    );
    await store.known.setValue(app());
    await marks.default.main();

    expect(document.querySelectorAll('callback-mark')).toHaveLength(1);
    expect(
      document
        .querySelector('a[href="/vacancy/333"]')
        ?.closest('.card')
        ?.querySelector('callback-mark'),
    ).not.toBeNull();
  });

  it('score Telegram posts that are jobs and save one to the queue', async () => {
    openPage(
      'https://t.me/s/frontend_jobs',
      telegramPost('frontend_jobs/41', TELEGRAM_JOB) +
        telegramPost('frontend_jobs/42', 'Всем привет!'),
    );
    await store.known.setValue(app());
    await marks.default.main();
    const { m } = i18n;

    expect(pillTexts()).toStrictEqual([`≈63 ${m.outOf}`]);

    pills()[0]?.click();
    pop().querySelector('button')?.click();

    await vi.waitFor(async () => {
      await expect(store.outbox.getValue()).resolves.toMatchObject([
        { vacancy: { url: 'https://t.me/frontend_jobs/41', source: 'telegram' } },
      ]);
    });
    await vi.waitFor(() => {
      expect(pop().textContent).toContain(m.markSavedNow);
    });

    const [q] = await store.outbox.getValue();
    await store.outbox.setValue([{ ...q!, refused: 'demo' }]);

    await vi.waitFor(() => {
      expect(pop().textContent).toContain(m.demo);
    });
  });

  it('score the LinkedIn job open beside the list', async () => {
    openPage(
      'https://www.linkedin.com/jobs/search/?currentJobId=4000',
      `<div componentkey="job-card-component-ref-4000"><p>Frontend Engineer</p></div>
       <div componentkey="job-card-component-ref-4001"><p>QA</p></div>
       ${LINKEDIN_LD}`,
    );
    await store.known.setValue(app());
    await marks.default.main();

    await vi.waitFor(() => {
      expect(pillTexts()).toStrictEqual([`≈100 ${i18n.m.outOf}`]);
    });
    expect(document.querySelector('[componentkey$="4000"] callback-mark')).not.toBeNull();
  });

  it('follow what Callback says: a job saved there gets its mark', async () => {
    openPage('https://hh.ru/search/vacancy', HH_LIST);
    await store.known.setValue(app());
    await marks.default.main();
    await store.known.setValue(
      app({ saved: [{ url: 'https://hh.ru/vacancy/222', id: 'v2', score: 55, quick: true }] }),
    );

    await vi.waitFor(() => {
      expect(pillTexts()[1]).toBe(`≈55 ${i18n.m.outOf} · ${i18n.m.markSaved}`);
    });
  });
});
