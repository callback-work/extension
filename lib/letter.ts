import { browser } from '#imports';

/** What became of the letter: in the field, the field holds the user's own text, or no field for it. */
export type Put = 'filled' | 'notEmpty' | 'none';

/**
 * hh opens the response form on a page of its own, /applicant/vacancy_response?vacancyId=…: the job it's for is
 * in the address. Elsewhere the form opens over the job's own page.
 */
export function responseJobUrl(url: string): string | null {
  const u = new URL(url);
  const id = u.searchParams.get('vacancyId');
  return /(^|\.)hh\.(ru|kz|uz)$|(^|\.)rabota\.by$/.test(u.hostname) &&
    u.pathname.includes('vacancy_response') &&
    id
    ? `https://hh.ru/vacancy/${id}`
    : null;
}

/** Into the tab's response form. Never sent: the user reads it and sends the response themselves. */
export async function putLetter(tabId: number, text: string, replace: boolean): Promise<Put> {
  const [res] = await browser.scripting.executeScript({
    target: { tabId },
    func: fillField,
    args: [text, replace],
  });
  return res?.result ?? 'none';
}

/**
 * Runs in the page, on its own: nothing from around it reaches there. The field is the one the user is in, else
 * the one that says it's for a letter. Never a guess: a chat or a search box is no place for a letter.
 */
function fillField(text: string, replace: boolean): Put {
  const WORDS = /letter|cover|motivat|сопровод|письм/i;
  const shown = (e: HTMLElement) =>
    e.getClientRects().length > 0 &&
    !(e instanceof HTMLTextAreaElement && (e.disabled || e.readOnly));
  const fields = [
    ...document.querySelectorAll<HTMLElement>(
      'textarea, [contenteditable="true"], [contenteditable=""]',
    ),
  ].filter(shown);
  const hint = (e: HTMLElement) =>
    [
      e.getAttribute('name'),
      e.id,
      e.getAttribute('placeholder'),
      e.getAttribute('aria-label'),
      e.dataset.qa,
      e.closest('label')?.textContent,
      ...(e instanceof HTMLTextAreaElement ? [...(e.labels ?? [])].map((l) => l.textContent) : []),
    ].join(' ');
  const active = fields.find(
    (f) => f === document.activeElement || f.contains(document.activeElement),
  );
  const field = active ?? fields.find((f) => WORDS.test(hint(f)));
  if (!field) {
    return 'none';
  }
  const now = field instanceof HTMLTextAreaElement ? field.value : (field.textContent ?? '');
  if (now.trim() && now.trim() !== text.trim() && !replace) {
    return 'notEmpty';
  }
  field.focus();
  if (field instanceof HTMLTextAreaElement) {
    // The boards' forms are React: a value set the plain way is lost on their next render.
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(field, text);
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
  } else {
    // A rich editor takes typed text only: the letter goes in as if typed.
    document.getSelection()?.selectAllChildren(field);
    // oxlint-disable-next-line no-deprecated -- the only way into an editor that keeps its own model
    document.execCommand('insertText', false, text);
  }
  return 'filled';
}
