const { loadConfig, saveConfig } = require('./config');
const { pollLocalValorant } = require('./valorant-local');
const { fetchLatestCompetitiveResult } = require('./henrik-api');

class AlertEngineState {
  constructor() {
    this.config = loadConfig();
    this.clients = new Set();

    this.localStatus = {
      connected: false,
      status: 'OFFLINE',
      message: 'Esperando a Valorant...'
    };

    this.apiStatus = {
      connected: false,
      message: 'Sin configurar todavía'
    };

    this.liveMatch = {
      active: false,
      simulated: false,
      status: 'OFFLINE', // OFFLINE, MENUS, PREGAME, INGAME
      map: '',
      queueName: '',
      isRanked: false,
      allyScore: 0,
      enemyScore: 0
    };

    this.lastSeenMatchId = null;
    this.lastMatch = null;
    this.lastMatchDetectedAt = null;
    this.previousLocalState = 'OFFLINE';
    this.postMatchTimers = [];
    this.pendingAlertTimers = new Set();
    this.localTimer = null;
    this.apiTimer = null;
  }

  start() {
    this.startTimers();
    this.pollLocal();
    this.pollApi(true);
  }

  startTimers() {
    if (this.localTimer) clearInterval(this.localTimer);
    if (this.apiTimer) clearInterval(this.apiTimer);

    if (this.config.useLocalClient) {
      this.localTimer = setInterval(
        () => this.pollLocal(),
        Math.max(1500, Number(this.config.localPollIntervalMs) || 3000)
      );
    }

    this.apiTimer = setInterval(
      () => this.pollApi(false),
      Math.max(8000, Number(this.config.pollIntervalMs) || 15000)
    );
  }

  addClient(res) {
    this.clients.add(res);
    this.sendToClient(res, 'state', this.getPublicState());
    res.on('close', () => this.clients.delete(res));
  }

  sendToClient(res, event, data) {
    try {
      res.write(`event: ${event}\n`);
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    } catch {
      this.clients.delete(res);
    }
  }

  broadcast(event, data) {
    for (const res of this.clients) {
      this.sendToClient(res, event, data);
    }
  }

  broadcastState() {
    this.broadcast('state', this.getPublicState());
  }

  getPublicState() {
    return {
      config: {
        riotName: this.config.riotName,
        riotTag: this.config.riotTag,
        region: this.config.region,
        hasApiKey: Boolean(this.config.henrikApiKey),
        useLocalClient: this.config.useLocalClient,
        alertDurationMs: this.config.alertDurationMs,
        lossAlertDelayMs: this.config.lossAlertDelayMs,
        gainAlertDelayMs: this.config.gainAlertDelayMs,
        alertSound: this.config.alertSound,
        ttsEnabled: this.config.ttsEnabled,
        ttsVoiceLang: this.config.ttsVoiceLang,
        showLossAlert: this.config.showLossAlert,
        showGainAlert: this.config.showGainAlert,
        showExtendedStats: this.config.showExtendedStats !== false,
        lossTitle: this.config.lossTitle,
        lossSubtitle: this.config.lossSubtitle,
        gainTitle: this.config.gainTitle,
        gainSubtitle: this.config.gainSubtitle,
        lossMediaUrl: this.config.lossMediaUrl,
        lossAudioUrl: this.config.lossAudioUrl,
        gainMediaUrl: this.config.gainMediaUrl,
        gainAudioUrl: this.config.gainAudioUrl,
        goalEnabled: this.config.goalEnabled,
        goalTier: this.config.goalTier,
        goalName: this.config.goalName
      },
      localStatus: this.localStatus,
      apiStatus: this.apiStatus,
      liveMatch: this.liveMatch,
      lastMatch: this.lastMatch,
      lastMatchDetectedAt: this.lastMatchDetectedAt,
      connectedClients: this.clients.size
    };
  }

