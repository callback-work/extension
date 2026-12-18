import { fill, list, m } from './i18n';
import type { Quick } from './quick';

/** What became of a job sent from the list: waiting for Callback, refused by it, or not read at all. */
export type Sent = 'queued' | 'failed' | 'demo' | 'invalid';
const SENT_TEXT: Record<Sent, string> = {
  queued: m.markSavedNow,
  failed: m.markSaveFailed,
  demo: m.demo,
  invalid: m.invalid,
};

/** What a card's mark says. Nothing is shown for a job not read yet on LinkedIn and Indeed: it waits to be opened. */
export type MarkState =
  | { kind: 'wait' }
  | { kind: 'score'; quick: Quick; onSave: () => Promise<void>; sent?: Sent }
  | { kind: 'noReqs'; onSave: () => Promise<void>; sent?: Sent }
  | { kind: 'saved'; score: number; quick?: boolean; href: string }
  | { kind: 'paused'; site: string };

/* The look of the mark in Callback's extension mock-up (.cb-ext-mark): a pill with the logo and «86 из 100».
   In its own shadow root: the board's styles don't reach it, and it doesn't touch the board's. */
const CSS = `
:host { all: initial; display: block; margin-top: 8px;
  font: 500 13px/18px Montserrat, -apple-system, 'Segoe UI', Roboto, sans-serif; color: #171e24; }
.pill { display: inline-flex; align-items: center; gap: 8px; padding: 4px 10px 4px 4px; border: 0; border-radius: 999px;
  background: #f3f5f8; color: inherit; font: inherit; cursor: pointer; }
.pill:hover { background: #e7eef5; }
.pill:focus-visible { outline: 3px solid #0071df; outline-offset: 0; }
.pill[disabled] { cursor: default; background: #f3f5f8; }
.logo { display: inline-grid; place-items: center; width: 18px; height: 18px; border-radius: 5px; background: #171e24; color: #fff; }
.muted { color: #495767; font-weight: 400; }
.live { animation: pulse 1.4s ease-in-out infinite; }
@keyframes pulse { 50% { opacity: .45; } }
@media (prefers-reduced-motion: reduce) { .live { animation: none; } }
.small { font-size: 12px; line-height: 16px; }
.btn { align-self: flex-start; padding: 8px 14px; border: 0; border-radius: 999px; background: #171e24; color: #fff; font: inherit; cursor: pointer; text-decoration: none; }
.btn:hover { background: #2c3640; }
.btn:focus-visible { outline: 3px solid #0071df; }
`;

/* The details open in one layer over the page, not in the card: nothing in a card covers or clips them. */
const LAYER_CSS = `
:host { all: initial; position: fixed; inset: 0 auto auto 0; z-index: 2147483000;
  font: 500 13px/18px Montserrat, -apple-system, 'Segoe UI', Roboto, sans-serif; color: #171e24; }
.pop { position: fixed; width: 300px; max-width: calc(100vw - 16px); box-sizing: border-box; padding: 14px; border-radius: 16px;
  background: #fff; box-shadow: 0 12px 40px rgba(23, 24, 26, .14), 0 0 0 1px #e5e8ec; display: flex; flex-direction: column; gap: 10px; }
.pop[hidden] { display: none; }
.pop p { margin: 0; }
.pop ul { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 4px; }
.muted { color: #495767; font-weight: 400; }
.small { font-size: 12px; line-height: 16px; }
.btn { align-self: flex-start; padding: 8px 14px; border: 0; border-radius: 999px; background: #171e24; color: #fff; font: inherit; cursor: pointer; text-decoration: none; }
.btn:hover { background: #2c3640; }
.btn:focus-visible { outline: 3px solid #0071df; }
`;

const LOGO =
  '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg>';

const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...kids: Array<Node | string>
) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};

export interface Mark {
  set: (s: MarkState) => void;
  remove: () => void;
}

/** The page's clicks don't reach the board through a mark or its details: cards are often links. */
function keepClicks(host: HTMLElement) {
  for (const type of ['click', 'mousedown', 'pointerdown', 'keydown'] as const) {
    host.addEventListener(type, (e) => {
      e.stopPropagation();
      if (type === 'click' && !(e.composedPath()[0] instanceof HTMLAnchorElement)) {
        e.preventDefault();
      }
    });
  }
}

interface Layer {
  pop: HTMLDivElement;
  owner: HTMLButtonElement | null;
}
let layer: Layer | null = null;

function layerOf(): Layer {
  if (layer) {
    return layer;
  }
  const host = document.createElement('callback-layer');
  const root = host.attachShadow({ mode: 'closed' });
  const pop = el('div', { className: 'pop', hidden: true });
  pop.setAttribute('role', 'dialog');
  root.append(el('style', { textContent: LAYER_CSS }), pop);
  keepClicks(host);
  document.documentElement.append(host);
  const made: Layer = { pop, owner: null };
  const close = () => {
    made.owner?.setAttribute('aria-expanded', 'false');
    made.owner = null;
    pop.hidden = true;
  };
  document.addEventListener('click', close);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      close();
    }
  });
  addEventListener('scroll', close, { capture: true, passive: true });
  addEventListener('resize', close);
  layer = made;
  return made;
}

