import { browser } from '#imports';
import { useEffect, useId, useMemo, useState } from 'react';
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import {
  Alert,
  AlertContent,
  Button,
  ButtonBase,
  Icon,
  Spinner,
  Switch,
  SwitchIndicator,
  SwitchInput,
} from '@vega-ui/react';
import {
  ArrowRightIcon,
  CheckIcon,
  CircleQuestionMarkIcon,
  DownloadIcon,
  InfoIcon,
  RotateCwIcon,
  SmartphoneIcon,
  TriangleAlertIcon,
} from '@vega-ui/icons';
import type { LucideIcon } from '@vega-ui/icons';
import { canMove, isCallback, sameUrl } from '@/lib/bridge';
import type { SavedJob } from '@/lib/bridge';
import { fill, lang, list, m } from '@/lib/i18n';
import { putLetter, responseJobUrl } from '@/lib/letter';
import { mailPaused, mailWatch } from '@/lib/mail';
import type { CheckResult, MailMessage, MailWatch } from '@/lib/mail';
import type { Put } from '@/lib/letter';
import { marksOn, turnMarksOff, turnMarksOn } from '@/lib/marks';
import { quickLook } from '@/lib/quick';
import {
  delivered,
  enqueue,
  enqueueStatuses,
  known,
  outbox,
  sendResume,
  statusDone,
} from '@/lib/store';
import type { Known } from '@/lib/store';
import { isCallbackOpen, openCallback } from '@/lib/tabs';
import type { Board, Captured, Extracted, Response, Source } from '@/lib/types';

type Read = { kind: 'reading' } | { kind: 'unreachable' } | Extracted;
type None = Extract<Extracted, { kind: 'none' }>;
type Sent =
  | { kind: 'sending'; qid: string }
  | { kind: 'queued'; qid: string }
  | { kind: 'delivered'; id: string; existed: boolean }
  | { kind: 'refused'; reason: 'demo' | 'invalid' };

/** EXT-01…02: the job on the open page, its quick score against the main resume, and sending it to Callback. */
export function App() {
  const [read, setRead] = useState<Read>({ kind: 'reading' });
  const [picked, setPicked] = useState<Captured | null>(null);
  const app = useKnown();
  const [sent, setSent] = useOutcome();

  useEffect(() => {
    const load = async () => {
      setRead(await readPage());
    };
    void load();
  }, []);

  const onSend = async (v: Captured) => {
    const qid = await enqueue(v);
    const open = await isCallbackOpen();
    setSent({ kind: open ? 'sending' : 'queued', qid });
  };
  const vacancy = read.kind === 'vacancy' ? read.vacancy : picked;
  // hh's response form is a page of its own: the job is known by its address.
  const respondTo = read.kind === 'none' ? responseJobUrl(read.url) : null;
  const respondHave = respondTo
    ? app?.saved.find((s) => sameUrl(s.url) === sameUrl(respondTo))
    : undefined;

  if (read.kind === 'none' && isCallback(new URL(read.url))) {
    return <CallbackMenu app={app} />;
  }
  // A page with nothing to take: the place for what the extension does in the background.
  const idle = read.kind === 'none' && !vacancy && !respondHave && !read.responses;

  return (
    <div className="cb-ext-pop">
      <div className="cb-ext-pop-head">
        <span aria-hidden="true" className="cb-logo">
          <Icon width={12} height={12}>
            <RotateCwIcon />
          </Icon>
        </span>
        <span data-text-style="label-lg" style={{ flex: 1 }}>
          Callback
        </span>
        <Button
          variant="neutral"
          appearance="transparent"
          size="sm"
          square
          aria-label={m.help}
          title={m.help}
          onClick={async () => openCallback('/help')}
        >
          <Glyph icon={CircleQuestionMarkIcon} />
        </Button>
      </div>
      <div className="stack">
        <Body
          read={read}
          vacancy={vacancy}
          respondHave={respondHave}
          app={app}
          sent={sent}
          onSend={onSend}
          onPick={(v) => {
            setPicked(v);
          }}
        />
      </div>
      {idle && read.resume === undefined && <MailFooter />}
      {idle && read.resume === undefined && read.board && <MarksSwitch />}
    </div>
  );
}

