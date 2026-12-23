// Web Push (notifikasi pop-up di HP / laptop) tanpa paket luar. Standar: RFC 8291 (enkripsi aes128gcm) + RFC 8292 (VAPID).
// Kunci VAPID TIDAK disimpan di mana pun: diturunkan dari SUPABASE_SERVICE_ROLE_KEY (HMAC), jadi tidak perlu env baru.
// Akibatnya kalau service-role key diganti, kunci VAPID ikut berubah dan notifikasi di perangkat harus diaktifkan ulang.
import crypto from 'node:crypto';

const b64u = (buf) => Buffer.from(buf).toString('base64url');
const fromB64u = (s) => Buffer.from(String(s), 'base64url');

let cached = null;
export function vapidKeys() {
  if (cached) return cached;
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!secret) return null;
  const d = crypto.createHmac('sha256', secret).update('asisten-algo-webpush-vapid-v1').digest();
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.setPrivateKey(d);
  const pub = ecdh.getPublicKey(); // 65 byte, tidak dikompres
  const jwk = { kty: 'EC', crv: 'P-256', d: b64u(d), x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)) };
  cached = { pub: b64u(pub), key: crypto.createPrivateKey({ key: jwk, format: 'jwk' }) };
  return cached;
}

// Kunci publik untuk browser (dipakai saat berlangganan). Aman dibagikan.
export function vapidPublicKey() {
  const k = vapidKeys();
  return k ? k.pub : '';
}

// Header Authorization untuk satu layanan push (aud = origin endpoint, mis. https://web.push.apple.com).
export function vapidHeader(aud) {
  const k = vapidKeys();
  if (!k) throw new Error('VAPID belum siap');
  const head = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const claims = b64u(JSON.stringify({
    aud,
    exp: Math.floor(Date.now() / 1000) + 12 * 3600,
    sub: 'https://algo-creative-hub.vercel.app',
  }));
  const input = head + '.' + claims;
  const sig = crypto.sign('sha256', Buffer.from(input), { key: k.key, dsaEncoding: 'ieee-p1363' });
  return 'vapid t=' + input + '.' + b64u(sig) + ', k=' + k.pub;
}

// Enkripsi payload untuk satu langganan (p256dh = kunci browser, auth = rahasia 16 byte).
export function encryptPush(p256dh, authS, plain) {
  const ua = fromB64u(p256dh);
  const authSecret = fromB64u(authS);
  const as = crypto.createECDH('prime256v1');
  as.generateKeys();
  const asPub = as.getPublicKey();
  const ecdhSecret = as.computeSecret(ua);
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'), ua, asPub]);
  const ikm = Buffer.from(crypto.hkdfSync('sha256', ecdhSecret, authSecret, keyInfo, 32));
  const salt = crypto.randomBytes(16);
  const cek = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
  const nonce = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
  const c = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const enc = Buffer.concat([c.update(Buffer.concat([Buffer.from(plain), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const rs = Buffer.alloc(4);
  rs.writeUInt32BE(4096);
  return Buffer.concat([salt, rs, Buffer.from([asPub.length]), asPub, enc]);
}
