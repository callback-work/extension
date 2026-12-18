import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  HABR_VACANCY,
  HH_PAGE_ONLY,
  HH_VACANCY,
  INDEED_PLAIN,
  INDEED_VACANCY,
  LINKEDIN_LD,
  LINKEDIN_PANE,
  SITE_VACANCY,
  SUPERJOB_VACANCY,
  TELEGRAM_JOB,
  telegramPost,
} from './__fixtures__/boards';
import { openPage, pageOf, polyfillInnerText } from './__fixtures__/dom';
import { boardOf, extract, fromPost, readDoc } from './extract';
import { BOARD_MATCHES } from './sites';

const read = async (board: Parameters<typeof readDoc>[0], url: string, html: string, title = '') =>
  readDoc(board, new URL(url), pageOf(html, title));

const LONG_TEXT =
  'Ищем дизайнера интерфейсов в команду платежей. Требования: Figma, опыт от двух лет, портфолио.';

describe('boardOf()', () => {
  it.each([
    ['hh.ru', 'hh'],
    ['spb.hh.ru', 'hh'],
    ['www.hh.kz', 'hh'],
    ['hh.uz', 'hh'],
    ['rabota.by', 'hh'],
    ['career.habr.com', 'habr'],
    ['habr.com', null],
    ['www.superjob.ru', 'superjob'],
    ['www.linkedin.com', 'linkedin'],
    ['notlinkedin.com', null],
    ['uk.indeed.com', 'indeed'],
    ['t.me', 'telegram'],
    ['web.telegram.org', 'telegram'],
    ['careers.acme.com', null],
  ])('%s is %s', (host, board) => {
    expect(boardOf(host)).toBe(board);
  });

  it('knows every site the marks may be allowed on', () => {
    const hosts = BOARD_MATCHES.map((p) => new URL(p.replace('*.', '')).hostname);

    expect(hosts.filter((h) => boardOf(h) === null)).toStrictEqual([]);
  });
});

describe('hh', () => {
  it('reads JobPosting and adds what only the page shows', async () => {
    const job = await read('hh', 'https://spb.hh.ru/vacancy/123?from=main', HH_VACANCY);

    expect(job).toMatchObject({
      source: 'hh',
      url: 'https://hh.ru/vacancy/123',
      title: 'Frontend-разработчик (React)',
      company: 'ООО Ромашка',
      city: 'Москва',
      format: 'hybrid',
      salaryFrom: 200_000,
      salaryTo: 300_000,
      postedAt: '2026-12-01T07:00:00.000Z',
    });
    expect(job?.text).toBe(
      [
        'Опыт работы: 3–6 лет',
        'Ключевые навыки: React, TypeScript',
        '',
        'Делаем сервис доставки продуктов для трёх городов.',
        'Требования:',
        '• Опыт с React от 3 лет',
        '• TypeScript',
        '• Тесты на Vitest',
        'Будет плюсом:',
        '• Next.js',
      ].join('\n'),
    );
  });

  it('reads the page alone without JobPosting', async () => {
    const job = await read('hh', 'https://hh.ru/vacancy/77', HH_PAGE_ONLY);

    expect(job).toMatchObject({
      url: 'https://hh.ru/vacancy/77',
      title: 'Тестировщик',
      company: 'Лента',
      city: 'Санкт-Петербург',
      salaryFrom: 150_000,
      salaryTo: 200_000,
    });
    expect(job?.text.split('\n')[0]).toBe('Ищем тестировщика в команду мобильного приложения.');
  });

  it('keeps one job for every regional site but its own country', async () => {
    await expect(read('hh', 'https://hh.kz/vacancy/5', HH_VACANCY)).resolves.toMatchObject({
      url: 'https://hh.kz/vacancy/5',
    });
  });

  it('reads no job off a page that is not one', async () => {
    await expect(
      read('hh', 'https://hh.ru/search/vacancy?text=react', HH_VACANCY),
    ).resolves.toBeNull();
  });
});

