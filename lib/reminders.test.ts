import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { spyAsync } from './__fixtures__/dom';
import type { Reminder } from './bridge';
import { onReminder, onReminderClick, scheduleReminders } from './reminders';
import { known } from './store';

const HOUR = 3_600_000;
const iso = (fromNow: number) => new Date(Date.now() + fromNow).toISOString();

const reminder = (id: string, at: number, until = at + HOUR): Reminder => ({
  id,
  at: iso(at),
  until: iso(until),
  title: `Напоминание ${id}`,
  body: 'Ответьте рекрутеру',
  path: `/vacancies/${id}`,
});

async function knowReminders(...reminders: Reminder[]) {
  await known.setValue({
    space: 'own',
    resume: null,
    saved: [],
    reminders,
    origin: 'https://callback.app',
    at: '',
  });
}

describe('reminder alarms', () => {
  it('follow Callback’s reminders: new ones set, gone ones cleared, others kept', async () => {
    await fakeBrowser.alarms.create('callback:gone', { when: Date.now() + HOUR });
    await fakeBrowser.alarms.create('callback:kept', { when: 1 });
    await fakeBrowser.alarms.create('callback-mail-check', { periodInMinutes: 15 });
    const soon = reminder('soon', HOUR);

    await scheduleReminders([soon, reminder('kept', HOUR), reminder('past', -HOUR)]);
    const alarms = await fakeBrowser.alarms.getAll();

    expect(alarms.map((a) => a.name).toSorted()).toStrictEqual([
      'callback-mail-check',
      'callback:kept',
      'callback:soon',
    ]);
    expect(alarms.find((a) => a.name === 'callback:soon')?.scheduledTime).toBe(Date.parse(soon.at));
    expect(alarms.find((a) => a.name === 'callback:kept')?.scheduledTime).toBe(1);
  });
});

describe('reminder come due', () => {
  beforeEach(() => {
    spyAsync(fakeBrowser.tabs, 'query').mockResolvedValue([]);
  });

  it('is shown by Chrome once', async () => {
    await knowReminders(reminder('r1', -1000));
    const create = vi.spyOn(fakeBrowser.notifications, 'create');

    await onReminder({ name: 'callback:r1' });
    await onReminder({ name: 'callback:r1' });

    expect(create).toHaveBeenCalledExactlyOnceWith('callback:r1', {
      type: 'basic',
      iconUrl: 'chrome-extension://test-extension-id/icon/128.png',
      title: 'Напоминание r1',
      message: 'Ответьте рекрутеру',
    });
  });

  it.each([
    ['another alarm', 'callback-mail-check', reminder('r1', -1000)],
    ['an unknown reminder', 'callback:r2', reminder('r1', -1000)],
    ['a reminder too late to show', 'callback:r1', reminder('r1', -2 * HOUR, -HOUR)],
  ])('shows nothing for %s', async (_, name, r) => {
    await knowReminders(r);
    const create = vi.spyOn(fakeBrowser.notifications, 'create');

    await onReminder({ name });

    expect(create).not.toHaveBeenCalled();
  });

  it('is left to an open Callback tab', async () => {
    await knowReminders(reminder('r1', -1000));
    const tab = await fakeBrowser.tabs.create({ url: 'https://callback.app/#/today' });
    spyAsync(fakeBrowser.tabs, 'query').mockResolvedValue([tab]);
    const create = vi.spyOn(fakeBrowser.notifications, 'create');

    await onReminder({ name: 'callback:r1' });

    expect(create).not.toHaveBeenCalled();
  });
});

describe('reminder clicked', () => {
  beforeEach(() => {
    spyAsync(fakeBrowser.tabs, 'query').mockResolvedValue([]);
    vi.spyOn(globalThis, 'close').mockImplementation(() => {});
  });

  it('opens its place in Callback', async () => {
    await knowReminders(reminder('r1', -1000));
    await fakeBrowser.notifications.create('callback:r1', {
      type: 'basic',
      iconUrl: '',
      title: '',
      message: '',
    });
    const create = vi.spyOn(fakeBrowser.tabs, 'create');

    await onReminderClick('callback:r1');

    expect(create).toHaveBeenCalledExactlyOnceWith({
      url: 'https://callback.app/#/vacancies/r1',
    });
    await expect(fakeBrowser.notifications.getAll()).resolves.toStrictEqual({});
  });

  it('opens today for a reminder Callback forgot', async () => {
    await knowReminders();
    const create = vi.spyOn(fakeBrowser.tabs, 'create');

    await onReminderClick('callback:gone');

    expect(create).toHaveBeenCalledExactlyOnceWith({ url: 'https://callback.app/#/today' });
  });

  it('leaves other notifications alone', async () => {
    const create = vi.spyOn(fakeBrowser.tabs, 'create');

    await onReminderClick('other');

    expect(create).not.toHaveBeenCalled();
  });
});
