import { clean, htmlText, rubles, textOf } from './text';
import type { Board, Captured, Extracted, Format } from './types';

/**
 * Reads the job on the open page. Runs in the page, injected on the user's click (activeTab): the extension
 * reads no page the user hasn't asked it to.
 *
 * Most boards (hh, Habr Career, SuperJob, many company sites) put the job in schema.org JobPosting for search
 * engines: that is read first, it outlives redesigns. What it lacks comes from the page; LinkedIn and Indeed
 * don't have it for a signed-in user, so they are read from the page alone.
 */
export async function extract(): Promise<Extracted> {
  const url = new URL(location.href);
  const board = boardOf(url.hostname);
  let vacancy: Captured | null = null;
  try {
    vacancy = await (board ? READERS[board] : site)(url, document);
  } catch {
    vacancy = null;
  }
  if (vacancy?.title && vacancy.text.length >= 80) {
    return { kind: 'vacancy', vacancy: tidy(vacancy) };
  }
  return {
    kind: 'none',
    board: board ?? undefined,
    url: url.href,
    siteName: meta(document, 'og:site_name') || undefined,
    ...selected(),
  };
}

/** A job page fetched, not open: the same readers on its parsed document. */
export async function readDoc(board: Board, url: URL, doc: Document): Promise<Captured | null> {
  const v = await READERS[board](url, doc);
  return v?.title && v.text.length >= 80 ? tidy(v) : null;
}

export function boardOf(host: string): Board | null {
  const h = host.replace(/^www\./, '');
  if (/(^|\.)(hh\.ru|hh\.kz|hh\.uz|rabota\.by)$/.test(h)) {
    return 'hh';
  }
  if (h === 'career.habr.com') {
    return 'habr';
  }
  if (/(^|\.)superjob\.ru$/.test(h)) {
    return 'superjob';
  }
  if (/(^|\.)linkedin\.com$/.test(h)) {
    return 'linkedin';
  }
  if (/(^|\.)indeed\.com$/.test(h)) {
    return 'indeed';
  }
  return h === 't.me' || h === 'web.telegram.org' ? 'telegram' : null;
}

type Reader = (url: URL, doc: Document) => Captured | null | Promise<Captured | null>;
type Posting = Omit<Captured, 'source' | 'url'> & { salaryLine?: string };

const READERS: Record<Board, Reader> = { hh, habr, superjob, linkedin, indeed, telegram };

/* ---------- helpers ---------- */

const text = (doc: ParentNode, selector: string) => clean(doc.querySelector(selector)?.textContent);
/** The text as shown: lines where the page breaks them, hidden parts left out. LinkedIn is read by its lines. */
// oxlint-disable-next-line unicorn/prefer-dom-node-text-content -- textContent glues blocks together and keeps hidden text
const shown = (e: Element | null | undefined) => (e instanceof HTMLElement ? e.innerText : '');
const meta = (doc: Document, property: string) =>
  clean(doc.querySelector<HTMLMetaElement>(`meta[property="${property}"]`)?.content);
/** The first one that says something: an empty string is no answer either. */
const firstOf = (...values: Array<string | undefined>) =>
  values.find((v) => v !== undefined && v !== '');
const num = (x: unknown) =>
  Number.isFinite(Number(x)) && Number(x) > 0 ? Math.round(Number(x)) : undefined;
const date = (x: unknown) => {
  const d = typeof x === 'string' ? new Date(x) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toISOString() : undefined;
};

/** «Формат работы: гибрид», «Remote», «On-site»: the board's own words for where the work is. */
function formatOf(words: string): Format | undefined {
  if (/удал[её]нн|удал[её]нк|\bremote\b/i.test(words)) {
    return 'remote';
  }
  if (/гибрид|\bhybrid\b/i.test(words)) {
    return 'hybrid';
  }
  if (/на месте|в офисе|\bon-site\b/i.test(words)) {
    return 'office';
  }
  return undefined;
}

/** The description goes after the lines a board shows apart from it: pay, experience, key skills. */
const withLines = (p: Posting, lines: Array<string | false | undefined>) =>
  [p.salaryLine, ...lines, p.text].filter((l) => l !== undefined && l !== false).join('\n');

/* ---------- schema.org JobPosting ---------- */

type Ld = Record<string, unknown>;

function flatten(x: unknown): Ld[] {
  if (Array.isArray(x)) {
    return x.flatMap(flatten);
  }
  if (x && typeof x === 'object') {
    const o = x as Ld;
    return Array.isArray(o['@graph']) ? flatten(o['@graph']) : [o];
  }
  return [];
}

