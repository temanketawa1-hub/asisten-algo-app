// Sambungan akun medsos untuk Asisten Algo: Meta (Instagram, Facebook Page, Threads), TikTok, X, YouTube.
// V7: TikTok (Login Kit + Display API), X (OAuth 2.0 PKCE, API bayar per pakai), YouTube (Google OAuth, Data API v3 + Analytics).
// - Token akses platform HANYA disimpan di server (tabel social_connections, dibaca pakai service-role key).
// - Browser tidak pernah menerima token platform maupun service-role key.
// Satu alamat callback untuk semua platform: https://<domain>/api/social  (platform dibawa di "state").
import crypto from 'node:crypto';
import { vapidHeader, encryptPush } from '../lib/push.js';

const GRAPH_FB = 'https://graph.facebook.com/v27.0';
// Konfigurasi Facebook Login for Business khusus Halaman (aset: Halaman; izin: pages_show_list, pages_read_engagement, read_insights).
// ID konfigurasi bukan rahasia. Bisa ditimpa lewat env FB_PAGE_CONFIG_ID.
const FB_PAGE_CONFIG_ID = process.env.FB_PAGE_CONFIG_ID || '1093454980384209';
const GRAPH_TH = 'https://graph.threads.net/v1.0';
const DAY = 24 * 3600 * 1000;
// App baru wajib "Unified login" (Facebook Login for Business + config_id, host graph.facebook.com).
// Kalau INSTAGRAM_APP_ID + SECRET diisi, pakai "Login pakai Instagram" (tanpa portofolio bisnis / Halaman FB). Unified hanya kalau itu kosong.
const IG_UNIFIED = () => !!process.env.INSTAGRAM_CONFIG_ID && !(process.env.INSTAGRAM_APP_ID && process.env.INSTAGRAM_APP_SECRET);
const PLATFORMS = {
  instagram: {
    id: () => IG_UNIFIED() ? process.env.META_APP_ID : process.env.INSTAGRAM_APP_ID,
    secret: () => IG_UNIFIED() ? process.env.META_APP_SECRET : process.env.INSTAGRAM_APP_SECRET,
    authorize: (cid, redirect, state) => IG_UNIFIED()
      ? 'https://www.facebook.com/v27.0/dialog/oauth?' + qs({ client_id: cid, redirect_uri: redirect, response_type: 'code', config_id: process.env.INSTAGRAM_CONFIG_ID, override_default_response_type: 'true', state })
      : 'https://www.instagram.com/oauth/authorize?' + qs({ client_id: cid, redirect_uri: redirect, response_type: 'code', scope: 'instagram_business_basic,instagram_business_manage_insights', state, force_reauth: 'true' })
  },
  facebook: {
    id: () => process.env.META_APP_ID, secret: () => process.env.META_APP_SECRET,
    authorize: (cid, redirect, state) => 'https://www.facebook.com/v27.0/dialog/oauth?' + qs(Object.assign(
      { client_id: cid, redirect_uri: redirect, response_type: 'code', state },
      { override_default_response_type: 'true', config_id: FB_PAGE_CONFIG_ID }))
  },
  threads: {
    id: () => process.env.THREADS_APP_ID, secret: () => process.env.THREADS_APP_SECRET,
    authorize: (cid, redirect, state) => 'https://threads.com/oauth/authorize?' + qs({ client_id: cid, redirect_uri: redirect, response_type: 'code', scope: 'threads_basic,threads_manage_insights', state })
  },
  tiktok: {
    id: () => process.env.TIKTOK_CLIENT_KEY, secret: () => process.env.TIKTOK_CLIENT_SECRET,
    // disable_auto_auth=1: TikTok selalu minta login/pilih akun, jadi admin bisa sambung banyak akun bergantian
    authorize: (cid, redirect, state) => 'https://www.tiktok.com/v2/auth/authorize/?' + qs({ client_key: cid, redirect_uri: redirect, response_type: 'code', scope: 'user.info.basic,user.info.profile,user.info.stats,video.list', state, disable_auto_auth: '1' })
  },
  x: {
    id: () => process.env.X_CLIENT_ID, secret: () => process.env.X_CLIENT_SECRET,
    authorize: (cid, redirect, state) => 'https://x.com/i/oauth2/authorize?' + qs({ response_type: 'code', client_id: cid, redirect_uri: redirect, scope: 'tweet.read users.read offline.access', state, code_challenge: pkceChallenge(state), code_challenge_method: 'S256' })
  },
  youtube: {
    id: () => process.env.GOOGLE_CLIENT_ID, secret: () => process.env.GOOGLE_CLIENT_SECRET,
    authorize: (cid, redirect, state) => 'https://accounts.google.com/o/oauth2/v2/auth?' + qs({ client_id: cid, redirect_uri: redirect, response_type: 'code', scope: 'https://www.googleapis.com/auth/youtube.readonly https://www.googleapis.com/auth/yt-analytics.readonly', access_type: 'offline', prompt: 'consent select_account', include_granted_scopes: 'true', state })
  }
};
// Platform yang ditarik lebih jarang (X bayar per data yang dibaca). Jam, bisa diubah lewat env X_SYNC_HOURS.
const SYNC_HOURS = () => ({ x: Math.max(1, Number(env('X_SYNC_HOURS')) || 24) });

function qs(o) { return new URLSearchParams(o).toString(); }
function env(k) { return (process.env[k] || '').trim(); }
function baseUrl(req) {
  const fixed = env('APP_BASE_URL').replace(/\/+$/, '');
  if (fixed) return fixed;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  return 'https://' + host;
}
function redirectUri(req) { return baseUrl(req) + '/api/social'; }
function configured() {
  const core = !!(env('SUPABASE_URL') && env('SUPABASE_SERVICE_ROLE_KEY') && (env('SUPABASE_ANON_KEY') || env('SUPABASE_PUBLISHABLE_KEY')));
  const out = {};
  for (const p of Object.keys(PLATFORMS)) out[p] = core && !!(PLATFORMS[p].id() && PLATFORMS[p].secret());
  return out;
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const isoDay = (d) => new Date(d).toISOString().slice(0, 10);
async function pool(items, n, fn) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; try { out[k] = await fn(items[k], k); } catch (e) { out[k] = { error: String(e.message || e) }; } }
  }));
  return out;
}

/* ---------- state (ditandatangani, berlaku 15 menit) ---------- */
function hmacKey() { return crypto.createHash('sha256').update('algo-social:' + env('SUPABASE_SERVICE_ROLE_KEY')).digest(); }
function signState(obj) {
  const body = Buffer.from(JSON.stringify(obj)).toString('base64url');
  const sig = crypto.createHmac('sha256', hmacKey()).update(body).digest('base64url');
  return body + '.' + sig;
}
function readState(s) {
  const [body, sig] = String(s || '').split('.');
  if (!body || !sig) return null;
  const good = crypto.createHmac('sha256', hmacKey()).update(body).digest('base64url');
  if (good.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(good), Buffer.from(sig))) return null;
  const o = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  if (!o.ts || Date.now() - o.ts > 15 * 60 * 1000) return null;
  return o;
}

// PKCE untuk X: verifier diturunkan dari state (rahasia server), jadi tidak perlu disimpan di mana-mana.
function pkceVerifier(state) { return crypto.createHmac('sha256', hmacKey()).update('pkce:' + state).digest('base64url'); }
function pkceChallenge(state) { return crypto.createHash('sha256').update(pkceVerifier(state)).digest('base64url'); }

/* ---------- Supabase (server) ---------- */
function svcHeaders(extra) {
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  const h = { apikey: key, 'Content-Type': 'application/json' };
  if (key.startsWith('eyJ')) h.Authorization = 'Bearer ' + key; // kunci lama (JWT)
  return Object.assign(h, extra || {});
}
async function rest(path, opts) {
  const r = await fetch(env('SUPABASE_URL') + '/rest/v1/' + path, Object.assign({}, opts, { headers: svcHeaders((opts || {}).headers) }));
  const text = await r.text();
  if (!r.ok) throw new Error('Database: ' + r.status + ' ' + text.slice(0, 200));
  return text ? JSON.parse(text) : null;
}
const upsert = (table, conflict, rows) => rest(table + '?on_conflict=' + conflict, { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(rows) });
const patch = (table, filter, obj) => rest(table + '?' + filter, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(obj) });
async function userFromRequest(req) {
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) return null;
  const r = await fetch(env('SUPABASE_URL') + '/auth/v1/user', { headers: { apikey: env('SUPABASE_ANON_KEY') || env('SUPABASE_PUBLISHABLE_KEY'), Authorization: auth } });
  if (!r.ok) return null;
  const u = await r.json();
  return u && u.id ? u : null;
}

/* ---- Tim: admin + user (tabel team_members & team_reports, lihat supabase/upgrade_v6.sql) ---- */
const lc = (e) => String(e || '').trim().toLowerCase();
async function teamOf(user) {
  let rows;
  try { rows = await rest('team_members?select=email,role,user_id', { method: 'GET' }) || []; }
  catch (e) { throw new Error('Tabel tim belum siap (' + String(e.message || e).slice(0, 160) + ')'); }
  let admin = rows.find(r => r.role === 'admin');
  if (!admin) {
    const own = await rest('social_connections?select=owner_id&order=created_at.asc&limit=1', { method: 'GET' }) || [];
    const cand = own[0] ? own[0].owner_id : user.id;
    if (cand !== user.id) return { role: 'none', adminId: null, adminEmail: '' };
    admin = { email: lc(user.email), role: 'admin', user_id: user.id };
    await upsert('team_members', 'email', [admin]);
  }
  const me = lc(user.email);
  let role = 'none';
  if (admin.user_id === user.id || lc(admin.email) === me) role = 'admin';
  else if (rows.some(r => r.role === 'user' && lc(r.email) === me)) role = 'user';
  return { role, adminId: admin.user_id, adminEmail: admin.email };
}
// Sambung ulang = token baru: kosongkan last_synced_at supaya langsung ditarik ulang pakai token itu.
async function saveConnection(row) { await upsert('social_connections', 'owner_id,platform,ext_id', Object.assign({ last_synced_at: null, last_error: null }, row)); }
/* ---------- HTTP helper ---------- */
async function getJSON(url, opts) {
  const r = await fetch(url, opts);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) {
    const e = j.error && (j.error.error_user_msg || j.error.message || j.error_message || j.error) || j.error_message || ('HTTP ' + r.status);
    throw new Error(typeof e === 'string' ? e : JSON.stringify(e));
  }
  return j;
}
const form = (o) => ({ method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: qs(o) });
const plusDays = (s) => new Date(Date.now() + (Number(s) || 0) * 1000).toISOString();
const plusSec = (s) => s ? new Date(Date.now() + Number(s) * 1000).toISOString() : null;
const num = (v) => (v === null || v === undefined || v === '' || isNaN(Number(v))) ? null : Number(v);