/** What the popup says about the open page. */
function Body({
  read,
  vacancy,
  respondHave,
  app,
  sent,
  onSend,
  onPick,
}: {
  read: Read;
  vacancy: Captured | null;
  respondHave?: SavedJob;
  app: Known | null;
  sent: Sent | null;
  onSend: (v: Captured) => Promise<void>;
  onPick: (v: Captured) => void;
}) {
  if (read.kind === 'reading') {
    return (
      <Line tone="neutral" busy>
        {m.reading}
      </Line>
    );
  }
  if (read.kind === 'unreachable') {
    return <Notice title={m.unreachable} text={m.unreachableText} />;
  }
  if (vacancy) {
    return <Vacancy v={vacancy} app={app} sent={sent} onSend={async () => onSend(vacancy)} />;
  }
  if (respondHave) {
    return (
      <>
        <div data-text-style="label-lg">{m.respond}</div>
        <Letter have={respondHave} />
      </>
    );
  }
  if (read.kind !== 'none') {
    return null;
  }
  if (read.board && read.resume !== undefined) {
    return <ResumeFound read={read} board={read.board} />;
  }
  if (read.responses) {
    return <Responses items={read.responses} app={app} />;
  }
  return <NoVacancy read={read} onPick={onPick} />;
}

/** What Callback last told the extension: the main resume and the jobs it has. */
function useKnown() {
  const [app, setApp] = useState<Known | null>(null);
  useEffect(() => {
    const load = async () => {
      setApp(await known.getValue());
    };
    void load();
    return known.watch(setApp);
  }, []);
  return app;
}

/** What became of the job sent: taken by a Callback tab, refused, or waiting for one to open. */
function useOutcome() {
  const [sent, setSent] = useState<Sent | null>(null);
  const qid = sent?.kind === 'sending' || sent?.kind === 'queued' ? sent.qid : null;
  const sending = sent?.kind === 'sending';
  useEffect(() => watchOutcome(qid, sending, setSent), [qid, sending]);
  return [sent, setSent] as const;
}

/** Watches the queue for one job; gives back how to stop watching. */
function watchOutcome(
  qid: string | null,
  sending: boolean,
  setSent: Dispatch<SetStateAction<Sent | null>>,
) {
  const stops: Array<() => void> = [];
  if (qid) {
    const check = async () => {
      const done = await delivered.getValue();
      const d = done[qid];
      if (d) {
        setSent({ kind: 'delivered', id: d.id, existed: d.existed });
        return;
      }
      const queue = await outbox.getValue();
      const refused = queue.find((x) => x.qid === qid)?.refused;
      if (refused) {
        setSent({ kind: 'refused', reason: refused });
      }
    };
    void check();
    stops.push(
      delivered.watch(() => {
        void check();
      }),
      outbox.watch(() => {
        void check();
      }),
    );
  }
  if (qid && sending) {
    // An open Callback tab takes a job at once. Not taken in a few seconds: it waits for Callback to be opened.
    const timer = setTimeout(() => {
      setSent((s) => (s?.kind === 'sending' ? { kind: 'queued', qid } : s));
    }, 6000);
    stops.push(() => {
      clearTimeout(timer);
    });
  }
  return () => {
    for (const stop of stops) {
      stop();
    }
  };
}

const HH_RESUMES = 'https://hh.ru/applicant/resumes';

/** R-02: the user's resume from a board into Callback's «add a resume». Opens Callback: the rest happens there. */
function ResumeFound({ read, board }: { read: None; board: Board }) {
  const { resume } = read;
  const site = m.site[board];
  if (!resume) {
    return (
      <>
        <Notice title={m.resumeHidden} text={fill(m.resumeHiddenText, { site })} />
        {board === 'hh' && (
          <div className="row">
            <Button
              variant="neutral"
              appearance="ghost"
              size="md"
              className="cb-btn"
              onClick={async () => {
                await browser.tabs.create({ url: HH_RESUMES });
              }}
            >
              <Glyph icon={DownloadIcon} />
              {m.resumeDownload}
            </Button>
          </div>
        )}
      </>
    );
  }
  return (
    <>
      <div data-text-style="label-lg">{fill(m.resumeOf, { title: resume.title })}</div>
      <p data-text-style="body-sm" className="muted">
        {fill(m.resumeHand, { site })}
      </p>
      <Button
        variant="secondary"
        size="md"
        className="cb-btn"
        style={{ width: '100%' }}
        onClick={async () => {
          await sendResume({
            source: board,
            url: read.url,
            title: resume.title,
            text: resume.text,
          });
          await openCallback('/resumes');
        }}
      >
        {m.send}
      </Button>
    </>
  );
}

