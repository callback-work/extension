/** The same names as Board and Source in callback-web (shared/model/types.ts). */
export type Board = 'hh' | 'linkedin' | 'indeed' | 'habr' | 'superjob' | 'telegram';
export type Source = Board | 'site';
export type Format = 'office' | 'hybrid' | 'remote';

/** A job as read from its page. Callback takes it as it is and asks its model for the rest. */
export interface Captured {
  source: Source;
  /** Canonical: the same job always has the same link, so Callback knows it has it already. */
  url: string;
  title: string;
  company: string;
  city?: string;
  format?: Format;
  /** Roubles a month, as Callback shows them. Other pay stays in the text. */
  salaryFrom?: number;
  salaryTo?: number;
  postedAt?: string;
  /** Lines, with «•» before list items: Callback's quick look reads requirements from them. */
  text: string;
  /** Taken from what the user selected, not from the page: the link alone doesn't name the job. */
  bySelection?: boolean;
}

export type Extracted =
  | { kind: 'vacancy'; vacancy: Captured }
  | {
      kind: 'none';
      board?: Board;
      url: string;
      siteName?: string;
      selection?: string;
      selectionTitle?: string;
      selectionUrl?: string;
    };