/* ---------- tukar kode -> token jangka panjang -> profil ---------- */
async function finishInstagram(code, redirect, uid) {
  const short = await getJSON('https://api.instagram.com/oauth/access_token', form({ client_id: env('INSTAGRAM_APP_ID'), client_secret: env('INSTAGRAM_APP_SECRET'), grant_type: 'authorization_code', redirect_uri: redirect, code }));
  const long = await getJSON('https://graph.instagram.com/access_token?' + qs({ grant_type: 'ig_exchange_token', client_secret: env('INSTAGRAM_APP_SECRET'), access_token: short.access_token }));
  const me = await getJSON('https://graph.instagram.com/v23.0/me?' + qs({ fields: 'user_id,username,name', access_token: long.access_token }));
  await saveConnection({ owner_id: uid, platform: 'instagram', ext_id: String(me.user_id || me.id), username: me.username || '', name: me.name || me.username || '', access_token: long.access_token, token_expires_at: plusDays(long.expires_in), token_refreshed_at: new Date().toISOString() });
  return 1;
}
async function finishFacebook(code, redirect, uid) {
  const long = await fbCodeToToken(code, redirect);
  const pages = await getJSON(GRAPH_FB + '/me/accounts?' + qs({ fields: 'id,name,username,access_token', limit: '100', access_token: long.access_token }));
  const list = pages.data || [];
  for (const p of list) {
    // Token halaman dari token user jangka panjang tidak kedaluwarsa.
    await saveConnection({ owner_id: uid, platform: 'facebook', ext_id: String(p.id), username: p.username || '', name: p.name || '', access_token: p.access_token, token_expires_at: null, token_refreshed_at: new Date().toISOString() });
  }
  return list.length;
}
async function finishThreads(code, redirect, uid) {
  const short = await getJSON('https://graph.threads.net/oauth/access_token', form({ client_id: env('THREADS_APP_ID'), client_secret: env('THREADS_APP_SECRET'), grant_type: 'authorization_code', redirect_uri: redirect, code }));
  const long = await getJSON('https://graph.threads.net/access_token?' + qs({ grant_type: 'th_exchange_token', client_secret: env('THREADS_APP_SECRET'), access_token: short.access_token }));
  const me = await getJSON(GRAPH_TH + '/me?' + qs({ fields: 'id,username,name', access_token: long.access_token }));
  await saveConnection({ owner_id: uid, platform: 'threads', ext_id: String(me.id), username: me.username || '', name: me.name || me.username || '', access_token: long.access_token, token_expires_at: plusDays(long.expires_in), token_refreshed_at: new Date().toISOString() });
  return 1;
}
async function fbCodeToToken(code, redirect) {
  const short = await getJSON(GRAPH_FB + '/oauth/access_token?' + qs({ client_id: env('META_APP_ID'), client_secret: env('META_APP_SECRET'), redirect_uri: redirect, code }));
  // Token system user (Business Integration) sudah jangka panjang; token user biasa ditukar ke 60 hari.
  try {
    const long = await getJSON(GRAPH_FB + '/oauth/access_token?' + qs({ grant_type: 'fb_exchange_token', client_id: env('META_APP_ID'), client_secret: env('META_APP_SECRET'), fb_exchange_token: short.access_token }));
    if (long && long.access_token) return long;
  } catch (e) { /* bukan token user: pakai apa adanya */ }
  return short;
}
async function finishInstagramUnified(code, redirect, uid) {
  const tok = await fbCodeToToken(code, redirect);
  const t = tok.access_token;
  let ids = [];
  try { const a = await getJSON(GRAPH_FB + '/me/assigned_instagram_accounts?' + qs({ access_token: t })); ids = (a.data || []).map(x => String(x.id)); } catch (e) { /* coba jalur halaman */ }
  if (!ids.length) {
    const pages = await getJSON(GRAPH_FB + '/me/accounts?' + qs({ fields: 'instagram_business_account', limit: '100', access_token: t }));
    ids = (pages.data || []).map(p => p.instagram_business_account && String(p.instagram_business_account.id)).filter(Boolean);
  }
  if (!ids.length) throw new Error('Tidak ada akun Instagram profesional yang dibagikan. Ulangi dan centang akun IG-nya.');
  for (const id of ids) {
    let me = {};
    try { me = await getJSON(GRAPH_FB + '/' + id + '?' + qs({ fields: 'username,name', access_token: t })); } catch (e) { /* tetap simpan */ }
    await saveConnection({ owner_id: uid, platform: 'instagram', ext_id: id, username: me.username || '', name: me.name || me.username || '', access_token: t, token_expires_at: tok.expires_in ? plusDays(tok.expires_in) : null, token_refreshed_at: new Date().toISOString() });
  }
  return ids.length;
}
/* ---------- TikTok (Login Kit + Display API) ---------- */
const TT = 'https://open.tiktokapis.com/v2';
async function ttJSON(url, opts) {
  const r = await fetch(url, opts);
  const j = await r.json().catch(() => ({}));
  const e = j.error && j.error.code && j.error.code !== 'ok' ? (j.error.message || j.error.code) : (j.error_description || (typeof j.error === 'string' ? j.error : ''));
  if (!r.ok || e) throw new Error('TikTok: ' + (e || 'HTTP ' + r.status));
  return j;
}
const ttToken = (o) => ttJSON(TT + '/oauth/token/', form(Object.assign({ client_key: env('TIKTOK_CLIENT_KEY'), client_secret: env('TIKTOK_CLIENT_SECRET') }, o)));
const TT_USER_FIELDS = 'open_id,avatar_url,display_name,username,follower_count,likes_count,video_count';
async function finishTiktok(code, redirect, uid) {
  const t = await ttToken({ code, grant_type: 'authorization_code', redirect_uri: redirect });
  const me = ((await ttJSON(TT + '/user/info/?' + qs({ fields: TT_USER_FIELDS }), { headers: { Authorization: 'Bearer ' + t.access_token } })).data || {}).user || {};
  await saveConnection({ owner_id: uid, platform: 'tiktok', ext_id: String(t.open_id || me.open_id), username: me.username || '', name: me.display_name || me.username || '', avatar_url: me.avatar_url || null, access_token: t.access_token, refresh_token: t.refresh_token || null, token_expires_at: plusSec(t.expires_in), refresh_expires_at: plusSec(t.refresh_expires_in), token_refreshed_at: new Date().toISOString() });
  return 1;
}

