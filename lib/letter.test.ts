import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { spyAsync } from './__fixtures__/dom';
import { putLetter, responseJobUrl } from './letter';
import type { Put } from './letter';

const LETTER = 'Здравствуйте! Меня заинтересовала ваша вакансия.';

/** Chrome runs the injected function in the tab: here the tab is this document. */
function runInPage() {
  return spyAsync(fakeBrowser.scripting, 'executeScript').mockImplementation(async (inj) => {
    const { func, args } = inj as {
      func: (text: string, replace: boolean) => Put;
      args: [string, boolean];
    };
    return [{ result: func(...args) }];
  });
}

describe('responseJobUrl()', () => {
  it.each([
    ['https://hh.ru/applicant/vacancy_response?vacancyId=123', 'https://hh.ru/vacancy/123'],
    ['https://spb.hh.ru/applicant/vacancy_response?vacancyId=7&x=1', 'https://hh.ru/vacancy/7'],
    ['https://rabota.by/applicant/vacancy_response?vacancyId=5', 'https://hh.ru/vacancy/5'],
    ['https://hh.ru/applicant/vacancy_response', null],
    ['https://hh.ru/vacancy/123', null],
    ['https://example.com/vacancy_response?vacancyId=1', null],
  ])('%s → %s', (url, job) => {
    expect(responseJobUrl(url)).toBe(job);
  });
});

describe('letter into the form', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    // jsdom lays nothing out: a field is shown unless it is hidden.
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(function rects(
      this: HTMLElement,
    ) {
      return (this.hidden ? [] : [new DOMRect()]) as unknown as DOMRectList;
    });
  });

  it('fills the field that says it is for a letter, the React way', async () => {
    document.body.innerHTML =
      '<textarea name="q"></textarea><textarea data-qa="vacancy-response-popup-form-letter-input"></textarea>';
    const field = document.querySelectorAll('textarea')[1]!;
    const input = vi.fn<(e: Event) => void>();
    field.addEventListener('input', input);
    const exec = runInPage();

    await expect(putLetter(7, LETTER, false)).resolves.toBe('filled');
    expect(exec).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ target: { tabId: 7 }, args: [LETTER, false] }),
    );
    expect(field.value).toBe(LETTER);
    expect(input).toHaveBeenCalledOnce();
  });

  it('finds the field by its label', async () => {
    document.body.innerHTML =
      '<label for="t">Сопроводительное письмо</label><textarea id="t"></textarea>';
    runInPage();

    await expect(putLetter(1, LETTER, false)).resolves.toBe('filled');
    expect(document.querySelector('textarea')?.value).toBe(LETTER);
  });

  it('takes the field the user is in', async () => {
    document.body.innerHTML = '<textarea id="mine"></textarea>';
    document.querySelector<HTMLTextAreaElement>('#mine')?.focus();
    runInPage();

    await expect(putLetter(1, LETTER, false)).resolves.toBe('filled');
  });

  it('never guesses: a search box is no place for a letter', async () => {
    document.body.innerHTML = '<textarea name="search"></textarea>';
    runInPage();

    await expect(putLetter(1, LETTER, false)).resolves.toBe('none');
  });

  it.each([
    ['hidden', '<textarea name="letter" hidden></textarea>'],
    ['disabled', '<textarea name="letter" disabled></textarea>'],
    ['read-only', '<textarea name="letter" readonly></textarea>'],
  ])('skips a %s field', async (_, html) => {
    document.body.innerHTML = html;
    runInPage();

    await expect(putLetter(1, LETTER, false)).resolves.toBe('none');
  });

  it('keeps the user’s own text unless asked to replace it', async () => {
    document.body.innerHTML = '<textarea name="cover_letter">Мой текст</textarea>';
    const field = document.querySelector('textarea')!;
    runInPage();

    await expect(putLetter(1, LETTER, false)).resolves.toBe('notEmpty');
    expect(field.value).toBe('Мой текст');
    await expect(putLetter(1, LETTER, true)).resolves.toBe('filled');
    expect(field.value).toBe(LETTER);
  });

  it('puts the same letter again without asking', async () => {
    document.body.innerHTML = `<textarea name="letter">${LETTER}</textarea>`;
    runInPage();

    await expect(putLetter(1, LETTER, false)).resolves.toBe('filled');
  });

  it('types into a rich editor', async () => {
    document.body.innerHTML = '<div contenteditable="true" aria-label="Cover letter"></div>';
    const exec = vi.fn<(command: string, ui: boolean, value: string) => boolean>(() => true);
    Object.defineProperty(document, 'execCommand', { configurable: true, value: exec });
    runInPage();

    await expect(putLetter(1, LETTER, false)).resolves.toBe('filled');
    expect(exec).toHaveBeenCalledExactlyOnceWith('insertText', false, LETTER);
  });

  it('says none when the script gave nothing back', async () => {
    spyAsync(fakeBrowser.scripting, 'executeScript').mockResolvedValue([]);

    await expect(putLetter(1, LETTER, false)).resolves.toBe('none');
  });
});