type Synced =
  | { kind: 'sending' | 'queued'; qid: string }
  | { kind: 'done'; changed: number; added: number };

/** What the page's statuses would change in Callback, and the responses Callback doesn't have. */
function planOf(items: Response[], app: Known) {
  const changes: Response[] = [];
  const unknown: Response[] = [];
  for (const r of items) {
    const have = app.saved.find((s) => sameUrl(s.url) === sameUrl(r.url));
    if (!have) {
      unknown.push(r);
    } else if (!have.status || canMove(have.status, r.status)) {
      changes.push(r);
    }
  }
  return { changes, unknown };
}

/** Watches for Callback's answer to one batch of statuses; gives back how to stop watching. */
function watchSync(qid: string | null, setSynced: Dispatch<SetStateAction<Synced | null>>) {
  if (!qid) {
    return () => {};
  }
  const check = async () => {
    const done = await statusDone.getValue();
    const d = done[qid];
    if (d) {
      setSynced({ kind: 'done', changed: d.changed, added: d.added });
    }
  };
  void check();
  const unwatch = statusDone.watch(() => {
    void check();
  });
  // An open Callback tab answers at once. No answer in a few seconds: it waits for Callback to be opened.
  const timer = setTimeout(() => {
    setSynced((s) => (s?.kind === 'sending' ? { kind: 'queued', qid } : s));
  }, 6000);
  return () => {
    unwatch();
    clearTimeout(timer);
  };
}

/** F-06: the board's statuses of the user's responses into Callback's tracker. Only on the user's click. */
function Responses({ items, app }: { items: Response[]; app: Known | null }) {
  const [synced, setSynced] = useState<Synced | null>(null);
  const plan = useMemo(() => (app ? planOf(items, app) : null), [items, app]);
  const qid = synced && synced.kind !== 'done' ? synced.qid : null;
  useEffect(() => watchSync(qid, setSynced), [qid]);

  if (items.length === 0) {
    return <Notice title={fill(m.responses, { count: 0 })} text={m.responsesNone} />;
  }
  if (!app || !plan) {
    return (
      <Line tone="neutral" action={{ label: m.openCallback, onClick: async () => openCallback() }}>
        {m.notLinked}
      </Line>
    );
  }
  const onSend = async (add: boolean) => {
    const id = await enqueueStatuses(add ? items : plan.changes, add);
    setSynced({ kind: (await isCallbackOpen()) ? 'sending' : 'queued', qid: id });
  };
  const shown = plan.changes.slice(0, 5);
  return (
    <>
      <div data-text-style="label-lg">{fill(m.responses, { count: items.length })}</div>
      {plan.changes.length > 0 && (
        <div className="stack-4">
          <div data-text-style="body-sm">{m.responsesChange}</div>
          <ul data-text-style="body-sm" className="muted prose-list">
            {shown.map((r) => (
              <li key={r.url}>
                {[r.title, r.company].filter(Boolean).join(' · ')} — {m.boardStatus[r.status]}
              </li>
            ))}
            {plan.changes.length > shown.length && (
              <li>{fill(m.responsesMore, { count: plan.changes.length - shown.length })}</li>
            )}
          </ul>
        </div>
      )}
      {plan.changes.length === 0 && plan.unknown.length === 0 && (
        <Line tone="success" icon={CheckIcon}>
          {m.responsesSame}
        </Line>
      )}
      {plan.unknown.length > 0 && (
        <p data-text-style="body-sm" className="muted">
          {fill(m.responsesUnknown, { count: plan.unknown.length })}
        </p>
      )}
      <SyncOutcome synced={synced} plan={plan} onSend={onSend} />
    </>
  );
}

