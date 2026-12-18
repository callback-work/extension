import { browser, storage } from '#imports';

/**
 * The local mail helper (callback-mail, a separate project): it reads the user's mailbox over IMAP, read-only.
 * Chrome starts it for this extension alone, one request a run. Only the background may talk to it.
 */
export const HELPER = 'app.callback.mail';

export interface Cursor {
  validity: number;
  uid: number;
}

export interface Person {
  name?: string;
  address: string;
}

/** One letter as the helper gives it. `id` is its Message-ID: Callback asks for the letter again by it. */
export interface Letter {
  id: string;
  date?: string;
  from: Person;
  to?: Person[];
  subject: string;
  text: string;
  html?: string;
}

export type MailRequest =
  | { type: 'ping' }
  | { type: 'login'; address: string; password: string; host?: string }
  | { type: 'logout'; address: string }
  | { type: 'fetch'; address: string; after?: Cursor; sinceDays?: number; limit?: number }
  | { type: 'get'; address: string; id: string };

/** The helper's answer as is, or what went wrong on the way: `noHelper` when it isn't installed. */
export type MailReply = ({ ok: true } & Record<string, unknown>) | { error: string };

interface Page {
  ok: true;
  letters: Letter[];
  cursor: Cursor;
  more: boolean;
}

const isReply = (v: unknown): v is MailReply =>
  typeof v === 'object' && v !== null && ('ok' in v || 'error' in v);

const isPage = (v: MailReply): v is MailReply & Page => 'ok' in v && Array.isArray(v.letters);

export async function callHelper(req: MailRequest): Promise<MailReply> {
  try {
    const res: unknown = await browser.runtime.sendNativeMessage(HELPER, req);
    return isReply(res) ? res : { error: 'helper' };
  } catch (error) {
    // Chrome says «not found» when the helper was never installed, «forbidden» when it was for another extension.
    const text = error instanceof Error ? error.message : String(error);
    return { error: /not found|forbidden/i.test(text) ? 'noHelper' : 'helper' };
  }
}

/** The mailbox Callback follows and where the reading stopped. Set by Callback after it read the history. */
export interface MailWatch {
  address: string;
  cursor: Cursor;
  checkedAt?: string;
  error?: string;
}
export const mailWatch = storage.defineItem<MailWatch | null>('local:mailWatch', {
  fallback: null,
});

/** New letters, waiting for a Callback tab like the jobs do. Their text is cut short: enough to tell what it is. */
export interface LetterBatch {
  qid: string;
  address: string;
  letters: Letter[];
}
export const mailbox = storage.defineItem<LetterBatch[]>('local:mailbox', { fallback: [] });

const TEXT_MAX = 4000;
const QUEUE_MAX = 400;
const PAGES = 5;

async function enqueueLetters(address: string, letters: Letter[]) {
  const queue = await mailbox.getValue();
  const batch = {
    qid: crypto.randomUUID(),
    address,
    letters: letters.map((l) => ({ ...l, html: undefined, text: l.text.slice(0, TEXT_MAX) })),
  };
  // Callback closed for weeks: the oldest batches go first, the cursor still moves on.
  const kept = [...queue, batch];
  while (kept.reduce((n, b) => n + b.letters.length, 0) > QUEUE_MAX && kept.length > 1) {
    kept.shift();
  }
  await mailbox.setValue(kept);
}

export async function letterTaken(qid: string) {
  const queue = await mailbox.getValue();
  await mailbox.setValue(queue.filter((b) => b.qid !== qid));
}

export type CheckResult = { letters: number } | { error: string };

/** Turned off in the popup: the background stops checking, a check asked for by hand still runs. */
export const mailPaused = storage.defineItem<boolean>('local:mailPaused', { fallback: false });

/** Reads what came after the cursor, a few pages at most a run. One run at a time: two would read a page twice. */
export async function checkMail(byHand = false): Promise<CheckResult> {
  return navigator.locks.request('callback-mail-check', async (): Promise<CheckResult> => {
    const watch = await mailWatch.getValue();
    if (!watch || (!byHand && (await mailPaused.getValue()))) {
      return { letters: 0 };
    }
    let { cursor } = watch;
    let count = 0;
    let error: string | undefined;
    for (let page = 0; page < PAGES; page += 1) {
      // oxlint-disable-next-line no-await-in-loop -- each page starts where the last one stopped
      const res = await callHelper({ type: 'fetch', address: watch.address, after: cursor });
      if (!isPage(res)) {
        error = typeof res.error === 'string' ? res.error : 'helper';
        break;
      }
      if (res.letters.length > 0) {
        // oxlint-disable-next-line no-await-in-loop -- the same
        await enqueueLetters(watch.address, res.letters);
      }
      count += res.letters.length;
      ({ cursor } = res);
      if (!res.more) {
        break;
      }
    }
    // The user may have turned the mail off meanwhile: then nothing is written back.
    const now = await mailWatch.getValue();
    if (now?.address === watch.address) {
      await mailWatch.setValue({ ...now, cursor, checkedAt: new Date().toISOString(), error });
    }
    return error ? { error } : { letters: count };
  });
}

export const MAIL_ALARM = 'callback-mail-check';
const EVERY_MINUTES = 15;

export async function scheduleMail() {
  const watch = await mailWatch.getValue();
  if (!watch) {
    await browser.alarms.clear(MAIL_ALARM);
    return;
  }
  const alarm = await browser.alarms.get(MAIL_ALARM);
  if (!alarm) {
    await browser.alarms.create(MAIL_ALARM, { periodInMinutes: EVERY_MINUTES });
  }
}

/** What a Callback page asks the background for: the content script can't start the helper itself. */
export type MailMessage = { mail: MailRequest } | { mailCheck: true };
