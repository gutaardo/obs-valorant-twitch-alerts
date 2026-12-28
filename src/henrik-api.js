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
  const kd = Number((kills / Math.max(1, deaths)).toFixed(2));

  const headshots = stats.headshots || 0;
  const bodyshots = stats.bodyshots || 0;
  const legshots = stats.legshots || 0;
  const totalShots = headshots + bodyshots + legshots;
  const hsPercent = totalShots > 0 ? Math.round((headshots / totalShots) * 100) : 0;

  const damageMade = me.damage_made ?? null;
  const damageReceived = me.damage_received ?? null;
  const adr = damageMade !== null ? Math.round(damageMade / totalRounds) : null;
  const ddDelta =
    damageMade !== null && damageReceived !== null
      ? Math.round((damageMade - damageReceived) / totalRounds)
      : null;

  // Match & team placement (MVP detection by combat score)
  const sortedAll = [...matchObj.players.all_players].sort(
    (a, b) => (b.stats?.score || 0) - (a.stats?.score || 0)
  );
  const placement = sortedAll.findIndex((p) => p.puuid === me.puuid) + 1;
  const sortedTeam = sortedAll.filter((p) => (p.team || '').toLowerCase() === myTeamKey);
  const teamPlacement = sortedTeam.findIndex((p) => p.puuid === me.puuid) + 1;
  let mvpBadge = '';
  if (placement === 1) mvpBadge = 'MATCH MVP';
  else if (teamPlacement === 1) mvpBadge = 'TEAM MVP';
  else if (placement > 0) mvpBadge = `#${placement}`;

  // Round-by-round stats: First Kills / First Deaths, KAST%, Multi-kills (3K/4K/ACE)
  let firstKills = null;
  let firstDeaths = null;
  let kastPercent = null;
  let multiKills = { k3: 0, k4: 0, ace: 0 };

  if (Array.isArray(matchObj.rounds) && matchObj.rounds.length > 0 && me.puuid) {
    firstKills = 0;
    firstDeaths = 0;
    let kastRounds = 0;

    for (const round of matchObj.rounds) {
      const pStats = Array.isArray(round.player_stats) ? round.player_stats : [];
      const allKills = [];
      for (const ps of pStats) {
        if (Array.isArray(ps.kill_events)) {
          for (const ev of ps.kill_events) {
            allKills.push(ev);
          }
        }
      }
      allKills.sort((a, b) => (a.kill_time_in_round || 0) - (b.kill_time_in_round || 0));

      if (allKills.length > 0) {
        const firstEv = allKills[0];
        if (firstEv.killer_puuid === me.puuid) firstKills += 1;
        if (firstEv.victim_puuid === me.puuid) firstDeaths += 1;
      }

      const myKillsInRound = allKills.filter((ev) => ev.killer_puuid === me.puuid).length;
      if (myKillsInRound >= 5) multiKills.ace += 1;
      else if (myKillsInRound === 4) multiKills.k4 += 1;
      else if (myKillsInRound === 3) multiKills.k3 += 1;

      const gotAssist = allKills.some(
        (ev) => Array.isArray(ev.assistants) && ev.assistants.some((a) => a.assistant_puuid === me.puuid)
      );
      const deathEv = allKills.find((ev) => ev.victim_puuid === me.puuid);
      const survived = !deathEv;
      let traded = false;
      if (deathEv) {
        const killerPuuid = deathEv.killer_puuid;
        const deathTime = deathEv.kill_time_in_round || 0;
        traded = allKills.some(
          (ev) =>
            ev.victim_puuid === killerPuuid &&
            (ev.kill_time_in_round || 0) >= deathTime &&
            (ev.kill_time_in_round || 0) - deathTime <= 5000
        );
      }

      if (myKillsInRound > 0 || gotAssist || survived || traded) {
        kastRounds += 1;
      }
    }

    kastPercent = Math.round((kastRounds / matchObj.rounds.length) * 100);
  }

  return {
    matchId: matchObj.metadata?.matchid || null,
    map: matchObj.metadata?.map || null,
    agent: me.character || 'Agente',
    agentIcon: me.assets?.agent?.small || '',
    kills,
    deaths,
    assists,
    kda: `${kills}/${deaths}/${assists}`,
    kd,
    acs,
    hsPercent,
    adr,
    ddDelta,
    kastPercent,
    firstKills,
    firstDeaths,
    placement: placement || null,
    mvpBadge,
    multiKills,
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
        kd: stats?.kd ?? null,
        acs: stats?.acs ?? null,
        hsPercent: stats?.hsPercent ?? null,
        adr: stats?.adr ?? null,
        ddDelta: stats?.ddDelta ?? null,
        kastPercent: stats?.kastPercent ?? null,
        firstKills: stats?.firstKills ?? null,
        firstDeaths: stats?.firstDeaths ?? null,
        placement: stats?.placement ?? null,
        mvpBadge: stats?.mvpBadge || '',
        multiKills: stats?.multiKills || null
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