function SyncOutcome({
  synced,
  plan,
  onSend,
}: {
  synced: Synced | null;
  plan: { changes: Response[]; unknown: Response[] };
  onSend: (add: boolean) => Promise<void>;
}) {
  if (synced?.kind === 'sending') {
    return (
      <Line tone="neutral" busy>
        {m.statusSending}
      </Line>
    );
  }
  if (synced?.kind === 'queued') {
    return (
      <Line
        tone="info"
        action={{ label: m.openCallback, onClick: async () => openCallback('/tracker') }}
      >
        {m.statusQueued}
      </Line>
    );
  }
  if (synced?.kind === 'done') {
    return (
      <Line
        tone="success"
        icon={CheckIcon}
        action={{ label: m.open, onClick: async () => openCallback('/tracker') }}
      >
        {fill(m.statusDone, { changed: synced.changed, added: synced.added })}
      </Line>
    );
  }
  return (
    <div className="row">
      {plan.changes.length > 0 && (
        <Button
          variant="secondary"
          size="md"
          className="cb-btn"
          onClick={async () => onSend(false)}
        >
          {m.responsesSync}
        </Button>
      )}
      {plan.unknown.length > 0 && (
        <Button
          variant="neutral"
          appearance="ghost"
          size="md"
          className="cb-btn"
          onClick={async () => onSend(true)}
        >
          {m.responsesAdd}
        </Button>
      )}
    </div>
  );
}

/** EXT-05: marks in job lists. Off until the user turns them on: then Chrome asks for the boards. */
function MarksSwitch() {
  const [on, setOn] = useState<boolean | null>(null);
  const [denied, setDenied] = useState(false);
  const [tabId, setTabId] = useState<number>();
  useEffect(() => {
    const load = async () => {
      const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
      setTabId(tab?.id);
      setOn(await marksOn());
    };
    void load();
  }, []);
  const onToggle = async (next: boolean) => {
    if (next) {
      // Straight from the click, nothing awaited before: Chrome asks for sites only on the user's gesture.
      const granted = await turnMarksOn(tabId);
      setDenied(!granted);
      setOn(granted);
    } else {
      await turnMarksOff();
      setOn(false);
    }
  };
  if (on === null) {
    return null;
  }
  return (
    <div className="cb-ext-pop-foot">
      <SwitchRow
        label={m.marksTitle}
        text={on ? m.marksText : `${m.marksText} ${m.marksAsk}`}
        checked={on}
        onChange={onToggle}
      />
      {denied && <Line tone="warning">{m.marksDenied}</Line>}
    </div>
  );
}

/** The app's SwitchRow: the label and its note on the left, the switch on the right. */
function SwitchRow({
  label,
  text,
  checked,
  onChange,
}: {
  label: string;
  text: string;
  checked: boolean;
  onChange: (on: boolean) => Promise<void>;
}) {
  const id = useId();
  return (
    <div className="cb-switch-row">
      <span className="cb-switch-text">
        <span id={`${id}-l`} data-text-style="body">
          {label}
        </span>
        <span id={`${id}-d`} data-text-style="body-sm" className="muted">
          {text}
        </span>
      </span>
      <Switch variant="secondary" size="sm" className="cb-switch">
        <SwitchInput
          checked={checked}
          onChange={async (e: { target: { checked: boolean } }) => onChange(e.target.checked)}
          aria-labelledby={`${id}-l`}
          aria-describedby={`${id}-d`}
        />
        <SwitchIndicator className="cb-switch-thumb" />
      </Switch>
    </div>
  );
}