/* ---------- X (OAuth 2.0 + PKCE). Bayar per data yang dibaca, jadi ditarik jarang. ---------- */
const XAPI = 'https://api.x.com/2';
const xBasic = () => ({ Authorization: 'Basic ' + Buffer.from(env('X_CLIENT_ID') + ':' + env('X_CLIENT_SECRET')).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' });
async function xJSON(url, opts) {
  const r = await fetch(url, opts);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || (j.errors && !j.data)) {
    const e = j.detail || j.error_description || j.title || (j.errors && j.errors[0] && (j.errors[0].detail || j.errors[0].message)) || j.error || ('HTTP ' + r.status);
    throw new Error('X: ' + (r.status === 402 ? 'kredit X API habis, isi ulang di console.x.com' : e));
  }
  return j;
}
const xToken = (o) => xJSON(XAPI + '/oauth2/token', { method: 'POST', headers: xBasic(), body: qs(Object.assign({ client_id: env('X_CLIENT_ID') }, o)) });
async function finishX(code, redirect, uid, state) {
  const t = await xToken({ code, grant_type: 'authorization_code', redirect_uri: redirect, code_verifier: pkceVerifier(state) });
  const me = (await xJSON(XAPI + '/users/me?' + qs({ 'user.fields': 'profile_image_url,public_metrics' }), { headers: { Authorization: 'Bearer ' + t.access_token } })).data || {};
  await saveConnection({ owner_id: uid, platform: 'x', ext_id: String(me.id), username: me.username || '', name: me.name || me.username || '', avatar_url: me.profile_image_url || null, access_token: t.access_token, refresh_token: t.refresh_token || null, token_expires_at: plusSec(t.expires_in), token_refreshed_at: new Date().toISOString() });
  return 1;
}

/* ---------- YouTube (Google OAuth, Data API v3 + Analytics API) ---------- */
const YT = 'https://www.googleapis.com/youtube/v3';
const gToken = (o) => getJSON('https://oauth2.googleapis.com/token', form(Object.assign({ client_id: env('GOOGLE_CLIENT_ID'), client_secret: env('GOOGLE_CLIENT_SECRET') }, o)));
const ytGet = (path, token) => getJSON(YT + path, { headers: { Authorization: 'Bearer ' + token } });
async function finishYoutube(code, redirect, uid) {
  const t = await gToken({ code, grant_type: 'authorization_code', redirect_uri: redirect });
  const ch = ((await ytGet('/channels?' + qs({ part: 'snippet', mine: 'true' }), t.access_token)).items || [])[0];
  if (!ch) throw new Error('Akun Google ini belum punya channel YouTube. Pilih akun/channel yang benar saat login.');
  await saveConnection({ owner_id: uid, platform: 'youtube', ext_id: String(ch.id), username: (ch.snippet.customUrl || '').replace(/^@/, ''), name: ch.snippet.title || '', avatar_url: ch.snippet.thumbnails && ch.snippet.thumbnails.default ? ch.snippet.thumbnails.default.url : null, access_token: t.access_token, refresh_token: t.refresh_token || null, token_expires_at: plusSec(t.expires_in), token_refreshed_at: new Date().toISOString() });
  return 1;
}

const FINISH = { instagram: (c, r, u) => IG_UNIFIED() ? finishInstagramUnified(c, r, u) : finishInstagram(c, r, u), facebook: finishFacebook, threads: finishThreads, tiktok: finishTiktok, x: finishX, youtube: finishYoutube };

/* ---------- token ---------- */
const igLegacy = (c) => c.platform === 'instagram' && String(c.access_token).startsWith('IG');
// TikTok, X, YouTube: token akses pendek (2-24 jam), diperbarui pakai refresh_token sebelum habis.
const REFRESH = {
  tiktok: (c) => ttToken({ grant_type: 'refresh_token', refresh_token: c.refresh_token }),
  x: (c) => xToken({ grant_type: 'refresh_token', refresh_token: c.refresh_token }),
  youtube: (c) => gToken({ grant_type: 'refresh_token', refresh_token: c.refresh_token })
};
async function maybeRefresh(c) {
  if (REFRESH[c.platform]) {
    if (c.token_expires_at && new Date(c.token_expires_at).getTime() - Date.now() > 5 * 60 * 1000) return c.access_token;
    if (!c.refresh_token) throw new Error('Sambungan habis. Sambungkan ulang akun ini di tab Atur.');
    let t;
    try { t = await REFRESH[c.platform](c); }
    catch (e) { throw new Error('Sambungan habis, sambungkan ulang di tab Atur (' + String(e.message || e).slice(0, 120) + ')'); }
    const upd = { access_token: t.access_token, token_expires_at: plusSec(t.expires_in), token_refreshed_at: new Date().toISOString() };
    if (t.refresh_token) upd.refresh_token = t.refresh_token; // X & TikTok bisa memberi refresh_token baru
    if (t.refresh_expires_in) upd.refresh_expires_at = plusSec(t.refresh_expires_in);
    await patch('social_connections', 'id=eq.' + encodeURIComponent(c.id), upd);
    Object.assign(c, upd);
    return c.access_token;
  }
  const age = Date.now() - new Date(c.token_refreshed_at || 0).getTime();
  if (age < 7 * DAY) return c.access_token;
  let j = null;
  if (igLegacy(c)) j = await getJSON('https://graph.instagram.com/refresh_access_token?' + qs({ grant_type: 'ig_refresh_token', access_token: c.access_token }));
  else if (c.platform === 'threads') j = await getJSON('https://graph.threads.net/refresh_access_token?' + qs({ grant_type: 'th_refresh_token', access_token: c.access_token }));
  if (!j || !j.access_token) return c.access_token;
  await patch('social_connections', 'id=eq.' + encodeURIComponent(c.id), { access_token: j.access_token, token_expires_at: plusDays(j.expires_in), token_refreshed_at: new Date().toISOString() });
  c.access_token = j.access_token;
  return j.access_token;
}
const igHost = (c) => igLegacy(c) ? 'https://graph.instagram.com/v23.0' : GRAPH_FB;

/* ---------- statistik ---------- */
// Coba sekumpulan metrik sekaligus; kalau ditolak, ulangi satu per satu (metrik yang tidak didukung dilewati).
// Pesan error insights terakhir (buat diagnosis kalau views tidak keluar).
let INS_ERR = '';
async function tryMetrics(urlFor, metrics) {
  try { return (await getJSON(urlFor(metrics.join(',')))).data || []; }
  catch (e) {
    INS_ERR = String(e.message || e).slice(0, 200);
    if (metrics.length === 1) return [];
    const parts = await pool(metrics, 4, async (m) => { try { return (await getJSON(urlFor(m))).data || []; } catch (e2) { INS_ERR = String(e2.message || e2).slice(0, 200); return []; } });
    return parts.flat();
  }
}
const metricVal = (m) => {
  if (!m) return null;
  if (m.total_value && m.total_value.value !== undefined) return num(m.total_value.value);
  if (Array.isArray(m.values)) return m.values.reduce((t, v) => t + (typeof v.value === 'number' ? v.value : 0), 0);
  return null;
};
const toMap = (arr) => { const o = {}; (arr || []).forEach(m => { const v = metricVal(m); if (v !== null) o[m.name] = v; }); return o; };
const RANGE_DAYS = 28;

// Reels yang juga dibagikan ke Facebook: app IG menampilkan views gabungan IG + FB (metrik crossposted_views).
// Metrik ini error kalau reel tidak dibagikan ke FB, jadi diminta terpisah dan kegagalannya diabaikan.
async function addCrossViews(H, mediaId, kind, ins, token) {
  if (kind !== 'REELS') return ins;
  try {
    const r = toMap((await getJSON(H + '/' + mediaId + '/insights?' + qs({ metric: 'crossposted_views', access_token: token }))).data || []);
    const cv = r.crossposted_views;
    if (cv != null && cv > (ins.views || 0)) { ins.ig_views = ins.views; ins.fb_views = cv - (ins.views || 0); ins.views = cv; }
  } catch (e) { /* tidak dibagikan ke FB */ }
  return ins;
}

// Reels IG yang di-crosspost ke Facebook: angka FB tidak dikirim lewat API Instagram (crossposted_views = 0),
// jadi ambil dari reels di Facebook Page yang terhubung ke akun IG, lalu cocokkan lewat waktu posting + caption.
const normCap = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 40);
async function fbPageFor(c, token) {
  // 1) lewat token login IG (kalau Page ikut diizinkan)
  try {
    const pages = await getJSON(GRAPH_FB + '/me/accounts?' + qs({ fields: 'id,name,access_token,instagram_business_account', limit: '100', access_token: token }));
    const hit = (pages.data || []).find(p => p.instagram_business_account && String(p.instagram_business_account.id) === String(c.ext_id));
    if (hit) return hit;
  } catch (e) { /* lanjut ke sambungan Facebook */ }
  // 2) lewat Facebook Page yang sudah disambungkan sendiri di Atur (token halaman)
  const fbs = (await rest('social_connections?select=ext_id,name,access_token&platform=eq.facebook&owner_id=eq.' + c.owner_id, { method: 'GET' })) || [];
  for (const f of fbs) {
    try {
      const pg = await getJSON(GRAPH_FB + '/' + f.ext_id + '?' + qs({ fields: 'id,name,instagram_business_account', access_token: f.access_token }));
      if (pg.instagram_business_account && String(pg.instagram_business_account.id) === String(c.ext_id)) return { id: pg.id, name: pg.name || f.name, access_token: f.access_token };
    } catch (e) { /* halaman lain */ }
  }
  return null;
}
async function fbReelsOf(page) {
  const out = [];
  let next = GRAPH_FB + '/' + page.id + '/video_reels?' + qs({ fields: 'id,description,created_time,permalink_url', limit: '25', access_token: page.access_token });
  for (let pg = 0; next && pg < 4; pg++) { const r = await getJSON(next); (r.data || []).forEach(x => out.push(x)); next = r.paging && r.paging.next || null; }
  return out;
}
async function fbReelPlays(id, pageToken) {
  for (const m of ['fb_reels_total_plays', 'blue_reels_play_count']) {
    try { const v = toMap((await getJSON(GRAPH_FB + '/' + id + '/video_insights?' + qs({ metric: m, access_token: pageToken }))).data || [])[m]; if (v != null) return v; } catch (e) { /* coba metrik lain */ }
  }
  return null;
}
async function addFbCrosspost(c, token, s) {
  if (igLegacy(c)) return;
  const reels = (s.posts || []).filter(p => p && p.kind === 'REELS' && p.posted_at);
  if (!reels.length) return;
  let page;
  try { page = await fbPageFor(c, token); } catch (e) { s.metrics = Object.assign({}, s.metrics, { fb_link_error: 'Tidak bisa membaca Facebook Page: ' + String(e.message || e).slice(0, 150) }); return; }
  if (!page) { s.metrics = Object.assign({}, s.metrics, { fb_link_error: 'Facebook Page akun ini belum tersambung. Buka Atur → Tambah akun → Facebook, lalu centang Page-nya.' }); return; }
  let fb;
  try { fb = await fbReelsOf(page); } catch (e) { s.metrics = Object.assign({}, s.metrics, { fb_link_error: 'Gagal ambil reels Facebook: ' + String(e.message || e).slice(0, 150) }); return; }
  s.metrics = Object.assign({}, s.metrics, { fb_page: page.name || page.id, fb_reels: fb.length });
  const used = new Set();
  const pairs = [];
  for (const p of reels) {
    const t = new Date(p.posted_at).getTime(), cap = normCap(p.caption);
    let best = null, bd = Infinity;
    for (const f of fb) {
      if (used.has(f.id)) continue;
      const d = Math.abs(new Date(f.created_time).getTime() - t);
      const capOk = cap && normCap(f.description) && (normCap(f.description).startsWith(cap.slice(0, 20)) || cap.startsWith(normCap(f.description).slice(0, 20)));
      if ((d <= 2 * 3600e3 && (capOk || d <= 10 * 60e3)) || (capOk && d <= 3 * 86400e3)) { if (d < bd) { bd = d; best = f; } }
    }
    if (best) { used.add(best.id); pairs.push([p, best]); }
  }
  await pool(pairs, 6, async ([p, f]) => {
    const plays = await fbReelPlays(f.id, page.access_token);
    if (plays == null) return;
    const ig = num(p.metrics.ig_views != null ? p.metrics.ig_views : p.metrics.views) || 0;
    p.metrics.ig_views = ig; p.metrics.fb_views = plays; p.metrics.views = ig + plays;
    p.metrics.fb_link = f.permalink_url ? (String(f.permalink_url).startsWith('http') ? f.permalink_url : 'https://www.facebook.com' + f.permalink_url) : '';
  });
}

