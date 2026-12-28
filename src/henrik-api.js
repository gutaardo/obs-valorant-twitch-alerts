async function fetchJson(url, apiKey) {
  const headers = {
    Accept: 'application/json',
    'User-Agent': 'obs-valorant-twitch-alerts/2.0'
  };
  if (apiKey && apiKey.trim()) {
    headers.Authorization = apiKey.trim();
  }

  const res = await fetch(url, { headers });
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }

  if (!res.ok) {
    const msg = data?.errors?.[0]?.message || data?.message || `HTTP ${res.status}`;
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return data;
}

function extractPlayerStatsFromMatch(matchObj, riotName, riotTag) {
  if (!matchObj || !matchObj.players || !Array.isArray(matchObj.players.all_players)) {
    return null;
  }

  const targetName = (riotName || '').trim().toLowerCase();
  const targetTag = (riotTag || '').trim().toLowerCase();

  const me = matchObj.players.all_players.find(
    (p) =>
      (p.name || '').toLowerCase() === targetName &&
      (p.tag || '').toLowerCase() === targetTag
  );

  if (!me) return null;

  const myTeamKey = (me.team || '').toLowerCase(); // 'red' or 'blue'
  const oppTeamKey = myTeamKey === 'red' ? 'blue' : 'red';
  const myRounds = matchObj.teams?.[myTeamKey]?.rounds_won ?? null;
  const oppRounds = matchObj.teams?.[oppTeamKey]?.rounds_won ?? null;
  const totalRounds = Math.max(1, matchObj.metadata?.rounds_played || (myRounds || 0) + (oppRounds || 0) || 1);

  const stats = me.stats || {};
  const kills = stats.kills ?? 0;
  const deaths = stats.deaths ?? 0;
  const assists = stats.assists ?? 0;
  const acs = Math.round((stats.score || 0) / totalRounds);

  const headshots = stats.headshots || 0;
  const bodyshots = stats.bodyshots || 0;
  const legshots = stats.legshots || 0;
  const totalShots = headshots + bodyshots + legshots;
  const hsPercent = totalShots > 0 ? Math.round((headshots / totalShots) * 100) : 0;

  return {
    matchId: matchObj.metadata?.matchid || null,
    map: matchObj.metadata?.map || null,
    agent: me.character || 'Agente',
    agentIcon: me.assets?.agent?.small || '',
    kills,
    deaths,
    assists,
    kda: `${kills}/${deaths}/${assists}`,
    acs,
    hsPercent,
    score: myRounds !== null && oppRounds !== null ? `${myRounds} - ${oppRounds}` : ''
  };
}

async function fetchLatestCompetitiveResult(config) {
  const { region, riotName, riotTag, henrikApiKey } = config;

  if (!riotName || !riotTag) {
    return { ok: false, message: 'Falta Riot Name y Tag' };
  }
  if (!henrikApiKey) {
    return { ok: false, message: 'Falta API Key de HenrikDev' };
  }

  const cleanRegion = (region || 'eu').trim().toLowerCase();
  const encName = encodeURIComponent(riotName.trim());
  const encTag = encodeURIComponent(riotTag.trim());

  const mmrHistoryUrl = `https://api.henrikdev.xyz/valorant/v1/mmr-history/${cleanRegion}/${encName}/${encTag}`;
  const matchesUrl = `https://api.henrikdev.xyz/valorant/v3/matches/${cleanRegion}/${encName}/${encTag}?mode=competitive&size=1`;

  try {
    const mmrRes = await fetchJson(mmrHistoryUrl, henrikApiKey);
    const latestMmr = Array.isArray(mmrRes?.data) ? mmrRes.data[0] : null;
    if (!latestMmr) {
      return { ok: true, latest: null, message: 'Conectado (sin partidas competitivas recientes)' };
    }

    const matchId = latestMmr.match_id || String(latestMmr.date_raw || '');
    const rrChange = typeof latestMmr.mmr_change_to_last_game === 'number' ? latestMmr.mmr_change_to_last_game : 0;
    const rrAfter = typeof latestMmr.ranking_in_tier === 'number' ? latestMmr.ranking_in_tier : 0;
    const tierAfter = typeof latestMmr.currenttier === 'number' ? latestMmr.currenttier : 0;
    const rankAfter = latestMmr.currenttierpatched || '';
    const map = latestMmr.map?.name || 'Valorant';

    let stats = null;
    try {
      const matchRes = await fetchJson(matchesUrl, henrikApiKey);
      const latestMatchObj = Array.isArray(matchRes?.data) ? matchRes.data[0] : null;
      if (latestMatchObj) {
        const extracted = extractPlayerStatsFromMatch(latestMatchObj, riotName, riotTag);
        if (extracted && (!extracted.matchId || extracted.matchId === matchId)) {
          stats = extracted;
        }
      }
    } catch {
      // Match details might still be indexing; RR alert can still fire with MMR data
    }

    return {
      ok: true,
      message: `Conectado (${riotName}#${riotTag})`,
      latest: {
        matchId,
        map: stats?.map || map,
        rrChange,
        rrAfter,
        tierAfter,
        rankAfter,
        score: stats?.score || '',
        agent: stats?.agent || '',
        agentIcon: stats?.agentIcon || '',
        kills: stats?.kills ?? null,
        deaths: stats?.deaths ?? null,
        assists: stats?.assists ?? null,
        kda: stats?.kda || '',
        acs: stats?.acs ?? null,
        hsPercent: stats?.hsPercent ?? null
      }
    };
  } catch (err) {
    return {
      ok: false,
      message: `Error HenrikDev: ${err.message}`
    };
  }
}

module.exports = { fetchLatestCompetitiveResult };