const timeOf = (iso: string) =>
  new Intl.DateTimeFormat(lang, { hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

/** EXT-06: the mail Callback follows. Background checks on or off, the last check, and a check by hand. */
function MailFooter() {
  const [watch, setWatch] = useState<MailWatch | null>(null);
  const [paused, setPaused] = useState(false);
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<CheckResult | null>(null);
  useEffect(() => {
    const load = async () => {
      setWatch(await mailWatch.getValue());
      setPaused(await mailPaused.getValue());
    };
    void load();
    return mailWatch.watch(setWatch);
  }, []);
  if (!watch) {
    return null;
  }
  if (watch.error === 'auth') {
    return (
      <div className="cb-ext-pop-foot">
        <Line
          tone="warning"
          action={{ label: m.mailConfirm, onClick: async () => openCallback('/mail/connect') }}
        >
          {fill(m.mailExpired, { address: watch.address })}
        </Line>
      </div>
    );
  }
  const onCheck = async () => {
    setChecking(true);
    const ask: MailMessage = { mailCheck: true };
    const res: CheckResult = await browser.runtime.sendMessage(ask);
    setResult(res);
    setChecking(false);
  };
  const failed = result ? 'error' in result : Boolean(watch.error);
  let outcome = '';
  if (failed) {
    outcome = m.mailFailed;
  } else if (result && 'letters' in result) {
    outcome = result.letters ? fill(m.mailSome, { count: result.letters }) : m.mailNone;
  }
  const last = watch.checkedAt ? fill(m.mailLast, { time: timeOf(watch.checkedAt) }) : m.mailNever;
  return (
    <div className="cb-ext-pop-foot">
      <SwitchRow
        label={m.mailBg}
        text={m.mailBgText}
        checked={!paused}
        onChange={async (on) => {
          await mailPaused.setValue(!on);
          setPaused(!on);
        }}
      />
      <div className="cb-sep" />
      <div className="row cb-mail-row">
        <span data-text-style="body-sm" className="muted" aria-live="polite">
          {checking ? m.mailChecking : [last, outcome].filter(Boolean).join(' ')}
        </span>
        <Button
          variant="neutral"
          appearance="ghost"
          size="sm"
          className="cb-btn"
          disabled={checking}
          onClick={onCheck}
        >
          {m.mailCheck}
        </Button>
      </div>
    </div>
  );
}

/** EXT-07: on Callback's own tab the toolbar button is a menu: open Callback, log a call, the last mail check. */
function CallbackMenu({ app }: { app: Known | null }) {
  const [checkedAt, setCheckedAt] = useState<string>();
  useEffect(() => {
    const load = async () => {
      const watch = await mailWatch.getValue();
      setCheckedAt(watch?.checkedAt);
    };
    void load();
  }, []);
  const tasks = app?.tasks ?? 0;
  return (
    <div className="cb-ext-menu">
      <ButtonBase
        type="button"
        variant="neutral"
        appearance="transparent"
        className="cb-ext-menu-item"
        onClick={async () => openCallback('/today')}
      >
        <Glyph icon={ArrowRightIcon} />
        <span data-text-style="body" style={{ flex: 1 }}>
          {m.menuOpen}
        </span>
        {tasks > 0 && (
          <span data-text-style="caption" className="cb-badge">
            {fill(m.menuTasks, { count: tasks })}
          </span>
        )}
      </ButtonBase>
      <ButtonBase
        type="button"
        variant="neutral"
        appearance="transparent"
        className="cb-ext-menu-item"
        onClick={async () => openCallback('/tracker')}
      >
        <Glyph icon={SmartphoneIcon} />
        <span data-text-style="body">{m.menuCall}</span>
      </ButtonBase>
      {checkedAt && (
        <div data-text-style="body-sm" className="muted cb-ext-menu-foot">
          {fill(m.menuLast, { time: timeOf(checkedAt) })}
        </div>
      )}
    </div>
  );
}

function Notice({ title, text }: { title: string; text: string }) {
  return (
    <>
      <div data-text-style="label-lg">{title}</div>
      <p data-text-style="body-sm" className="muted">
        {text}
      </p>
    </>
  );
}

function hintFor(read: None): string {
  if (read.selection) {
    return m.selectionFound;
  }
  if (read.board === 'telegram') {
    return m.telegramHint;
  }
  return read.board ? m.listHint : m.noVacancyText;
}

function NoVacancy({ read, onPick }: { read: None; onPick: (v: Captured) => void }) {
  return (
    <>
      <Notice title={m.noVacancy} text={hintFor(read)} />
      {read.selection && (
        <div className="row">
          <Button
            variant="neutral"
            appearance="ghost"
            size="md"
            className="cb-btn"
            onClick={() => {
              onPick(fromSelection(read));
            }}
          >
            {m.parseSelection}
          </Button>
        </div>
      )}
    </>
  );
}

function Vacancy({
  v,
  app,
  sent,
  onSend,
}: {
  v: Captured;
  app: Known | null;
  sent: Sent | null;
  onSend: () => Promise<void>;
}) {
  const have = useMemo(
    () => (v.bySelection ? undefined : app?.saved.find((s) => sameUrl(s.url) === sameUrl(v.url))),
    [app, v],
  );
  const where = [
    v.company,
    v.city,
    v.format && m.format[v.format],
    v.bySelection ? m.bySelection : m.source[v.source],
  ];
  const meta = where.filter(Boolean).join(' · ');
  return (
    <>
      <div className="stack-4">
        <div data-text-style="label-lg">{v.title}</div>
        {meta && (
          <div data-text-style="body-sm" className="muted">
            {meta}
          </div>
        )}
      </div>
      {!have && <Score v={v} app={app} />}
      <Action have={have} sent={sent} onSend={onSend} />
      {have && !sent && <Letter have={have} />}
    </>
  );
}

type Letting = Put | 'copied' | 'failed' | null;

/** F-03: the package's cover letter into the board's response form. Nothing is sent: the user sends it. */
function Letter({ have }: { have: SavedJob }) {
  const [state, setState] = useState<Letting>(null);
  const { letter } = have;
  if (!letter) {
    return (
      <Line
        tone="neutral"
        action={{ label: m.letterPrepare, onClick: async () => openCallback(`/adapt/${have.id}`) }}
      >
        {m.letterNone}
      </Line>
    );
  }
  const onPut = async (replace: boolean) => {
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    let next: Letting = 'failed';
    try {
      next = tab?.id === undefined ? 'none' : await putLetter(tab.id, letter, replace);
    } catch {
      next = 'none';
    }
    // No field on the page: the letter goes to the clipboard, the user pastes it where it belongs.
    if (next === 'none') {
      next = await navigator.clipboard.writeText(letter).then(
        () => 'copied' as const,
        () => 'failed' as const,
      );
    }
    setState(next);
  };
  return (
    <div className="stack">
      <div className="stack-4">
        <div data-text-style="label">{m.letter}</div>
        <p data-text-style="body-sm" className="muted cb-letter">
          {letter}
        </p>
      </div>
      <LetterOutcome state={state} onPut={onPut} />
    </div>
  );
}

function LetterOutcome({
  state,
  onPut,
}: {
  state: Letting;
  onPut: (replace: boolean) => Promise<void>;
}) {
  if (state === 'filled') {
    return (
      <Line tone="success" icon={CheckIcon}>
        {m.letterFilled}
      </Line>
    );
  }
  if (state === 'copied') {
    return <Line tone="info">{m.letterCopied}</Line>;
  }
  if (state === 'notEmpty') {
    return (
      <Line tone="warning" action={{ label: m.letterReplace, onClick: async () => onPut(true) }}>
        {m.letterNotEmpty}
      </Line>
    );
  }
  return (
    <>
      {state === 'failed' && <Line tone="warning">{m.letterFailed}</Line>}
      <p data-text-style="body-sm" className="muted">
        {m.letterHint}
      </p>
      <Button
        variant="secondary"
        size="md"
        className="cb-btn"
        style={{ width: '100%' }}
        onClick={async () => onPut(false)}
      >
        {m.letterPut}
      </Button>
    </>
  );
}

/** The quick look against the main resume Callback last told about. Without one there is nothing to score by. */
function Score({ v, app }: { v: Captured; app: Known | null }) {
  const quick = useMemo(() => (app?.resume ? quickLook(v.text, app.resume.text) : null), [app, v]);
  if (!app) {
    return (
      <Line tone="neutral" action={{ label: m.openCallback, onClick: async () => openCallback() }}>
        {m.notLinked}
      </Line>
    );
  }
  if (!quick) {
    return (
      <p data-text-style="body-sm" className="muted">
        {app.resume ? m.noReqs : m.noResume}
      </p>
    );
  }
  return (
    <>
      <div className="row" style={{ alignItems: 'baseline' }}>
        <span data-text-style="heading-sm">≈{quick.score}</span>
        <span data-text-style="body-sm" className="muted">
          {m.outOf} · {m.quick}
        </span>
      </div>
      <ul data-text-style="body-sm" className="muted prose-list">
        {quick.matched.length > 0 && (
          <li>{fill(m.matched, { list: list(quick.matched.slice(0, 5)) })}</li>
        )}
        {quick.missing.length > 0 && (
          <li>{fill(m.missing, { list: list(quick.missing.slice(0, 5)) })}</li>
        )}
      </ul>
    </>
  );
}

function Action({
  have,
  sent,
  onSend,
}: {
  have?: SavedJob;
  sent: Sent | null;
  onSend: () => Promise<void>;
}) {
  if (have && !sent) {
    return (
      <Line
        tone="success"
        icon={CheckIcon}
        action={{ label: m.open, onClick: async () => openCallback(`/vacancies/${have.id}`) }}
      >
        {fill(have.quick ? m.alreadyQuick : m.already, { score: have.score })}
      </Line>
    );
  }
  if (!sent) {
    return (
      <Button
        variant="secondary"
        size="md"
        className="cb-btn"
        style={{ width: '100%' }}
        onClick={onSend}
      >
        {m.send}
      </Button>
    );
  }
  if (sent.kind === 'sending') {
    return (
      <Line tone="neutral" busy>
        {m.sending}
      </Line>
    );
  }
  if (sent.kind === 'queued') {
    return (
      <Line
        tone="info"
        action={{ label: m.openCallback, onClick: async () => openCallback('/vacancies') }}
      >
        {m.queued}
      </Line>
    );
  }
  if (sent.kind === 'delivered') {
    return (
      <Line
        tone="success"
        icon={CheckIcon}
        action={{
          label: m.openAnalysis,
          onClick: async () => openCallback(`/vacancies/${sent.id}`),
        }}
      >
        {sent.existed ? m.existed : m.sent}
      </Line>
    );
  }
  return <Line tone="warning">{sent.reason === 'demo' ? m.demo : m.invalid}</Line>;
}

type Tone = 'neutral' | 'info' | 'success' | 'warning';
interface LineProps {
  tone: Tone;
  icon?: LucideIcon;
  busy?: boolean;
  action?: { label: string; onClick: () => Promise<void> };
  children: ReactNode;
}

/** The app's StatusLine: VegaUI Alert, the text in the main colour, one action at the end. */
function Line({ tone, icon, busy, action, children }: LineProps) {
  return (
    <Alert
      variant={tone === 'neutral' ? 'info' : tone}
      textStyle="body-sm"
      className="cb-line"
      data-tone={tone}
    >
      <span className="cb-line-icon">
        {busy ? (
          <Spinner size={2} />
        ) : (
          <Glyph icon={icon ?? (tone === 'warning' ? TriangleAlertIcon : InfoIcon)} />
        )}
      </span>
      <AlertContent className="cb-line-text" aria-live="polite">
        {busy ? <span className="cb-live">{children}</span> : children}
      </AlertContent>
      {action && (
        <Button
          variant="neutral"
          appearance="transparent"
          size="sm"
          className="cb-btn"
          onClick={action.onClick}
        >
          {action.label}
        </Button>
      )}
    </Alert>
  );
}

function Glyph({ icon: G }: { icon: LucideIcon }) {
  return (
    <Icon size="sm">
      <G />
    </Icon>
  );
}

function fromSelection(r: None): Captured {
  const source: Source = r.board ?? 'site';
  const base = { source, title: r.selectionTitle ?? '', text: r.selection ?? '' };
  if (r.selectionUrl) {
    return { ...base, url: r.selectionUrl, company: '' };
  }
  return { ...base, url: r.url, company: r.board ? '' : (r.siteName ?? ''), bySelection: true };
}

async function readPage(): Promise<Read> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined || !/^https?:/.test(tab.url ?? 'https:')) {
    return { kind: 'unreachable' };
  }
  try {
    const [res] = await browser.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['/extract.js'],
    });
    return (res?.result as Extracted | undefined) ?? { kind: 'none', url: tab.url ?? '' };
  } catch {
    return { kind: 'unreachable' };
  }
}
