import { describe, expect, it } from 'vitest';
import {
  delivered,
  enqueue,
  enqueueStatuses,
  listReads,
  markDelivered,
  markRefused,
  markStatusDone,
  outbox,
  pendingResume,
  rememberRead,
  resumeTaken,
  sendResume,
  statusDone,
  statusbox,
} from './store';
import type { Captured, CapturedResume, Response } from './types';

const job = (n: number): Captured => ({
  source: 'hh',
  url: `https://hh.ru/vacancy/${n}`,
  title: `Job ${n}`,
  company: 'Acme',
  text: 'Требования: React',
});

const at = (n: number) => new Date(Date.UTC(2026, 0, 1, 0, n)).toISOString();

describe('job queue', () => {
  it('queues jobs in order, each with its own id', async () => {
    const a = await enqueue(job(1));
    const b = await enqueue(job(2));
    const queue = await outbox.getValue();

    expect(a).not.toBe(b);
    expect(queue.map((q) => [q.qid, q.vacancy.url])).toStrictEqual([
      [a, 'https://hh.ru/vacancy/1'],
      [b, 'https://hh.ru/vacancy/2'],
    ]);
  });

  it('moves a delivered job out of the queue', async () => {
    const a = await enqueue(job(1));
    const b = await enqueue(job(2));
    const d = { id: 'v1', score: 80, existed: false, origin: 'https://callback.app', at: at(1) };
    await markDelivered(a, d);

    await expect(outbox.getValue()).resolves.toMatchObject([{ qid: b }]);
    await expect(delivered.getValue()).resolves.toStrictEqual({ [a]: d });
  });

  it('keeps the last fifty delivered', async () => {
    await delivered.setValue(
      Object.fromEntries(
        Array.from({ length: 50 }, (_, i) => [
          `old${i}`,
          { id: `${i}`, score: 1, existed: false, origin: 'o', at: at(i) },
        ]),
      ),
    );
    await markDelivered('new', { id: 'n', score: 1, existed: true, origin: 'o', at: at(99) });
    const kept = await delivered.getValue();

    expect(Object.keys(kept)).toHaveLength(50);
    expect(Object.keys(kept)).toContain('new');
    expect(Object.keys(kept)).not.toContain('old0');
  });

  it('marks a refused job and keeps it queued', async () => {
    const a = await enqueue(job(1));
    const b = await enqueue(job(2));
    await markRefused(b, 'demo');

    const queue = await outbox.getValue();

    expect(queue.map((q) => [q.qid, q.refused])).toStrictEqual([
      [a, undefined],
      [b, 'demo'],
    ]);
  });
});

describe('status queue', () => {
  const items: Response[] = [
    { source: 'hh', url: 'https://hh.ru/vacancy/1', title: 'A', company: 'B', status: 'invited' },
  ];

  it('queues statuses and moves them out when done', async () => {
    const a = await enqueueStatuses(items, true);

    await expect(statusbox.getValue()).resolves.toMatchObject([{ qid: a, items, add: true }]);

    await markStatusDone(a, { changed: 1, added: 0, at: at(1) });

    await expect(statusbox.getValue()).resolves.toStrictEqual([]);
    await expect(statusDone.getValue()).resolves.toStrictEqual({
      [a]: { changed: 1, added: 0, at: at(1) },
    });
  });

  it('keeps the last twenty results', async () => {
    for (const i of Array.from({ length: 25 }, (_, n) => n)) {
      // oxlint-disable-next-line no-await-in-loop -- each one sees the last
      await markStatusDone(`q${i}`, { changed: i, added: 0, at: at(i) });
    }
    const kept = Object.keys(await statusDone.getValue());

    expect(kept).toHaveLength(20);
    expect(kept).toContain('q24');
    expect(kept).not.toContain('q4');
  });
});

describe('pending resume', () => {
  const resume: CapturedResume = {
    source: 'hh',
    url: 'https://hh.ru/resume/abc',
    title: 'Frontend',
    text: 'Опыт',
  };

  it('is cleared only by the one taken', async () => {
    await sendResume(resume);
    const sent = await pendingResume.getValue();
    await resumeTaken('another');

    await expect(pendingResume.getValue()).resolves.toStrictEqual(sent);

    await resumeTaken(sent!.qid);

    await expect(pendingResume.getValue()).resolves.toBeNull();
  });

  it('is replaced by a newer one', async () => {
    await sendResume(resume);
    await sendResume({ ...resume, title: 'Backend' });

    await expect(pendingResume.getValue()).resolves.toMatchObject({ resume: { title: 'Backend' } });
  });
});

describe('list reads', () => {
  it('remembers the requirements of a job read in a list', async () => {
    await rememberRead('https://hh.ru/vacancy/1', [{ text: 'React', must: true }]);

    await expect(listReads.getValue()).resolves.toMatchObject({
      'https://hh.ru/vacancy/1': { reqs: [{ text: 'React', must: true }] },
    });
  });

  it('keeps the last four hundred', async () => {
    await listReads.setValue(
      Object.fromEntries(
        Array.from({ length: 400 }, (_, i) => [`u${i}`, { reqs: [], at: at(i % 50) }]),
      ),
    );
    await rememberRead('fresh', []);
    const kept = await listReads.getValue();

    expect(Object.keys(kept)).toHaveLength(400);
    expect(kept.fresh).toBeDefined();
  });
});
