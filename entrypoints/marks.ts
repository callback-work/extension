import { mountMark } from '@/lib/badge';
import type { Mark, MarkState, Sent } from '@/lib/badge';
import { sameUrl } from '@/lib/bridge';
import { boardOf } from '@/lib/extract';
import { cardsOn, fetchJob, openInPane } from '@/lib/lists';
import type { Card } from '@/lib/lists';
import { requirementsIn, scoreReqs } from '@/lib/quick';
import type { Req } from '@/lib/quick';
import { enqueue, known, listReads, outbox, rememberRead } from '@/lib/store';
import type { Known } from '@/lib/store';
import type { Board, Captured } from '@/lib/types';

/** Between two job pages loaded: about as often as a person opens them, not faster. */
const GAP_MS = 1500;
/** A page of results is about this long. More than that on one page and the reading stops. */
const MAX_READS = 60;

/**
 * Marks on the job cards of a list (registered only after the user allowed the boards, see lib/marks.ts).
 * Each card gets the quick score against the main resume Callback last told about, or «already in Callback».
 */
export default defineUnlistedScript({ main: start });

const G = globalThis as { callbackMarks?: boolean };

async function start() {
  const board = boardOf(location.hostname);
  // Injected twice (registered, then by the popup that turned the marks on): one is enough.
  if (!board || G.callbackMarks) {
    return;
  }
  G.callbackMarks = true;
  const app = await known.getValue();
  // A copy: Marks adds to it, and with nothing stored yet the storage hands out its shared fallback object.
  const reads = { ...(await listReads.getValue()) };
  new Marks(board, app, reads).run();
}

interface Placed {
  card: Card;
  mark: Mark | null;
}

class Marks {
  private readonly board: Board;
  private app: Known | null;
  private readonly reads: Record<string, { reqs: Req[] }>;
  private readonly placed = new Map<string, Placed>();
  private readonly jobs = new Map<string, Captured>();
  private readonly sent = new Map<string, Sent>();
  private readonly qids = new Map<string, string>();
  private queue: string[] = [];
  private busy = false;
  private paused = false;
  private loaded = 0;
  private misses = 0;
  private readonly seen: IntersectionObserver;

