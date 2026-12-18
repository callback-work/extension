import { storage } from '#imports';
import type { AppState } from './bridge';
import type { Req } from './quick';
import type { Captured, CapturedResume, Response } from './types';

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

/** Statuses from a board's responses page, waiting for a Callback tab like the jobs do. */
export interface StatusBatch {
  qid: string;
  items: Response[];
  add: boolean;
  at: string;
}
export const statusbox = storage.defineItem<StatusBatch[]>('local:statusbox', { fallback: [] });

/** What Callback did with them: the popup shows it. The last few only. */
export interface StatusDone {
  changed: number;
  added: number;
  at: string;
}
export const statusDone = storage.defineItem<Record<string, StatusDone>>('local:statusDone', {
  fallback: {},
});

export async function enqueueStatuses(items: Response[], add: boolean): Promise<string> {
  const qid = crypto.randomUUID();
  const queue = await statusbox.getValue();
  await statusbox.setValue([...queue, { qid, items, add, at: new Date().toISOString() }]);
  return qid;
}

export async function markStatusDone(qid: string, d: StatusDone) {
  const queue = await statusbox.getValue();
  await statusbox.setValue(queue.filter((q) => q.qid !== qid));
  const before = await statusDone.getValue();
  const recent = Object.entries({ ...before, [qid]: d })
    .toSorted((a, b) => b[1].at.localeCompare(a[1].at))
    .slice(0, 20);
  await statusDone.setValue(Object.fromEntries(recent));
}

/** The resume sent to Callback, until a Callback tab takes it. One at a time: a newer one replaces it. */
export const pendingResume = storage.defineItem<{ qid: string; resume: CapturedResume } | null>(
  'local:pendingResume',
  { fallback: null },
);

export async function sendResume(resume: CapturedResume) {
  await pendingResume.setValue({ qid: crypto.randomUUID(), resume });
}

export async function resumeTaken(qid: string) {
  const now = await pendingResume.getValue();
  if (now?.qid === qid) {
    await pendingResume.setValue(null);
  }
}

/** Jobs read in lists: only their requirements, enough to score them again against a new resume. The last few hundred. */
export interface ListRead {
  reqs: Req[];
  at: string;
}
export const listReads = storage.defineItem<Record<string, ListRead>>('local:listReads', {
  fallback: {},
});

export async function rememberRead(url: string, reqs: Req[]) {
  const before = await listReads.getValue();
  const recent = Object.entries({ ...before, [url]: { reqs, at: new Date().toISOString() } })
    .toSorted((a, b) => b[1].at.localeCompare(a[1].at))
    .slice(0, 400);
  await listReads.setValue(Object.fromEntries(recent));
}
