import { describe, expect, it } from 'vitest';
import { openPage } from './__fixtures__/dom';
import { isResponsesPage, responsesOn, statusOf } from './responses';

/** hh's negotiations: a card a response, the job, the employer and the status. */
const HH_NEGOTIATIONS = `
<div class="list">
  <div class="item">
    <div><a href="/vacancy/111?from=negotiations">Интервьюер</a></div>
    <div><a href="/employer/5">Яндекс</a></div>
    <div>Отказ</div>
  </div>
  <div class="item">
    <a href="https://hh.ru/vacancy/222">Frontend-разработчик</a>
    <a href="/employer/6">Ozon</a>
    <span>Приглашение на собеседование</span>
  </div>
  <div class="item"><a href="/vacancy/333">Тестировщик</a><span>Просмотрен</span></div>
  <div class="item"><a href="/vacancy/444">Аналитик</a><span>Не просмотрен</span></div>
  <div class="item"><a href="/vacancy/555">Дизайнер</a><span>В архиве</span></div>
</div>`;

describe('responses pages', () => {
  it.each([
    ['https://hh.ru/applicant/negotiations', true],
    ['https://career.habr.com/responses', true],
    ['https://www.superjob.ru/user/otkliki/', true],
    ['https://www.linkedin.com/my-items/saved-jobs/?cardType=APPLIED', true],
    ['https://www.linkedin.com/jobs-tracker/', true],
    ['https://hh.ru/vacancy/1', false],
    ['https://hh.ru/search/vacancy?text=react', false],
  ])('%s: %s', (url, yes) => {
    expect(isResponsesPage(new URL(url))).toBe(yes);
  });
});

describe('statusOf()', () => {
  it.each([
    ['Отказ', 'rejected'],
    ['Не готовы пригласить вас на интервью', 'rejected'],
    ['No longer being considered', 'rejected'],
    ['Приглашение', 'invited'],
    ['Interview scheduled', 'invited'],
    ['Не просмотрен', 'sent'],
    ['Просмотрен', 'viewed'],
    ['Applied 2d ago · Resume downloaded', 'viewed'],
    ['Отправлен 3 дня назад', 'sent'],
    ['Application submitted', 'sent'],
    ['В архиве', null],
  ])('«%s» is %s', (text, status) => {
    expect(statusOf(text)).toBe(status);
  });
});

describe('responsesOn()', () => {
  it('reads each response’s job, employer and status', () => {
    openPage('https://spb.hh.ru/applicant/negotiations', HH_NEGOTIATIONS);

    expect(responsesOn('hh', document)).toStrictEqual([
      {
        source: 'hh',
        url: 'https://hh.ru/vacancy/111',
        title: 'Интервьюер',
        company: 'Яндекс',
        status: 'rejected',
      },
      {
        source: 'hh',
        url: 'https://hh.ru/vacancy/222',
        title: 'Frontend-разработчик',
        company: 'Ozon',
        status: 'invited',
      },
      {
        source: 'hh',
        url: 'https://hh.ru/vacancy/333',
        title: 'Тестировщик',
        company: '',
        status: 'viewed',
      },
      {
        source: 'hh',
        url: 'https://hh.ru/vacancy/444',
        title: 'Аналитик',
        company: '',
        status: 'sent',
      },
    ]);
  });

  it('reads nothing on a board without job links', () => {
    openPage('https://t.me/s/jobs', HH_NEGOTIATIONS);

    expect(responsesOn('telegram', document)).toStrictEqual([]);
  });
});
