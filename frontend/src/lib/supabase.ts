import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const publishableKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/**
 * Whether hosted auth is configured. When the keys are absent the app still
 * runs: the backend leaves AUTH_REQUIRED off, so every lab stays reachable and
 * the sign-in screen explains that accounts are not wired up rather than
 * failing with an opaque network error.
 */
export const authConfigured = Boolean(url && publishableKey);

/**
 * Only the publishable key ever reaches the browser. Every VITE_ value is
 * inlined into the shipped bundle, so the secret key must stay server-side.
 */
export const supabase: SupabaseClient | null = authConfigured
  ? createClient(url as string, publishableKey as string, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;
