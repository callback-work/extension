import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { spyAsync, stubLocks } from './__fixtures__/dom';
import {
  HELPER,
  MAIL_ALARM,
  callHelper,
  checkMail,
  letterTaken,
  mailPaused,
  mailWatch,
  mailbox,
  scheduleMail,
} from './mail';
import type { Cursor, Letter, MailReply } from './mail';

const letter = (n: number, text = `Письмо ${n}`): Letter => ({
  id: `<${n}@mail>`,
  from: { address: 'hr@acme.com' },
  subject: `Приглашение ${n}`,
  text,
  html: '<p>…</p>',
});

const page = (letters: Letter[], cursor: Cursor, more = false) => ({
  ok: true as const,
  letters,
  cursor,
  more,
});

const WATCH = { address: 'me@mail.ru', cursor: { validity: 1, uid: 10 } };

/** The helper's answers, one a call, as Chrome would pass them on. */
function helperAnswers(...replies: unknown[]) {
  const send = spyAsync(fakeBrowser.runtime, 'sendNativeMessage');
  for (const reply of replies) {
    send.mockResolvedValueOnce(reply);
  }
  return send;
}

describe('callHelper()', () => {
  it('asks the helper by its name', async () => {
    const send = helperAnswers({ ok: true, version: '1.0' });

    await expect(callHelper({ type: 'ping' })).resolves.toStrictEqual({ ok: true, version: '1.0' });
    expect(send).toHaveBeenCalledExactlyOnceWith(HELPER, { type: 'ping' });
  });

  it('passes the helper’s own error on', async () => {
    helperAnswers({ error: 'auth' });

    await expect(callHelper({ type: 'ping' })).resolves.toStrictEqual({ error: 'auth' });
  });

  it('takes an answer of another shape for a broken helper', async () => {
    helperAnswers('hello');

    await expect(callHelper({ type: 'ping' })).resolves.toStrictEqual({ error: 'helper' });
  });

  it.each([
    ['Specified native messaging host not found.', 'noHelper'],
    ['Access to the specified native messaging host is forbidden.', 'noHelper'],
    ['Native host has exited.', 'helper'],
  ])('reads «%s» as %s', async (message, error) => {
    spyAsync(fakeBrowser.runtime, 'sendNativeMessage').mockRejectedValue(new Error(message));

    await expect(callHelper({ type: 'ping' })).resolves.toStrictEqual({ error });
  });

  it('reads a thrown string too', async () => {
    spyAsync(fakeBrowser.runtime, 'sendNativeMessage').mockRejectedValue('host not found');

    await expect(callHelper({ type: 'ping' })).resolves.toStrictEqual({ error: 'noHelper' });
  });
});

