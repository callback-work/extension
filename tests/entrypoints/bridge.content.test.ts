import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import type { Browser } from '#imports';
import { fakeContext, spyAsync, stubLocks } from '@/lib/__fixtures__/dom';
import { FEATURES, FROM_APP, PROTOCOL } from '@/lib/bridge';
import type { AppState, FromApp, FromExt } from '@/lib/bridge';
import { mailWatch, mailbox } from '@/lib/mail';
import type { Letter } from '@/lib/mail';
import { delivered, known, outbox, pendingResume, statusDone, statusbox } from '@/lib/store';
import type { Queued } from '@/lib/store';
import type { Captured } from '@/lib/types';
import bridge from '@/entrypoints/bridge.content';

const MANIFEST: Browser.runtime.Manifest = {
  manifest_version: 3,
  name: 'Callback',
  version: '1.2.3',
};

const OWN: AppState = {
  space: 'own',
  resume: { title: 'Frontend', text: 'React, TypeScript' },
  saved: [{ url: 'https://hh.ru/vacancy/1', id: 'v1', score: 80 }],
  reminders: [],
  tasks: 3,
};

const job = (n: number): Captured => ({
  source: 'hh',
  url: `https://hh.ru/vacancy/${n}`,
  title: `Job ${n}`,
  company: 'Acme',
  text: 'Требования: React',
});
const queued = (qid: string, refused?: Queued['refused']): Queued => ({
  qid,
  vacancy: job(1),
  at: '2026-12-01T00:00:00.000Z',
  refused,
});
const LETTER: Letter = {
  id: '<1@mail>',
  from: { address: 'hr@acme.com' },
  subject: 'Hi',
  text: 'Hello',
};

let post: MockInstance<typeof window.postMessage>;
let end: () => void;

const posted = () => post.mock.calls.map((c) => c[0] as FromExt);
const postedOf = <T extends FromExt['type']>(type: T) =>
  posted().filter((m): m is Extract<FromExt, { type: T }> => m.type === type);

/** A message from the Callback page, as the window gets it. */
function fromApp(
  data: FromApp | Record<string, unknown>,
  origin = location.origin,
  source: unknown = window,
) {
  window.dispatchEvent(Object.assign(new Event('message'), { data, origin, source }));
}
const state = (s: AppState, ask?: boolean) => {
  fromApp({ from: FROM_APP, type: 'state', v: PROTOCOL, ask, ...s });
};
const tick = async () =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

/** The content script started on a Callback page. */
function start(url = 'http://localhost:5173/#/today') {
  vi.stubGlobal('location', new URL(url));
  const context = fakeContext();
  end = context.end;
  bridge.main(context.ctx);
}

