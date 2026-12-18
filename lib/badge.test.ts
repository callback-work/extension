import { beforeEach, describe, expect, it, vi } from 'vitest';
import { shadowRoots } from './__fixtures__/dom';
import type * as Badge from './badge';
import type * as I18n from './i18n';
import type { Quick } from './quick';

const QUICK: Quick = { score: 86, matched: ['React', 'TypeScript'], missing: ['Next.js'] };

let badge: typeof Badge;
let i18n: typeof I18n;
let roots: () => ShadowRoot[];

/** A job card with its title, as the boards draw them: often a link as a whole. */
function card() {
  const el = document.createElement('a');
  el.href = '/vacancy/1';
  el.innerHTML = '<h3>Frontend</h3><p>Яндекс</p>';
  document.body.append(el);
  return el;
}

const pillOf = (host: Element) => {
  const root = roots().find((r) => r.host === host);
  return root?.querySelector('button.pill') as HTMLButtonElement;
};
/** The details layer, made on the first click on a mark. */
const pop = () =>
  roots()
    .map((r) => r.querySelector<HTMLElement>('.pop'))
    .find(Boolean)!;
const hostIn = (el: Element) => el.querySelector('callback-mark')!;

describe('job mark', () => {
  beforeEach(async () => {
    document.body.innerHTML = '';
    roots = shadowRoots();
    // A fresh module each test: the details layer is one a page.
    vi.resetModules();
    badge = await import('./badge');
    i18n = await import('./i18n');
  });

  it('goes right under the title, or at the card’s end', () => {
    const a = card();
    const b = card();
    badge.mountMark(a, a.querySelector('h3')!);
    badge.mountMark(b);

    expect(a.querySelector('h3')?.nextElementSibling?.tagName).toBe('CALLBACK-MARK');
    expect(b.lastElementChild?.tagName).toBe('CALLBACK-MARK');
  });

  it('waits, disabled, while the job is read', () => {
    const el = card();
    badge.mountMark(el).set({ kind: 'wait' });
    const pill = pillOf(hostIn(el));

    expect(pill.disabled).toBe(true);
    expect(pill.textContent).toBe(i18n.m.markWait);
    expect(pill.getAttribute('aria-label')).toBe(`Callback: ${i18n.m.markWait}`);
  });

  it.each([
    [{ kind: 'noReqs', onSave: async () => {} }, () => i18n.m.markNoReqs],
    [
      { kind: 'saved', score: 74, quick: true, href: 'x' },
      () => `≈74 ${i18n.m.outOf} · ${i18n.m.markSaved}`,
    ],
    [{ kind: 'saved', score: 74, href: 'x' }, () => `74 ${i18n.m.outOf} · ${i18n.m.markSaved}`],
    [{ kind: 'paused', site: 'hh.ru' }, () => i18n.m.markPaused],
  ] as const)('says %j', (state, text) => {
    const el = card();
    badge.mountMark(el).set(state);

    expect(pillOf(hostIn(el)).textContent).toBe(text());
  });

  it('opens the score’s details and sends the job from there', () => {
    const el = card();
    const onSave = vi.fn<() => Promise<void>>(async () => {});
    badge.mountMark(el).set({ kind: 'score', quick: QUICK, onSave });
    const pill = pillOf(hostIn(el));

    expect(pill.textContent).toBe(`≈86 ${i18n.m.outOf}`);

    pill.click();

    expect(pill.getAttribute('aria-expanded')).toBe('true');
    expect(pop().hidden).toBe(false);
    expect([...pop().querySelectorAll('li')].map((li) => li.textContent)).toStrictEqual([
      i18n.fill(i18n.m.matched, { list: 'React and TypeScript' }),
      i18n.fill(i18n.m.missing, { list: 'Next.js' }),
    ]);

    const send = pop().querySelector('button')!;
    send.click();

    expect(onSave).toHaveBeenCalledOnce();
    expect(send.disabled).toBe(true);
  });

  it.each([
    ['queued', () => i18n.m.markSavedNow],
    ['failed', () => i18n.m.markSaveFailed],
    ['demo', () => i18n.m.demo],
    ['invalid', () => i18n.m.invalid],
  ] as const)('tells what became of a job sent: %s', (sent, text) => {
    const el = card();
    badge.mountMark(el).set({ kind: 'noReqs', onSave: async () => {}, sent });
    pillOf(hostIn(el)).click();

    expect(pop().textContent).toContain(text());
    expect(pop().querySelector('button')).toBeNull();
  });

  it('links a saved job to Callback', () => {
    const el = card();
    badge
      .mountMark(el)
      .set({ kind: 'saved', score: 74, href: 'https://callback.app/#/vacancies/v1' });
    pillOf(hostIn(el)).click();
    const link = pop().querySelector('a')!;

    expect(pop().textContent).toContain(i18n.m.markSavedModel);
    expect([link.href, link.target, link.textContent]).toStrictEqual([
      'https://callback.app/#/vacancies/v1',
      '_blank',
      i18n.m.markOpen,
    ]);
  });

  it('says why the reading stopped', () => {
    const el = card();
    badge.mountMark(el).set({ kind: 'paused', site: 'hh.ru' });
    pillOf(hostIn(el)).click();

    expect(pop().textContent).toBe(i18n.fill(i18n.m.markPausedText, { site: 'hh.ru' }));
  });

  it('keeps its clicks from the card', () => {
    const el = card();
    const onCard = vi.fn<(e: Event) => void>();
    el.addEventListener('click', onCard);
    badge.mountMark(el).set({ kind: 'paused', site: 'hh.ru' });
    pillOf(hostIn(el)).click();

    expect(onCard).not.toHaveBeenCalled();
  });

  it('shows one mark’s details at a time and closes them on Escape or a click away', () => {
    const a = card();
    const b = card();
    badge.mountMark(a).set({ kind: 'paused', site: 'a' });
    badge.mountMark(b).set({ kind: 'paused', site: 'b' });
    const [pillA, pillB] = [pillOf(hostIn(a)), pillOf(hostIn(b))];
    pillA.click();
    pillB.click();

    expect([pillA, pillB].map((p) => p.getAttribute('aria-expanded'))).toStrictEqual([
      'false',
      'true',
    ]);
    expect(pop().textContent).toContain('b');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

    expect(pop().hidden).toBe(true);

    pillA.click();
    document.body.click();

    expect(pop().hidden).toBe(true);
    expect(pillA.getAttribute('aria-expanded')).toBe('false');
  });

  it('closes its details on a second click', () => {
    const el = card();
    badge.mountMark(el).set({ kind: 'paused', site: 'hh.ru' });
    const pill = pillOf(hostIn(el));
    pill.click();
    pill.click();

    expect(pop().hidden).toBe(true);
  });

  it('refreshes open details when its state changes', () => {
    const el = card();
    const mark = badge.mountMark(el);
    mark.set({ kind: 'noReqs', onSave: async () => {} });
    pillOf(hostIn(el)).click();
    mark.set({ kind: 'noReqs', onSave: async () => {}, sent: 'queued' });

    expect(pop().textContent).toContain(i18n.m.markSavedNow);
  });

  it('goes with its details', () => {
    const el = card();
    const mark = badge.mountMark(el);
    mark.set({ kind: 'paused', site: 'hh.ru' });
    pillOf(hostIn(el)).click();
    mark.remove();

    expect(el.querySelector('callback-mark')).toBeNull();
    expect(pop().hidden).toBe(true);
  });
});