describe('Habr Career and SuperJob', () => {
  it('reads Habr Career from the page', async () => {
    const job = await read('habr', 'https://career.habr.com/vacancies/1000?utm=x', HABR_VACANCY);

    expect(job).toMatchObject({
      source: 'habr',
      url: 'https://career.habr.com/vacancies/1000',
      title: 'Senior Go-разработчик',
      company: 'Acme',
      salaryFrom: 350_000,
    });
    expect(job?.text).toContain('Мы ждём\n• Go от 4 лет\n• PostgreSQL');
  });

  it('reads SuperJob’s JobPosting and the format from the title', async () => {
    const job = await read(
      'superjob',
      'https://russia.superjob.ru/vakansii/analitik-dannyh-555.html',
      SUPERJOB_VACANCY,
      'Вакансия Аналитик данных в Казани, работа удалённо',
    );

    expect(job).toMatchObject({
      source: 'superjob',
      url: 'https://www.superjob.ru/vakansii/analitik-dannyh-555.html',
      company: 'Сбер',
      city: 'Казань',
      format: 'remote',
      salaryFrom: 120_000,
    });
    expect(job?.salaryTo).toBeUndefined();
  });

  it('reads no SuperJob job off its search', async () => {
    await expect(
      read('superjob', 'https://www.superjob.ru/vacancy/search/', SUPERJOB_VACANCY),
    ).resolves.toBeNull();
  });
});

describe('LinkedIn', () => {
  beforeEach(() => {
    polyfillInnerText();
  });

  it('keeps pay other than roubles a line of the text', async () => {
    const job = await read(
      'linkedin',
      'https://www.linkedin.com/jobs/view/frontend-engineer-at-acme-4000/?trk=x',
      LINKEDIN_LD,
    );

    expect(job).toMatchObject({
      url: 'https://www.linkedin.com/jobs/view/4000/',
      company: 'Acme Corp',
      format: 'remote',
    });
    expect(job?.salaryFrom).toBeUndefined();
    expect(job?.text.split('\n')[0]).toBe('Зарплата: 120000–150000 USD / year');
  });

  it('reads the signed-in pane by its tab title and headings', async () => {
    const job = await read(
      'linkedin',
      'https://www.linkedin.com/jobs/search/?currentJobId=4000',
      LINKEDIN_PANE,
      '(2) Front-end Engineer | Acme | LinkedIn',
    );

    expect(job).toStrictEqual({
      source: 'linkedin',
      url: 'https://www.linkedin.com/jobs/view/4000/',
      title: 'Front-end Engineer',
      company: 'Acme',
      city: 'Berlin, Germany',
      format: 'remote',
      text: [
        'We are a small team building tools for logistics companies across Europe.',
        'Requirements:',
        '• Three years with React and TypeScript',
        '• Good written English',
        'We offer a yearly learning budget and four weeks of holidays.',
      ].join('\n'),
    });
  });

  it.each([
    ['without a job id', 'https://www.linkedin.com/feed/', 'Front-end Engineer | Acme | LinkedIn'],
    [
      'without the board’s tab title',
      'https://www.linkedin.com/jobs/view/4000/',
      'Front-end Engineer',
    ],
  ])('reads nothing %s', async (_, url, title) => {
    await expect(read('linkedin', url, LINKEDIN_PANE, title)).resolves.toBeNull();
  });
});

describe('Indeed', () => {
  it('reads the job by its test ids', async () => {
    const job = await read(
      'indeed',
      'https://www.indeed.com/viewjob?jk=abc&from=serp',
      INDEED_VACANCY,
    );

    expect(job).toMatchObject({
      source: 'indeed',
      url: 'https://www.indeed.com/viewjob?jk=abc',
      title: 'Senior Frontend Developer',
      company: 'Globex',
      format: 'remote',
    });
    expect(job?.city).toBeUndefined();
  });

  it('reads the new page by its first heading and what follows it', async () => {
    await expect(
      read('indeed', 'https://uk.indeed.com/jobs?q=qa&vjk=xyz', INDEED_PLAIN),
    ).resolves.toMatchObject({
      url: 'https://uk.indeed.com/viewjob?jk=xyz',
      title: 'QA Engineer',
      company: 'Initech',
      city: 'Austin, TX',
    });
  });

  it('reads nothing without a job key', async () => {
    await expect(
      read('indeed', 'https://www.indeed.com/jobs?q=qa', INDEED_VACANCY),
    ).resolves.toBeNull();
  });
});

