// Public, non-sensitive deployment diagnostic.
// Never return secret values from this endpoint.
export default async function handler(req, res) {
  const configured = {
    supabaseUrl: Boolean(process.env.SUPABASE_URL),
    supabaseAnonKey: Boolean(process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY),
    supabaseServiceRoleKey: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
    appBaseUrl: Boolean(process.env.APP_BASE_URL),
    instagramApp: Boolean((process.env.INSTAGRAM_CONFIG_ID && process.env.META_APP_ID && process.env.META_APP_SECRET) || (process.env.INSTAGRAM_APP_ID && process.env.INSTAGRAM_APP_SECRET)),
    facebookApp: Boolean(process.env.META_APP_ID && process.env.META_APP_SECRET),
    threadsApp: Boolean(process.env.THREADS_APP_ID && process.env.THREADS_APP_SECRET),
    tiktokApp: Boolean(process.env.TIKTOK_CLIENT_KEY && process.env.TIKTOK_CLIENT_SECRET),
    xApp: Boolean(process.env.X_CLIENT_ID && process.env.X_CLIENT_SECRET),
    youtubeApp: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)
  };
  // Aplikasi sekarang cukup butuh URL + anon key. Service-role key baru dipakai nanti untuk OAuth/sinkron server.
  const ready = configured.supabaseUrl && configured.supabaseAnonKey;
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({
    app: 'ALGO CREATIVE HUB',
    backend: ready ? 'environment_configured' : 'setup_required',
    configured,
    note: 'This endpoint checks configuration only. It does not indicate that social platform OAuth or sync is active.'
  });
}
