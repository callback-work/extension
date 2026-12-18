import '@fontsource/montserrat/400.css';
import '@fontsource/montserrat/500.css';
import '@vega-ui/theme-core';
import '@vega-ui/react/style.css';
import '@/assets/styles/theme.css';
import '@/assets/styles/vega-overrides.css';
import './style.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { lang } from '@/lib/i18n';
import { App } from './App';

// Callback's theme follows the system here: the setting chosen inside Callback stays in its own page.
const dark = matchMedia('(prefers-color-scheme: dark)');
const theme = () => {
  document.documentElement.className = `callback ${dark.matches ? 'dark' : 'light'}`;
};
theme();
dark.addEventListener('change', theme);
document.documentElement.lang = lang;

const root = document.querySelector('#root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
