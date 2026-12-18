import { describe, expect, it } from 'vitest';
import { CALLBACK_MATCHES, canMove, isCallback, sameUrl } from './bridge';
import type { AppStatus } from './bridge';

describe('Callback pages', () => {
  it.each([
    ['https://callback.app/#/today', true],
    ['http://localhost:5173/', true],
    ['http://127.0.0.1:4173/', true],
    ['http://localhost:3000/', false],
    ['http://localhost/', false],
    ['https://callback.app.evil.com/', false],
    ['https://hh.ru/', false],
  ])('%s is Callback: %s', (url, yes) => {
    expect(isCallback(new URL(url))).toBe(yes);
  });

  it('matches every host isCallback takes', () => {
    const hosts = CALLBACK_MATCHES.map((p) => new URL(p.replace('/*', '/')).hostname);

    expect(hosts).toStrictEqual(['localhost', '127.0.0.1', 'callback.app']);
  });
});

describe('sameUrl()', () => {
  it.each([
    ['https://www.hh.ru/vacancy/1/', 'http://hh.ru/vacancy/1'],
    ['HTTPS://Career.Habr.com/vacancies/2', 'https://career.habr.com/vacancies/2//'],
  ])('%s is %s', (a, b) => {
    expect(sameUrl(a)).toBe(sameUrl(b));
  });

  it('keeps different jobs apart', () => {
    expect(sameUrl('https://hh.ru/vacancy/1')).not.toBe(sameUrl('https://hh.ru/vacancy/12'));
  });
});

describe('tracker moves', () => {
  it.each<[AppStatus, AppStatus, boolean]>([
    ['saved', 'sent', true],
    ['sent', 'invited', true],
    ['viewed', 'sent', false],
    ['invited', 'invited', false],
    ['interview', 'rejected', true],
    ['sent', 'closed', true],
    ['offer', 'rejected', false],
    ['rejected', 'invited', false],
    ['closed', 'sent', false],
  ])('%s → %s: %s', (from, to, can) => {
    expect(canMove(from, to)).toBe(can);
  });
});
