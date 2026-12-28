const fs = require('fs');
const path = require('path');
const https = require('https');

const MAP_NAMES = {
  '/Game/Maps/Ascent/Ascent': 'Ascent',
  '/Game/Maps/Bonsai/Bonsai': 'Split',
  '/Game/Maps/Canyon/Canyon': 'Fracture',
  '/Game/Maps/Duality/Duality': 'Bind',
  '/Game/Maps/Foxtrot/Foxtrot': 'Breeze',
  '/Game/Maps/Jam/Jam': 'Lotus',
  '/Game/Maps/Juliett/Juliett': 'Sunset',
  '/Game/Maps/Pitt/Pitt': 'Pearl',
  '/Game/Maps/Port/Port': 'Icebox',
  '/Game/Maps/Triad/Triad': 'Haven',
  '/Game/Maps/Infinity/Infinity': 'Abyss',
  '/Game/Maps/Rook/Rook': 'Corrode'
};

const QUEUE_NAMES = {
  competitive: 'Competitivo',
  unrated: 'Normal',
  swiftplay: 'Partida Rápida',
  spikerush: 'Spike Rush',
  deathmatch: 'Deathmatch',
  hurm: 'TDM',
  premier: 'Premier',
  custom: 'Personalizada'
};

function readLockfile() {
  const localAppData = process.env.LOCALAPPDATA || '';
  const lockfilePath = path.join(localAppData, 'Riot Games', 'Riot Client', 'Config', 'lockfile');
  if (!fs.existsSync(lockfilePath)) return null;
  try {
    const [name, pid, port, password, protocol] = fs.readFileSync(lockfilePath, 'utf8').trim().split(':');
    if (!port || !password) return null;
    return { name, pid: Number(pid), port: Number(port), password, protocol };
  } catch {
    return null;
  }
}

function localRequest(lockfile, endpoint) {
  return new Promise((resolve, reject) => {
    const auth = Buffer.from(`riot:${lockfile.password}`).toString('base64');
    const req = https.request(
      {
        hostname: '127.0.0.1',
        port: lockfile.port,
        path: endpoint,
        method: 'GET',
        rejectUnauthorized: false,
        timeout: 2500,
        headers: { Authorization: `Basic ${auth}` }
      },
      (res) => {
        let body = '';
        res.on('data', (c) => (body += c));
        res.on('end', () => {
          if (res.statusCode >= 200 && res.statusCode < 300) {
            try {
              resolve(JSON.parse(body));
            } catch {
              resolve(body);
            }
          } else {
            reject(new Error(`HTTP ${res.statusCode}`));
          }
        });
      }
    );
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('timeout'));
    });
    req.end();
  });
}

function formatMap(raw) {
  if (!raw) return 'Desconocido';
  if (MAP_NAMES[raw]) return MAP_NAMES[raw];
  return raw.split('/').pop() || raw;
}

function formatQueue(raw) {
  if (!raw) return 'Valorant';
  return QUEUE_NAMES[raw.toLowerCase()] || raw;
}

async function pollLocalValorant() {
  const lockfile = readLockfile();
  if (!lockfile) {
    return {
      connected: false,
      status: 'OFFLINE',
      message: 'Valorant cerrado'
    };
  }

  try {
    const session = await localRequest(lockfile, '/chat/v1/session');
    const puuid = session?.puuid || null;
    const presencesRes = await localRequest(lockfile, '/chat/v4/presences');
    const presences = Array.isArray(presencesRes?.presences) ? presencesRes.presences : [];
    const mine = presences.find((p) => p.product === 'valorant' && (!puuid || p.puuid === puuid));

    if (!mine || !mine.private) {
      return {
        connected: true,
        status: 'MENUS',
        message: 'Valorant abierto (menú)'
      };
    }

    let priv = {};
    try {
      priv = JSON.parse(Buffer.from(mine.private, 'base64').toString('utf8'));
    } catch {
      priv = {};
    }

    const loopState = priv.sessionLoopState || 'MENUS';
    const queueId = priv.queueId || priv.matchPresenceData?.queueId || '';
    const mapId = priv.matchMap || priv.matchPresenceData?.matchMap || '';
    const allyScore = typeof priv.partyOwnerMatchScoreAllyTeam === 'number' ? priv.partyOwnerMatchScoreAllyTeam : 0;
    const enemyScore = typeof priv.partyOwnerMatchScoreEnemyTeam === 'number' ? priv.partyOwnerMatchScoreEnemyTeam : 0;

    return {
      connected: true,
      status: loopState, // MENUS, PREGAME, INGAME
      map: formatMap(mapId),
      queueName: formatQueue(queueId),
      isRanked: queueId.toLowerCase() === 'competitive',
      allyScore,
      enemyScore,
      message:
        loopState === 'INGAME'
          ? `En partida: ${formatMap(mapId)} (${allyScore}-${enemyScore})`
          : loopState === 'PREGAME'
            ? `Selección de agente (${formatMap(mapId)})`
            : 'Valorant abierto (menú)'
    };
  } catch (err) {
    const is404 = String(err.message || '').includes('404');
    return {
      connected: false,
      status: 'OFFLINE',
      message: is404 ? 'Valorant cerrado (Riot Client en espera)' : `Cliente local no responde (${err.message})`
    };
  }
}

module.exports = { pollLocalValorant };
