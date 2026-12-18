/**
 * Marks in job lists read the boards' pages by themselves, so they need the user's leave: the sites are optional
 * permissions, asked for when the marks are turned on, and the script is registered only then. Until that the
 * extension reads only the page where the user opened its popup.
 */
export const BOARD_MATCHES = [
  'https://*.hh.ru/*',
  'https://*.hh.kz/*',
  'https://*.hh.uz/*',
  'https://*.rabota.by/*',
  'https://career.habr.com/*',
  'https://*.superjob.ru/*',
  'https://*.linkedin.com/*',
  'https://*.indeed.com/*',
  'https://t.me/*',
];
