import http from 'http';
import { execFile } from 'child_process';
import fs from 'fs';
import crypto from 'crypto';
import { Readable } from 'stream';

const NL = String.fromCharCode(10);
const TAB = String.fromCharCode(9);
const BIN = process.env.YT_DLP_PATH && fs.existsSync(process.env.YT_DLP_PATH)
  ? process.env.YT_DLP_PATH
  : (fs.existsSync('./yt-dlp') ? './yt-dlp' : (fs.existsSync('/tmp/yt-dlp') ? '/tmp/yt-dlp' : 'yt-dlp'));

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,HEAD,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Range');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Length,Content-Disposition');
}
function json(res, code, obj) {
  cors(res);
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}
// Accept YT_COOKIES as a Netscape cookies.txt, as "name=value; name2=value2",
// or as JSON. Bad/expired cookies must never poison every attempt (see below).
function cookieFile() {
  const raw = (process.env.YT_COOKIES || '').trim();
  if (!raw) return null;
  try {
    let lines = [];
    if (raw.includes(TAB) || raw.startsWith('# Netscape')) {
      lines = raw.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#'));
      lines = lines.map((l) => l.split(/\s+/).join(TAB));
    } else {
      let pairs = [];
      if (raw.startsWith('{') || raw.startsWith('[')) {
        const parsed = JSON.parse(raw);
        const arr = Array.isArray(parsed) ? parsed : Object.entries(parsed).map(([name, value]) => ({ name, value }));
        pairs = arr.filter((c) => c && c.name).map((c) => [c.name, String(c.value ?? '')]);
      } else {
        pairs = raw.split(';').map((p) => p.trim()).filter(Boolean).map((p) => {
          const i = p.indexOf('=');
          return i > 0 ? [p.slice(0, i).trim(), p.slice(i + 1).trim()] : null;
        }).filter(Boolean);
      }
      for (const [name, value] of pairs) {
        if (!name || /\s/.test(name)) continue;
        for (const domain of ['.youtube.com', '.google.com']) {
          lines.push([domain, 'TRUE', '/', 'TRUE', '2147483647', name, value].join(TAB));
        }
      }
    }
    lines = lines.filter((l) => l.split(TAB).length >= 7 && l.split(TAB)[5]);
    if (!lines.length) return null;
    const file = '/tmp/cookies-' + crypto.randomUUID() + '.txt';
    fs.writeFileSync(file, '# Netscape HTTP Cookie File' + NL + lines.join(NL) + NL, { mode: 0o600 });
    return file;
  } catch (e) {
    console.error('YT_COOKIES parse failed:', e.message);
    return null;
  }
}
function runYtDlp(args, timeoutMs) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (r) => { if (!done) { done = true; resolve(r); } };
    let child;
    try {
      child = execFile(BIN, args, { timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024, windowsHide: true },
        (error, stdout, stderr) => finish({ ok: !error, error, stdout: String(stdout || ''), stderr: String(stderr || '') }));
    } catch (e) { finish({ ok: false, error: e, stdout: '', stderr: '' }); return; }
    // Missing binary used to crash/hang the request as a bare 500.
    child.on('error', (e) => finish({ ok: false, error: e, stdout: '', stderr: e.message }));
  });
}
async function tryDownload(id, file) {
  const url = 'https://www.youtube.com/watch?v=' + id;
  const cookies = cookieFile();
  const errors = [];
  // Alternate cookies on/off and player clients: expired cookies, a bot-check
  // on one client, or a missing JS runtime must not fail the whole request.
  const attempts = [
    { label: 'cookies:web', cookies: true, client: 'web,mweb,tv', format: '18/best[ext=mp4]/best', ejs: true },
    { label: 'no-cookies:web', cookies: false, client: 'web,mweb,tv', format: '18/best[ext=mp4]/best', ejs: true },
    { label: 'cookies:android', cookies: true, client: 'android,ios', format: 'best[ext=mp4]/best' },
    { label: 'no-cookies:tv', cookies: false, client: 'tv_embedded,web_safari,android_vr', format: 'best[ext=mp4]/best' },
  ];
  try {
    for (const a of attempts) {
      if (a.cookies && !cookies) continue;
      try { fs.unlinkSync(file); } catch {}
      const args = ['--no-playlist', '--no-warnings', '--socket-timeout', '15',
        '--retries', '2', '--fragment-retries', '2', '--extractor-retries', '1',
        '--js-runtimes', 'node',
        '-f', a.format, '--merge-output-format', 'mp4', '-o', file,
        '--extractor-args', 'youtube:player_client=' + a.client];
      if (a.ejs) args.push('--remote-components', 'ejs:github');
      if (a.cookies && cookies) args.push('--cookies', cookies);
      args.push(url);
      const r = await runYtDlp(args, 40000);
      if (r.ok && fs.existsSync(file) && fs.statSync(file).size > 0) return { ok: true, via: a.label, errors };
      const detail = (r.stderr || r.error?.message || 'yt-dlp failed').trim().split(NL).slice(-3).join(' | ').slice(0, 500);
      console.error(a.label, detail);
      errors.push(a.label + ': ' + detail);
    }
  } finally {
    if (cookies) { try { fs.unlinkSync(cookies); } catch {} }
  }
  return { ok: false, errors };
}
async function fallback(id, res) {
  const hosts = ['https://pipedapi.kavin.rocks', 'https://pipedapi.adminforge.de', 'https://api.piped.yt',
    'https://inv.nadeko.net', 'https://invidious.nerdvpn.de', 'https://invidious.jing.rocks'];
  for (const host of hosts) {
    try {
      const isPiped = host.includes('piped');
      const api = host + (isPiped ? '/streams/' + id : '/api/v1/videos/' + id);
      const r = await fetch(api, { signal: AbortSignal.timeout(12000) });
      if (!r.ok) continue;
      const data = await r.json();
      const streams = isPiped ? (data.videoStreams || []) : (data.formatStreams || []);
      const pick = streams.find((s) => String(s.mimeType || s.type || '').includes('mp4') && (s.url || s.uri))
        || streams.find((s) => s.url || s.uri);
      if (!pick) continue;
      const media = await fetch(pick.url || pick.uri, { signal: AbortSignal.timeout(30000) });
      if (!media.ok || !media.body) continue;
      cors(res);
      const headers = { 'Content-Type': 'video/mp4', 'Content-Disposition': 'attachment; filename="' + id + '.mp4"' };
      const len = media.headers.get('content-length');
      if (len) headers['Content-Length'] = len;
      res.writeHead(200, headers);
      Readable.fromWeb(media.body).pipe(res);
      return true;
    } catch (e) { console.error('fallback', host, e.message); }
  }
  try {
    const r = await fetch('https://api.cobalt.tools/', {
      method: 'POST', signal: AbortSignal.timeout(20000),
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ url: 'https://www.youtube.com/watch?v=' + id, videoQuality: '360', filenameStyle: 'basic' }),
    });
    const data = await r.json().catch(() => null);
    if (data && data.url) {
      const media = await fetch(data.url, { signal: AbortSignal.timeout(30000) });
      if (media.ok && media.body) {
        cors(res);
        res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Disposition': 'attachment; filename="' + id + '.mp4"' });
        Readable.fromWeb(media.body).pipe(res);
        return true;
      }
    }
  } catch (e) { console.error('fallback cobalt', e.message); }
  return false;
}
const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://x');
    if (req.method === 'OPTIONS') { cors(res); res.writeHead(204); res.end(); return; }
    if (u.pathname === '/' || u.pathname === '/health') {
      const v = await runYtDlp(['--version'], 10000);
      json(res, v.ok ? 200 : 503, { ok: v.ok, service: 'connector-downloader', ytDlp: v.stdout.trim() || null, cookiesConfigured: Boolean(process.env.YT_COOKIES) });
      return;
    }
    if (u.pathname !== '/download' && u.pathname !== '/api/download') { json(res, 404, { error: 'not found' }); return; }
    let id = (u.searchParams.get('id') || '').replace(/[^A-Za-z0-9_-]/g, '');
    if (!id && u.searchParams.get('url')) {
      const m = u.searchParams.get('url').match(/(?:v=|youtu\.be\/|shorts\/)([A-Za-z0-9_-]{6,})/);
      if (m) id = m[1];
    }
    if (!id) { json(res, 400, { error: 'missing id' }); return; }
    // Unique file per request: concurrent downloads of the same id used to delete each other.
    const file = '/tmp/' + id + '-' + crypto.randomUUID() + '.mp4';
    const result = await tryDownload(id, file);
    if (result.ok) {
      cors(res);
      res.writeHead(200, {
        'Content-Type': 'video/mp4',
        'Content-Length': fs.statSync(file).size,
        'Content-Disposition': 'attachment; filename="' + id + '.mp4"',
        'X-Download-Via': result.via,
      });
      const st = fs.createReadStream(file);
      st.pipe(res);
      st.on('close', () => { try { fs.unlinkSync(file); } catch {} });
      res.on('close', () => st.destroy());
      return;
    }
    try { fs.unlinkSync(file); } catch {}
    if (await fallback(id, res)) return;
    // Upstream failure is a 502 with a reason, not an opaque 500.
    json(res, 502, { error: 'download failed', id, attempts: result.errors });
  } catch (e) {
    console.error(e);
    if (!res.headersSent) json(res, 502, { error: 'download failed', detail: String(e.message || e).slice(0, 500) });
    else res.destroy();
  }
});
server.listen(process.env.PORT || 3000, () => console.log('connector-downloader listening, yt-dlp:', BIN));
