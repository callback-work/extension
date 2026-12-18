import { defineConfig } from 'wxt';
import { CALLBACK_MATCHES } from './lib/bridge';
import { BOARD_MATCHES } from './lib/sites';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'Callback',
    // The public half of the extension's key: the unpacked extension keeps one ID (mlfijjgaephgfdildbeldeglllmeblda)
    // wherever it's loaded from. The mail helper lets in this ID alone.
    key: 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEApZquOoKMR2RAzV0INSZ6dNJjxBMSx/TJLQORaNWUT+JLXCAbLRlYSY35iyzAGCE1u+4D2Vly3NhRcezd77DLmjMT0lAmQmIXW66yNS18tM7P4t4Ix4VSrcafARe5KXL7uVKWSNz6ZJkj/mFSzLuozWYzDkwqtA2E/HV9uZb9BarswX7OUV/t1daqLtllbmB+5KSNxc16XPOPzYDoLUuHbVpKBOo0sBIkP8n5YKmVEiND772tXCn28MmA1vvEJHAmDO74dYOjnBryyiypc0+AzA8M+3EHAwFUplhfjEN4xHwx+jPckEkdRHW7T222Et0HGh6FZub9K0mklEwJxFvBKQIDAQAB',
    description:
      'Сохраняет вакансии с hh, Хабр Карьеры, SuperJob, LinkedIn, Indeed, Telegram и сайтов компаний в Callback',
    // A job page is read only when the user opens the popup on it (activeTab): no access to the sites otherwise.
    // Alarms and notifications: Callback's reminders while no Callback tab is open.
    // Native messaging: the local mail helper, which reads the mailbox on this computer.
    permissions: [
      'activeTab',
      'scripting',
      'storage',
      'alarms',
      'notifications',
      'nativeMessaging',
    ],
    // Callback's own pages: the bridge runs there, and the popup finds an open Callback tab.
    host_permissions: CALLBACK_MATCHES,
    // The boards, for the marks in job lists: asked for only when the user turns them on in the popup.
    optional_host_permissions: BOARD_MATCHES,
    action: { default_title: 'Callback' },
  },
  // One name for every version: the release asset is always at releases/latest/download/callback-extension-chrome.zip.
  zip: { artifactTemplate: 'callback-extension-{{browser}}.zip' },
});