async function statsInstagram(c, token) {
  const H = igHost(c), id = igLegacy(c) ? 'me' : c.ext_id;
  const prof = await getJSON(H + '/' + id + '?' + qs({ fields: 'username,name,followers_count,media_count,profile_picture_url', access_token: token }));
  const until = Math.floor(Date.now() / 1000), since = until - RANGE_DAYS * 86400;
  const acct = toMap(await tryMetrics(m => H + '/' + id + '/insights?' + qs({ metric: m, period: 'day', metric_type: 'total_value', since: String(since), until: String(until), access_token: token }),
    ['reach', 'views', 'accounts_engaged', 'total_interactions', 'likes', 'comments', 'saves', 'shares', 'profile_links_taps']));
  // Ambil sampai 60 postingan terbaru, per halaman 25 (ikuti paging.next) supaya tidak ditolak karena limit terlalu besar.
  const media = { data: [] };
  let next = H + '/' + id + '/media?' + qs({ fields: 'id,caption,media_type,media_product_type,timestamp,permalink,thumbnail_url,media_url,like_count,comments_count', limit: '25', access_token: token });
  for (let pg = 0; next && pg < 3; pg++) {
    const r = await getJSON(next).catch(() => null);
    if (!r) break;
    media.data = media.data.concat(r.data || []);
    next = r.paging && r.paging.next ? r.paging.next : null;
  }
  const posts = await pool(media.data || [], 6, async (p) => {
    const base = ['reach', 'views', 'saved', 'shares', 'reposts', 'total_interactions'];
    INS_ERR = '';
    const ins = toMap(await tryMetrics(m => H + '/' + p.id + '/insights?' + qs({ metric: m, access_token: token }), base));
    if (ins.views == null && INS_ERR) ins.views_error = INS_ERR.slice(0, 160);
    await addCrossViews(H, p.id, p.media_product_type === 'REELS' ? 'REELS' : '', ins, token);
    return {
      ext_id: String(p.id), posted_at: p.timestamp || null, kind: p.media_product_type === 'REELS' ? 'REELS' : (p.media_type || ''),
      caption: String(p.caption || '').slice(0, 500), permalink: p.permalink || '', thumb: p.thumbnail_url || (p.media_type === 'VIDEO' ? '' : p.media_url) || '',
      metrics: Object.assign({ likes: num(p.like_count), comments: num(p.comments_count) }, ins)
    };
  });
  return { followers: num(prof.followers_count), username: prof.username, avatar: prof.profile_picture_url || '', metrics: Object.assign({ posts_total: num(prof.media_count) }, acct), posts };
}

// Jumlah reaksi FB lewat insights (dipakai kalau field reactions tidak dikirim). Nilainya objek {like, love, ...}.
async function fbReactionsVia(id, edge, metric, token) {
  try {
    const d0 = ((await getJSON(GRAPH_FB + '/' + id + '/' + edge + '?' + qs({ metric, access_token: token }))).data || [])[0] || {};
    const v = d0.total_value ? d0.total_value.value : (d0.values && d0.values[0] ? d0.values[0].value : null);
    if (v && typeof v === 'object') return Object.values(v).reduce((t, x) => t + (Number(x) || 0), 0);
    if (typeof v === 'number') return v;
  } catch (e) { /* tidak ada izin / metrik */ }
  return null;
}
async function fbLikes(id, token) {
  try { const r = await getJSON(GRAPH_FB + '/' + id + '?' + qs({ fields: 'reactions.summary(total_count).limit(0)', access_token: token })); if (r.reactions && r.reactions.summary) return num(r.reactions.summary.total_count); } catch (e) { /* lanjut */ }
  try { const r = await getJSON(GRAPH_FB + '/' + id + '?' + qs({ fields: 'likes.summary(true).limit(0)', access_token: token })); if (r.likes && r.likes.summary) return num(r.likes.summary.total_count); } catch (e) { /* lanjut */ }
  return null;
}
async function statsFacebook(c, token) {
  const prof = await getJSON(GRAPH_FB + '/' + c.ext_id + '?' + qs({ fields: 'name,username,followers_count,fan_count,picture{url}', access_token: token }));
  const until = Math.floor(Date.now() / 1000), since = until - RANGE_DAYS * 86400;
  const acct = toMap(await tryMetrics(m => GRAPH_FB + '/' + c.ext_id + '/insights?' + qs({ metric: m, period: 'day', since: String(since), until: String(until), access_token: token }),
    ['page_media_view', 'page_post_engagements', 'page_views_total', 'page_follows']));
  const out = {};
  if (acct.page_media_view !== undefined) out.views = acct.page_media_view;
  if (acct.page_post_engagements !== undefined) out.total_interactions = acct.page_post_engagements;
  if (acct.page_views_total !== undefined) out.profile_views = acct.page_views_total;
  // Postingan Page. Coba beberapa jalur karena tiap jalur butuh izin berbeda; alasan gagal disimpan supaya kelihatan di app.
  const FULL = 'id,message,created_time,permalink_url,full_picture,shares,reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0)';
  const LITE = 'id,message,created_time,permalink_url,full_picture';
  let feed = null; const errs = [];
  for (const [edge, fields] of [['published_posts', FULL], ['posts', FULL], ['feed', FULL], ['posts', LITE], ['feed', LITE]]) {
    try { feed = await getJSON(GRAPH_FB + '/' + c.ext_id + '/' + edge + '?' + qs({ fields, limit: '50', access_token: token })); break; }
    catch (e) { errs.push(edge + ': ' + String(e.message || e).slice(0, 140)); }
  }
  const posts = await pool((feed && feed.data) || [], 6, async (p) => {
    const ins = toMap(await tryMetrics(m => GRAPH_FB + '/' + p.id + '/insights?' + qs({ metric: m, access_token: token }), ['post_media_view', 'post_clicks']));
    let likes = p.reactions && p.reactions.summary ? num(p.reactions.summary.total_count) : null;
    if (likes == null) likes = await fbReactionsVia(p.id, 'insights', 'post_reactions_by_type_total', token);
    if (likes == null) likes = await fbLikes(p.id, token);
    let comments = p.comments && p.comments.summary ? num(p.comments.summary.total_count) : null;
    if (comments == null) { try { const r = await getJSON(GRAPH_FB + '/' + p.id + '/comments?' + qs({ summary: 'true', filter: 'stream', limit: '0', access_token: token })); if (r.summary) comments = num(r.summary.total_count); } catch (e) { /* tidak ada izin */ } }
    const shares = p.shares ? num(p.shares.count) : 0;
    const m = { likes, comments, shares };
    if (ins.post_media_view !== undefined) m.views = ins.post_media_view;
    if (ins.post_clicks !== undefined) m.clicks = ins.post_clicks;
    m.total_interactions = (likes || 0) + (comments || 0) + (shares || 0);
    return { ext_id: String(p.id), posted_at: p.created_time || null, kind: p.full_picture ? 'POST' : 'TEXT', caption: String(p.message || '').slice(0, 500), permalink: p.permalink_url || '', thumb: p.full_picture || '', metrics: m };
  });
  // Reels Page (termasuk reels yang di-crosspost dari IG) sering tidak ikut di /posts, jadi diambil terpisah.
  let reels = [];
  const RF = ['id,description,created_time,permalink_url,picture,post_id,reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0)', 'id,description,created_time,permalink_url,picture,post_id', 'id,description,created_time,permalink_url'];
  for (const fields of RF) {
    try {
      reels = [];
      let next = GRAPH_FB + '/' + c.ext_id + '/video_reels?' + qs({ fields, limit: '25', access_token: token });
      for (let pg = 0; next && pg < 4; pg++) { const r = await getJSON(next); (r.data || []).forEach(x => reels.push(x)); next = r.paging && r.paging.next || null; }
      break;
    } catch (e) { if (fields === RF[RF.length - 1]) errs.push('reels: ' + String(e.message || e).slice(0, 140)); }
  }
  const byTail = new Map(posts.map(p => [p.ext_id.split('_').pop(), p])), merged = [];
  const reelPosts = (await pool(reels, 6, async (r) => {
    const plays = await fbReelPlays(r.id, token);
    const pid = r.post_id ? String(r.post_id).split('_').pop() : '';
    const same = byTail.get(String(r.id)) || (pid && byTail.get(pid));
    if (same) { // reel ini sudah ada sebagai postingan biasa: lengkapi saja
      same.kind = 'REEL'; merged.push(String(r.id));
      if (same.metrics.likes == null) { const lk = await fbReactionsVia(r.id, 'video_insights', 'post_video_likes_by_reaction_type', token); if (lk != null) { same.metrics.likes = lk; same.metrics.total_interactions = (same.metrics.total_interactions || 0) + lk; } }
      if (plays != null && !(same.metrics.views > plays)) same.metrics.views = plays;
      return null;
    }
    let likes = r.reactions && r.reactions.summary ? num(r.reactions.summary.total_count) : null;
    let comments = r.comments && r.comments.summary ? num(r.comments.summary.total_count) : null;
    let shares = null;
    // share (dan reaksi/komentar kalau belum ada) dibaca dari postingan milik reel ini
    for (const id of pid ? [c.ext_id + '_' + pid, pid] : []) {
      try {
        const po = await getJSON(GRAPH_FB + '/' + id + '?' + qs({ fields: 'shares,reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0)', access_token: token }));
        shares = po.shares ? num(po.shares.count) : 0;
        if (likes == null && po.reactions && po.reactions.summary) likes = num(po.reactions.summary.total_count);
        if (comments == null && po.comments && po.comments.summary) comments = num(po.comments.summary.total_count);
        break;
      } catch (e) { /* coba format id lain */ }
    }
    if (shares == null || likes == null || comments == null) {
      try {
        const d0 = ((await getJSON(GRAPH_FB + '/' + r.id + '/video_insights?' + qs({ metric: 'post_video_social_actions', access_token: token }))).data || [])[0] || {};
        const sa = d0.total_value ? d0.total_value.value : (d0.values && d0.values[0] ? d0.values[0].value : null);
        if (sa && typeof sa === 'object') { const up = {}; Object.keys(sa).forEach(k => { up[k.toUpperCase()] = sa[k]; }); Object.assign(sa, up); if (shares == null && sa.SHARE != null) shares = num(sa.SHARE); if (comments == null && sa.COMMENT != null) comments = num(sa.COMMENT); if (likes == null && sa.REACTION != null) likes = num(sa.REACTION); }
      } catch (e) { /* opsional */ }
    }
    if (likes == null && pid) likes = await fbReactionsVia(c.ext_id + '_' + pid, 'insights', 'post_reactions_by_type_total', token);
    if (likes == null) likes = await fbReactionsVia(r.id, 'video_insights', 'post_video_likes_by_reaction_type', token);
    if (likes == null) likes = await fbLikes(r.id, token);
    const m = { likes, comments, total_interactions: (likes || 0) + (comments || 0) + (shares || 0) };
    if (shares != null) m.shares = shares;
    if (plays != null) m.views = plays;
    const link = r.permalink_url ? (String(r.permalink_url).startsWith('http') ? r.permalink_url : 'https://www.facebook.com' + r.permalink_url) : '';
    return { ext_id: String(r.id), posted_at: r.created_time || null, kind: 'REEL', caption: String(r.description || '').slice(0, 500), permalink: link, thumb: r.picture || '', metrics: m };
  })).filter(Boolean);
  posts.push(...reelPosts);
  // hapus baris reel lama yang ternyata sama dengan postingan biasa (biar tidak dobel di beranda)
  if (merged.length && c.id) await rest('social_posts?conn_id=eq.' + encodeURIComponent(c.id) + '&ext_id=in.(' + merged.map(encodeURIComponent).join(',') + ')', { method: 'DELETE', headers: { Prefer: 'return=minimal' } }).catch(() => {});
  if (!posts.length && errs.length) out.posts_error = errs.join(' | ').slice(0, 400);
  return { followers: num(prof.followers_count != null ? prof.followers_count : prof.fan_count), username: prof.username || '', avatar: prof.picture && prof.picture.data ? prof.picture.data.url : '', metrics: out, posts };
}

