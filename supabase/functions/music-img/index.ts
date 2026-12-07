// Supabase Edge Function "music-img": zdjęcia wykonawców i okładki utworów z publicznego API Deezera.
// Deezer nie pozwala pytać się bezpośrednio z przeglądarki (brak CORS), więc pyta ta funkcja i zwraca same adresy obrazków.
// Nie potrzebuje żadnych sekretów ani kluczy. Wywołuje ją tylko zalogowany użytkownik aplikacji.
//
// body: { artists?: string[], tracks?: { a: string, t: string }[] }  (najwyżej 20 + 20)
// odpowiedź: { artists: { [name]: url | '' }, tracks: { ["artist\u0000title"]: url | '' } }

const ALLOWED = [/^https:\/\/kiyoshiee\.github\.io$/, /^http:\/\/localhost(:\d+)?$/, /^http:\/\/127\.0\.0\.1(:\d+)?$/];
const cors = (origin: string | null) => ({
  'Access-Control-Allow-Origin': origin && ALLOWED.some((re) => re.test(origin)) ? origin : 'https://kiyoshiee.github.io',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  Vary: 'Origin',
});
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

async function deezer(path: string) {
  const r = await fetch(`https://api.deezer.com/${path}`);
  return r.ok ? await r.json() : {};
}

Deno.serve(async (req) => {
  const headers = { ...cors(req.headers.get('origin')), 'Content-Type': 'application/json' };
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  if (req.method !== 'POST') return new Response(JSON.stringify({ error: 'method' }), { status: 405, headers });
  let body: { artists?: string[]; tracks?: { a: string; t: string }[] } = {};
  try { body = await req.json(); } catch { /* puste */ }
  const out: { artists: Record<string, string>; tracks: Record<string, string> } = { artists: {}, tracks: {} };

  await Promise.all((body.artists || []).slice(0, 20).map(async (name) => {
    const j = await deezer(`search/artist?q=${encodeURIComponent(name)}&limit=5`).catch(() => ({}));
    const list = (j as { data?: { name: string; picture_medium?: string }[] }).data || [];
    // tylko wykonawca o tej samej nazwie (żeby nie wziąć przypadkowego zdjęcia)
    const hit = list.find((x) => norm(x.name) === norm(name));
    out.artists[name] = hit?.picture_medium && !/\/artist\/\/|images\/artist\/\//.test(hit.picture_medium) ? hit.picture_medium : '';
  }));

  await Promise.all((body.tracks || []).slice(0, 20).map(async ({ a, t }) => {
    const first = String(a).split(/,\s*|\s+&\s+|\s+feat\.?\s+/i)[0];
    const j = await deezer(`search/track?q=${encodeURIComponent(`artist:"${first}" track:"${t}"`)}&limit=1`).catch(() => ({}));
    const hit = (j as { data?: { album?: { cover_medium?: string } }[] }).data?.[0];
    out.tracks[`${a}\u0000${t}`] = hit?.album?.cover_medium || '';
  }));

  return new Response(JSON.stringify(out), { headers });
});