describe('bridge on a Callback page', () => {
  beforeEach(() => {
    stubLocks();
    vi.spyOn(fakeBrowser.runtime, 'getManifest').mockReturnValue(MANIFEST);
    post = vi.spyOn(window, 'postMessage').mockImplementation(() => {});
  });

  afterEach(() => {
    end();
    vi.useRealTimers();
  });

  describe('state', () => {
    it('stays out of a page that is not Callback', () => {
      start('http://localhost:3000/');

      expect(post).not.toHaveBeenCalled();
    });

    it('says hello to Callback, and again when asked', () => {
      start();

      expect(post).toHaveBeenCalledExactlyOnceWith(
        { from: 'callback-ext', type: 'hello', v: PROTOCOL, version: '1.2.3', features: FEATURES },
        'http://localhost:5173',
      );

      state({ ...OWN, space: 'sample' }, true);

      expect(postedOf('hello')).toHaveLength(2);
    });

    it('keeps what Callback says of the user’s own data, tasks included', async () => {
      start();
      state(OWN);

      await vi.waitFor(async () => {
        await expect(known.getValue()).resolves.toStrictEqual({
          ...OWN,
          origin: 'http://localhost:5173',
          at: expect.any(String),
        });
      });
    });

    it('keeps nothing of the example', async () => {
      const set = vi.spyOn(known, 'setValue');
      start();
      state({ ...OWN, space: 'sample' });
      await tick();

      expect(set).not.toHaveBeenCalled();
    });

    const STATE = { from: FROM_APP, type: 'state', v: PROTOCOL, ...OWN };

    it.each([
      ['another origin', STATE, 'https://evil.example', window],
      ['a frame', STATE, 'http://localhost:5173', null],
      ['another sender', { ...STATE, from: 'someone' }, 'http://localhost:5173', window],
    ])('ignores a message from %s', async (_, data, origin, source) => {
      const set = vi.spyOn(known, 'setValue');
      start();
      fromApp(data, origin, source);
      await tick();

      expect(set).not.toHaveBeenCalled();
    });
  });

  describe('handing over', () => {
    it('passes the jobs one at a time, each after Callback’s answer, the invalid ones not', async () => {
      await outbox.setValue([queued('q1'), queued('q2', 'invalid'), queued('q3', 'demo')]);
      start();
      state(OWN);

      await vi.waitFor(() => {
        expect(postedOf('vacancy').map((m) => m.qid)).toStrictEqual(['q1']);
      });

      fromApp({ from: FROM_APP, type: 'ack', qid: 'q1', id: 'v9', score: 77, existed: false });

      await vi.waitFor(() => {
        expect(postedOf('vacancy').map((m) => m.qid)).toStrictEqual(['q1', 'q3']);
      });
      await expect(delivered.getValue()).resolves.toMatchObject({
        q1: { id: 'v9', score: 77, existed: false, origin: 'http://localhost:5173' },
      });
      await expect(outbox.getValue()).resolves.not.toContainEqual(
        expect.objectContaining({ qid: 'q1' }),
      );

      fromApp({ from: FROM_APP, type: 'refuse', qid: 'q3', reason: 'invalid' });

      await vi.waitFor(async () => {
        await expect(outbox.getValue()).resolves.toContainEqual(
          expect.objectContaining({ qid: 'q3', refused: 'invalid' }),
        );
      });
    });

    it('waits a few seconds at most for an answer', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      await outbox.setValue([queued('q1'), queued('q2')]);
      start();
      state(OWN);
      await vi.advanceTimersByTimeAsync(0);

      expect(postedOf('vacancy').map((m) => m.qid)).toStrictEqual(['q1']);

      await vi.advanceTimersByTimeAsync(5000);

      expect(postedOf('vacancy').map((m) => m.qid)).toStrictEqual(['q1', 'q2']);

      await vi.advanceTimersByTimeAsync(5000);
    });

    it('passes the statuses and keeps what Callback did with them', async () => {
      const items = [
        {
          source: 'hh',
          url: 'https://hh.ru/vacancy/1',
          title: 'A',
          company: 'B',
          status: 'invited',
        },
      ] as const;
      await statusbox.setValue([{ qid: 's1', items: [...items], add: true, at: '' }]);
      start();
      state(OWN);

      await vi.waitFor(() => {
        expect(postedOf('statuses')).toStrictEqual([
          { from: 'callback-ext', type: 'statuses', qid: 's1', items: [...items], add: true },
        ]);
      });

      fromApp({ from: FROM_APP, type: 'statusAck', qid: 's1', changed: 1, added: 0 });

      await vi.waitFor(async () => {
        await expect(statusDone.getValue()).resolves.toMatchObject({
          s1: { changed: 1, added: 0 },
        });
      });
      await expect(statusbox.getValue()).resolves.toStrictEqual([]);
    });

    it('passes the resume until Callback takes it', async () => {
      const resume = {
        source: 'hh',
        url: 'https://hh.ru/resume/1',
        title: 'Frontend',
        text: 'Опыт',
      } as const;
      await pendingResume.setValue({ qid: 'r1', resume });
      start();
      state(OWN);

      await vi.waitFor(() => {
        expect(postedOf('resume')).toStrictEqual([
          { from: 'callback-ext', type: 'resume', qid: 'r1', resume },
        ]);
      });

      fromApp({ from: FROM_APP, type: 'resumeAck', qid: 'r1' });

      await vi.waitFor(async () => {
        await expect(pendingResume.getValue()).resolves.toBeNull();
      });
    });

    it('passes the letters read in the background', async () => {
      await mailbox.setValue([{ qid: 'l1', address: 'me@mail.ru', letters: [LETTER] }]);
      start();
      state(OWN);

      await vi.waitFor(() => {
        expect(postedOf('letters')).toStrictEqual([
          {
            from: 'callback-ext',
            type: 'letters',
            qid: 'l1',
            address: 'me@mail.ru',
            letters: [LETTER],
          },
        ]);
      });

      fromApp({ from: FROM_APP, type: 'lettersAck', qid: 'l1' });

      await vi.waitFor(async () => {
        await expect(mailbox.getValue()).resolves.toStrictEqual([]);
      });
    });

    it('passes a job queued while the page is open', async () => {
      start();
      state(OWN);
      await tick();
      await outbox.setValue([queued('q7')]);

      await vi.waitFor(() => {
        expect(postedOf('vacancy').map((m) => m.qid)).toStrictEqual(['q7']);
      });

      fromApp({ from: FROM_APP, type: 'ack', qid: 'q7', id: 'v7', score: 1, existed: true });
    });

    it('passes nothing to the example', async () => {
      await outbox.setValue([queued('q1')]);
      start();
      state({ ...OWN, space: 'sample' });
      await tick();

      expect(postedOf('vacancy')).toStrictEqual([]);
    });

    it('stops once the extension is gone', async () => {
      start();
      state(OWN);
      await tick();
      end();
      await outbox.setValue([queued('q1')]);
      await tick();

      expect(postedOf('vacancy')).toStrictEqual([]);
    });
  });

  describe('mail', () => {
    const FETCH = { type: 'fetch', address: 'me@mail.ru', sinceDays: 30 } as const;

    it('passes the user’s own requests to the background', async () => {
      const send = spyAsync(fakeBrowser.runtime, 'sendMessage').mockResolvedValue({
        ok: true,
        letters: [LETTER],
      });
      start();
      state(OWN);
      fromApp({ from: FROM_APP, type: 'mail', qid: 'm1', req: FETCH });

      await vi.waitFor(() => {
        expect(postedOf('mailReply')).toStrictEqual([
          {
            from: 'callback-ext',
            type: 'mailReply',
            qid: 'm1',
            res: { ok: true, letters: [LETTER] },
          },
        ]);
      });
      expect(send).toHaveBeenCalledExactlyOnceWith({ mail: FETCH });
    });

    it('keeps the example away from the real mailbox, a ping aside', async () => {
      const send = spyAsync(fakeBrowser.runtime, 'sendMessage').mockResolvedValue({ ok: true });
      start();
      state({ ...OWN, space: 'sample' });
      fromApp({ from: FROM_APP, type: 'mail', qid: 'm1', req: FETCH });
      fromApp({ from: FROM_APP, type: 'mailCheck', qid: 'm2' });
      fromApp({ from: FROM_APP, type: 'mail', qid: 'm3', req: { type: 'ping' } });

      await vi.waitFor(() => {
        expect(postedOf('mailReply')).toHaveLength(3);
      });
      expect(postedOf('mailReply').map((m) => [m.qid, m.res])).toStrictEqual([
        ['m1', { error: 'demo' }],
        ['m2', { error: 'demo' }],
        ['m3', { ok: true }],
      ]);
      expect(send).toHaveBeenCalledExactlyOnceWith({ mail: { type: 'ping' } });
    });

    it.each([
      [{ letters: 2 }, { ok: true, letters: 2 }],
      [{ error: 'noHelper' }, { error: 'noHelper' }],
    ])('passes a check by hand on: %j', async (checked, res) => {
      const send = spyAsync(fakeBrowser.runtime, 'sendMessage').mockResolvedValue(checked);
      start();
      state(OWN);
      fromApp({ from: FROM_APP, type: 'mailCheck', qid: 'c1' });

      await vi.waitFor(() => {
        expect(postedOf('mailReply')).toStrictEqual([
          { from: 'callback-ext', type: 'mailReply', qid: 'c1', res },
        ]);
      });
      expect(send).toHaveBeenCalledExactlyOnceWith({ mailCheck: true });
    });

    it('follows the mailbox Callback names, and forgets its letters when told none', async () => {
      const watch = { address: 'me@mail.ru', cursor: { validity: 1, uid: 5 } };
      await mailbox.setValue([{ qid: 'l1', address: 'me@mail.ru', letters: [] }]);
      start();
      state(OWN);
      fromApp({ from: FROM_APP, type: 'lettersAck', qid: 'l1' });
      fromApp({ from: FROM_APP, type: 'mailWatch', watch });

      await vi.waitFor(async () => {
        await expect(mailWatch.getValue()).resolves.toStrictEqual(watch);
      });

      await mailbox.setValue([{ qid: 'l2', address: 'me@mail.ru', letters: [] }]);
      fromApp({ from: FROM_APP, type: 'lettersAck', qid: 'l2' });
      fromApp({ from: FROM_APP, type: 'mailWatch', watch: null });

      await vi.waitFor(async () => {
        await expect(mailWatch.getValue()).resolves.toBeNull();
      });
      await expect(mailbox.getValue()).resolves.toStrictEqual([]);
    });

    it('lets the example name no mailbox', async () => {
      const set = vi.spyOn(mailWatch, 'setValue');
      start();
      state({ ...OWN, space: 'sample' });
      fromApp({
        from: FROM_APP,
        type: 'mailWatch',
        watch: { address: 'demo@callback.app', cursor: { validity: 1, uid: 1 } },
      });
      await tick();

      expect(set).not.toHaveBeenCalled();
    });
  });
});
