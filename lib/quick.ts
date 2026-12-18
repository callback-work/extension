/**
 * The quick look of callback-web (vacancies/model/analyze.ts: quickAnalyze, scoreOf), here so the popup can show
 * a score before the job is sent, with Callback closed. Keep the two the same: Callback shows this score until
 * its model reads the job.
 */
const REQ_HEAD =
  /^(требовани|что мы ж[её]д|мы ж[её]д|ожида|наши ожидания|ты нам подх|ты нам подойд|вы нам подх|вы нам подойд|что (?:для нас )?важно|нам важно|что нужно|кого мы ищем|мы ищем|необходим|квалификаци|наш стек|стек|requirements|what we expect|what you|you have|you will need|must have|qualifications)/i;
/** «Ключевые навыки: React, TypeScript», «Навыки: Vue.js, Nuxt.js. Квалификация: Lead»: a list in one line, as hh and Habr write skills. */
const LIST_LINE =
  /^(?:ключевые навыки|навыки|стек|технологии|key skills|skills|tech stack)\s*:\s*(.+)$/i;
const listItems = (s: string) =>
  (s.split(/\.\s/)[0] ?? '')
    .split(/[,;]|\s·\s/)
    .map((x) => x.trim())
    .filter((x) => x.length > 1 && x.length <= 40)
    .slice(0, 12);
const NICE_HEAD = /^(будет плюсом|желательно|преимуществ|nice to have|bonus|plus)/i;
const HEAD = /^[^\s•\-–*·].{0,60}:?\s*$/;

type Have = 'yes' | 'partly' | 'no';
interface Requirement {
  text: string;
  must: boolean;
  have: Have;
}
export interface Quick {
  score: number;
  matched: string[];
  missing: string[];
}

const GOT: Record<Have, number> = { yes: 1, partly: 0.5, no: 0 };

function haveOf(covered: boolean, hits: number): Have {
  if (covered) {
    return 'yes';
  }
  return hits > 0 ? 'partly' : 'no';
}

/** The lines under «Требования» and «Будет плюсом»: what the score is counted from. Short, so it can be kept. */
export interface Req {
  text: string;
  must: boolean;
}

export function requirementsIn(text: string): Req[] {
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const out: Req[] = [];
  let mode: 'must' | 'nice' | null = null;
  for (const line of lines) {
    const bare = line
      .replace(/^[•\-–*·\d.)\s]+/, '')
      .replace(/[;.]$/, '')
      .trim();
    const inline = LIST_LINE.exec(bare);
    if (inline) {
      out.push(...listItems(inline[1] ?? '').map((text) => ({ text, must: false })));
      continue;
    }
    if (REQ_HEAD.test(bare)) {
      mode = 'must';
      continue;
    }
    if (NICE_HEAD.test(bare)) {
      mode = 'nice';
      continue;
    }
    if (HEAD.test(line) && !/^[•\-–*·]/.test(line) && line.endsWith(':')) {
      mode = null;
      continue;
    }
    if (mode && bare.length > 1 && bare.length < 140) {
      out.push({ text: bare, must: mode === 'must' });
    }
  }
  const seen = new Set<string>();
  return out
    .filter((q) => !seen.has(q.text.toLowerCase()) && seen.add(q.text.toLowerCase()))
    .slice(0, 20);
}

/** Null when the text has no requirements under a heading: no opinion, Callback's model will read it. */
export const quickLook = (text: string, resume: string): Quick | null =>
  scoreReqs(requirementsIn(text), resume);

export function scoreReqs(out: Req[], resume: string): Quick | null {
  if (out.length === 0) {
    return null;
  }
  // The labels («Опыт:», «Образование:») are not the candidate's words: «высшее образование» isn't half met by the label.
  const r = resume.replaceAll(/^[^:\n]{1,30}:\s/gm, '').toLowerCase();
  const words = (s: string) =>
    (s.match(/[a-zа-яё0-9+#/]{3,}/gi) ?? []).map((w) => w.toLowerCase().slice(0, 6));
  const reqs: Requirement[] = out.map((q) => {
    const tools = q.text.match(/\b[A-Za-z][A-Za-z0-9+#./-]{1,}\b/g) ?? [];
    const toolHit = tools.some((t) => r.includes(t.toLowerCase()));
    const ws = words(q.text);
    const hit = ws.filter((w) => r.includes(w)).length;
    const covered = toolHit || (ws.length > 0 && hit / ws.length >= 0.6);
    return { ...q, have: haveOf(covered, hit) };
  });
  const weight = (q: Requirement) => (q.must ? 2 : 1);
  const got = reqs.reduce((s, q) => s + weight(q) * GOT[q.have], 0);
  return {
    score: Math.round((got / reqs.reduce((s, q) => s + weight(q), 0)) * 100),
    matched: reqs.filter((q) => q.have === 'yes').map((q) => q.text),
    missing: reqs.filter((q) => q.have !== 'yes').map((q) => q.text),
  };
}
