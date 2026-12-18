import { browser } from '#imports';
import { BOARD_MATCHES } from './sites';

const SCRIPT = {
  id: 'callback-marks',
  matches: BOARD_MATCHES,
  js: ['/marks.js'],
  runAt: 'document_idle' as const,
};

export async function marksOn(): Promise<boolean> {
  return browser.permissions.contains({ origins: BOARD_MATCHES });
}

/** The script follows the permission: registered while it is given, gone when it is taken back. */
export async function syncMarks() {
  const on = await marksOn();
  const registered = await browser.scripting.getRegisteredContentScripts({ ids: [SCRIPT.id] });
  if (on && registered.length === 0) {
    await browser.scripting.registerContentScripts([SCRIPT]);
  } else if (!on && registered.length > 0) {
    await browser.scripting.unregisterContentScripts({ ids: [SCRIPT.id] });
  }
}

/** Must run on the user's click: Chrome asks for the sites only then. The open tab gets the marks at once. */
export async function turnMarksOn(tabId?: number): Promise<boolean> {
  const granted = await browser.permissions.request({ origins: BOARD_MATCHES });
  if (!granted) {
    return false;
  }
  await syncMarks();
  if (tabId !== undefined) {
    try {
      await browser.scripting.executeScript({ target: { tabId }, files: ['/marks.js'] });
    } catch {
      // Not a board: the marks come with the next list opened.
    }
  }
  return true;
}

export async function turnMarksOff() {
  await browser.permissions.remove({ origins: BOARD_MATCHES });
  await syncMarks();
}
