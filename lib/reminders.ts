import { browser, storage } from '#imports';
import type { Reminder } from './bridge';
import { known } from './store';
import { isCallbackOpen, openCallback } from './tabs';

const PREFIX = 'callback:';

/** Reminders shown already: each once. The last few hundred. */
const fired = storage.defineItem<string[]>('local:fired', { fallback: [] });

async function reminderOf(id: string) {
  const app = await known.getValue();
  return app?.reminders?.find((x) => x.id === id);
}

/** Chrome's alarms follow Callback's reminders: one per reminder, the old ones cleared. */
export async function scheduleReminders(reminders: Reminder[]) {
  const alarms = await browser.alarms.getAll();
  const want = new Map(reminders.map((r) => [`${PREFIX}${r.id}`, r]));
  await Promise.all(
    alarms
      .filter((a) => a.name.startsWith(PREFIX) && !want.has(a.name))
      .map(async (a) => browser.alarms.clear(a.name)),
  );
  const have = new Set(alarms.map((a) => a.name));
  await Promise.all(
    [...want]
      .filter(([name, r]) => !have.has(name) && Date.parse(r.at) > Date.now())
      .map(async ([name, r]) => browser.alarms.create(name, { when: Date.parse(r.at) })),
  );
}

/**
 * S-04: a reminder come due. An open Callback tab shows it itself; without one, Chrome does. Chrome closed at the
 * time: it's shown once it opens, unless it's too late for it.
 */
export async function onReminder(alarm: { name: string }) {
  if (!alarm.name.startsWith(PREFIX)) {
    return;
  }
  const id = alarm.name.slice(PREFIX.length);
  const r = await reminderOf(id);
  const done = await fired.getValue();
  if (!r || done.includes(id) || Date.now() > Date.parse(r.until) || (await isCallbackOpen())) {
    return;
  }
  await fired.setValue([...done, id].slice(-300));
  await browser.notifications.create(alarm.name, {
    type: 'basic',
    iconUrl: browser.runtime.getURL('/icon/128.png'),
    title: r.title,
    message: r.body,
  });
}

/** A click on it opens its place in Callback. */
export async function onReminderClick(notificationId: string) {
  if (!notificationId.startsWith(PREFIX)) {
    return;
  }
  const id = notificationId.slice(PREFIX.length);
  const r = await reminderOf(id);
  await browser.notifications.clear(notificationId);
  await openCallback(r?.path ?? '/today');
}
