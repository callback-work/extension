import { defineConfig } from 'wxt';
import { CALLBACK_MATCHES } from './lib/bridge';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'Callback',
    description:
      'Сохраняет вакансии с hh, Хабр Карьеры, SuperJob, LinkedIn, Indeed, Telegram и сайтов компаний в Callback',
    // A job page is read only when the user opens the popup on it (activeTab): no access to the sites otherwise.
    permissions: ['activeTab', 'scripting', 'storage'],
    // Callback's own pages: the bridge runs there, and the popup finds an open Callback tab.
    host_permissions: CALLBACK_MATCHES,
    action: { default_title: 'Callback' },
  },
});
