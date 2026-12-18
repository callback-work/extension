import { storage } from '#imports';
import type { AppState } from './bridge';
import type { Captured } from './types';

/** What Callback last told the extension, from the user's own data (never the example's). */
export interface Known extends AppState {
  origin: string;
  at: string;
}
export const known = storage.defineItem<Known | null>('local:known', { fallback: null });

/** Jobs sent and not yet taken by a Callback page. They wait here while no Callback tab is open. */
export interface Queued {
  qid: string;
  vacancy: Captured;
  at: string;
  refused?: 'demo' | 'invalid';
}
export const outbox = storage.defineItem<Queued[]>('local:outbox', { fallback: [] });

/** What became of the jobs sent: the popup shows it and links to the job in Callback. The last few only. */
export interface Delivered {
  id: string;
  score: number;
  existed: boolean;
  origin: string;
  at: string;
}
export const delivered = storage.defineItem<Record<string, Delivered>>('local:delivered', {
  fallback: {},
});

export async function enqueue(vacancy: Captured): Promise<string> {
  const qid = crypto.randomUUID();
  const queue = await outbox.getValue();
  await outbox.setValue([...queue, { qid, vacancy, at: new Date().toISOString() }]);
  return qid;
}

export async function markDelivered(qid: string, d: Delivered) {
  const queue = await outbox.getValue();
  await outbox.setValue(queue.filter((q) => q.qid !== qid));
  const before = await delivered.getValue();
  const recent = Object.entries({ ...before, [qid]: d })
    .toSorted((a, b) => b[1].at.localeCompare(a[1].at))
    .slice(0, 50);
  await delivered.setValue(Object.fromEntries(recent));
}

export async function markRefused(qid: string, reason: Queued['refused']) {
  const queue = await outbox.getValue();
  await outbox.setValue(queue.map((q) => (q.qid === qid ? { ...q, refused: reason } : q)));
}
