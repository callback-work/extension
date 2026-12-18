import { beforeEach, describe, expect, it } from 'vitest';
import { pageOf, polyfillInnerText } from './__fixtures__/dom';
import { isResumePage, readResume } from './resume';
import type { Board } from './types';

const EXPERIENCE = Array.from(
  { length: 6 },
  (_, i) => `<p>Компания ${i}: фронтенд на React и TypeScript, дизайн-система.</p>`,
).join('');

describe('resume pages', () => {
  it.each<[Board, string, boolean]>([
    ['hh', 'https://hh.ru/resume/0123456789abcdef0123', true],
    ['hh', 'https://hh.ru/resume/edit', false],
    ['hh', 'https://hh.ru/applicant/resumes', false],
    ['superjob', 'https://www.superjob.ru/resume/frontend-razrabotchik-123.html', true],
    ['superjob', 'https://www.superjob.ru/resume/search', false],
    ['linkedin', 'https://www.linkedin.com/in/jane-doe/', true],
    ['linkedin', 'https://www.linkedin.com/in/jane-doe/details/skills/', false],
    ['habr', 'https://career.habr.com/jane_doe', true],
    ['habr', 'https://career.habr.com/vacancies', false],
    ['habr', 'https://career.habr.com/companies', false],
    ['indeed', 'https://www.indeed.com/jane', false],
    ['telegram', 'https://t.me/jane', false],
  ])('%s %s is a resume: %s', (board, url, yes) => {
    expect(isResumePage(board, new URL(url))).toBe(yes);
  });
});

describe('readResume()', () => {
  beforeEach(() => {
    polyfillInnerText();
  });

  it('reads the main part of the page in lines, its heading for the title', () => {
    const doc = pageOf(
      `<nav>Меню сайта</nav><main><h1>Frontend-разработчик</h1>${EXPERIENCE}</main><footer>© hh</footer>`,
      'Резюме на hh',
    );
    const resume = readResume(doc);

    expect(resume?.title).toBe('Frontend-разработчик');
    expect(resume?.text.split('\n')).toHaveLength(7);
    expect(resume?.text).not.toContain('Меню сайта');
    expect(resume?.text).not.toContain('© hh');
  });

  it('keeps one of the headings LinkedIn repeats for screen readers', () => {
    const doc = pageOf(
      `<div role="main"><h2>Experience</h2><h2>Experience</h2>${EXPERIENCE}</div>`,
    );

    expect(readResume(doc)?.text.match(/Experience/g)).toHaveLength(1);
  });

  it('falls back to the page title and the whole body', () => {
    const doc = pageOf(`<div>${EXPERIENCE}</div>`, 'Jane Doe | LinkedIn');

    expect(readResume(doc)?.title).toBe('Jane Doe | LinkedIn');
  });

  it('reads nothing from a page with too little on it', () => {
    expect(readResume(pageOf('<main><h1>Резюме скрыто</h1></main>'))).toBeNull();
  });
});