async function statsThreads(c, token) {
  const fol = await getJSON(GRAPH_TH + '/' + c.ext_id + '/threads_insights?' + qs({ metric: 'followers_count', access_token: token }));
  const followers = metricVal((fol.data || []).find(x => x.name === 'followers_count'));
  const until = Math.floor(Date.now() / 1000), since = Math.max(1717200000, until - RANGE_DAYS * 86400);
  const acct = toMap(await tryMetrics(m => GRAPH_TH + '/' + c.ext_id + '/threads_insights?' + qs({ metric: m, since: String(since), until: String(until), access_token: token }), ['views', 'likes', 'replies', 'reposts', 'quotes']));
  if (acct.likes !== undefined || acct.replies !== undefined) acct.total_interactions = (acct.likes || 0) + (acct.replies || 0) + (acct.reposts || 0) + (acct.quotes || 0);
  let prof = {};
  try { prof = await getJSON(GRAPH_TH + '/me?' + qs({ fields: 'username,threads_profile_picture_url', access_token: token })); } catch (e) { /* opsional */ }
  const list = await getJSON(GRAPH_TH + '/' + c.ext_id + '/threads?' + qs({ fields: 'id,text,media_type,permalink,timestamp,thumbnail_url,media_url,is_quote_post', limit: '50', access_token: token })).catch(() => ({ data: [] }));
  const items = (list.data || []).filter(p => p.media_type !== 'REPOST_FACADE');
  const posts = await pool(items, 6, async (p) => {
    const ins = toMap(await tryMetrics(m => GRAPH_TH + '/' + p.id + '/insights?' + qs({ metric: m, access_token: token }), ['views', 'likes', 'replies', 'reposts', 'quotes', 'shares']));
    ins.total_interactions = (ins.likes || 0) + (ins.replies || 0) + (ins.reposts || 0) + (ins.quotes || 0);
    return { ext_id: String(p.id), posted_at: p.timestamp || null, kind: p.media_type || '', caption: String(p.text || '').slice(0, 500), permalink: p.permalink || '', thumb: p.thumbnail_url || (p.media_type === 'IMAGE' ? p.media_url : '') || '', metrics: ins };
  });
  return { followers, username: prof.username || c.username, avatar: prof.threads_profile_picture_url || '', metrics: acct, posts };
}

// Jumlahkan angka postingan 28 hari terakhir (TikTok & X tidak punya statistik akun per periode).
function sum28(posts, keys) {
  const since = Date.now() - RANGE_DAYS * DAY, out = {};
  posts.filter(p => p.posted_at && new Date(p.posted_at).getTime() >= since).forEach(p => keys.forEach(k => { if (p.metrics[k] != null) out[k] = (out[k] || 0) + Number(p.metrics[k]); }));
  return out;
}

async function statsTiktok(c, token) {
  const H = { Authorization: 'Bearer ' + token };
  const me = ((await ttJSON(TT + '/user/info/?' + qs({ fields: TT_USER_FIELDS }), { headers: H })).data || {}).user || {};
  const vl = await ttJSON(TT + '/video/list/?' + qs({ fields: 'id,title,video_description,create_time,cover_image_url,share_url,view_count,like_count,comment_count,share_count' }),
    { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, H), body: JSON.stringify({ max_count: 20 }) }).catch(() => ({ data: { videos: [] } }));
  const posts = ((vl.data || {}).videos || []).map(v => {
    const m = { views: num(v.view_count), likes: num(v.like_count), comments: num(v.comment_count), shares: num(v.share_count) };
    m.total_interactions = (m.likes || 0) + (m.comments || 0) + (m.shares || 0);
    return { ext_id: String(v.id), posted_at: v.create_time ? new Date(v.create_time * 1000).toISOString() : null, kind: 'VIDEO', caption: String(v.title || v.video_description || '').slice(0, 500), permalink: v.share_url || '', thumb: v.cover_image_url || '', metrics: m };
  });
  const acct = sum28(posts, ['views', 'likes', 'comments', 'shares', 'total_interactions']);
  return { followers: num(me.follower_count), username: me.username || c.username, avatar: me.avatar_url || '', metrics: Object.assign({ posts_total: num(me.video_count), likes_total: num(me.likes_count) }, acct), posts };
}

async function statsX(c, token) {
  const H = { headers: { Authorization: 'Bearer ' + token } };
  const me = (await xJSON(XAPI + '/users/me?' + qs({ 'user.fields': 'profile_image_url,public_metrics,username' }), H)).data || {};
  const pm = me.public_metrics || {};
  const tl = await xJSON(XAPI + '/users/' + c.ext_id + '/tweets?' + qs({ max_results: '20', exclude: 'retweets,replies', 'tweet.fields': 'created_at,public_metrics,attachments', expansions: 'attachments.media_keys', 'media.fields': 'preview_image_url,url,type' }), H).catch(() => ({ data: [] }));
  const media = {}; ((tl.includes || {}).media || []).forEach(m => { media[m.media_key] = m.preview_image_url || m.url || ''; });
  const posts = (tl.data || []).map(t => {
    const q = t.public_metrics || {};
    const m = { views: num(q.impression_count), likes: num(q.like_count), replies: num(q.reply_count), reposts: num(q.retweet_count), quotes: num(q.quote_count), saved: num(q.bookmark_count) };
    m.total_interactions = (m.likes || 0) + (m.replies || 0) + (m.reposts || 0) + (m.quotes || 0);
    const k = t.attachments && t.attachments.media_keys ? t.attachments.media_keys[0] : null;
    return { ext_id: String(t.id), posted_at: t.created_at || null, kind: k ? 'MEDIA' : 'TEXT', caption: String(t.text || '').slice(0, 500), permalink: 'https://x.com/' + (me.username || c.username) + '/status/' + t.id, thumb: k ? media[k] || '' : '', metrics: m };
  });
  const acct = sum28(posts, ['views', 'likes', 'replies', 'reposts', 'quotes', 'total_interactions']);
  return { followers: num(pm.followers_count), username: me.username || c.username, avatar: me.profile_image_url || '', metrics: Object.assign({ posts_total: num(pm.tweet_count) }, acct), posts };
}

