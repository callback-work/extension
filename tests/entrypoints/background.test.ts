import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import type { Browser } from '#imports';
import { spyAsync, stubLocks } from '@/lib/__fixtures__/dom';
import { MAIL_ALARM, mailPaused, mailWatch } from '@/lib/mail';
import type { MailMessage } from '@/lib/mail';
import { known } from '@/lib/store';
import background from '@/entrypoints/background';

const ID = fakeBrowser.runtime.id;
const INSTALLED: Browser.runtime.InstalledDetails = { reason: 'install' };
const alarm = (name: string): Browser.alarms.Alarm => ({
  name,
  scheduledTime: 0,
  persistAcrossSessions: false,
});
const WATCH = { address: 'me@mail.ru', cursor: { validity: 1, uid: 10 } };
const PAGE = {
  ok: true,
  letters: [{ id: '<1@mail>', from: { address: 'hr@acme.com' }, subject: 'Hi', text: 'Hello' }],
  cursor: { validity: 1, uid: 11 },
  more: false,
};

/** The permission events WXT's fake doesn't have: their listeners kept here. */
let permissionAdded: Array<() => void>;

/** A message as Chrome hands it to the background, with what the listener said and its answer. */
async function message(msg: MailMessage, sender: { id?: string; url?: string }) {
  const respond = vi.fn<(res: unknown) => void>();
  const [kept] = await fakeBrowser.runtime.onMessage.trigger(msg, sender, respond);
  return { kept, respond };
}

