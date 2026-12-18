import type { Cursor, Letter, MailReply, MailRequest } from './mail';
import type { Captured, CapturedResume, Response } from './types';

/**
 * Callback has no server: the jobs live in the user's browser, in the Callback page's own storage. The extension
 * reaches them through that page: a content script on it passes messages both ways (window.postMessage).
 * The same protocol is in callback-web (features/extension/model/bridge.ts).
 */
export const PROTOCOL = 1;
export const FROM_APP = 'callback-app';
export const FROM_EXT = 'callback-ext';

/** What this version can do: Callback shows the screens of the rest as still to come. */
export const FEATURES = ['vacancy', 'insert', 'sync', 'resume', 'marks', 'notify', 'mail'] as const;

/** Where Callback runs. Locally only on its dev and preview ports: other apps on localhost aren't Callback. */
export const CALLBACK_MATCHES = [
  'http://localhost/*',
  'http://127.0.0.1/*',
  'https://callback.app/*',
];
export const LOCAL_PORTS = ['5173', '4173'];
export const isCallback = (loc: { hostname: string; port: string; protocol: string }) =>
  loc.hostname === 'callback.app' ||
  (['localhost', '127.0.0.1'].includes(loc.hostname) && LOCAL_PORTS.includes(loc.port));

export interface SavedJob {
  url: string;
  id: string;
  score: number;
  quick?: boolean;
  /** The cover letter of the package Callback made for it, for the board's response form. */
  letter?: string;
  /** Where its application is in Callback's tracker, if the user applied. */
  status?: AppStatus;
}

/** Callback's tracker statuses (shared/model/types.ts there): forward only, a rejection from anywhere. */
export type AppStatus =
  | 'saved'
  | 'sent'
  | 'viewed'
  | 'test_task'
  | 'invited'
  | 'interview'
  | 'offer'
  | 'rejected'
  | 'closed';
const ORDER: AppStatus[] = [
  'saved',
  'sent',
  'viewed',
  'test_task',
  'invited',
  'interview',
  'offer',
];
export function canMove(from: AppStatus, to: AppStatus) {
  if (from === 'offer' || from === 'rejected' || from === 'closed') {
    return false;
  }
  return to === 'rejected' || to === 'closed' || ORDER.indexOf(to) > ORDER.indexOf(from);
}
/** A reminder Callback worked out (its notifications/model/reminders.ts): shown at `at`, not after `until`. */
export interface Reminder {
  id: string;
  at: string;
  until: string;
  title: string;
  body: string;
  path: string;
}

export interface AppState {
  space: 'own' | 'sample';
  resume: { title: string; text: string } | null;
  saved: SavedJob[];
  reminders?: Reminder[];
  /** How many things wait for the user in Callback: the toolbar menu shows it. */
  tasks?: number;
}

export type FromApp =
  | ({ from: typeof FROM_APP; type: 'state'; v: number; ask?: boolean } & AppState)
  | { from: typeof FROM_APP; type: 'ack'; qid: string; id: string; score: number; existed: boolean }
  | { from: typeof FROM_APP; type: 'refuse'; qid: string; reason: 'demo' | 'invalid' }
  | { from: typeof FROM_APP; type: 'statusAck'; qid: string; changed: number; added: number }
  | { from: typeof FROM_APP; type: 'resumeAck'; qid: string }
  /** A request to the mail helper, answered with `mailReply`. */
  | { from: typeof FROM_APP; type: 'mail'; qid: string; req: MailRequest }
  /** «Check now»: the background reads the new letters, they come as `letters`. */
  | { from: typeof FROM_APP; type: 'mailCheck'; qid: string }
  /** The mailbox to follow in the background from this cursor on, or none. */
  | { from: typeof FROM_APP; type: 'mailWatch'; watch: { address: string; cursor: Cursor } | null }
  | { from: typeof FROM_APP; type: 'lettersAck'; qid: string };

export type FromExt =
  | {
      from: typeof FROM_EXT;
      type: 'hello';
      v: number;
      version: string;
      features: readonly string[];
    }
  | { from: typeof FROM_EXT; type: 'vacancy'; qid: string; vacancy: Captured }
  /** The board's statuses of the user's responses. `add`: the ones Callback doesn't have become applications. */
  | { from: typeof FROM_EXT; type: 'statuses'; qid: string; items: Response[]; add: boolean }
  /** The user's resume from a board: Callback opens it in its own «add a resume», nothing is parsed unasked. */
  | { from: typeof FROM_EXT; type: 'resume'; qid: string; resume: CapturedResume }
  | { from: typeof FROM_EXT; type: 'mailReply'; qid: string; res: MailReply }
  /** New letters read in the background. Callback sorts them out and answers `lettersAck`. */
  | { from: typeof FROM_EXT; type: 'letters'; qid: string; address: string; letters: Letter[] };

/** The same job, whatever the protocol, «www.» or trailing slash. */
export const sameUrl = (u: string) =>
  u
    .replace(/^https?:\/\/(www\.)?/i, '')
    .replace(/\/+$/, '')
    .toLowerCase();
