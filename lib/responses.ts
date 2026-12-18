import { READERS, cardOf } from './lists';
import { clean } from './text';
import type { Board, BoardStatus, Response } from './types';

/**
 * The user's own responses: hh's negotiations, Habr Career's and SuperJob's responses, LinkedIn's applied jobs.
 * Only there: a search card's snippet («проводить собеседования») would read as an invitation.
 */
export const isResponsesPage = (url: URL) =>
  /negotiation|respons|otklik|applied|jobs-tracker|my-items/i.test(url.pathname + url.search);

/** The board's words for where a response is. A rejection wins over all, «not viewed» over «viewed». */
const STATUS: Array<[BoardStatus, RegExp]> = [
  [
    'rejected',
    /отказ|не готовы пригласить|не подходит|declined|not selected|no longer (?:being )?considered|rejected/i,
  ],
  ['invited', /приглаш|собеседован|интервью|invit|interview/i],
  ['sent', /не просмотрен|не прочитан|not viewed/i],
  ['viewed', /просмотрен|прочитан|viewed|resume downloaded/i],
  // Last: a viewed response still says when it was sent.
  ['sent', /отправлен|ожида|applied|submitted/i],
];

export function statusOf(text: string): BoardStatus | null {
  return STATUS.find(([, re]) => re.test(text))?.[0] ?? null;
}

const COMPANY = /employer|compan|clients|\/company\//i;

export function responsesOn(board: Board, doc: Document): Response[] {
  const r = READERS[board];
  if (!r) {
    return [];
  }
  const idOf = (e: Element) => {
    const m = r.link.exec(e.getAttribute('href') ?? '');
    return m ? r.canonical(m, location.hostname) : null;
  };
  const out = new Map<string, Response>();
  for (const a of doc.querySelectorAll('a[href]')) {
    const url = idOf(a);
    if (url && !out.has(url)) {
      const card = cardOf(a, idOf, url);
      const company = [...card.querySelectorAll('a[href]')].find((x) =>
        COMPANY.test(x.getAttribute('href') ?? ''),
      );
      const title = clean(a.textContent ?? '');
      const companyName = clean(company?.textContent ?? '');
      // The job's own words are no status: «Интервьюер» is a title, not an invitation.
      const rest = (card.textContent ?? '').replace(title, ' ').replace(companyName, ' ');
      const status = statusOf(rest);
      if (status && title && card !== doc.body) {
        out.set(url, { source: board, url, title, company: companyName, status });
      }
    }
  }
  return [...out.values()];
}