  constructor(board: Board, app: Known | null, reads: Record<string, { reqs: Req[] }>) {
    this.board = board;
    this.app = app;
    this.reads = reads;
    // Only the cards in sight are read: scrolling past a hundred jobs reads none of them.
    this.seen = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const url = e.isIntersecting ? (e.target as HTMLElement).dataset.callbackUrl : undefined;
        if (url) {
          this.want(url);
        }
      }
    });
  }

  run() {
    this.scan();
    let timer: ReturnType<typeof setTimeout> | undefined;
    new MutationObserver((records) => {
      // Our own marks change the page too: those changes don't call for another look.
      if (records.every((r) => r.target instanceof Element && r.target.closest('callback-mark'))) {
        return;
      }
      clearTimeout(timer);
      timer = setTimeout(() => {
        this.scan();
      }, 600);
    }).observe(document.body, { childList: true, subtree: true });
    known.watch((app) => {
      this.app = app;
      for (const url of this.placed.keys()) {
        this.render(url);
      }
    });
    // Callback may refuse a job sent from here: the example is open, or the text is no job.
    outbox.watch((queue) => {
      for (const q of queue) {
        const url = this.qids.get(q.qid);
        if (url && q.refused && this.sent.get(url) !== q.refused) {
          this.sent.set(url, q.refused);
          this.render(url);
        }
      }
    });
  }

  /** New cards get a mark; a card drawn anew (lists that recycle their rows) gets its mark back. */
  private scan() {
    const here = location.pathname.replace(/\/$/, '');
    for (const card of cardsOn(this.board, document)) {
      if (new URL(card.url).pathname.replace(/\/$/, '') === here) {
        continue;
      }
      const was = this.placed.get(card.url);
      if (was?.card.el === card.el && was.mark) {
        continue;
      }
      was?.mark?.remove();
      (card.el as HTMLElement).dataset.callbackUrl = card.url;
      this.placed.set(card.url, { card, mark: null });
      if (card.read.kind === 'inline' && card.read.job) {
        this.learn(card.url, card.read.job);
      }
      this.render(card.url);
      this.seen.observe(card.el);
    }
    if (this.board === 'linkedin' || this.board === 'indeed') {
      void this.readPane();
    }
  }

  /** LinkedIn and Indeed: the job the user opened beside the list. */
  private async readPane() {
    const job = await openInPane(this.board);
    if (job && !this.reads[job.url]) {
      this.learn(job.url, job);
      this.render(job.url);
    }
  }

  private learn(url: string, job: Captured) {
    const reqs = requirementsIn(job.text);
    this.jobs.set(url, job);
    this.reads[url] = { reqs };
    void rememberRead(url, reqs);
  }

  private stateOf(url: string, card: Card): MarkState | null {
    const app = this.app;
    const saved = app?.saved.find((s) => sameUrl(s.url) === sameUrl(url));
    if (app && saved) {
      return {
        kind: 'saved',
        score: saved.score,
        quick: saved.quick,
        href: `${app.origin}/#/vacancies/${saved.id}`,
      };
    }
    // No resume to score by: a mark would say nothing.
    if (!app?.resume) {
      return null;
    }
    const read = this.reads[url];
    if (read) {
      const quick = scoreReqs(read.reqs, app.resume.text);
      const onSave = async () => this.save(url);
      if (quick) {
        return { kind: 'score', quick, onSave, sent: this.sent.get(url) };
      }
      // A channel's posts are not all jobs: one without requirements gets no mark rather than «no requirements».
      return card.read.kind === 'inline'
        ? null
        : { kind: 'noReqs', onSave, sent: this.sent.get(url) };
    }
    if (card.read.kind !== 'fetch') {
      return null;
    }
    return this.paused
      ? { kind: 'paused', site: location.hostname.replace(/^www\./, '') }
      : { kind: 'wait' };
  }

  private render(url: string) {
    const p = this.placed.get(url);
    if (!p) {
      return;
    }
    const state = this.stateOf(url, p.card);
    if (!state) {
      p.mark?.remove();
      p.mark = null;
      return;
    }
    p.mark ??= mountMark(p.card.el, p.card.after);
    p.mark.set(state);
  }

  private want(url: string) {
    const p = this.placed.get(url);
    if (
      !p ||
      p.card.read.kind !== 'fetch' ||
      this.reads[url] ||
      this.queue.includes(url) ||
      !this.app?.resume
    ) {
      return;
    }
    this.queue.push(url);
    void this.work();
  }

  /** One job page at a time, with a pause between: the reading of a person, not of a robot. */
  private async work() {
    if (this.busy) {
      return;
    }
    this.busy = true;
    while (this.queue.length > 0 && !this.paused) {
      const url = this.queue.shift() ?? '';
      if (this.loaded >= MAX_READS) {
        this.pause();
        break;
      }
      this.loaded += 1;
      // oxlint-disable-next-line no-await-in-loop -- one page at a time is the point
      const job = await fetchJob(this.board, url).catch(() => 'blocked' as const);
      if (job === 'blocked') {
        this.pause();
        break;
      }
      // Three pages in a row with no job on them: the board shows something else to the extension.
      this.misses = job ? 0 : this.misses + 1;
      if (this.misses >= 3) {
        this.pause();
        break;
      }
      if (job) {
        this.learn(url, job);
      }
      this.render(url);
      // oxlint-disable-next-line no-await-in-loop -- the pause between pages
      await new Promise((resolve) => {
        setTimeout(resolve, GAP_MS);
      });
    }
    this.busy = false;
  }

  private pause() {
    this.paused = true;
    this.queue = [];
    for (const url of this.placed.keys()) {
      this.render(url);
    }
  }

  /** Into the same queue as the popup's: Callback takes it when it's open. A job read earlier is loaded once more. */
  private async save(url: string) {
    const job = this.jobs.get(url) ?? (await fetchJob(this.board, url));
    if (job && job !== 'blocked') {
      this.qids.set(await enqueue(job), url);
    }
    this.sent.set(url, job && job !== 'blocked' ? 'queued' : 'failed');
    this.render(url);
  }
}
