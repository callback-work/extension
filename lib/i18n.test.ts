import { describe, expect, it, vi } from 'vitest';
import { fill } from './i18n';

/** The strings of one language: i18n picks it by the browser's language when loaded. */
async function stringsIn(language: string) {
  vi.spyOn(navigator, 'language', 'get').mockReturnValue(language);
  vi.resetModules();
  return import('./i18n');
}

/** Every key with its value, nested ones as «a.b». */
function flat(o: object, prefix = ''): Record<string, string> {
  return Object.fromEntries(
    Object.entries(o).flatMap(([k, v]: [string, unknown]) =>
      typeof v === 'object' && v !== null
        ? Object.entries(flat(v, `${prefix}${k}.`))
        : [[`${prefix}${k}`, String(v)]],
    ),
  );
}

const placeholders = (s: string) =>
  [...s.matchAll(/\{\{(\w+)\}\}/g)].map((x) => x[1] ?? '').toSorted((a, b) => a.localeCompare(b));

describe('languages', () => {
  it('picks Russian for a Russian browser and English otherwise', async () => {
    const ru = await stringsIn('ru-RU');
    const en = await stringsIn('de-DE');

    expect([ru.lang, ru.m.send]).toStrictEqual(['ru', 'Отправить в Callback']);
    expect([en.lang, en.m.send]).toStrictEqual(['en', 'Send to Callback']);
  });

  it('has the same keys and placeholders in both', async () => {
    const ruStrings = await stringsIn('ru');
    const enStrings = await stringsIn('en');
    const ru = flat(ruStrings.m);
    const en = flat(enStrings.m);

    expect(Object.keys(en)).toStrictEqual(Object.keys(ru));
    expect(
      Object.fromEntries(Object.entries(en).map(([k, v]) => [k, placeholders(v)])),
    ).toStrictEqual(Object.fromEntries(Object.entries(ru).map(([k, v]) => [k, placeholders(v)])));
  });

  it('leaves no string empty', async () => {
    const ru = await stringsIn('ru');
    const en = await stringsIn('en');
    const all = [...Object.values(flat(ru.m)), ...Object.values(flat(en.m))];

    expect(all.filter((s) => s.trim() === '')).toStrictEqual([]);
  });

  it('joins a list in the language of the browser', async () => {
    const ru = await stringsIn('ru');
    const en = await stringsIn('en');

    expect(ru.list(['React', 'Vue', 'Svelte'])).toBe('React, Vue и Svelte');
    expect(en.list(['React', 'Vue', 'Svelte'])).toBe('React, Vue, and Svelte');
  });
});

describe('fill()', () => {
  it('puts the values in place', () => {
    expect(fill('{{a}} из {{b}}', { a: 86, b: '100' })).toBe('86 из 100');
  });

  it('leaves a missing value empty', () => {
    expect(fill('Резюме «{{title}}»', {})).toBe('Резюме «»');
  });
});