describe('Telegram', () => {
  it('reads a post of the channel’s web preview', async () => {
    const job = await read(
      'telegram',
      'https://t.me/s/frontend_jobs/42',
      telegramPost('frontend_jobs/42', TELEGRAM_JOB),
    );

    expect(job).toMatchObject({
      source: 'telegram',
      url: 'https://t.me/frontend_jobs/42',
      title: 'вакансия Frontend-разработчик',
      company: '',
      postedAt: '2026-12-10T09:00:00.000Z',
    });
    expect(job?.text.split('\n').slice(0, 3)).toStrictEqual([
      'Пост в канале «Работа во фронтенде»',
      '#вакансия Frontend-разработчик',
      'Компания: Пятёрочка',
    ]);
  });

  it('loads the post’s widget from t.me on the post page', async () => {
    const fetch = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(telegramPost('frontend_jobs/42', TELEGRAM_JOB)));

    await expect(
      read('telegram', 'https://t.me/frontend_jobs/42', '<iframe></iframe>'),
    ).resolves.toMatchObject({ url: 'https://t.me/frontend_jobs/42' });
    expect(fetch).toHaveBeenCalledExactlyOnceWith('https://t.me/frontend_jobs/42?embed=1&mode=tme');
  });

  it('reads nothing in Telegram Web', async () => {
    await expect(
      read('telegram', 'https://web.telegram.org/a/#-100123', telegramPost('x/1', TELEGRAM_JOB)),
    ).resolves.toBeNull();
  });

  it('takes a post without text for no job', () => {
    const post = pageOf('<div class="tgme_widget_message"><img></div>').body.firstElementChild!;

    expect(fromPost(post, 'https://t.me/x/1')).toBeNull();
  });
});

describe('extract()', () => {
  beforeEach(() => {
    document.getSelection()?.removeAllRanges();
  });

  it('gives the job of the open page', async () => {
    openPage('https://hh.ru/vacancy/123', HH_VACANCY);

    await expect(extract()).resolves.toMatchObject({
      kind: 'vacancy',
      vacancy: { url: 'https://hh.ru/vacancy/123', title: 'Frontend-разработчик (React)' },
    });
  });

  it('reads a company site by its JobPosting', async () => {
    openPage('https://careers.acme.com/jobs/designer?utm_source=x', SITE_VACANCY);

    await expect(extract()).resolves.toStrictEqual({
      kind: 'vacancy',
      vacancy: {
        source: 'site',
        url: 'https://careers.acme.com/jobs/designer',
        title: 'Product Designer',
        company: 'Acme Careers',
        city: 'Remote',
        format: undefined,
        salaryFrom: undefined,
        salaryTo: undefined,
        postedAt: undefined,
        text: 'Design the tools our support team works in every day, from inbox to reports.\n• Figma',
      },
    });
  });

  it('says there is no job on a list', async () => {
    openPage('https://hh.ru/search/vacancy?text=react', '<a href="/vacancy/1">Frontend</a>');

    await expect(extract()).resolves.toStrictEqual({
      kind: 'none',
      board: 'hh',
      url: 'https://hh.ru/search/vacancy?text=react',
      siteName: undefined,
    });
  });

  it('gives the selected text when it can be a job', async () => {
    openPage(
      'https://blog.example.com/post',
      `<meta property="og:site_name" content="Example Blog"><p id="s">  # ${LONG_TEXT}\n  Пишите в личку.  </p>`,
    );
    document.getSelection()?.selectAllChildren(document.querySelector('#s')!);

    await expect(extract()).resolves.toStrictEqual({
      kind: 'none',
      board: undefined,
      url: 'https://blog.example.com/post',
      siteName: 'Example Blog',
      selection: `# ${LONG_TEXT}\nПишите в личку.`,
      selectionTitle: LONG_TEXT,
    });
  });

  it('takes a short selection for no job', async () => {
    openPage('https://blog.example.com/post', '<p id="s">React, TypeScript</p>');
    document.getSelection()?.selectAllChildren(document.querySelector('#s')!);

    await expect(extract()).resolves.not.toHaveProperty('selection');
  });

  it('takes the whole post for a selection in it', async () => {
    openPage('https://t.me/s/frontend_jobs', telegramPost('frontend_jobs/41', TELEGRAM_JOB));
    document.getSelection()?.selectAllChildren(document.querySelector('b')!);

    await expect(extract()).resolves.toMatchObject({
      kind: 'none',
      board: 'telegram',
      selectionTitle: 'вакансия Frontend-разработчик',
      selectionUrl: 'https://t.me/frontend_jobs/41',
    });
  });

  it('says there is no job when the reader fails', async () => {
    openPage('https://t.me/frontend_jobs/42', '');
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(extract()).resolves.toMatchObject({ kind: 'none', board: 'telegram' });
  });

  it('cuts a long title and company short', async () => {
    const html = HH_PAGE_ONLY.replace('Тестировщик', 'Т'.repeat(200)).replace(
      'Лента',
      'Л'.repeat(200),
    );
    openPage('https://hh.ru/vacancy/9', html);

    await expect(extract()).resolves.toMatchObject({
      kind: 'vacancy',
      vacancy: { title: 'Т'.repeat(140), company: 'Л'.repeat(120) },
    });
  });
});
