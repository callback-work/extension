import { browser } from '#imports';
import { syncMarks } from '@/lib/marks';

/** Keeps the list marks' script in step with the sites' permission: after an update, a restart, or the permission taken back in Chrome's settings. */
export default defineBackground(() => {
  const sync = () => {
    void syncMarks();
  };
  browser.runtime.onInstalled.addListener(sync);
  browser.runtime.onStartup.addListener(sync);
  browser.permissions.onAdded.addListener(sync);
  browser.permissions.onRemoved.addListener(sync);
});