const isoDur = (d) => { const m = String(d || '').match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/) || []; return (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0); };
async function statsYoutube(c, token) {
  const ch = ((await ytGet('/channels?' + qs({ part: 'snippet,statistics,contentDetails', id: c.ext_id }), token)).items || [])[0];
  if (!ch) throw new Error('Channel YouTube tidak ditemukan');
  const st = ch.statistics || {};
  const up = ch.contentDetails && ch.contentDetails.relatedPlaylists ? ch.contentDetails.relatedPlaylists.uploads : '';
  const pl = up ? await ytGet('/playlistItems?' + qs({ part: 'contentDetails', playlistId: up, maxResults: '50' }), token).catch(() => ({ items: [] })) : { items: [] };
  const ids = (pl.items || []).map(i => i.contentDetails.videoId).filter(Boolean);
  const vids = ids.length ? (await ytGet('/videos?' + qs({ part: 'snippet,statistics,contentDetails', id: ids.join(',') }), token)).items || [] : [];
  const posts = vids.map(v => {
    const s = v.statistics || {}, sec = isoDur(v.contentDetails && v.contentDetails.duration);
    const m = { views: num(s.viewCount), likes: num(s.likeCount), comments: num(s.commentCount) };
    m.total_interactions = (m.likes || 0) + (m.comments || 0);
    const short = sec > 0 && sec <= 180;
    const th = v.snippet.thumbnails || {};
    return { ext_id: String(v.id), posted_at: v.snippet.publishedAt || null, kind: short ? 'SHORT' : 'VIDEO', caption: String(v.snippet.title || '').slice(0, 500), permalink: short ? 'https://youtube.com/shorts/' + v.id : 'https://youtu.be/' + v.id, thumb: (th.medium || th.default || {}).url || '', metrics: m };
  });
  // 28 hari dari YouTube Analytics (kalau izin analytics diberikan); kalau gagal, jumlahkan dari video.
  let acct = null;
  try {
    const end = isoDay(Date.now() - DAY), start = isoDay(Date.now() - RANGE_DAYS * DAY);
    const r = await getJSON('https://youtubeanalytics.googleapis.com/v2/reports?' + qs({ ids: 'channel==MINE', startDate: start, endDate: end, metrics: 'views,likes,comments,shares,subscribersGained' }), { headers: { Authorization: 'Bearer ' + token } });
    const row = (r.rows || [])[0];
    if (row) { acct = { views: row[0], likes: row[1], comments: row[2], shares: row[3], subscribers_gained: row[4] }; acct.total_interactions = row[1] + row[2] + row[3]; }
  } catch (e) { /* opsional */ }
  if (!acct) acct = sum28(posts, ['views', 'likes', 'comments', 'total_interactions']);
  const th = ch.snippet.thumbnails || {};
  return { followers: st.hiddenSubscriberCount ? null : num(st.subscriberCount), username: (ch.snippet.customUrl || '').replace(/^@/, '') || c.username, avatar: (th.default || {}).url || '', metrics: Object.assign({ posts_total: num(st.videoCount), views_total: num(st.viewCount) }, acct), posts };
}

const STATS = { instagram: statsInstagram, facebook: statsFacebook, threads: statsThreads, tiktok: statsTiktok, x: statsX, youtube: statsYoutube };
// Postingan IG yang sudah keluar dari daftar terbaru tetap diperbarui angkanya (yang paling lama tidak diperbarui dulu),
// supaya views postingan lama tidak membeku di angka hari pertama.
async function refreshOldIg(c, token, s) {
  const H = igHost(c), seen = new Set((s.posts || []).map(p => p && p.ext_id));
  const old = (await rest('social_posts?select=ext_id,kind,caption,permalink,thumb,posted_at&conn_id=eq.' + encodeURIComponent(c.id) + '&posted_at=gte.' + isoDay(Date.now() - 180 * DAY) + '&order=updated_at.asc&limit=60', { method: 'GET' }) || [])
    .filter(p => !seen.has(p.ext_id)).slice(0, 30);
  const more = await pool(old, 6, async (p) => {
    try {
      const m = await getJSON(H + '/' + p.ext_id + '?' + qs({ fields: 'like_count,comments_count,thumbnail_url,media_url,media_type', access_token: token }));
      const ins = toMap(await tryMetrics(x => H + '/' + p.ext_id + '/insights?' + qs({ metric: x, access_token: token }), ['reach', 'views', 'saved', 'shares', 'reposts', 'total_interactions']));
      await addCrossViews(H, p.ext_id, p.kind, ins, token);
      return Object.assign({}, p, { thumb: m.thumbnail_url || (m.media_type === 'VIDEO' ? '' : m.media_url) || p.thumb || '', metrics: Object.assign({ likes: num(m.like_count), comments: num(m.comments_count) }, ins) });
    } catch (e) { return null; }
  });
  s.posts = (s.posts || []).concat(more.filter(Boolean));
}

// Riwayat views harian per postingan (metrics.vh = {YYYY-MM-DD: views}, 10 hari terakhir),
// dipakai app untuk mendeteksi postingan lama yang tiba-tiba naik (trending).
async function addViewHistory(c, posts) {
  const ids = posts.filter(p => p && p.ext_id).map(p => p.ext_id);
  const prev = new Map();
  for (let i = 0; i < ids.length; i += 40) {
    const part = ids.slice(i, i + 40).map(x => '"' + String(x).replace(/"/g, '') + '"').join(',');
    const rows = await rest('social_posts?select=ext_id,metrics&conn_id=eq.' + encodeURIComponent(c.id) + '&ext_id=in.(' + encodeURIComponent(part) + ')', { method: 'GET' }) || [];
    rows.forEach(r => prev.set(r.ext_id, (r.metrics && r.metrics.vh) || {}));
  }
  const today = isoDay(Date.now()), cut = isoDay(Date.now() - 10 * DAY);
  posts.forEach(p => {
    if (!p || !p.metrics || p.metrics.views == null) return;
    const vh = Object.assign({}, prev.get(p.ext_id) || {});
    vh[today] = num(p.metrics.views);
    Object.keys(vh).forEach(d => { if (d < cut) delete vh[d]; });
    p.metrics.vh = vh;
  });
}

async function syncConnection(c) {
  const token = await maybeRefresh(c);
  INS_ERR = '';
  const s = await STATS[c.platform](c, token);
  if (c.platform === 'instagram') await refreshOldIg(c, token, s).catch(() => {});
  if (c.platform === 'instagram') await addFbCrosspost(c, token, s).catch(e => { s.metrics = Object.assign({}, s.metrics, { fb_link_error: String(e.message || e).slice(0, 150) }); });
  // Kalau tidak ada satu pun angka views (akun maupun postingan), simpan alasannya supaya kelihatan di app.
  const anyViews = (s.metrics && s.metrics.views != null) || (s.posts || []).some(p => p && p.metrics && p.metrics.views != null);
  if (!anyViews && INS_ERR) {
    let why = INS_ERR;
    // Token Facebook: cek izin yang benar-benar diberikan ke token, supaya ketahuan izin mana yang kurang.
    if (/graph\.facebook/.test(c.platform === 'instagram' ? igHost(c) : GRAPH_FB) && process.env.META_APP_ID && process.env.META_APP_SECRET) {
      try {
        const d = (await getJSON(GRAPH_FB + '/debug_token?' + qs({ input_token: token, access_token: process.env.META_APP_ID + '|' + process.env.META_APP_SECRET }))).data || {};
        const sc = (d.scopes || []).join(', ');
        why += ' · izin token: ' + (sc || '-') + (d.is_valid === false ? ' · token tidak berlaku' : '') + (d.app_id && d.app_id !== process.env.META_APP_ID ? ' · token dari app lain' : '')
          + (d.issued_at ? ' · token dibuat ' + new Date(d.issued_at * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : '')
          + (c.platform === 'instagram' && process.env.INSTAGRAM_CONFIG_ID ? ' · config …' + String(process.env.INSTAGRAM_CONFIG_ID).slice(-4) : '');
      } catch (e) { why += ' · cek izin gagal: ' + String(e.message || e).slice(0, 80); }
    }
    s.metrics = Object.assign({}, s.metrics, { views_error: why.slice(0, 400) });
  }
  const now = new Date().toISOString();
  await upsert('social_stats', 'conn_id,day', [{ conn_id: c.id, owner_id: c.owner_id, day: isoDay(Date.now()), followers: s.followers, metrics: s.metrics, updated_at: now }]);
  if (s.posts && s.posts.length) await addViewHistory(c, s.posts).catch(() => {});
  if (s.posts && s.posts.length) await upsert('social_posts', 'conn_id,ext_id', s.posts.filter(p => p && !p.error).map(p => Object.assign({ conn_id: c.id, owner_id: c.owner_id, updated_at: now }, p)));
  await patch('social_connections', 'id=eq.' + encodeURIComponent(c.id), Object.assign({ last_synced_at: now, last_error: null }, s.avatar ? { avatar_url: s.avatar } : {}));
  return { id: c.id, platform: c.platform, followers: s.followers, username: s.username || c.username, metrics: s.metrics, posts: (s.posts || []).length };
}

/* ---------- Notifikasi Telegram (v8). Aktif hanya kalau TELEGRAM_BOT_TOKEN & TELEGRAM_CHAT_ID diisi. ---------- */
const alertsOn = () => !!(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) || !!process.env.SUPABASE_SERVICE_ROLE_KEY;
async function sendTelegram(text) {
  const r = await fetch('https://api.telegram.org/bot' + process.env.TELEGRAM_BOT_TOKEN + '/sendMessage', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: process.env.TELEGRAM_CHAT_ID, text: String(text).slice(0, 3500), disable_web_page_preview: true }),
  });
  if (!r.ok) throw new Error('Telegram ' + r.status);
}
// Pop-up web push ke semua perangkat yang sudah berlangganan (tabel push_subscriptions, lihat supabase/upgrade_v9.sql).
async function pushOne(s, payload) {
  const r = await fetch(s.endpoint, {
    method: 'POST',
    headers: {
      TTL: '86400', Urgency: 'normal', 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream',
      Authorization: vapidHeader(new URL(s.endpoint).origin),
    },
    body: encryptPush(s.p256dh, s.auth, JSON.stringify(payload)),
  });
  console.log('push', r.status, new URL(s.endpoint).host);
  if (!r.ok) console.log('push body:', (await r.text().catch(() => '')).slice(0, 200));
  // Langganan sudah tidak berlaku (dihapus atau dimatikan di HP): buang dari daftar.
  if (r.status === 404 || r.status === 410) await rest('push_subscriptions?endpoint=eq.' + encodeURIComponent(s.endpoint), { method: 'DELETE', headers: { Prefer: 'return=minimal' } }).catch(() => {});
  if (!r.ok) throw new Error('Push ' + r.status);
  return true;
}
async function pushTo(subs, payload) {
  const out = await pool(subs, 5, (s) => pushOne(s, payload));
  return out.filter((x) => x === true).length;
}
async function sendPush(payload) {
  const subs = await rest('push_subscriptions?select=endpoint,p256dh,auth', { method: 'GET' }).catch(() => null);
  return subs && subs.length ? pushTo(subs, payload) : 0;
}
// Satu kiriman ke semua kanal yang terpasang (Telegram dan pop-up HP). Dianggap terkirim kalau salah satu berhasil.
async function sendAlert(text) {
  const lines = String(text).split('\n');
  let ok = false;
  if (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) {
    try { await sendTelegram(text); ok = true; } catch (e) { console.log('telegram:', e.message); }
  }
  try {
    const n = await sendPush({ title: lines[0].slice(0, 120), body: lines.slice(1).join(' ').slice(0, 300) || 'Asisten Algo', url: '/', tag: 'algo-' + Date.now() });
    if (n > 0) ok = true;
  } catch (e) { console.log('push:', e.message); }
  return ok;
}
// Sekali kirim per kunci (tabel alert_log, lihat supabase/upgrade_v8.sql). Batas jumlah kirim per putaran supaya tidak banjir.
async function alertOnce(key, text, budget) {
  if (budget.n <= 0) return false;
  const seen = await rest('alert_log?select=key&key=eq.' + encodeURIComponent(key), { method: 'GET' }).catch(() => null);
  if (seen === null || seen.length) return false; // tabel belum ada atau sudah pernah dikirim
  budget.n--;
  if (!(await sendAlert(text))) return false; // belum ada kanal yang berhasil: coba lagi di putaran berikutnya
  await upsert('alert_log', 'key', [{ key, sent_at: new Date().toISOString() }]);
  return true;
}
async function checkAlerts() {
  const budget = { n: 5 };
  const day = isoDay(Date.now());
  const VIEWS = Number(process.env.ALERT_VIEWS || 10000);
  const conns = await rest('social_connections?select=id,platform,username,name,last_error,token_expires_at', { method: 'GET' }) || [];
  const byId = new Map(conns.map(c => [c.id, c]));
  const nm = c => (c.username ? '@' + c.username : (c.name || 'akun')) + ' (' + c.platform + ')';
  // 1) sambungan bermasalah atau token hampir habis
  for (const c of conns) {
    if (c.last_error) await alertOnce('err:' + c.id + ':' + day, '⚠️ ' + nm(c) + ' gagal diperbarui: ' + c.last_error + '\nBuka Atur lalu ketuk Perbarui.', budget);
    if (c.token_expires_at && new Date(c.token_expires_at) - Date.now() < 7 * 864e5)
      await alertOnce('token:' + c.id + ':' + day, '⏳ Sambungan ' + nm(c) + ' habis ' + new Date(c.token_expires_at).toISOString().slice(0, 10) + '. Sambungkan ulang di Atur.', budget);
  }
  // 2) trending: postingan 7 hari terakhir yang views-nya sudah lewat ambang
  const since = encodeURIComponent(new Date(Date.now() - 7 * 864e5).toISOString());
  const posts = await rest('social_posts?select=conn_id,ext_id,caption,permalink,metrics&posted_at=gte.' + since + '&limit=500', { method: 'GET' }) || [];
  for (const p of posts) {
    const v = Number((p.metrics || {}).views || 0);
    const c = byId.get(p.conn_id);
    if (!c || v < VIEWS) continue;
    await alertOnce('viral:' + p.conn_id + ':' + p.ext_id, '🔥 Trending: ' + nm(c) + ' tembus ' + v.toLocaleString('id-ID') + ' views\n' + String(p.caption || '').slice(0, 120) + (p.permalink ? '\n' + p.permalink : ''), budget);
  }
  // 3) akun turun: followers 7 hari terakhir turun cukup besar (minimal 5 orang atau 2%)
  const ago = isoDay(Date.now() - 7 * 864e5);
  const stats = await rest('social_stats?select=conn_id,day,followers&day=gte.' + ago + '&order=day.asc&limit=2000', { method: 'GET' }) || [];
  const per = new Map();
  stats.forEach(x => { if (x.followers == null) return; const a = per.get(x.conn_id) || []; a.push(x); per.set(x.conn_id, a) });
  for (const [cid, a] of per) {
    const c = byId.get(cid);
    if (!c || a.length < 2) continue;
    const first = a[0].followers, last = a[a.length - 1].followers, drop = first - last;
    if (drop >= Math.max(5, first * 0.02))
      await alertOnce('turun:' + cid + ':' + day, '📉 Followers ' + nm(c) + ' turun ' + drop + ' dalam 7 hari (' + first + ' → ' + last + ').', budget);
  }
}

