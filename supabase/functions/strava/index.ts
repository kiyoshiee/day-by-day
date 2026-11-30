// Supabase Edge Function "strava": połączenie ze Stravą i automatyczny import biegów i jazd rowerem.
// Sekrety (Supabase -> Edge Functions -> Secrets): STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET.
// Akcje (POST JSON {action}): status | exchange {code, scope} | sync {full?} | disconnect
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const SB_URL = Deno.env.get('SUPABASE_URL')!;
// Klucz serwisowy: nowy format (SUPABASE_SECRET_KEYS) albo stary (SUPABASE_SERVICE_ROLE_KEY).
function serviceKey(): string | undefined {
  const raw = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (raw) { try { const o = JSON.parse(raw); return o.default || Object.values(o)[0] as string; } catch { return raw; } }
  return Deno.env.get('SUPABASE_SECRET_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
}
const SERVICE_KEY = serviceKey();
const CID = Deno.env.get('STRAVA_CLIENT_ID');
const CSECRET = Deno.env.get('STRAVA_CLIENT_SECRET');

type Row = { user_id: string; access_token: string; refresh_token: string; expires_at: number; last_activity_at: number | null };

async function stravaToken(params: Record<string, string>) {
  const r = await fetch('https://www.strava.com/oauth/token', {
    method: 'POST',
    body: new URLSearchParams({ client_id: CID!, client_secret: CSECRET!, ...params }),
  });
  const t = await r.json();
  if (!r.ok) throw new Error('Strava: ' + (t.message || r.status) + (t.errors ? ' ' + JSON.stringify(t.errors) : ''));
  return t;
}

async function accessToken(admin: ReturnType<typeof createClient>, row: Row) {
  if (row.expires_at > Date.now() / 1000 + 120) return row.access_token;
  const t = await stravaToken({ grant_type: 'refresh_token', refresh_token: row.refresh_token });
  await admin.from('strava_tokens').update({ access_token: t.access_token, refresh_token: t.refresh_token, expires_at: t.expires_at }).eq('user_id', row.user_id);
  return t.access_token as string;
}

function classify(sport: string) {
  const t = (sport || '').toLowerCase();
  if (/ride|bike|velomobile|handcycle/.test(t)) {
    const type = /virtual/.test(t) ? 'trainer' : /ebike|e-bike|emountain/.test(t) ? 'ebike' : /gravel/.test(t) ? 'gravel' : /mountain/.test(t) ? 'mtb' : '';
    return { kind: 'ride', type };
  }
  if (/run/.test(t)) return { kind: 'run', type: /trail/.test(t) ? 'trail' : '' };
  return null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    if (!SERVICE_KEY) return json({ error: 'Brak klucza serwisowego w funkcji. Dostępne zmienne: ' + Object.keys(Deno.env.toObject()).filter((k) => k.startsWith('SUPABASE')).join(', ') }, 500);
    const admin = createClient(SB_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    const { data: { user }, error: authErr } = await admin.auth.getUser(jwt);
    if (authErr || !user) return json({ error: 'Nie zalogowano' }, 401);
    if (!CID || !CSECRET) return json({ error: 'Brak sekretów STRAVA_CLIENT_ID / STRAVA_CLIENT_SECRET w Supabase' }, 500);

    const body = await req.json().catch(() => ({}));
    const { data: row } = await admin.from('strava_tokens').select('*').eq('user_id', user.id).maybeSingle();

    if (body.action === 'status') {
      return json({ connected: !!row, athlete: row?.athlete_name || null, last_sync: row?.last_sync || null });
    }

    if (body.action === 'exchange') {
      if (!body.code) return json({ error: 'Brak kodu autoryzacji' }, 400);
      if (body.scope && !/activity:read/.test(body.scope)) return json({ error: 'Nie zaznaczono dostępu do aktywności. Połącz jeszcze raz i zostaw zaznaczone „Wyświetl dane o aktywnościach”.' }, 400);
      const t = await stravaToken({ code: body.code, grant_type: 'authorization_code' });
      const { error } = await admin.from('strava_tokens').upsert({
        user_id: user.id,
        athlete_id: t.athlete?.id ?? null,
        athlete_name: [t.athlete?.firstname, t.athlete?.lastname].filter(Boolean).join(' ') || null,
        access_token: t.access_token, refresh_token: t.refresh_token, expires_at: t.expires_at,
        scope: body.scope || null, last_activity_at: 0, last_sync: null,
      });
      if (error) throw error;
      return json({ connected: true, athlete: t.athlete?.firstname || null });
    }

    if (body.action === 'disconnect') {
      if (row) {
        try { await fetch('https://www.strava.com/oauth/deauthorize', { method: 'POST', body: new URLSearchParams({ access_token: await accessToken(admin, row as Row) }) }); } catch { /* trudno */ }
        await admin.from('strava_tokens').delete().eq('user_id', user.id);
      }
      return json({ connected: false });
    }

    if (body.action === 'sync') {
      if (!row) return json({ error: 'Strava nie jest połączona' }, 400);
      const tok = await accessToken(admin, row as Row);
      // 3 dni zakładki, żeby złapać poprawki w ostatnich treningach
      const after = body.full ? 0 : Math.max(0, Number(row.last_activity_at || 0) - 3 * 86400);
      const acts: any[] = [];
      for (let page = 1; page <= 30; page++) {
        const r = await fetch(`https://www.strava.com/api/v3/athlete/activities?after=${after}&per_page=200&page=${page}`, { headers: { Authorization: `Bearer ${tok}` } });
        if (r.status === 429) throw new Error('Strava: limit zapytań, spróbuj za 15 minut');
        if (!r.ok) throw new Error('Strava: ' + r.status + ' ' + (await r.text()).slice(0, 200));
        const arr = await r.json();
        acts.push(...arr);
        if (arr.length < 200) break;
      }

      const mapped = acts.map((a) => ({ a, c: classify(a.sport_type || a.type) })).filter((x) => x.c && x.a.distance > 0 && x.a.start_date_local);

      let added = 0, updated = 0, skipped = 0, maxStart = Number(row.last_activity_at || 0);
      const now = Date.now();
      for (let i = 0; i < mapped.length; i += 200) {
        const chunk = mapped.slice(i, i + 200);
        const ids = chunk.map(({ a, c }) => `${c!.kind}:strava-${a.id}`);
        const { data: existing, error: exErr } = await admin.from('records').select('id,data,deleted').eq('user_id', user.id).in('id', ids);
        if (exErr) throw exErr;
        const byId = new Map((existing || []).map((e: any) => [e.id, e]));
        const rows = [];
        for (const { a, c } of chunk) {
          const id = `${c!.kind}:strava-${a.id}`;
          const ex: any = byId.get(id);
          if (ex?.deleted) { skipped++; continue; } // usunięte ręcznie – nie wskrzeszamy
          const local = String(a.start_date_local); // "2026-11-29T14:00:00Z" = czas lokalny
          const data = {
            ...(ex?.data || {}),
            date: local.slice(0, 10), time: local.slice(11, 16),
            km: Math.round(a.distance / 10) / 100, sec: a.moving_time || a.elapsed_time || 0,
            elev: a.total_elevation_gain ? Math.round(a.total_elevation_gain) : (ex?.data?.elev ?? null),
            name: a.name || ex?.data?.name || '',
            link: `https://www.strava.com/activities/${a.id}`, source: 'strava',
            type: ex?.data?.type || c!.type,
          };
          rows.push({ user_id: user.id, id, kind: c!.kind, date: data.date, data, updated_at: now, deleted: false });
          ex ? updated++ : added++;
          maxStart = Math.max(maxStart, Math.floor(new Date(a.start_date).getTime() / 1000));
        }
        if (rows.length) {
          const { error } = await admin.from('records').upsert(rows, { onConflict: 'user_id,id' });
          if (error) throw error;
        }
      }
      await admin.from('strava_tokens').update({ last_sync: new Date().toISOString(), last_activity_at: maxStart }).eq('user_id', user.id);
      return json({ ok: true, fetched: acts.length, added, updated, skipped });
    }

    return json({ error: 'Nieznana akcja' }, 400);
  } catch (e) {
    return json({ error: String((e as Error)?.message || e) }, 500);
  }
});
