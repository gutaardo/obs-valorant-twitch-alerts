const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');
const { AlertEngineState } = require('./src/state');

const PUBLIC_DIR = path.join(__dirname, 'public');
const UPLOADS_DIR = path.join(PUBLIC_DIR, 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const engine = new AlertEngineState();

let cachedTwitchAvatar = { buffer: null, contentType: 'image/png', fetchedAt: 0 };

async function getTwitchAvatar(channel = 'gutaardo16_') {
  const now = Date.now();
  if (cachedTwitchAvatar.buffer && now - cachedTwitchAvatar.fetchedAt < 30 * 60 * 1000) {
    return cachedTwitchAvatar;
  }
  try {
    const urlRes = await fetch(`https://decapi.me/twitch/avatar/${encodeURIComponent(channel)}`);
    if (!urlRes.ok) throw new Error('decapi error');
    const imgUrl = (await urlRes.text()).trim();
    if (!imgUrl.startsWith('http')) throw new Error('invalid avatar url');
    const imgRes = await fetch(imgUrl);
    if (!imgRes.ok) throw new Error('avatar fetch error');
    const arr = await imgRes.arrayBuffer();
    cachedTwitchAvatar = {
      buffer: Buffer.from(arr),
      contentType: imgRes.headers.get('content-type') || 'image/png',
      fetchedAt: now
    };
    return cachedTwitchAvatar;
  } catch {
    return null;
  }
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg'
};

const ALLOWED_UPLOAD_EXT = new Set(['.gif', '.png', '.jpg', '.jpeg', '.webp', '.mp3', '.wav', '.ogg']);

function sendJson(res, status, obj) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(obj));
}

function readJsonBody(req, maxBytes = 12 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > maxBytes) {
        req.destroy();
        reject(new Error('Archivo demasiado grande (máx 10 MB)'));
      }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('JSON inválido'));
      }
    });
    req.on('error', reject);
  });
}

function serveStatic(res, relPath) {
  const full = path.join(PUBLIC_DIR, relPath);
  if (!full.startsWith(PUBLIC_DIR) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }
  const ext = path.extname(full).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': 'no-store'
  });
  fs.createReadStream(full).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  if (req.method === 'GET' && pathname === '/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'Access-Control-Allow-Origin': '*'
    });
    res.write(': connected\n\n');
    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
      }
    }, 20000);
    res.on('close', () => clearInterval(keepAlive));
    engine.addClient(res);
    return;
  }

  if (req.method === 'GET' && pathname === '/api/state') {
    return sendJson(res, 200, engine.getPublicState());
  }

  if (req.method === 'POST' && pathname === '/api/config') {
    try {
      const body = await readJsonBody(req);
      const state = engine.updateConfig(body);
      return sendJson(res, 200, { ok: true, state });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === 'POST' && pathname === '/api/upload') {
    try {
      const { filename, dataBase64 } = await readJsonBody(req);
      if (!filename || !dataBase64) throw new Error('Falta archivo');
      const ext = path.extname(filename).toLowerCase();
      if (!ALLOWED_UPLOAD_EXT.has(ext)) {
        throw new Error('Formato no permitido. Usa GIF, PNG, JPG, WEBP, MP3, WAV u OGG.');
      }
      const safeName = `${Date.now()}-${path.basename(filename, ext).replace(/[^a-zA-Z0-9_-]/g, '')}${ext}`;
      const buf = Buffer.from(dataBase64, 'base64');
      fs.writeFileSync(path.join(UPLOADS_DIR, safeName), buf);
      return sendJson(res, 200, { ok: true, url: `/uploads/${safeName}` });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === 'POST' && pathname === '/api/test-alert') {
    try {
      const body = await readJsonBody(req);
      engine.triggerTestAlert(body.type || 'loss');
      return sendJson(res, 200, { ok: true });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === 'POST' && pathname === '/api/replay-last-match') {
    const ok = engine.replayLastMatch();
    return sendJson(res, ok ? 200 : 404, {
      ok,
      error: ok ? undefined : 'Aún no hay ninguna partida competitiva cargada'
    });
  }

  if (req.method === 'POST' && pathname === '/api/simulate-live') {
    try {
      const body = await readJsonBody(req);
      engine.simulateLiveMatch(body);
      return sendJson(res, 200, { ok: true });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === 'POST' && pathname === '/api/refresh') {
    await Promise.all([engine.pollLocal(), engine.pollApi(false)]);
    return sendJson(res, 200, { ok: true, state: engine.getPublicState() });
  }

  if (req.method === 'GET' && pathname === '/assets/twitch-avatar') {
    const avatar = await getTwitchAvatar('gutaardo16_');
    if (avatar && avatar.buffer) {
      res.writeHead(200, {
        'Content-Type': avatar.contentType,
        'Cache-Control': 'public, max-age=1800'
      });
      res.end(avatar.buffer);
      return;
    }
    return serveStatic(res, 'assets/guta-logo.jpg');
  }

  // Pages
  if (req.method === 'GET' && (pathname === '/' || pathname === '/dashboard')) {
    return serveStatic(res, 'dashboard.html');
  }
  if (req.method === 'GET' && pathname === '/alert') {
    return serveStatic(res, 'alert.html');
  }
  if (req.method === 'GET' && pathname === '/live') {
    return serveStatic(res, 'live.html');
  }
  if (req.method === 'GET' && pathname === '/overlay') {
    return serveStatic(res, 'overlay.html');
  }

  if (req.method === 'GET') {
    return serveStatic(res, pathname.replace(/^\/+/, ''));
  }

  res.writeHead(405, { 'Content-Type': 'text/plain' });
  res.end('Method Not Allowed');
});

const PORT = Number(process.env.PORT) || engine.config.port || 3344;
server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    console.log(`[Server] Ya hay una instancia corriendo en el puerto ${PORT}.`);
    process.exit(0);
  }
  console.error('[Server] Error fatal:', err);
  process.exit(1);
});

server.listen(PORT, '127.0.0.1', () => {
  engine.start();
  console.log('');
  console.log('=========================================================');
  console.log('  OBS VALORANT — PARTIDA EN VIVO + ALERTA ESTILO TWITCH  ');
  console.log('=========================================================');
  console.log(`  Panel de control       : http://localhost:${PORT}/dashboard`);
  console.log(`  Overlay completo OBS   : http://localhost:${PORT}/overlay`);
  console.log(`  Solo Alerta Twitch OBS : http://localhost:${PORT}/alert`);
  console.log(`  Solo Partida en Vivo   : http://localhost:${PORT}/live`);
  console.log('=========================================================');
  console.log('');
});
