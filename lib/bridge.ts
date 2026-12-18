import type { Captured } from './types';

/**
 * Callback has no server: the jobs live in the user's browser, in the Callback page's own storage. The extension
 * reaches them through that page: a content script on it passes messages both ways (window.postMessage).
 * The same protocol is in callback-web (features/extension/model/bridge.ts).
 */
export const PROTOCOL = 1;
export const FROM_APP = 'callback-app';
export const FROM_EXT = 'callback-ext';

/** What this version can do: Callback shows the screens of the rest as still to come. */
export const FEATURES = ['vacancy', 'insert'] as const;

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
}
export interface AppState {
  space: 'own' | 'sample';
  resume: { title: string; text: string } | null;
  saved: SavedJob[];
}

export type FromApp =
  | ({ from: typeof FROM_APP; type: 'state'; v: number; ask?: boolean } & AppState)
  | { from: typeof FROM_APP; type: 'ack'; qid: string; id: string; score: number; existed: boolean }
  | { from: typeof FROM_APP; type: 'refuse'; qid: string; reason: 'demo' | 'invalid' };

export type FromExt =
  | {
      from: typeof FROM_EXT;
      type: 'hello';
      v: number;
      version: string;
      features: readonly string[];
    }
  | { from: typeof FROM_EXT; type: 'vacancy'; qid: string; vacancy: Captured };

/** The same job, whatever the protocol, «www.» or trailing slash. */
export const sameUrl = (u: string) =>
  u
    .replace(/^https?:\/\/(www\.)?/i, '')
    .replace(/\/+$/, '')
    .toLowerCase();