const PUBLIC_COLS = 'id,platform,ext_id,username,name,avatar_url,created_at,token_expires_at,last_synced_at,last_error';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const back = (q) => { res.statusCode = 302; res.setHeader('Location', baseUrl(req) + '/?' + qs(q) + '#pengaturan'); res.end(); };

  try {
    /* ---- 1) Callback dari Meta (GET ?code=...&state=...) ---- */
    if (req.method === 'GET') {
      const q = req.query || {};
      if (!q.code && !q.error && !q.state) return res.status(200).json({ ok: true, configured: configured() });
      const st = readState(q.state);
      if (!st) return back({ social_err: 'Sesi sambung kedaluwarsa. Coba sambungkan lagi.' });
      if (q.error) return back({ social_err: 'Dibatalkan: ' + (q.error_description || q.error_reason || q.error) });
      const code = String(q.code).replace(/#_$/, '');
      const n = await FINISH[st.p](code, redirectUri(req), st.uid, String(q.state));
      // Langsung tarik angka pertama untuk sambungan baru (maks ~15 detik), sisanya diambil jadwal otomatis.
      try {
        const fresh = await rest('social_connections?select=*&owner_id=eq.' + encodeURIComponent(st.uid) + '&platform=eq.' + encodeURIComponent(st.p) + '&last_synced_at=is.null&limit=5', { method: 'GET' }) || [];
        await Promise.race([pool(fresh, 3, async (c) => { try { await syncConnection(c); } catch (e) { await patch('social_connections', 'id=eq.' + encodeURIComponent(c.id), { last_error: String(e.message || e).slice(0, 200) }).catch(() => {}); } }), sleep(15000)]);
      } catch (e) { /* jadwal otomatis yang lanjutkan */ }
      return back({ social_ok: st.p, n: String(n) });
    }

    if (req.method !== 'POST') return res.status(405).json({ error: 'Metode tidak didukung' });
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});

    /* ---- Pemicu berkala (Supabase pg_cron tiap 5 menit). Tanpa login: hanya menarik statistik sambungan yang sudah lebih dari 1 jam. ---- */
    if (body.action === 'pump') {
      const t0 = Date.now();
      let synced = 0;
      if (alertsOn()) await checkAlerts().catch(e => console.log('alerts:', e.message));
      // Biasa: tiap ~1 jam. X: tiap X_SYNC_HOURS jam (default 24) karena X API bayar per data.
      const ago = (h) => encodeURIComponent(new Date(Date.now() - h * 3600 * 1000 + 5 * 60 * 1000).toISOString());
      const xh = SYNC_HOURS().x;
      const stale = await rest('social_connections?select=*&or=(last_synced_at.is.null,and(platform.neq.x,last_synced_at.lt.' + ago(1) + '),and(platform.eq.x,last_synced_at.lt.' + ago(xh) + '))&order=last_synced_at.asc.nullsfirst&limit=4', { method: 'GET' }) || [];
      // Satu sambungan per waktu, dibatasi PER_CONN_MS. Akun yang sinkronnya lama (banyak panggilan API) butuh waktu panjang,
      // jadi batasnya tidak boleh terlalu kecil. Sambungan yang macet dicatat sebagai error dan urutannya bergeser ke belakang.
      const PER_CONN_MS = 45000;
      await pool(stale, 1, async (c) => {
        if (Date.now() - t0 > 10000) return; // jangan mulai sambungan baru setelah 10 dtk (batas fungsi 60 dtk)
        // Tandai waktu mulai dulu: sambungan yang macet tidak lagi selalu jadi urutan pertama di antrian berikutnya.
        await patch('social_connections', 'id=eq.' + encodeURIComponent(c.id), { last_synced_at: new Date().toISOString() }).catch(() => {});
        let timer;
        try {
          await Promise.race([
            syncConnection(c),
            new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('Waktu habis (' + PER_CONN_MS / 1000 + ' dtk)')), PER_CONN_MS); }),
          ]);
          synced++;
        } catch (e) {
          await patch('social_connections', 'id=eq.' + encodeURIComponent(c.id), { last_error: String(e.message || e).slice(0, 200) }).catch(() => {});
        } finally { clearTimeout(timer); }
      });
      return res.status(200).json({ ok: true, synced });
    }

    const cfg = configured();
    const user = await userFromRequest(req);
    if (!user) return res.status(401).json({ error: 'Belum masuk' });
    const team = await teamOf(user);
    if (body.action === 'me') return res.status(200).json({ role: team.role, email: user.email, adminEmail: team.role === 'none' ? '' : team.adminEmail });
    if (team.role === 'none') return res.status(403).json({ error: 'Email ini belum didaftarkan admin.' });
    /* ---- Notifikasi pop-up HP (web push) ---- */
    if (body.action === 'pushSub') {
      const sub = body.sub || {}; const ep = String(sub.endpoint || ''); const keys = sub.keys || {};
      if (!/^https:\/\//.test(ep) || ep.length > 2000 || !keys.p256dh || !keys.auth) return res.status(400).json({ error: 'Data notifikasi tidak lengkap.' });
      await upsert('push_subscriptions', 'endpoint', [{ endpoint: ep, user_id: user.id, p256dh: String(keys.p256dh).slice(0, 200), auth: String(keys.auth).slice(0, 100) }]);
      return res.status(200).json({ ok: true });
    }
    if (body.action === 'pushOff') {
      const ep = String(body.endpoint || '');
      await rest('push_subscriptions?endpoint=eq.' + encodeURIComponent(ep) + '&user_id=eq.' + encodeURIComponent(user.id), { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      return res.status(200).json({ ok: true });
    }
    if (body.action === 'pushTest') {
      const subs = await rest('push_subscriptions?select=endpoint,p256dh,auth&user_id=eq.' + encodeURIComponent(user.id), { method: 'GET' }) || [];
      const sent = subs.length ? await pushTo(subs, { title: 'Asisten Algo: tes notifikasi', body: 'Kalau kamu lihat ini, notifikasi HP sudah jalan.', url: '/', tag: 'algo-test' }) : 0;
      return res.status(200).json({ sent, total: subs.length });
    }
    const isAdmin = team.role === 'admin';
    // User boleh tambah akun (start) dan perbarui (sync); putus akun & kelola anggota cuma admin.
    const ADMIN_ONLY = ['disconnect', 'members', 'addMember', 'removeMember'];
    if (!isAdmin && ADMIN_ONLY.includes(body.action)) return res.status(403).json({ error: 'Hanya admin yang bisa melakukan ini.' });
    const mine = '&owner_id=eq.' + team.adminId;

    /* ---- Tim: anggota ---- */
    if (body.action === 'members') {
      const rows = await rest('team_members?select=email,role,added_at&order=added_at', { method: 'GET' });
      return res.status(200).json({ members: rows || [] });
    }
    if (body.action === 'addMember') {
      const em = lc(body.email);
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) return res.status(400).json({ error: 'Email tidak valid' });
      if (em === lc(team.adminEmail)) return res.status(400).json({ error: 'Itu email admin' });
      await upsert('team_members', 'email', [{ email: em, role: 'user' }]);
      return res.status(200).json({ ok: true });
    }
    if (body.action === 'removeMember') {
      await rest('team_members?role=eq.user&email=eq.' + encodeURIComponent(lc(body.email)), { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      return res.status(200).json({ ok: true });
    }

    /* ---- Tim: laporan bersama ---- */
    if (body.action === 'reports') {
      const rows = await rest('team_reports?select=id,data,deleted,updated_by,updated_at&order=updated_at', { method: 'GET' });
      return res.status(200).json({ reports: rows || [] });
    }
    if (body.action === 'saveReports') {
      const list = Array.isArray(body.reports) ? body.reports.slice(0, 50) : [];
      const meta = list.find(r => r && r.id === '__meta');
      if (meta && !isAdmin) {
        const cur = (await rest('team_reports?select=data&id=eq.__meta', { method: 'GET' }) || [])[0];
        meta.data = Object.assign({}, meta.data, { connAkun: cur && cur.data ? cur.data.connAkun || {} : {} });
      }
      const rows = list.filter(r => r && typeof r.id === 'string' && r.id.length < 80 && r.data && typeof r.data === 'object')
        .map(r => ({ id: r.id, data: r.data, deleted: !!r.deleted, updated_by: lc(user.email), updated_at: new Date().toISOString() }));
      if (rows.length) await upsert('team_reports', 'id', rows);
      return res.status(200).json({ ok: true, n: rows.length });
    }

    /* ---- 2) Mulai sambung: kirim balik URL login platform ---- */
    if (body.action === 'start') {
      const p = PLATFORMS[body.platform];
      if (!p) return res.status(400).json({ error: 'Platform tidak dikenal' });
      if (!cfg[body.platform]) return res.status(400).json({ error: 'Kunci app ' + body.platform + ' belum diisi di Vercel' });
      // Sambungan selalu disimpan atas nama admin, siapa pun yang menambahkan, supaya semua tim melihatnya.
      const state = signState({ uid: team.adminId || user.id, p: body.platform, ts: Date.now(), n: crypto.randomBytes(8).toString('hex') });
      return res.status(200).json({ url: p.authorize(p.id(), redirectUri(req), state) });
    }

    /* ---- 3) Daftar sambungan (tanpa token) ---- */
    if (body.action === 'list') {
      const rows = await rest('social_connections?select=' + PUBLIC_COLS + mine + '&order=platform,created_at', { method: 'GET' });
      return res.status(200).json({ configured: cfg, connections: rows || [] });
    }

    /* ---- 4) Tarik statistik (semua, atau satu sambungan lewat body.id) ---- */
    if (body.action === 'sync') {
      const rows = await rest('social_connections?select=*' + mine + (body.id ? '&id=eq.' + encodeURIComponent(body.id) : ''), { method: 'GET' }) || [];
      const results = await pool(rows, 3, async (c) => {
        try { return await syncConnection(c); }
        catch (e) {
          const msg = String(e.message || e).slice(0, 200);
          await patch('social_connections', 'id=eq.' + encodeURIComponent(c.id), { last_error: msg }).catch(() => {});
          return { id: c.id, platform: c.platform, error: msg };
        }
      });
      return res.status(200).json({ results, at: new Date().toISOString() });
    }

    /* ---- 5) Baca statistik tersimpan (riwayat harian + postingan) ---- */
    if (body.action === 'stats') {
      const days = Math.min(365, Number(body.days) || 90);
      const since = isoDay(Date.now() - days * DAY);
      const [daily, posts] = await Promise.all([
        rest('social_stats?select=conn_id,day,followers,metrics' + mine + '&day=gte.' + since + '&order=day', { method: 'GET' }),
        rest('social_posts?select=conn_id,ext_id,posted_at,kind,caption,permalink,thumb,metrics,updated_at' + mine + '&order=posted_at.desc&limit=3000', { method: 'GET' })
      ]);
      return res.status(200).json({ daily: daily || [], posts: posts || [] });
    }

    /* ---- 7b) Cek mentah ke IG: cari postingan lewat kata di caption, tampilkan angka asli tiap metrik ---- */
    if (body.action === 'probe') {
      const c = ((await rest('social_connections?select=*' + mine + '&id=eq.' + encodeURIComponent(body.id || ''), { method: 'GET' })) || [])[0];
      if (!c || c.platform !== 'instagram') return res.status(400).json({ error: 'Pilih akun Instagram' });
      const token = await maybeRefresh(c), H = igHost(c), uid = igLegacy(c) ? 'me' : c.ext_id;
      const q = String(body.q || '').toLowerCase().trim();
      const out = { host: H.includes('graph.instagram') ? 'instagram-login' : 'facebook-login', total: 0, pinned: [], matches: [] };
      try { const pr = await getJSON(H + '/' + uid + '?' + qs({ fields: 'media_count', access_token: token })); out.media_count = pr.media_count; } catch (e) { out.profile_error = String(e.message || e).slice(0, 200); }
      let next = H + '/' + uid + '/media?' + qs({ fields: 'id,caption,media_product_type,media_type,timestamp,permalink,like_count,comments_count', limit: '25', access_token: token });
      const all = [];
      for (let pg = 0; next && pg < 8; pg++) {
        try { const r = await getJSON(next); (r.data || []).forEach(x => all.push(x)); next = r.paging && r.paging.next || null; }
        catch (e) { out.list_error = String(e.message || e).slice(0, 200); break; }
      }
      out.total = all.length;
      try { const pg = await fbPageFor(c, token); if (!pg) out.fb = 'Facebook Page tidak ditemukan/ tidak diizinkan'; else { const fr = await fbReelsOf(pg); out.fb = 'Page: ' + (pg.name || pg.id) + ' · reels FB terbaca: ' + fr.length; const hitF = fr.filter(f => !q || String(f.description || '').toLowerCase().includes(q)).slice(0, 3); for (const f of hitF) out.fb += '\n  FB ' + String(f.created_time).slice(0, 16) + ' · ' + String(f.description || '').slice(0, 50) + ' · plays: ' + (await fbReelPlays(f.id, pg.access_token)); } } catch (e) { out.fb = 'ERROR baca Facebook Page: ' + String(e.message || e).slice(0, 160); }
      out.oldest = all.length ? all[all.length - 1].timestamp : null;
      const hit = all.filter(x => !q || String(x.caption || '').toLowerCase().includes(q)).slice(0, 5);
      for (const x of hit) {
        const row = { id: x.id, date: x.timestamp, type: x.media_product_type + '/' + x.media_type, caption: String(x.caption || '').slice(0, 80), likes: x.like_count, comments: x.comments_count, link: x.permalink, metrics: {} };
        for (const m of ['views', 'reach', 'crossposted_views', 'facebook_views', 'total_views', 'plays', 'ig_reels_aggregated_all_plays_count']) {
          try { const r = await getJSON(H + '/' + x.id + '/insights?' + qs({ metric: m, access_token: token })); const v = toMap(r.data || []); row.metrics[m] = v[m] != null ? v[m] : '(kosong)'; }
          catch (e) { row.metrics[m] = 'ERROR: ' + String(e.message || e).slice(0, 90); }
        }
        const st = ((await rest('social_posts?select=metrics,updated_at&conn_id=eq.' + encodeURIComponent(c.id) + '&ext_id=eq.' + encodeURIComponent(x.id), { method: 'GET' })) || [])[0];
        row.stored = st ? { views: st.metrics && st.metrics.views, updated_at: st.updated_at } : 'TIDAK ADA DI DATABASE';
        out.matches.push(row);
      }
      return res.status(200).json(out);
    }

    /* ---- 8) Putuskan sambungan ---- */
    if (body.action === 'disconnect') {
      await rest('social_connections?id=eq.' + encodeURIComponent(body.id) + mine, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      return res.status(200).json({ ok: true });
    }

    return res.status(400).json({ error: 'Aksi tidak dikenal' });
  } catch (e) {
    const msg = String(e && e.message || e).slice(0, 300);
    if (req.method === 'GET') return back({ social_err: msg });
    return res.status(500).json({ error: msg });
  }
}
