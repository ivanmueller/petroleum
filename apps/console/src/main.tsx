import '@fontsource-variable/inter/opsz.css';
import './styles/parts.css';
import './styles/app.css';
import './styles/home.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './App';
import { AccessControl } from './auth/access';
import { auth } from './auth/supabase';
import { applyTokens } from './styles/tokens';

applyTokens(document.documentElement);

const root = document.getElementById('root');
if (root)
  createRoot(root).render(
    <StrictMode>
      <App control={new AccessControl(auth)} />
    </StrictMode>,
  );
