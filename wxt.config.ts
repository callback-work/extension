import { defineConfig } from 'wxt';
import { CALLBACK_MATCHES } from './lib/bridge';
import { BOARD_MATCHES } from './lib/sites';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'Callback',
    description:
      'Сохраняет вакансии с hh, Хабр Карьеры, SuperJob, LinkedIn, Indeed, Telegram и сайтов компаний в Callback',
    // A job page is read only when the user opens the popup on it (activeTab): no access to the sites otherwise.
    // Alarms and notifications: Callback's reminders while no Callback tab is open.
    permissions: ['activeTab', 'scripting', 'storage', 'alarms', 'notifications'],
    // Callback's own pages: the bridge runs there, and the popup finds an open Callback tab.
    host_permissions: CALLBACK_MATCHES,
    // The boards, for the marks in job lists: asked for only when the user turns them on in the popup.
    optional_host_permissions: BOARD_MATCHES,
    action: { default_title: 'Callback' },
  },
});
