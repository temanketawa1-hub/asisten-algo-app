// Memberi browser URL Supabase + publishable/anon key (aman publik karena data dijaga RLS).
// TIDAK PERNAH mengirim service-role / secret key.
import { vapidPublicKey } from '../lib/push.js';
function isSecretKey(key) {
  if (!key) return false;
  if (key.startsWith('sb_secret_')) return true;
  if (key.startsWith('eyJ')) {
    try {
      const payload = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString('utf8'));
      return payload.role === 'service_role';
    } catch (e) { return true; }
  }
  return false;
}

export default function handler(req, res) {
  const url = process.env.SUPABASE_URL || '';
  let key = process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || '';
  let warning = '';
  if (isSecretKey(key)) { key = ''; warning = 'SUPABASE_ANON_KEY berisi secret/service-role key. Ganti dengan publishable/anon key.'; }
  const cfg = url && key ? { supabaseUrl: url, supabaseKey: key } : {};
  if (cfg.supabaseUrl) cfg.vapidPublic = vapidPublicKey(); // kunci publik Web Push (bukan rahasia)
  // Platform mana yang kuncinya sudah diisi (cuma true/false, tanpa nilai rahasia)
  const core = !!(url && key && process.env.SUPABASE_SERVICE_ROLE_KEY);
  if (cfg.supabaseUrl) cfg.social = {
    instagram: core && !!((process.env.INSTAGRAM_CONFIG_ID && process.env.META_APP_ID && process.env.META_APP_SECRET) || (process.env.INSTAGRAM_APP_ID && process.env.INSTAGRAM_APP_SECRET)),
    facebook: core && !!(process.env.META_APP_ID && process.env.META_APP_SECRET),
    threads: core && !!(process.env.THREADS_APP_ID && process.env.THREADS_APP_SECRET),
    tiktok: core && !!(process.env.TIKTOK_CLIENT_KEY && process.env.TIKTOK_CLIENT_SECRET),
    x: core && !!(process.env.X_CLIENT_ID && process.env.X_CLIENT_SECRET),
    youtube: core && !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)
  };
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).send(
    'window.ALGO_CONFIG = ' + JSON.stringify(cfg) + ';' +
    (warning ? '\nconsole.warn(' + JSON.stringify(warning) + ');' : '') + '\n'
  );
}