  updateConfig(partial) {
    const clean = { ...partial };
    if (clean.henrikApiKey === '__KEEP__') {
      delete clean.henrikApiKey;
    }
    this.config = saveConfig(clean);
    this.lastSeenMatchId = null;
    this.startTimers();
    this.pollLocal();
    this.pollApi(true);
    this.broadcastState();
    return this.getPublicState();
  }

  async pollLocal() {
    if (!this.config.useLocalClient) {
      this.localStatus = { connected: false, status: 'DISABLED', message: 'Desactivado' };
      if (!this.liveMatch.simulated) {
        this.liveMatch.active = false;
        this.liveMatch.status = 'OFFLINE';
      }
      this.broadcastState();
      return;
    }

    const res = await pollLocalValorant();
    this.localStatus = { connected: res.connected, status: res.status, message: res.message };

    if (!this.liveMatch.simulated) {
      const prev = this.previousLocalState;
      this.previousLocalState = res.status;

      if (res.connected && (res.status === 'INGAME' || res.status === 'PREGAME')) {
        this.liveMatch = {
          active: true,
          simulated: false,
          status: res.status,
          map: res.map || 'Valorant',
          queueName: res.queueName || 'Partida',
          isRanked: Boolean(res.isRanked),
          allyScore: res.allyScore || 0,
          enemyScore: res.enemyScore || 0
        };
      } else {
        this.liveMatch = {
          active: false,
          simulated: false,
          status: res.status,
          map: '',
          queueName: '',
          isRanked: false,
          allyScore: 0,
          enemyScore: 0
        };
      }

      if (prev === 'INGAME' && res.status === 'MENUS') {
        this.schedulePostMatchChecks();
      }
    }

    this.broadcastState();
  }

  schedulePostMatchChecks() {
    this.postMatchTimers.forEach((t) => clearTimeout(t));
    this.postMatchTimers = [
      setTimeout(() => this.pollApi(false), 3000),
      setTimeout(() => this.pollApi(false), 8000),
      setTimeout(() => this.pollApi(false), 15000),
      setTimeout(() => this.pollApi(false), 25000)
    ];
  }

  async pollApi(isInitial = false) {
    const res = await fetchLatestCompetitiveResult(this.config);
    if (!res.ok) {
      this.apiStatus = { connected: false, message: res.message };
      this.broadcastState();
      return;
    }

    this.apiStatus = { connected: true, message: res.message };
    const latest = res.latest;

    if (latest && latest.matchId) {
      this.lastMatch = latest;
      if (isInitial || !this.lastSeenMatchId) {
        this.lastSeenMatchId = latest.matchId;
        this.lastMatchDetectedAt = new Date().toLocaleTimeString('es-ES');
        console.log(`[${this.lastMatchDetectedAt}] [Match] Última ranked inicial: ${latest.map} (${latest.rrChange > 0 ? '+' : ''}${latest.rrChange} RR) [${latest.matchId}]`);
      } else if (latest.matchId !== this.lastSeenMatchId) {
        this.lastSeenMatchId = latest.matchId;
        this.lastMatchDetectedAt = new Date().toLocaleTimeString('es-ES');
        console.log(`[${this.lastMatchDetectedAt}] [Match] ¡NUEVA RANKED DETECTADA! ${latest.map} (${latest.rrChange > 0 ? '+' : ''}${latest.rrChange} RR) -> clientes SSE: ${this.clients.size}`);
        this.emitMatchAlert(latest);
      }
    }

    this.broadcastState();
  }

  formatTemplate(template, vars) {
    return String(template || '')
      .replace(/\{rr\}/g, String(Math.abs(vars.rrChange || 0)))
      .replace(/\{map\}/g, vars.map || 'Valorant')
      .replace(/\{score\}/g, vars.score || '')
      .replace(/\{kda\}/g, vars.kda || '')
      .replace(/\{agent\}/g, vars.agent || 'Agente')
      .replace(/\(\s*\)/g, '')
      .trim();
  }

