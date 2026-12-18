import { browser } from '#imports';
import { CALLBACK_MATCHES, FEATURES, FROM_APP, FROM_EXT, PROTOCOL, isCallback } from '@/lib/bridge';
import type { FromApp, FromExt } from '@/lib/bridge';
import {
  known,
  markDelivered,
  markRefused,
  markStatusDone,
  outbox,
  pendingResume,
  resumeTaken,
  statusbox,
} from '@/lib/store';

/**
 * On a Callback page: hands it the jobs sent from other sites and keeps what it says about the user's data
 * (the main resume for the quick score, the jobs it has). Only between this page and the extension: messages
 * from frames or other origins are ignored.
 */
export default defineContentScript({
  matches: CALLBACK_MATCHES,
  main(ctx) {
    if (!isCallback(location)) {
      return;
    }
    let space: 'own' | 'sample' | null = null;
    const waiting = new Map<string, () => void>();
    const post = (m: FromExt) => {
      window.postMessage(m, location.origin);
    };
    const hello = () => {
      post({
        from: FROM_EXT,
        type: 'hello',
        v: PROTOCOL,
        version: browser.runtime.getManifest().version,
        features: FEATURES,
      });
    };
    /** Records what Callback said about a job, then lets the next one go. */
    const settle = async (qid: string, record: () => Promise<void>) => {
      await record();
      waiting.get(qid)?.();
    };

    ctx.addEventListener(window, 'message', (e: MessageEvent<FromApp>) => {
      if (e.source !== window || e.origin !== location.origin || e.data?.from !== FROM_APP) {
        return;
      }
      const m = e.data;
      if (m.type === 'state') {
        // Callback started after this script: it asks who is there.
        if (m.ask) {
          hello();
        }
        space = m.space;
        // The example's resume and jobs are made up: the popup keeps scoring against the user's own.
        if (m.space === 'own') {
          void known.setValue({
            space: m.space,
            resume: m.resume,
            saved: m.saved,
            reminders: m.reminders,
            origin: location.origin,
            at: new Date().toISOString(),
          });
        }
        void flush();
      } else if (m.type === 'ack') {
        void settle(m.qid, async () =>
          markDelivered(m.qid, {
            id: m.id,
            score: m.score,
            existed: m.existed,
            origin: location.origin,
            at: new Date().toISOString(),
          }),
        );
      } else if (m.type === 'refuse') {
        void settle(m.qid, async () => markRefused(m.qid, m.reason));
      } else if (m.type === 'resumeAck') {
        void settle(m.qid, async () => resumeTaken(m.qid));
      } else if (m.type === 'statusAck') {
        void settle(m.qid, async () =>
          markStatusDone(m.qid, {
            changed: m.changed,
            added: m.added,
            at: new Date().toISOString(),
          }),
        );
      }
    });

    /** Posts one message and waits for Callback's answer to it, or a few seconds. */
    const handOver = async (qid: string, m: FromExt) =>
      new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 5000);
        waiting.set(qid, () => {
          clearTimeout(timer);
          waiting.delete(qid);
          resolve();
        });
        post(m);
      });

    /** One Callback tab at a time hands the jobs over, each after the last is taken: two tabs would add one twice. */
    const flush = async () =>
      navigator.locks.request('callback-ext-outbox', async () => {
        if (space !== 'own' || !ctx.isValid) {
          return;
        }
        for (const q of await outbox.getValue()) {
          if (q.refused !== 'invalid') {
            // oxlint-disable-next-line no-await-in-loop -- one at a time: each waits for Callback's answer
            await handOver(q.qid, {
              from: FROM_EXT,
              type: 'vacancy',
              qid: q.qid,
              vacancy: q.vacancy,
            });
          }
        }
        const resume = await pendingResume.getValue();
        if (resume) {
          await handOver(resume.qid, {
            from: FROM_EXT,
            type: 'resume',
            qid: resume.qid,
            resume: resume.resume,
          });
        }
        for (const q of await statusbox.getValue()) {
          // oxlint-disable-next-line no-await-in-loop -- the same
          await handOver(q.qid, {
            from: FROM_EXT,
            type: 'statuses',
            qid: q.qid,
            items: q.items,
            add: q.add,
          });
        }
      });

    const unwatch = outbox.watch(() => {
      void flush();
    });
    const unwatchStatuses = statusbox.watch(() => {
      void flush();
    });
    const unwatchResume = pendingResume.watch(() => {
      void flush();
    });
    ctx.onInvalidated(() => {
      unwatch();
      unwatchStatuses();
      unwatchResume();
    });
    // Callback may have loaded before this script or after it: it answers a hello with its state either way.
    hello();
  },
});
