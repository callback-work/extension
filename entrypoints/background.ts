import { browser } from '#imports';
import { isCallback } from '@/lib/bridge';
import { MAIL_ALARM, callHelper, checkMail, mailWatch, scheduleMail } from '@/lib/mail';
import type { CheckResult, MailMessage, MailReply } from '@/lib/mail';
import { syncMarks } from '@/lib/marks';
import { onReminder, onReminderClick, scheduleReminders } from '@/lib/reminders';
import { known } from '@/lib/store';

/**
 * Keeps the list marks' script in step with the sites' permission: after an update, a restart, or the permission
 * taken back in Chrome's settings. Shows Callback's reminders while no Callback tab is open. Reads new letters
 * through the mail helper and passes Callback's own requests to it.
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

  mailWatch.watch(() => {
    void scheduleMail();
  });
  browser.runtime.onStartup.addListener(() => {
    void scheduleMail();
  });
  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === MAIL_ALARM) {
      void checkMail();
    }
  });
  // Only this extension's script on a Callback page, or its own popup: the mailbox is the user's.
  const own = new URL(browser.runtime.getURL('/')).origin;
  browser.runtime.onMessage.addListener((message: MailMessage, sender, respond) => {
    const from = sender.url ? new URL(sender.url) : null;
    if (sender.id !== browser.runtime.id || !from || (!isCallback(from) && from.origin !== own)) {
      return false;
    }
    const answer = async () => {
      const res: MailReply | CheckResult =
        'mail' in message ? await callHelper(message.mail) : await checkMail(true);
      respond(res);
    };
    void answer();
    return true;
  });
});