  computeGoalProgress(match) {
    if (!this.config.goalEnabled) return null;
    const goalTier = Number(this.config.goalTier) || 21;
    const goalName = this.config.goalName || 'Ascendente 1';

    const tierAfter =
      typeof match.tierAfter === 'number' && match.tierAfter > 0
        ? match.tierAfter
        : Number(this.config.currentTierFallback) || 20;
    const rrAfter =
      typeof match.rrAfter === 'number'
        ? match.rrAfter
        : Number(this.config.currentRRFallback) || 48;
    const rrChange = Number(match.rrChange) || 0;

    // Total Elo points relative to tier 0 (each tier = 100 RR)
    const goalTotal = goalTier * 100;
    const afterTotal = tierAfter * 100 + rrAfter;
    const beforeTotal = afterTotal - rrChange;

    const rrRemainingAfter = Math.max(0, goalTotal - afterTotal);
    const rrRemainingBefore = Math.max(0, goalTotal - beforeTotal);

    // Progress bar scale: from 1 full tier below goal (e.g. Diamond 3 0 RR) -> goalTier 0 RR (100 RR span)
    // If more than 100 RR away, dynamically expand span to 200/300 RR so bar still moves meaningfully
    const maxDist = Math.max(100, Math.ceil(Math.max(rrRemainingBefore, rrRemainingAfter) / 100) * 100);
    const baseTotal = goalTotal - maxDist;

    const percentBefore = Math.max(0, Math.min(100, Math.round(((beforeTotal - baseTotal) / maxDist) * 100)));
    const percentAfter = Math.max(0, Math.min(100, Math.round(((afterTotal - baseTotal) / maxDist) * 100)));

    return {
      enabled: true,
      goalName,
      goalTier,
      currentRank: match.rankAfter || this.config.currentRankFallback || 'Diamante 3',
      rrAfter,
      rrBefore: Math.max(0, Math.min(100, rrAfter - rrChange)),
      rrRemainingBefore,
      rrRemainingAfter,
      percentBefore,
      percentAfter,
      reached: rrRemainingAfter === 0,
      closer: rrChange > 0
    };
  }

  emitMatchAlert(match, { respectDelay = true } = {}) {
    const isLoss = match.rrChange < 0;
    const isGain = match.rrChange > 0;

    if (isLoss && !this.config.showLossAlert) return;
    if (isGain && !this.config.showGainAlert) return;
    if (!isLoss && !isGain) return;

    const titleTpl = isLoss ? this.config.lossTitle : this.config.gainTitle;
    const subTpl = isLoss ? this.config.lossSubtitle : this.config.gainSubtitle;
    const rawDelay = isLoss ? this.config.lossAlertDelayMs : this.config.gainAlertDelayMs;
    const parsedDelay = Number(rawDelay);
    const delayMs = respectDelay
      ? Math.max(0, Math.min(30000, Number.isFinite(parsedDelay) ? parsedDelay : 0))
      : 0;

    const payload = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: isLoss ? 'loss' : 'gain',
      rrChange: match.rrChange,
      rrAfter: match.rrAfter ?? null,
      rankAfter: match.rankAfter || '',
      map: match.map || 'Valorant',
      score: match.score || '',
      agent: match.agent || '',
      agentIcon: match.agentIcon || '',
      kills: match.kills,
      deaths: match.deaths,
      assists: match.assists,
      kda: match.kda || (match.kills != null ? `${match.kills}/${match.deaths}/${match.assists}` : ''),
      kd: match.kd ?? (match.kills != null && match.deaths != null ? Number((match.kills / Math.max(1, match.deaths)).toFixed(2)) : null),
      acs: match.acs,
      hsPercent: match.hsPercent,
      adr: match.adr ?? null,
      ddDelta: match.ddDelta ?? null,
      kastPercent: match.kastPercent ?? null,
      firstKills: match.firstKills ?? null,
      firstDeaths: match.firstDeaths ?? null,
      placement: match.placement ?? null,
      mvpBadge: match.mvpBadge || '',
      multiKills: match.multiKills || null,
      showExtendedStats: this.config.showExtendedStats !== false,
      title: this.formatTemplate(titleTpl, match),
      subtitle: this.formatTemplate(subTpl, match),
      mediaUrl: isLoss ? this.config.lossMediaUrl : this.config.gainMediaUrl,
      audioUrl: isLoss ? this.config.lossAudioUrl : this.config.gainAudioUrl,
      sound: Boolean(this.config.alertSound),
      ttsEnabled: Boolean(this.config.ttsEnabled),
      ttsVoiceLang: this.config.ttsVoiceLang || 'es-ES',
      durationMs: Math.max(3000, Number(this.config.alertDurationMs) || 9000),
      goal: this.computeGoalProgress(match)
    };

