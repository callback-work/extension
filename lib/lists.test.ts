import { describe, expect, it, vi } from 'vitest';
import { HH_VACANCY, LINKEDIN_LD, TELEGRAM_JOB, telegramPost } from './__fixtures__/boards';
import { openPage } from './__fixtures__/dom';
import { cardsOn, fetchJob, openInPane } from './lists';

const HH_SEARCH = `
<div class="serp">
  <div class="card">
    <h2><span><a href="/vacancy/111?query=react">Frontend</a></span></h2>
    <div>Яндекс</div>
    <a href="/applicant/vacancy_response?vacancyId=111">Откликнуться</a>
  </div>
  <div class="card"><h2><a href="https://spb.hh.ru/vacancy/222">Backend</a></h2></div>
  <div class="card"><h2><a href="/vacancy/111">Frontend again</a></h2></div>
</div>`;

/** fetch's answer: where it ended up and the page there. */
const answer = (url: string, html: string, ok = true) =>
  ({ ok, url, text: async () => html }) as unknown as Response;

describe('cardsOn()', () => {
  it('finds hh cards, one a job, the mark under the title', () => {
    openPage('https://spb.hh.ru/search/vacancy?text=react', HH_SEARCH);
    const cards = cardsOn('hh', document);
    const [first, second] = document.querySelectorAll('.card');

    expect(cards.map((c) => c.url)).toStrictEqual([
      'https://hh.ru/vacancy/111',
      'https://hh.ru/vacancy/222',
    ]);
    expect(cards.map((c) => c.el)).toStrictEqual([first, second]);
    expect(cards[0]?.after?.tagName).toBe('H2');
    expect(cards[0]?.read).toStrictEqual({ kind: 'fetch' });
  });

  it.each([
    [
      'habr',
      'https://career.habr.com/vacancies?q=go',
      '<div><a href="/vacancies/1000?x=1">Go</a></div><div><a href="/vacancies/1001">Rust</a><a href="/vacancies/1001/responses">Отклики</a></div>',
      ['https://career.habr.com/vacancies/1000', 'https://career.habr.com/vacancies/1001'],
    ],
    [
      'superjob',
      'https://www.superjob.ru/vacancy/search/',
      '<div><a href="/vakansii/frontend-razrabotchik-123.html">Frontend</a></div><div><a href="/vakansii/qa-124.html?from=list">QA</a></div>',
      [
        'https://www.superjob.ru/vakansii/frontend-razrabotchik-123.html',
        'https://www.superjob.ru/vakansii/qa-124.html',
      ],
    ],
    [
      'indeed',
      'https://www.indeed.com/jobs?q=react',
      '<li><a href="/rc/clk?jk=abc123&from=serp">React</a></li><li><a href="/viewjob?vjk=def456">Vue</a></li>',
      ['https://www.indeed.com/viewjob?jk=abc123', 'https://www.indeed.com/viewjob?jk=def456'],
    ],
    [
      'linkedin',
      'https://www.linkedin.com/jobs/search/',
      '<li><a href="/jobs/view/frontend-engineer-at-acme-4005?trk=x">Frontend</a></li><li><a href="/jobs/view/4006/">QA</a></li>',
      ['https://www.linkedin.com/jobs/view/4005/', 'https://www.linkedin.com/jobs/view/4006/'],
    ],
  ] as const)('reads the job links of a %s list', (board, url, html, urls) => {
    openPage(url, html);

    expect(cardsOn(board, document).map((c) => c.url)).toStrictEqual(urls);
  });

  it('takes LinkedIn’s new cards by their key, not the open job’s link', () => {
    openPage(
      'https://www.linkedin.com/jobs/search/?currentJobId=4003',
      `<div componentkey="job-card-component-ref-4001"><p>Frontend</p></div>
       <div componentkey="job-card-component-ref-4002"><p>QA</p></div>
       <h1><a href="/jobs/view/4003/">Open job</a></h1>`,
    );
    const cards = cardsOn('linkedin', document);

    expect(cards.map((c) => [c.url, c.read.kind])).toStrictEqual([
      ['https://www.linkedin.com/jobs/view/4001/', 'pane'],
      ['https://www.linkedin.com/jobs/view/4002/', 'pane'],
    ]);
  });

  it('reads Telegram posts whole, the mark under the text', () => {
    openPage(
      'https://t.me/s/jobs',
      telegramPost('jobs/41', TELEGRAM_JOB) + telegramPost('jobs/42', 'Всем привет!'),
    );
    const [job, chat] = cardsOn('telegram', document);

    expect(job?.url).toBe('https://t.me/jobs/41');
    expect(job?.after?.className).toBe('tgme_widget_message_text');
    expect(job?.read).toMatchObject({
      kind: 'inline',
      job: { source: 'telegram', title: 'вакансия Frontend-разработчик' },
    });
    expect(chat?.read).toMatchObject({ kind: 'inline', job: { title: 'Всем привет!' } });
  });
});

describe('job pages loaded from a list', () => {
  it('are loaded from the same site with the user’s session', async () => {
    openPage('https://spb.hh.ru/search/vacancy', HH_SEARCH);
    const fetch = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(answer('https://spb.hh.ru/vacancy/123', HH_VACANCY));

    await expect(fetchJob('hh', 'https://hh.ru/vacancy/123')).resolves.toMatchObject({
      url: 'https://hh.ru/vacancy/123',
      title: 'Frontend-разработчик (React)',
    });
    expect(fetch).toHaveBeenCalledExactlyOnceWith('https://spb.hh.ru/vacancy/123', {
      credentials: 'include',
      redirect: 'follow',
    });
  });

  it.each([
    ['a sign-in page', answer('https://spb.hh.ru/account/login?backurl=/vacancy/123', '')],
    ['a refusal', answer('https://spb.hh.ru/vacancy/123', '', false)],
  ])('stop at %s', async (_, res) => {
    openPage('https://spb.hh.ru/search/vacancy', '');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(res);

    await expect(fetchJob('hh', 'https://hh.ru/vacancy/123')).resolves.toBe('blocked');
  });

  it('give nothing when the page has no job', async () => {
    openPage('https://spb.hh.ru/search/vacancy', '');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      answer('https://spb.hh.ru/vacancy/123/', '<h1>Вакансия в архиве</h1>'),
    );

    await expect(fetchJob('hh', 'https://hh.ru/vacancy/123')).resolves.toBeNull();
  });
});

describe('openInPane()', () => {
  it('reads the job open beside the list', async () => {
    openPage('https://www.linkedin.com/jobs/search/?currentJobId=4000', LINKEDIN_LD);

    await expect(openInPane('linkedin')).resolves.toMatchObject({
      url: 'https://www.linkedin.com/jobs/view/4000/',
      title: 'Frontend Engineer',
    });
  });
});