function parse(json: string | null): Ld[] {
  try {
    return flatten(JSON.parse(json ?? ''));
  } catch {
    return [];
  }
}

function orgName(p: Ld): string {
  const org = p.hiringOrganization as { name?: string } | string | undefined;
  return clean(typeof org === 'string' ? org : org?.name);
}

function cityOf(p: Ld): string | undefined {
  const place = [p.jobLocation].flat()[0] as
    | { address?: string | { addressLocality?: string } }
    | undefined;
  const address = place?.address;
  return clean(typeof address === 'string' ? address : address?.addressLocality) || undefined;
}

/** Roubles a month become numbers; other pay (dollars a year on LinkedIn) stays a line of the text. */
function payOf(p: Ld): Pick<Posting, 'salaryFrom' | 'salaryTo' | 'salaryLine'> {
  const pay = p.baseSalary as
    | {
        currency?: string;
        value?:
          | { minValue?: unknown; maxValue?: unknown; value?: unknown; unitText?: string }
          | number;
      }
    | undefined;
  const value = typeof pay?.value === 'object' ? pay.value : { value: pay?.value };
  const min = num(value.minValue ?? value.value);
  const max = num(value.maxValue);
  const unit = value.unitText;
  const currency = pay?.currency;
  if ((!currency || /^RU[BR]$/.test(currency)) && (!unit || unit === 'MONTH')) {
    return { salaryFrom: min, salaryTo: max };
  }
  if (!min && !max) {
    return {};
  }
  const per = unit ? ` / ${unit.toLowerCase()}` : '';
  return {
    salaryLine: `Зарплата: ${[min, max].filter(Boolean).join('–')} ${currency ?? ''}${per}`.trim(),
  };
}

function jsonLd(doc: Document): Posting | null {
  const items = [...doc.querySelectorAll('script[type="application/ld+json"]')].flatMap((s) =>
    parse(s.textContent),
  );
  const p = items.find((x) => [x['@type']].flat().includes('JobPosting'));
  if (!p) {
    return null;
  }
  return {
    title: clean(p.title),
    company: orgName(p),
    city: cityOf(p),
    format: [p.jobLocationType].flat().includes('TELECOMMUTE') ? 'remote' : undefined,
    ...payOf(p),
    postedAt: date(p.datePosted),
    text: htmlText(typeof p.description === 'string' ? p.description : ''),
  };
}

/* ---------- hh ---------- */

function hhFromPage(doc: Document): Posting | null {
  const title = text(doc, '[data-qa="vacancy-title"]');
  if (!title) {
    return null;
  }
  const description = doc.querySelector('[data-qa="vacancy-description"]');
  return {
    title,
    company: text(doc, '[data-qa="vacancy-company-name"]'),
    text: description ? textOf(description) : '',
  };
}

function hh(url: URL, doc: Document): Captured | null {
  const id = /^\/vacancy\/(\d+)/.exec(url.pathname)?.[1];
  const p = id ? (jsonLd(doc) ?? hhFromPage(doc)) : null;
  if (!id || !p) {
    return null;
  }
  const qa = (name: string) => text(doc, `[data-qa="${name}"]`);
  const pay = rubles(qa('vacancy-salary'));
  const skills = [...doc.querySelectorAll('[data-qa="skills-element"]')]
    .map((e) => clean(e.textContent))
    .filter(Boolean);
  const experience = qa('vacancy-experience');
  // One job on every regional site: spb.hh.ru/vacancy/1 is hh.ru/vacancy/1.
  const host = url.hostname.replace(/^([\w-]+\.)+(?=hh\.ru$)/, '');
  return {
    source: 'hh',
    url: `https://${host}/vacancy/${id}`,
    ...p,
    format: formatOf(qa('work-formats-text')) ?? p.format,
    salaryFrom: p.salaryFrom ?? pay.from,
    salaryTo: p.salaryTo ?? pay.to,
    city: firstOf(
      p.city,
      qa('vacancy-view-raw-address').split(',')[0],
      qa('vacancy-view-location'),
    ),
    text: withLines(p, [
      experience && `Опыт работы: ${experience}`,
      skills.length > 0 && `Ключевые навыки: ${skills.join(', ')}`,
      '',
    ]),
  };
}

/* ---------- Habr Career, SuperJob ---------- */

