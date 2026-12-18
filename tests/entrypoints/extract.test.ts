import { beforeEach, describe, expect, it } from 'vitest';
import { HH_VACANCY } from '@/lib/__fixtures__/boards';
import { openPage, polyfillInnerText } from '@/lib/__fixtures__/dom';
import script from '@/entrypoints/extract';

const RESUME = `<main><h1>Frontend-разработчик</h1>${Array.from(
  { length: 6 },
  (_, i) => `<p>Компания ${i}: интерфейсы на React и TypeScript, дизайн-система.</p>`,
).join('')}</main>`;

describe('page read on the popup’s opening', () => {
  beforeEach(() => {
    polyfillInnerText();
    document.getSelection()?.removeAllRanges();
  });

  it('gives the job of a job page', async () => {
    openPage('https://hh.ru/vacancy/123', HH_VACANCY);

    await expect(script.main()).resolves.toMatchObject({
      kind: 'vacancy',
      vacancy: { url: 'https://hh.ru/vacancy/123' },
    });
  });

  it('gives the resume of a resume page', async () => {
    openPage('https://hh.ru/resume/0123456789abcdef0123', RESUME);

    await expect(script.main()).resolves.toMatchObject({
      kind: 'none',
      board: 'hh',
      resume: { title: 'Frontend-разработчик' },
    });
  });

  it('says a resume page shows no resume it can read', async () => {
    openPage('https://hh.ru/resume/0123456789abcdef0123', '<main>Резюме скрыто</main>');

    await expect(script.main()).resolves.toMatchObject({ kind: 'none', resume: null });
  });

  it('gives the statuses of a responses page', async () => {
    openPage(
      'https://hh.ru/applicant/negotiations',
      '<div><div><a href="/vacancy/1">Frontend</a><span>Приглашение</span></div><div><a href="/vacancy/2">QA</a><span>Отказ</span></div></div>',
    );

    await expect(script.main()).resolves.toMatchObject({
      kind: 'none',
      responses: [
        { url: 'https://hh.ru/vacancy/1', status: 'invited' },
        { url: 'https://hh.ru/vacancy/2', status: 'rejected' },
      ],
    });
  });

  it('gives neither elsewhere', async () => {
    openPage('https://careers.acme.com/about', '<main>О компании</main>');

    await expect(script.main()).resolves.toStrictEqual({
      kind: 'none',
      board: undefined,
      url: 'https://careers.acme.com/about',
      siteName: undefined,
    });
  });
});