/** Under the pill, kept inside the window: moved left at the right edge, above the pill at the bottom. */
function place(pop: HTMLElement, pill: HTMLElement) {
  const r = pill.getBoundingClientRect();
  const w = pop.offsetWidth;
  const h = pop.offsetHeight;
  const left = Math.min(Math.max(8, r.left), innerWidth - w - 8);
  const below = r.bottom + 6;
  pop.style.left = `${left}px`;
  pop.style.top = `${below + h > innerHeight - 8 ? Math.max(8, r.top - 6 - h) : below}px`;
}

/** A mark under the card's title, or at the card's end. */
export function mountMark(card: Element, after?: Element): Mark {
  const host = document.createElement('callback-mark');
  const root = host.attachShadow({ mode: 'closed' });
  root.append(el('style', { textContent: CSS }));
  const pill = el('button', { type: 'button', className: 'pill' });
  pill.setAttribute('aria-expanded', 'false');
  root.append(pill);
  if (after) {
    after.after(host);
  } else {
    card.append(host);
  }
  keepClicks(host);
  let state: MarkState = { kind: 'wait' };
  const fillPop = () => {
    const l = layerOf();
    l.pop.replaceChildren(...details(state));
    place(l.pop, pill);
  };
  pill.addEventListener('click', () => {
    const l = layerOf();
    const opening = l.owner !== pill;
    l.owner?.setAttribute('aria-expanded', 'false');
    l.owner = opening ? pill : null;
    l.pop.hidden = !opening;
    pill.setAttribute('aria-expanded', String(opening));
    if (opening) {
      fillPop();
    }
  });

  function set(s: MarkState) {
    state = s;
    const logo = el('span', { className: 'logo' });
    logo.innerHTML = LOGO;
    pill.replaceChildren(logo, ...pillText(s));
    pill.disabled = s.kind === 'wait';
    pill.setAttribute('aria-label', `Callback: ${pill.textContent ?? ''}`);
    if (layer?.owner === pill) {
      fillPop();
    }
  }
  return {
    set,
    remove: () => {
      if (layer?.owner === pill) {
        layer.owner = null;
        layer.pop.hidden = true;
      }
      host.remove();
    },
  };
}

const muted = (text: string) => el('span', { className: 'muted', textContent: text });

function pillText(s: MarkState): Array<Node | string> {
  if (s.kind === 'wait') {
    return [el('span', { className: 'muted live', textContent: m.markWait })];
  }
  if (s.kind === 'score') {
    return [`≈${s.quick.score} `, muted(m.outOf)];
  }
  if (s.kind === 'noReqs') {
    return [muted(m.markNoReqs)];
  }
  if (s.kind === 'saved') {
    return [`${s.quick ? '≈' : ''}${s.score} `, muted(`${m.outOf} · ${m.markSaved}`)];
  }
  return [muted(m.markPaused)];
}

function details(s: MarkState): Array<Node | string> {
  if (s.kind === 'wait') {
    return [];
  }
  if (s.kind === 'paused') {
    return [el('p', { className: 'small', textContent: fill(m.markPausedText, { site: s.site }) })];
  }
  if (s.kind === 'saved') {
    return [
      el('p', {
        className: 'small muted',
        textContent: s.quick ? m.markSavedQuick : m.markSavedModel,
      }),
      el('a', {
        className: 'btn',
        href: s.href,
        target: '_blank',
        rel: 'noreferrer',
        textContent: m.markOpen,
      }),
    ];
  }
  const out: Array<Node | string> = [];
  if (s.kind === 'score') {
    const items = [
      s.quick.matched.length > 0 && fill(m.matched, { list: list(s.quick.matched.slice(0, 3)) }),
      s.quick.missing.length > 0 && fill(m.missing, { list: list(s.quick.missing.slice(0, 3)) }),
    ].filter((x): x is string => Boolean(x));
    out.push(
      el('ul', { className: 'small' }, ...items.map((x) => el('li', { textContent: x }))),
      el('p', { className: 'small muted', textContent: m.markQuick }),
    );
  } else {
    out.push(el('p', { className: 'small', textContent: m.noReqs }));
  }
  if (s.sent) {
    out.push(el('p', { className: 'small', textContent: SENT_TEXT[s.sent] }));
  } else {
    // What became of it comes back as a new state of the mark.
    const save = el('button', { type: 'button', className: 'btn', textContent: m.send });
    save.addEventListener('click', () => {
      save.disabled = true;
      void s.onSave();
    });
    out.push(save);
  }
  return out;
}
