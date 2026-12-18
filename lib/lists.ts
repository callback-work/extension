import { fromPost, readDoc } from './extract';
import type { Board, Captured } from './types';

/**
 * A job in a list, as each board draws it. How the job is read differs:
 * - `fetch`: its page is loaded and read (hh, Habr Career, SuperJob: their cards don't carry the requirements);
 * - `inline`: the card is the whole job (a Telegram post);
 * - `pane`: read when the user opens it beside the list (LinkedIn, Indeed). They frown on pages loaded in the
 *   background, so nothing is loaded there that the user hasn't opened.
 */
export interface Card {
  el: Element;
  /** The mark goes right under the job's title: every board has one in its card. Without it, at the card's end. */
  after?: Element;
  /** Canonical, as Callback keeps it: the key of the cache and of «already in Callback». */
  url: string;
  read: { kind: 'fetch' } | { kind: 'inline'; job: Captured | null } | { kind: 'pane' };
}

interface ListReader {
  /** The job links of the list and the canonical link of each. */
  link: RegExp;
  canonical: (m: RegExpMatchArray, host: string) => string;
  read: 'fetch' | 'pane';
}

export const READERS: Partial<Record<Board, ListReader>> = {
  hh: {
    link: /\/vacancy\/(\d+)/,
    canonical: (m, host) =>
      `https://${host.replace(/^([\w-]+\.)+(?=hh\.ru$)/, '')}/vacancy/${m[1]}`,
    read: 'fetch',
  },
  habr: {
    link: /\/vacancies\/(\d+)(?:$|[?#])/,
    canonical: (m) => `https://career.habr.com/vacancies/${m[1]}`,
    read: 'fetch',
  },
  superjob: {
    link: /\/vakansii\/[\w-]+-\d+\.html/,
    canonical: (m) => `https://www.superjob.ru${m[0]}`,
    read: 'fetch',
  },
  linkedin: {
    link: /\/jobs\/view\/(?:[^/]*-)?(\d+)/,
    canonical: (m) => `https://www.linkedin.com/jobs/view/${m[1]}/`,
    read: 'pane',
  },
  indeed: {
    link: /[?&](?:jk|vjk)=(\w+)/,
    canonical: (m, host) => `https://${host}/viewjob?jk=${m[1]}`,
    read: 'pane',
  },
};

/** The title link's own line: the first block around it inside the card. */
function blockOf(a: Element, card: Element): Element | undefined {
  let e: Element | null = a;
  while (e && e !== card && getComputedStyle(e).display.startsWith('inline')) {
    e = e.parentElement;
  }
  return e && e !== card ? e : undefined;
}

/** The smallest block around a job link that holds no other job: the card, whatever the board calls it. */
export function cardOf(a: Element, idOf: (e: Element) => string | null, id: string): Element {
  let e = a;
  while (e.parentElement && e.parentElement !== document.body) {
    const ids = new Set([...e.parentElement.querySelectorAll('a[href]')].map(idOf).filter(Boolean));
    if (ids.size > 1 || (ids.size === 1 && !ids.has(id))) {
      break;
    }
    e = e.parentElement;
  }
  return e;
}

export function cardsOn(board: Board, doc: Document): Card[] {
  if (board === 'telegram') {
    return [...doc.querySelectorAll<HTMLElement>('.tgme_widget_message[data-post]')].map((el) => {
      const url = `https://t.me/${el.dataset.post ?? ''}`;
      const after = el.querySelector('.tgme_widget_message_text') ?? undefined;
      return { el, after, url, read: { kind: 'inline', job: fromPost(el, url) } };
    });
  }
  const r = READERS[board];
  if (!r) {
    return [];
  }
  const host = location.hostname;
  const idOf = (e: Element) => {
    const m = r.link.exec(e.getAttribute('href') ?? '');
    return m ? r.canonical(m, host) : null;
  };
  const read: Card['read'] = r.read === 'fetch' ? { kind: 'fetch' } : { kind: 'pane' };
  const cards = new Map<string, Card>();
  // LinkedIn's new list has no links: the job id is in the card's key. The innermost element with the key is the
  // card, and the one link there is the open job's title in the pane, which is not a card.
  if (board === 'linkedin') {
    for (const el of doc.querySelectorAll('[componentkey^="job-card-component-ref-"]')) {
      const id = /(\d+)$/.exec(el.getAttribute('componentkey') ?? '')?.[1];
      if (id) {
        const url = `https://www.linkedin.com/jobs/view/${id}/`;
        cards.set(url, { el, url, read: { kind: 'pane' } });
      }
    }
    if (cards.size > 0) {
      return [...cards.values()];
    }
  }
  for (const a of doc.querySelectorAll('a[href]')) {
    const url = idOf(a);
    if (url && !cards.has(url)) {
      const el = cardOf(a, idOf, url);
      cards.set(url, { el, after: blockOf(a, el), url, read });
    }
  }
  return [...cards.values()].filter((c) => c.el !== doc.body);
}

/** The job open beside the list, if it is one of the list's: LinkedIn and Indeed show it in a pane. */
export async function openInPane(board: Board): Promise<Captured | null> {
  return readDoc(board, new URL(location.href), document);
}

/** The job's own page, loaded like the user's click would: same site, the user's session. */
export async function fetchJob(board: Board, url: string): Promise<Captured | null | 'blocked'> {
  // From this very site (spb.hh.ru, not hh.ru): another origin would be refused.
  const here = new URL(new URL(url).pathname + new URL(url).search, location.origin).href;
  const res = await fetch(here, { credentials: 'include', redirect: 'follow' });
  // A check, a limit or a sign-in page: the board wants a person, so the reading stops.
  if (!res.ok || !sameJob(res.url, here)) {
    return 'blocked';
  }
  const html = await res.text();
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return readDoc(board, new URL(here), doc);
}

const sameJob = (a: string, b: string) =>
  new URL(a).pathname.replace(/\/$/, '') === new URL(b).pathname.replace(/\/$/, '');
