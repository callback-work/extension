import { describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { spyAsync } from './__fixtures__/dom';
import { marksOn, syncMarks, turnMarksOff, turnMarksOn } from './marks';
import { BOARD_MATCHES } from './sites';

const SCRIPT = {
  id: 'callback-marks',
  matches: BOARD_MATCHES,
  js: ['/marks.js'],
  runAt: 'document_idle',
};

/** Chrome's permissions and registered scripts, kept in memory. */
function fakeChrome({ granted = false, registered = false, allow = true } = {}) {
  const state = { granted, registered };
  const p = fakeBrowser.permissions;
  const s = fakeBrowser.scripting;
  return {
    state,
    contains: spyAsync(p, 'contains').mockImplementation(async () => state.granted),
    request: spyAsync(p, 'request').mockImplementation(async () => {
      state.granted = allow;
      return allow;
    }),
    remove: spyAsync(p, 'remove').mockImplementation(async () => {
      state.granted = false;
      return true;
    }),
    getRegistered: spyAsync(s, 'getRegisteredContentScripts').mockImplementation(async () =>
      state.registered ? [SCRIPT] : [],
    ),
    register: spyAsync(s, 'registerContentScripts').mockImplementation(async () => {
      state.registered = true;
    }),
    unregister: spyAsync(s, 'unregisterContentScripts').mockImplementation(async () => {
      state.registered = false;
    }),
    execute: spyAsync(s, 'executeScript').mockResolvedValue([]),
  };
}

describe('list marks', () => {
  it('are on while the boards are allowed', async () => {
    const chrome = fakeChrome({ granted: true });

    await expect(marksOn()).resolves.toBe(true);
    expect(chrome.contains).toHaveBeenCalledExactlyOnceWith({ origins: BOARD_MATCHES });
  });

  it('register their script when allowed', async () => {
    const chrome = fakeChrome({ granted: true });

    await syncMarks();

    expect(chrome.register).toHaveBeenCalledExactlyOnceWith([SCRIPT]);
  });

  it('take their script away when the permission is gone', async () => {
    const chrome = fakeChrome({ registered: true });

    await syncMarks();

    expect(chrome.unregister).toHaveBeenCalledExactlyOnceWith({ ids: ['callback-marks'] });
  });

  it.each([
    [true, true],
    [false, false],
  ])('change nothing when allowed %s and registered %s', async (granted, registered) => {
    const chrome = fakeChrome({ granted, registered });

    await syncMarks();

    expect(chrome.register).not.toHaveBeenCalled();
    expect(chrome.unregister).not.toHaveBeenCalled();
  });

  it('turn on with the user’s leave and come to the open tab at once', async () => {
    const chrome = fakeChrome();

    await expect(turnMarksOn(5)).resolves.toBe(true);
    expect(chrome.request).toHaveBeenCalledExactlyOnceWith({ origins: BOARD_MATCHES });
    expect(chrome.state.registered).toBe(true);
    expect(chrome.execute).toHaveBeenCalledExactlyOnceWith({
      target: { tabId: 5 },
      files: ['/marks.js'],
    });
  });

  it('turn on on a page that is no board', async () => {
    const chrome = fakeChrome();
    chrome.execute.mockRejectedValue(new Error('Cannot access contents of the page'));

    await expect(turnMarksOn(5)).resolves.toBe(true);
  });

  it('stay off when the user says no', async () => {
    const chrome = fakeChrome({ allow: false });

    await expect(turnMarksOn(5)).resolves.toBe(false);
    expect(chrome.register).not.toHaveBeenCalled();
    expect(chrome.execute).not.toHaveBeenCalled();
  });

  it('turn off: the permission and the script go', async () => {
    const chrome = fakeChrome({ granted: true, registered: true });

    await turnMarksOff();

    expect(chrome.state).toStrictEqual({ granted: false, registered: false });
  });
});
