const fs = require('fs');
const path = require('path');

const CONFIG_PATH = path.join(__dirname, '..', 'config.json');

const DEFAULT_CONFIG = {
  port: 3344,
  riotName: '',
  riotTag: '',
  region: 'eu',
  henrikApiKey: '',
  useLocalClient: true,
  pollIntervalMs: 10000,
  localPollIntervalMs: 3000,

  // Twitch-style alert settings
  alertDurationMs: 9000,
  lossAlertDelayMs: 0,
  gainAlertDelayMs: 0,
  alertSound: true,
  ttsEnabled: false,
  ttsVoiceLang: 'es-ES',
  showLossAlert: true,
  showGainAlert: true,
  showExtendedStats: true,

  // Customizable texts (supports {rr}, {map}, {score}, {kda}, {agent})
  lossTitle: '¡-{rr} RR PERDIDOS!',
  lossSubtitle: 'Riot se ha quedado con tus puntos en {map} ({score})',
  gainTitle: '¡+{rr} RR GANADOS!',
  gainSubtitle: 'Victoria en {map} ({score}) con {agent}',

  // Optional custom media (URL or uploaded /uploads/... path)
  lossMediaUrl: '',
  lossAudioUrl: '',
  gainMediaUrl: '',
  gainAudioUrl: '',

  // Rank Goal tracker inside the post-match alert
  goalEnabled: true,
  goalTier: 21, // 21 = Ascendant 1
  goalName: 'Ascendente 1',
  currentTierFallback: 20, // 20 = Diamond 3
  currentRankFallback: 'Diamante 3',
  currentRRFallback: 48
};

function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
      return { ...DEFAULT_CONFIG, ...parsed };
    }
  } catch (err) {
    console.error('[Config] Error leyendo config.json:', err.message);
  }
  return { ...DEFAULT_CONFIG };
}

function saveConfig(partial) {
  const merged = { ...loadConfig(), ...partial };
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(merged, null, 2), 'utf8');
  return merged;
}

module.exports = {
  DEFAULT_CONFIG,
  loadConfig,
  saveConfig
};
