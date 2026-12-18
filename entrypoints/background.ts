import { browser } from '#imports';
import { syncMarks } from '@/lib/marks';
import { onReminder, onReminderClick, scheduleReminders } from '@/lib/reminders';
import { known } from '@/lib/store';

/**
 * Keeps the list marks' script in step with the sites' permission: after an update, a restart, or the permission
 * taken back in Chrome's settings. And shows Callback's reminders while no Callback tab is open.
 */
export default defineBackground(() => {
  const sync = () => {
    void syncMarks();
  };
  browser.runtime.onInstalled.addListener(sync);
  browser.runtime.onStartup.addListener(sync);
  browser.permissions.onAdded.addListener(sync);
  browser.permissions.onRemoved.addListener(sync);

  const schedule = async () => {
    const app = await known.getValue();
    await scheduleReminders(app?.reminders ?? []);
  };
  known.watch(() => {
    void schedule();
  });
  browser.runtime.onInstalled.addListener(() => {
    void schedule();
  });
  browser.alarms.onAlarm.addListener((alarm) => {
    void onReminder(alarm);
  });
  browser.notifications.onClicked.addListener((id) => {
    void onReminderClick(id);
  });
});
