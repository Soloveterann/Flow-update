// Browser-safe project settings. Forks and localhost use their own Vite variables.
const hosted = import.meta.env.PROD && typeof window !== 'undefined' &&
  window.location.hostname === 'soloveterann.github.io' && window.location.pathname.startsWith('/Flow-update/');
const override = import.meta.env.VITE_SUPABASE_URL || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const url = override ? import.meta.env.VITE_SUPABASE_URL :
  hosted ? 'https://ksubmnkugjkttjjbwkyr.supabase.co' : '';
export const key = override ? import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY :
  hosted ? 'sb_publishable_lMIpFEBFXZBaosolITMf3g_6cglEttY' : '';
export const enabled = Boolean(url && key?.startsWith('sb_publishable_'));
