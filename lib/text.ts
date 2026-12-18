const BLOCK = new Set([
  'ADDRESS',
  'ARTICLE',
  'ASIDE',
  'BLOCKQUOTE',
  'DD',
  'DIV',
  'DL',
  'DT',
  'FIGURE',
  'FOOTER',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'HEADER',
  'HR',
  'LI',
  'MAIN',
  'OL',
  'P',
  'PRE',
  'SECTION',
  'TABLE',
  'TR',
  'UL',
]);
const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'BUTTON', 'IFRAME']);

/**
 * The text of a job description as lines: blocks and <br> break lines, list items start with «•».
 * Headings such as «Требования:» stay lines of their own, so the quick look finds the requirements under them.
 */
export function textOf(root: Node): string {
  const out: string[] = [];
  let line = '';
  const flush = () => {
    const t = line.replaceAll(/\s+/g, ' ').trim();
    if (t && t !== '•') {
      out.push(t);
    }
    line = '';
  };
  const walk = (n: Node) => {
    if (n.nodeType === Node.TEXT_NODE) {
      line += n.textContent ?? '';
      return;
    }
    if (n.nodeType !== Node.ELEMENT_NODE) {
      return;
    }
    const tag = (n as Element).tagName.toUpperCase();
    if (SKIP.has(tag)) {
      return;
    }
    if (tag === 'BR') {
      flush();
      return;
    }
    const block = BLOCK.has(tag);
    if (block) {
      flush();
    }
    if (tag === 'LI') {
      line += '• ';
    }
    for (const child of n.childNodes) {
      walk(child);
    }
    if (block) {
      flush();
    }
  };
  walk(root);
  flush();
  return out.join('\n');
}

export const htmlText = (html: string) =>
  textOf(new DOMParser().parseFromString(html, 'text/html').body);

export const clean = (s: unknown) =>
  typeof s === 'string' ? s.replaceAll(/\s+/g, ' ').trim() : '';

/** «от 140 000 до 150 000 ₽», «до 90 000 руб.», «100 000 – 150 000 ₽»: roubles only, other currencies aren't numbers here. */
export function rubles(text: string): { from?: number; to?: number } {
  if (!/₽|руб/i.test(text)) {
    return {};
  }
  const nums = (text.match(/\d[\d\s  ]*/g) ?? [])
    .map((n) => Number(n.replaceAll(/\D/g, '')))
    .filter((n) => n >= 1000);
  if (nums.length === 0) {
    return {};
  }
  // \b knows only Latin letters: «от» and «до» are told apart from other words by the letters around them.
  if (/^\s*до(?![а-яё])/i.test(text)) {
    return { to: nums[0] };
  }
  if (/(?<![а-яё])от(?![а-яё])/i.test(text) && !/(?<![а-яё])до(?![а-яё])/i.test(text)) {
    return { from: nums[0] };
  }
  return { from: nums[0], to: nums[1] };
}
