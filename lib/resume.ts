import type { Board } from './types';

/** Habr Career's top-level pages: everything else at one level is someone's profile. */
const HABR_PAGES =
  /^\/(vacancies|resumes|companies|salaries|courses|experts|journal|info|events|profile|users|my|responses|conversations|search)\b/;

/** A resume or profile page: hh's and SuperJob's resumes, a Habr Career or LinkedIn profile. */
export function isResumePage(board: Board, url: URL) {
  const p = url.pathname;
  if (board === 'hh') {
    return /^\/resume\/[\da-f]{16,}/.test(p);
  }
  if (board === 'superjob') {
    return /^\/resume\/[\w-]+\.html/.test(p);
  }
  if (board === 'linkedin') {
    return /^\/in\/[^/]+\/?$/.test(p);
  }
  return board === 'habr' && /^\/[\w-]+\/?$/.test(p) && !HABR_PAGES.test(p);
}

/** A resume is long, but not that long: the rest is the page around it. */
const MAX = 30_000;

/**
 * The resume as the page shows it, in lines: Callback's model puts it into the structure. The page's own menus
 * and footers stay out.
 */
export function readResume(doc: Document): { title: string; text: string } | null {
  const main = doc.querySelector<HTMLElement>('main, [role="main"]') ?? doc.body;
  // oxlint-disable-next-line unicorn/prefer-dom-node-text-content -- textContent glues blocks together and keeps hidden text
  const text = main.innerText
    .split('\n')
    .map((l) => l.replaceAll(/\s+/g, ' ').trim())
    .filter(Boolean)
    // LinkedIn repeats each heading for screen readers: one is enough.
    .filter((l, i, all) => l !== all[i - 1])
    .join('\n')
    .slice(0, MAX);
  const title = doc.querySelector('h1')?.textContent?.trim() ?? doc.title;
  return text.length >= 200 ? { title, text } : null;
}