function habr(url: URL, doc: Document): Captured | null {
  const id = /^\/vacancies\/(\d+)/.exec(url.pathname)?.[1];
  const description = doc.querySelector('.vacancy-description__text');
  const fromPage: Posting | null = description
    ? {
        title: text(doc, '.vacancy-header__title'),
        company: text(doc, '.company_name'),
        text: textOf(description),
      }
    : null;
  const p = id ? (jsonLd(doc) ?? fromPage) : null;
  if (!id || !p) {
    return null;
  }
  const pay = rubles(text(doc, '.vacancy-header__salary'));
  return {
    source: 'habr',
    url: `https://career.habr.com/vacancies/${id}`,
    ...p,
    salaryFrom: p.salaryFrom ?? pay.from,
    salaryTo: p.salaryTo ?? pay.to,
    text: withLines(p, ['']),
  };
}

function superjob(url: URL, doc: Document): Captured | null {
  const p = /-\d+\.html$/.test(url.pathname) ? jsonLd(doc) : null;
  if (!p) {
    return null;
  }
  return {
    source: 'superjob',
    url: `https://www.superjob.ru${url.pathname}`,
    ...p,
    format: p.format ?? formatOf(doc.title),
    text: withLines(p, ['']),
  };
}

/* ---------- LinkedIn ---------- */

const ABOUT = /^(about the job|о вакансии|описание вакансии)/i;

/** The longest «place · date · …» line in the block, not a block around it that also holds the title. */
function placeLine(block: Element, title: string): string | undefined {
  const lines = [...block.querySelectorAll<HTMLElement>('div, span, p')]
    .map((e) => clean(shown(e)))
    .filter((x) => x.includes(' · ') && x.length < 200 && !x.includes(title));
  return lines.reduce<string | undefined>(
    (best, x) => (x.length > (best?.length ?? 0) ? x : best),
    undefined,
  );
}

/** The top card: the last element with the job title before «About the job» (the job list on the left comes earlier). */
function topCard(
  doc: Document,
  about: Element,
  title: string,
): { place?: string; format?: Format } {
  const head = [...doc.querySelectorAll('h1, h2, a, div, span, p')].findLast(
    (e) =>
      clean(e.textContent) === title &&
      Boolean(about.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_PRECEDING),
  );
  let card = head?.parentElement ?? null;
  let line: string | undefined;
  for (let i = 0; i < 6 && card && !line; i += 1) {
    line = placeLine(card, title);
    if (!line) {
      card = card.parentElement;
    }
  }
  return {
    place: line?.split(' · ')[0],
    format: formatOf(clean(shown(card?.parentElement).slice(0, 800))),
  };
}

/** Signed in, LinkedIn shows the job in a pane with generated class names: read it by its tab title and headings. */
function linkedin(url: URL, doc: Document): Captured | null {
  const id =
    url.searchParams.get('currentJobId') ??
    /\/jobs\/view\/(?:[^/]*-)?(\d+)/.exec(url.pathname)?.[1];
  if (!id) {
    return null;
  }
  const canonical = `https://www.linkedin.com/jobs/view/${id}/`;
  const ld = jsonLd(doc);
  if (ld) {
    return { source: 'linkedin', url: canonical, ...ld, text: withLines(ld, ['']) };
  }
  // «(2) Front-end Engineer | ++hellohello | LinkedIn»
  const [title = '', company = '', site] = doc.title.replace(/^\(\d+\)\s*/, '').split(' | ');
  const about = [...doc.querySelectorAll('h2')].find((h) => ABOUT.test(clean(h.textContent)));
  if (!site || !about) {
    return null;
  }
  let body = about.parentElement;
  while (body && shown(body).length < 200) {
    body = body.parentElement;
  }
  const card = topCard(doc, about, clean(title));
  return {
    source: 'linkedin',
    url: canonical,
    title: clean(title),
    company: clean(company),
    city: card.place,
    format: card.format,
    text: body ? textOf(body).replace(/^(about the job|о вакансии|описание вакансии)\n/i, '') : '',
  };
}

/* ---------- Indeed ---------- */

/** The new page (React Native Web) has no ids: the title is its first heading, the company and place follow it. */
function indeedHead(
  doc: Document,
  desc: Element,
): { title: string; company: string; place: string } | null {
  const byId = (id: string) => text(doc, `[data-testid="${id}"]`);
  const title = byId('jobsearch-JobInfoHeader-title').replace(/\s*-\s*job post$/i, '');
  if (title) {
    return {
      title,
      company:
        firstOf(
          byId('inlineHeader-companyName'),
          byId('jobsearch-JobInfoHeader-companyNameSimple'),
        ) ?? '',
      place:
        firstOf(
          byId('inlineHeader-companyLocation'),
          byId('jobsearch-JobInfoHeader-companyLocation'),
          byId('job-location'),
        ) ?? '',
    };
  }
  const head = [...doc.querySelectorAll('[role="heading"], h1, h2, h3, h4, h5')].find(
    (h) => !desc.contains(h) && clean(h.textContent),
  );
  if (!head) {
    return null;
  }
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  walker.currentNode = head;
  const next: string[] = [];
  while (next.length < 2 && walker.nextNode()) {
    const t = clean(walker.currentNode.textContent);
    if (t && t !== clean(head.textContent)) {
      next.push(t);
    }
  }
  return { title: clean(head.textContent), company: next[0] ?? '', place: next[1] ?? '' };
}

