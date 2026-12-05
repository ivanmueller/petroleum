import { createClient } from '@supabase/supabase-js';

import type { AuthLike } from './access';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

/**
 * The browser uses Supabase only for the session. The console is served at the same address as
 * the real app, so with the same options and Supabase's default storage key the two share one
 * sign-in (the owner, 2026-12-05). Null when the build had no Supabase address or key.
 */
export const auth: AuthLike | null =
  url && key
    ? createClient(url, key, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
      }).auth
    : null;