describe('background script', () => {
  beforeEach(() => {
    stubLocks();
    permissionAdded = [];
    vi.spyOn(fakeBrowser.permissions.onAdded, 'addListener').mockImplementation((cb) => {
      permissionAdded.push(cb as () => void);
    });
    vi.spyOn(fakeBrowser.permissions.onRemoved, 'addListener').mockImplementation(() => {});
    spyAsync(fakeBrowser.permissions, 'contains').mockResolvedValue(false);
    spyAsync(fakeBrowser.scripting, 'getRegisteredContentScripts').mockResolvedValue([]);
    spyAsync(fakeBrowser.tabs, 'query').mockResolvedValue([]);
    background.main();
  });

  describe('messages', () => {
    it('passes a Callback page’s mail request on to the helper', async () => {
      const helper = spyAsync(fakeBrowser.runtime, 'sendNativeMessage').mockResolvedValue({
        ok: true,
        version: '1.0',
      });
      const { kept, respond } = await message(
        { mail: { type: 'ping' } },
        { id: ID, url: 'http://localhost:5173/#/settings/mail' },
      );

      expect(kept).toBe(true);
      await vi.waitFor(() => {
        expect(respond).toHaveBeenCalledExactlyOnceWith({ ok: true, version: '1.0' });
      });
      expect(helper).toHaveBeenCalledExactlyOnceWith('app.callback.mail', { type: 'ping' });
    });

    it('checks the mail for the popup even while background checks are off', async () => {
      await mailWatch.setValue(WATCH);
      await mailPaused.setValue(true);
      spyAsync(fakeBrowser.runtime, 'sendNativeMessage').mockResolvedValue(PAGE);
      const { respond } = await message(
        { mailCheck: true },
        { id: ID, url: `chrome-extension://${ID}/popup.html` },
      );

      await vi.waitFor(() => {
        expect(respond).toHaveBeenCalledExactlyOnceWith({ letters: 1 });
      });
    });

    it.each([
      ['another extension', { id: 'other', url: 'https://callback.app/' }],
      ['another site', { id: ID, url: 'https://evil.example/' }],
      ['another app on localhost', { id: ID, url: 'http://localhost:3000/' }],
      ['a sender without a page', { id: ID }],
    ])('ignores %s', async (_, sender) => {
      const helper = spyAsync(fakeBrowser.runtime, 'sendNativeMessage');
      const { kept, respond } = await message({ mail: { type: 'ping' } }, sender);

      expect(kept).toBe(false);
      expect(respond).not.toHaveBeenCalled();
      expect(helper).not.toHaveBeenCalled();
    });
  });

  describe('mail in the background', () => {
    it('is checked on its alarm', async () => {
      await mailWatch.setValue(WATCH);
      const helper = spyAsync(fakeBrowser.runtime, 'sendNativeMessage').mockResolvedValue(PAGE);
      await fakeBrowser.alarms.onAlarm.trigger(alarm(MAIL_ALARM));

      await vi.waitFor(() => {
        expect(helper).toHaveBeenCalledOnce();
      });
    });

    it('is not checked while paused', async () => {
      await mailWatch.setValue(WATCH);
      await mailPaused.setValue(true);
      const helper = spyAsync(fakeBrowser.runtime, 'sendNativeMessage').mockResolvedValue(PAGE);
      const asked = vi.spyOn(mailPaused, 'getValue');
      await fakeBrowser.alarms.onAlarm.trigger(alarm(MAIL_ALARM));

      await vi.waitFor(() => {
        expect(asked).toHaveBeenCalledOnce();
      });
      expect(helper).not.toHaveBeenCalled();
    });

    it('gets its alarm once Callback follows a mailbox, and loses it after', async () => {
      await mailWatch.setValue(WATCH);

      await vi.waitFor(async () => {
        await expect(fakeBrowser.alarms.get(MAIL_ALARM)).resolves.toMatchObject({
          periodInMinutes: 15,
        });
      });

      await mailWatch.setValue(null);

      await vi.waitFor(async () => {
        await expect(fakeBrowser.alarms.get(MAIL_ALARM)).resolves.toBeUndefined();
      });
    });
  });

  describe('reminders', () => {
    const reminder = {
      id: 'r1',
      at: new Date(Date.now() + 3_600_000).toISOString(),
      until: new Date(Date.now() + 7_200_000).toISOString(),
      title: 'Ответить Ozon',
      body: 'Прошло три дня',
      path: '/vacancies/v1',
    };

    it('get alarms when Callback tells about them', async () => {
      await known.setValue({
        space: 'own',
        resume: null,
        saved: [],
        reminders: [reminder],
        origin: 'https://callback.app',
        at: '',
      });

      await vi.waitFor(async () => {
        await expect(fakeBrowser.alarms.get('callback:r1')).resolves.toMatchObject({
          scheduledTime: Date.parse(reminder.at),
        });
      });
    });

    it('are shown on their alarm and open Callback on a click', async () => {
      const due = { ...reminder, at: new Date(Date.now() - 1000).toISOString() };
      await known.setValue({
        space: 'own',
        resume: null,
        saved: [],
        reminders: [due],
        origin: 'https://callback.app',
        at: '',
      });
      vi.spyOn(globalThis, 'close').mockImplementation(() => {});
      const shown = vi.spyOn(fakeBrowser.notifications, 'create');
      const opened = vi.spyOn(fakeBrowser.tabs, 'create');
      await fakeBrowser.alarms.onAlarm.trigger(alarm('callback:r1'));

      await vi.waitFor(() => {
        expect(shown).toHaveBeenCalledOnce();
      });

      await fakeBrowser.notifications.onClicked.trigger('callback:r1');

      await vi.waitFor(() => {
        expect(opened).toHaveBeenCalledExactlyOnceWith({
          url: 'https://callback.app/#/vacancies/v1',
        });
      });
    });
  });

  describe('list marks', () => {
    it('follow the permission after an install and a permission given', async () => {
      const contains = spyAsync(fakeBrowser.permissions, 'contains').mockResolvedValue(true);
      const register = spyAsync(fakeBrowser.scripting, 'registerContentScripts').mockResolvedValue(
        undefined,
      );
      await fakeBrowser.runtime.onInstalled.trigger(INSTALLED);
      for (const cb of permissionAdded) {
        cb();
      }

      await vi.waitFor(() => {
        expect(register).toHaveBeenCalledTimes(2);
      });
      expect(contains).toHaveBeenCalledWith({ origins: expect.any(Array) });
    });
  });
});