function indeed(url: URL, doc: Document): Captured | null {
  const jk = url.searchParams.get('jk') ?? url.searchParams.get('vjk');
  if (!jk) {
    return null;
  }
  const canonical = `https://${url.hostname}/viewjob?jk=${jk}`;
  const ld = jsonLd(doc);
  if (ld) {
    return { source: 'indeed', url: canonical, ...ld, text: withLines(ld, ['']) };
  }
  const desc = doc.querySelector('#jobDescriptionText, .simple-job-description-html');
  const head = desc ? indeedHead(doc, desc) : null;
  if (!desc || !head) {
    return null;
  }
  return {
    source: 'indeed',
    url: canonical,
    title: head.title,
    company: head.company,
    city: head.place && !/^remote$/i.test(head.place) ? head.place : undefined,
    format: formatOf(head.place),
    text: textOf(desc),
  };
}

/* ---------- Telegram ---------- */

/** A post of a public channel: t.me/channel/123 or the same post in the web preview t.me/s/channel. */
async function telegram(url: URL, doc: Document): Promise<Captured | null> {
  const m = url.hostname === 't.me' ? /^\/(?:s\/)?(\w+)\/(\d+)/.exec(url.pathname) : null;
  if (!m) {
    return null;
  }
  const [, channel, id] = m;
  let post = doc.querySelector(`.tgme_widget_message[data-post="${channel}/${id}"]`);
  if (!post) {
    // The post page shows it in a frame: the same post as a widget, from t.me itself.
    const res = await fetch(`https://t.me/${channel}/${id}?embed=1&mode=tme`);
    const html = await res.text();
    post = new DOMParser().parseFromString(html, 'text/html').querySelector('.tgme_widget_message');
  }
  return post ? fromPost(post, `https://t.me/${channel}/${id}`) : null;
}

export function fromPost(post: Element, url: string): Captured | null {
  const body = post.querySelector('.tgme_widget_message_text');
  if (!body) {
    return null;
  }
  const lines = textOf(body);
  const channel = clean(post.querySelector('.tgme_widget_message_owner_name')?.textContent);
  return {
    source: 'telegram',
    url,
    title: firstLine(lines),
    company: '',
    postedAt: date(post.querySelector('time')?.getAttribute('datetime')),
    text: [channel && `Пост в канале «${channel}»`, lines].filter(Boolean).join('\n'),
  };
}

/* ---------- company sites ---------- */

/** A company's own careers page: only what it says about itself in JobPosting. */
function site(url: URL, doc: Document): Captured | null {
  const p = jsonLd(doc);
  if (!p) {
    return null;
  }
  return {
    source: 'site',
    url: `${url.origin}${url.pathname}`,
    ...p,
    company: firstOf(p.company, meta(doc, 'og:site_name')) ?? '',
    text: withLines(p, ['']),
  };
}

/* ---------- selection ---------- */

interface Selected {
  selection?: string;
  selectionTitle?: string;
  selectionUrl?: string;
}

/** What the user selected, if it can be a job. In the Telegram preview a selection inside a post takes the whole post. */
function selected(): Selected {
  const sel = globalThis.getSelection();
  const node = sel?.anchorNode ?? null;
  const element = node instanceof Element ? node : (node?.parentElement ?? null);
  const post = element?.closest<HTMLElement>('.tgme_widget_message[data-post]') ?? null;
  const v = post ? fromPost(post, `https://t.me/${post.dataset.post ?? ''}`) : null;
  if (v) {
    return { selection: v.text, selectionTitle: v.title, selectionUrl: v.url };
  }
  const s = sel?.toString().trim() ?? '';
  if (s.length < 80) {
    return {};
  }
  const lines = s
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  return { selection: lines.join('\n'), selectionTitle: firstLine(s) };
}

const MARKS = /^[#•\-–*\s]+/;
const firstLine = (s: string) =>
  clean(
    s
      .split('\n')
      .find((l) => clean(l).replace(MARKS, '').length > 2)
      ?.replace(MARKS, ''),
  ).slice(0, 100);

function tidy(v: Captured): Captured {
  return {
    ...v,
    title: v.title.slice(0, 140),
    company: v.company.slice(0, 120),
    text: v.text.trim().slice(0, 30_000),
  };
}