describe('mail check', () => {
  beforeEach(() => {
    stubLocks();
  });

  it('does nothing without a mailbox to follow', async () => {
    const send = helperAnswers();

    await expect(checkMail(true)).resolves.toStrictEqual({ letters: 0 });
    expect(send).not.toHaveBeenCalled();
  });

  it('skips background checks while paused, not one by hand', async () => {
    await mailWatch.setValue(WATCH);
    await mailPaused.setValue(true);
    const send = helperAnswers(page([letter(1)], { validity: 1, uid: 11 }));

    await expect(checkMail()).resolves.toStrictEqual({ letters: 0 });
    expect(send).not.toHaveBeenCalled();
    await expect(checkMail(true)).resolves.toStrictEqual({ letters: 1 });
    expect(send).toHaveBeenCalledOnce();
  });

  it('reads page after page from where the last stopped', async () => {
    await mailWatch.setValue(WATCH);
    const send = helperAnswers(
      page([letter(1), letter(2)], { validity: 1, uid: 12 }, true),
      page([letter(3, 'x'.repeat(5000))], { validity: 1, uid: 13 }),
    );

    await expect(checkMail()).resolves.toStrictEqual({ letters: 3 });
    expect(send.mock.calls.map((c) => c[1])).toStrictEqual([
      { type: 'fetch', address: WATCH.address, after: { validity: 1, uid: 10 } },
      { type: 'fetch', address: WATCH.address, after: { validity: 1, uid: 12 } },
    ]);

    const batches = await mailbox.getValue();

    expect(batches.map((b) => b.letters.map((l) => l.id))).toStrictEqual([
      ['<1@mail>', '<2@mail>'],
      ['<3@mail>'],
    ]);
    expect(batches[1]?.letters[0]?.text).toHaveLength(4000);
    expect(batches.flatMap((b) => b.letters).map((l) => l.html)).toStrictEqual([
      undefined,
      undefined,
      undefined,
    ]);
    await expect(mailWatch.getValue()).resolves.toStrictEqual({
      address: WATCH.address,
      cursor: { validity: 1, uid: 13 },
      checkedAt: expect.any(String),
    });
  });

  it('reads five pages a run at most', async () => {
    await mailWatch.setValue(WATCH);
    const send = spyAsync(fakeBrowser.runtime, 'sendNativeMessage').mockResolvedValue(
      page([], { validity: 1, uid: 20 }, true),
    );

    await checkMail();

    expect(send).toHaveBeenCalledTimes(5);
  });

  it('queues no batch for an empty page', async () => {
    await mailWatch.setValue(WATCH);
    helperAnswers(page([], { validity: 1, uid: 10 }));

    await expect(checkMail()).resolves.toStrictEqual({ letters: 0 });
    await expect(mailbox.getValue()).resolves.toStrictEqual([]);
  });

  it('keeps the cursor and records the error when the helper fails', async () => {
    await mailWatch.setValue(WATCH);
    helperAnswers({ error: 'auth' });

    await expect(checkMail()).resolves.toStrictEqual({ error: 'auth' });
    await expect(mailWatch.getValue()).resolves.toMatchObject({
      cursor: WATCH.cursor,
      error: 'auth',
    });
  });

  it('takes an answer without letters for the helper’s error', async () => {
    await mailWatch.setValue(WATCH);
    helperAnswers({ ok: true });

    await expect(checkMail()).resolves.toStrictEqual({ error: 'helper' });
  });

  it('writes nothing back once the mail was turned off meanwhile', async () => {
    await mailWatch.setValue(WATCH);
    spyAsync(fakeBrowser.runtime, 'sendNativeMessage').mockImplementation(async () => {
      await mailWatch.setValue(null);
      return page([letter(1)], { validity: 1, uid: 11 });
    });

    await checkMail();

    await expect(mailWatch.getValue()).resolves.toBeNull();
  });

  it('drops the oldest batches past four hundred letters, the cursor still moving', async () => {
    await mailWatch.setValue(WATCH);
    const many = (n: number) => Array.from({ length: n }, (_, i) => letter(i));
    await mailbox.setValue([
      { qid: 'old', address: WATCH.address, letters: many(300) },
      { qid: 'newer', address: WATCH.address, letters: many(50) },
    ]);
    helperAnswers(page(many(100), { validity: 1, uid: 200 }));

    await checkMail();
    const batches = await mailbox.getValue();

    expect(batches.map((b) => b.qid).slice(0, 1)).toStrictEqual(['newer']);
    expect(batches.flatMap((b) => b.letters)).toHaveLength(150);
    await expect(mailWatch.getValue()).resolves.toMatchObject({ cursor: { uid: 200 } });
  });

  it('runs one check at a time', async () => {
    await mailWatch.setValue(WATCH);
    const replies: MailReply[] = [
      page([letter(1)], { validity: 1, uid: 11 }),
      page([letter(2)], { validity: 1, uid: 12 }),
    ];
    const send = spyAsync(fakeBrowser.runtime, 'sendNativeMessage').mockImplementation(async () =>
      replies.shift(),
    );

    await Promise.all([checkMail(), checkMail()]);

    expect(send.mock.calls.map((c) => (c[1] as { after: Cursor }).after.uid)).toStrictEqual([
      10, 11,
    ]);
  });
});

describe('letter queue', () => {
  it('lets a batch go once Callback took it', async () => {
    await mailbox.setValue([
      { qid: 'a', address: 'x', letters: [] },
      { qid: 'b', address: 'x', letters: [] },
    ]);
    await letterTaken('a');

    await expect(mailbox.getValue()).resolves.toStrictEqual([
      { qid: 'b', address: 'x', letters: [] },
    ]);
  });
});

describe('mail alarm', () => {
  it('is set while a mailbox is followed, once', async () => {
    await mailWatch.setValue(WATCH);
    await scheduleMail();
    const first = await fakeBrowser.alarms.get(MAIL_ALARM);
    await scheduleMail();

    await expect(fakeBrowser.alarms.getAll()).resolves.toStrictEqual([first]);
    expect(first).toMatchObject({ name: MAIL_ALARM, periodInMinutes: 15 });
  });

  it('is cleared when the mail is turned off', async () => {
    await fakeBrowser.alarms.create(MAIL_ALARM, { periodInMinutes: 15 });
    await scheduleMail();

    await expect(fakeBrowser.alarms.getAll()).resolves.toStrictEqual([]);
  });
});
