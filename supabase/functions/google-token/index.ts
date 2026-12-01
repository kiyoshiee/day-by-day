// Supabase Edge Function "google-token": stały dostęp do Kalendarza Google bez ponownego podpinania.
//
// Przeglądarka dostaje od Google jednorazowy kod (logowanie w okienku), a ta funkcja wymienia go
// na klucz odświeżania (refresh token) i trzyma go w tabeli google_tokens – poza zasięgiem
// przeglądarki. Gdy dostęp (ważny ok. godzinę) wygaśnie, aplikacja prosi tu o nowy.
//
// Wymagane sekrety (Supabase → Edge Functions → Secrets):
//   GOOGLE_CLIENT_ID      – ten sam Client ID co w js/config.js
//   GOOGLE_CLIENT_SECRET  – tajny klucz klienta z Google Cloud (nigdy nie trafia do przeglądarki)
// SUPABASE_URL, SUPABASE_ANON_KEY i SUPABASE_SERVICE_ROLE_KEY Supabase dodaje sam.

import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const ALLOWED = [/^https:\/\/kiyoshiee\.github\.io$/, /^http:\/\/localhost(:\d+)?$/, /^http:\/\/127\.0\.0\.1(:\d+)?$/];
const cors = (origin: string | null) => ({
  'Access-Control-Allow-Origin': origin && ALLOWED.some((re) => re.test(origin)) ? origin : 'https://kiyoshiee.github.io',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  Vary: 'Origin',
});

const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token';

Deno.serve(async (req) => {
  const headers = { ...cors(req.headers.get('origin')), 'Content-Type': 'application/json' };
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  if (req.method !== 'POST') return reply({ error: 'method' }, 405);

  // Kto pyta: zalogowany użytkownik aplikacji (token Supabase z nagłówka)
  const url = Deno.env.get('SUPABASE_URL')!;
  const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const { data: { user } } = await asUser.auth.getUser();
  if (!user) return reply({ error: 'auth' }, 401);

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const clientId = Deno.env.get('GOOGLE_CLIENT_ID');
  const secret = Deno.env.get('GOOGLE_CLIENT_SECRET');
  if (!clientId || !secret) return reply({ error: 'not_configured' }, 500);

  let body: { action?: string; code?: string } = {};
  try { body = await req.json(); } catch { /* puste */ }

  const google = async (params: Record<string, string>) => {
    const r = await fetch(GOOGLE_TOKEN, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: clientId, client_secret: secret, ...params }) });
    return { ok: r.ok, json: await r.json() };
  };
  const stored = async () => (await admin.from('google_tokens').select('refresh_token').eq('user_id', user.id).maybeSingle()).data?.refresh_token as string | undefined;

  if (body.action === 'exchange') {
    if (!body.code) return reply({ error: 'code' }, 400);
    // 'postmessage' = kod z okienka Google Identity Services (bez osobnego adresu przekierowania)
    const { ok, json } = await google({ code: body.code, grant_type: 'authorization_code', redirect_uri: 'postmessage' });
    if (!ok) return reply({ error: json.error || 'exchange' }, 400);
    if (json.refresh_token) {
      const { error } = await admin.from('google_tokens').upsert({ user_id: user.id, refresh_token: json.refresh_token, updated_at: new Date().toISOString() });
      if (error) return reply({ error: 'store', detail: error.message }, 500);
    }
    return reply({ access_token: json.access_token, expires_in: json.expires_in, saved: !!json.refresh_token || !!(await stored()) });
  }

  if (body.action === 'refresh') {
    const rt = await stored();
    if (!rt) return reply({ error: 'none' }, 404);
    const { ok, json } = await google({ refresh_token: rt, grant_type: 'refresh_token' });
    if (!ok) {
      // Klucz cofnięty w koncie Google albo wygasły: usuwamy go, aplikacja poprosi o ponowne połączenie
      if (json.error === 'invalid_grant') await admin.from('google_tokens').delete().eq('user_id', user.id);
      return reply({ error: json.error || 'refresh' }, json.error === 'invalid_grant' ? 404 : 400);
    }
    return reply({ access_token: json.access_token, expires_in: json.expires_in });
  }

  if (body.action === 'disconnect') {
    const rt = await stored();
    if (rt) await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(rt)}`, { method: 'POST' }).catch(() => {});
    await admin.from('google_tokens').delete().eq('user_id', user.id);
    return reply({ ok: true });
  }

  return reply({ error: 'action' }, 400);
});
