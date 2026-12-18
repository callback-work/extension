import { describe, expect, it } from 'vitest';
import { quickLook, requirementsIn, scoreReqs } from './quick';

const JOB = [
  'Делаем сервис доставки.',
  'Требования:',
  '• Опыт с React от 3 лет',
  '• TypeScript;',
  'Будет плюсом:',
  '• Next.js',
  'Условия:',
  '• ДМС',
].join('\n');

describe('requirementsIn()', () => {
  it('reads the lines under the headings, must and nice apart', () => {
    expect(requirementsIn(JOB)).toStrictEqual([
      { text: 'Опыт с React от 3 лет', must: true },
      { text: 'TypeScript', must: true },
      { text: 'Next.js', must: false },
    ]);
  });

  it('reads a list in one line as hh and Habr write skills', () => {
    expect(
      requirementsIn(
        'Ключевые навыки: React, TypeScript; Redux\nНавыки: Vue.js, Nuxt.js. Квалификация: Lead',
      ),
    ).toStrictEqual([
      { text: 'React', must: false },
      { text: 'TypeScript', must: false },
      { text: 'Redux', must: false },
      { text: 'Vue.js', must: false },
      { text: 'Nuxt.js', must: false },
    ]);
  });

  it('keeps each requirement once and twenty at most', () => {
    const lines = Array.from({ length: 30 }, (_, i) => `• Skill ${i}`);
    const reqs = requirementsIn(['Requirements:', '• React', '• react', ...lines].join('\n'));

    expect(reqs).toHaveLength(20);
    expect(reqs.filter((r) => r.text.toLowerCase() === 'react')).toHaveLength(1);
  });

  it('finds nothing without a heading', () => {
    expect(requirementsIn('Просто текст о компании.\n• React')).toStrictEqual([]);
  });
});

describe('scoring', () => {
  it('weighs must twice as much as nice', () => {
    expect(quickLook(JOB, 'Опыт: 4 года React, TypeScript, Redux')).toStrictEqual({
      score: 80,
      matched: ['Опыт с React от 3 лет', 'TypeScript'],
      missing: ['Next.js'],
    });
  });

  it('counts a requirement half met when some of its words are there', () => {
    expect(
      scoreReqs([{ text: 'Опыт работы с микросервисами', must: true }], 'работал с микросервисами'),
    ).toStrictEqual({ score: 50, matched: [], missing: ['Опыт работы с микросервисами'] });
  });

  it('takes a resume label for no words of the candidate', () => {
    expect(
      scoreReqs([{ text: 'Высшее образование', must: true }], 'Образование: среднее')?.score,
    ).toBe(0);
  });

  it('has no opinion without requirements', () => {
    expect(quickLook('О компании', 'React')).toBeNull();
    expect(scoreReqs([], 'React')).toBeNull();
  });
});