    if (delayMs > 0) {
      const ts = new Date().toLocaleTimeString('es-ES');
      console.log(`[${ts}] [Alert] Alerta de ${isLoss ? 'derrota' : 'victoria'} (${payload.map} ${payload.rrChange > 0 ? '+' : ''}${payload.rrChange} RR) programada en ${delayMs} ms (clientes SSE: ${this.clients.size})`);
      const timer = setTimeout(() => {
        this.pendingAlertTimers.delete(timer);
        this.broadcast('twitch_alert', payload);
      }, delayMs);
      this.pendingAlertTimers.add(timer);
    } else {
      this.broadcast('twitch_alert', payload);
    }
  }

  replayLastMatch() {
    if (!this.lastMatch) return false;
    this.emitMatchAlert(this.lastMatch);
    return true;
  }

  triggerTestAlert(type = 'loss') {
    const baseRR = Number(this.config.currentRRFallback) || 48;
    const baseTier = Number(this.config.currentTierFallback) || 20;
    const baseRank = this.config.currentRankFallback || 'Diamante 3';

    if (type === 'gain') {
      const rrChange = 22;
      this.emitMatchAlert({
        map: 'Haven',
        rrChange,
        rrAfter: Math.min(100, baseRR + rrChange),
        tierAfter: baseTier,
        rankAfter: baseRank,
        score: '13 - 8',
        agent: 'Jett',
        kills: 24,
        deaths: 13,
        assists: 5,
        kda: '24/13/5',
        kd: 1.85,
        acs: 286,
        hsPercent: 31,
        adr: 184,
        ddDelta: 46,
        kastPercent: 81,
        firstKills: 5,
        firstDeaths: 2,
        placement: 1,
        mvpBadge: 'MATCH MVP',
        multiKills: { k3: 2, k4: 1, ace: 0 }
      });
    } else {
      const rrChange = -24;
      this.emitMatchAlert({
        map: 'Ascent',
        rrChange,
        rrAfter: Math.max(0, baseRR + rrChange),
        tierAfter: baseTier,
        rankAfter: baseRank,
        score: '8 - 13',
        agent: 'Reyna',
        kills: 14,
        deaths: 18,
        assists: 4,
        kda: '14/18/4',
        kd: 0.78,
        acs: 189,
        hsPercent: 22,
        adr: 128,
        ddDelta: -21,
        kastPercent: 62,
        firstKills: 2,
        firstDeaths: 4,
        placement: 5,
        mvpBadge: '#5',
        multiKills: { k3: 1, k4: 0, ace: 0 }
      });
    }
  }

  simulateLiveMatch({ active = true, map = 'Ascent', queueName = 'Competitivo', allyScore = 9, enemyScore = 11, status = 'INGAME' } = {}) {
    if (!active) {
      this.liveMatch = {
        active: false,
        simulated: false,
        status: 'MENUS',
        map: '',
        queueName: '',
        isRanked: false,
        allyScore: 0,
        enemyScore: 0
      };
    } else {
      this.liveMatch = {
        active: true,
        simulated: true,
        status,
        map,
        queueName,
        isRanked: queueName.toLowerCase().includes('comp'),
        allyScore: Number(allyScore) || 0,
        enemyScore: Number(enemyScore) || 0
      };
    }
    this.broadcastState();
  }
}

module.exports = { AlertEngineState };
