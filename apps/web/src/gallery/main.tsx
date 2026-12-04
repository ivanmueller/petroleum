import '@fontsource-variable/ibm-plex-sans/wght.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '../styles/index.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from '../App';
import { startThemeSync } from '../lib/theme';
import { FIXTURE_ACCOUNT, installFixtures } from './fixtures';

// The fixture view (F-451): the same App, fonts, style sheet and theme as main.tsx, with a
// made-up account and made-up answers in place of sign-in and the API. It starts only under
// vite.gallery.config.ts: opened from the ordinary development server, whose /api reaches a
// real Worker, it stops here before anything is drawn.
if (import.meta.env.VITE_FIXTURE_VIEW !== 'yes') {
  throw new Error('The fixture view runs only under vite.gallery.config.ts (pnpm gallery).');
}

installFixtures();
const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');
startThemeSync();
createRoot(root).render(
  <StrictMode>
    <App account={FIXTURE_ACCOUNT} />
  </StrictMode>,
);
