window.TwitchAlertPlayer = (function () {
  const queue = [];
  let active = false;
  let audioCtx = null;

  function playDefaultSound(isLoss) {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});

      const now = audioCtx.currentTime;
      const master = audioCtx.createGain();
      master.gain.setValueAtTime(0.45, now);
      master.connect(audioCtx.destination);

      if (isLoss) {
        // Defeat sound (balanced gentle volume)
        const notes = [293.66, 246.94, 196.0, 146.83];
        notes.forEach((freq, i) => {
          const osc = audioCtx.createOscillator();
          const gain = audioCtx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(freq, now + i * 0.11);
          osc.frequency.exponentialRampToValueAtTime(freq * 0.85, now + i * 0.11 + 0.2);

          gain.gain.setValueAtTime(0.0001, now + i * 0.11);
          gain.gain.linearRampToValueAtTime(0.14, now + i * 0.11 + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.11 + 0.28);

          const filter = audioCtx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(950, now + i * 0.11);

          osc.connect(filter);
          filter.connect(gain);
          gain.connect(master);
          osc.start(now + i * 0.11);
          osc.stop(now + i * 0.11 + 0.3);
        });
      } else {
        // Victorious fanfare (matched to the exact same perceived volume as defeat)
        const fanfare = [
          { f: 523.25, t: 0.0, d: 0.14, v: 0.055 },
          { f: 392.0, t: 0.12, d: 0.11, v: 0.05 },
          { f: 523.25, t: 0.23, d: 0.14, v: 0.06 },
          { f: 659.25, t: 0.36, d: 0.16, v: 0.065 },
          { f: 783.99, t: 0.5, d: 0.72, v: 0.07 }
        ];

        fanfare.forEach((n) => {
          const osc1 = audioCtx.createOscillator();
          const osc2 = audioCtx.createOscillator();
          const gain = audioCtx.createGain();
          const filter = audioCtx.createBiquadFilter();

          osc1.type = 'sawtooth';
          osc2.type = 'triangle';
          osc1.frequency.setValueAtTime(n.f, now + n.t);
          osc2.frequency.setValueAtTime(n.f * 1.004, now + n.t);

          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(1200, now + n.t);
          filter.frequency.exponentialRampToValueAtTime(2600, now + n.t + 0.08);
          filter.frequency.exponentialRampToValueAtTime(1500, now + n.t + n.d);

          gain.gain.setValueAtTime(0.0001, now + n.t);
          gain.gain.linearRampToValueAtTime(n.v, now + n.t + 0.025);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + n.t + n.d);

          osc1.connect(filter);
          osc2.connect(filter);
          filter.connect(gain);
          gain.connect(master);

          osc1.start(now + n.t);
          osc2.start(now + n.t);
          osc1.stop(now + n.t + n.d + 0.04);
          osc2.stop(now + n.t + n.d + 0.04);
        });

        const chord = [261.63, 329.63, 392.0, 523.25, 1046.5];
        chord.forEach((freq, idx) => {
          const osc = audioCtx.createOscillator();
          const gain = audioCtx.createGain();
          osc.type = idx === 4 ? 'sine' : 'triangle';
          osc.frequency.setValueAtTime(freq, now + 0.5);

          const peak = idx === 4 ? 0.028 : 0.035;
          gain.gain.setValueAtTime(0.0001, now + 0.5);
          gain.gain.linearRampToValueAtTime(peak, now + 0.56);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.35);

          osc.connect(gain);
          gain.connect(master);
          osc.start(now + 0.5);
          osc.stop(now + 1.4);
        });
      }
    } catch {
      // Ignore autoplay blocks
    }
  }

  function playAlertAudio(payload) {
    if (!payload.sound) return;
    if (payload.audioUrl) {
      const audio = new Audio(payload.audioUrl);
      audio.volume = 0.45;
      audio.play().catch(() => playDefaultSound(payload.type === 'loss'));
    } else {
      playDefaultSound(payload.type === 'loss');
    }
  }

  function speakTts(payload) {
    if (!payload.ttsEnabled || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const text = `${payload.title}. ${payload.subtitle}`;
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = payload.ttsVoiceLang || 'es-ES';
      utter.rate = 1.02;
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore TTS errors
    }
  }

  function esc(v) {
    return String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function highlightRR(title) {
    return esc(title).replace(/([+-]?\d+\s*RR)/gi, '<span class="rr-highlight">$1</span>');
  }

  function getRankColor(rankName) {
    const r = String(rankName || '').toLowerCase();
    if (r.includes('ascend')) return '#34d399';
    if (r.includes('diam')) return '#c084fc';
    if (r.includes('immort') || r.includes('inmort')) return '#f43f5e';
    if (r.includes('radian')) return '#fef08a';
    if (r.includes('plat')) return '#22d3ee';
    if (r.includes('gold') || r.includes('oro')) return '#facc15';
    if (r.includes('silv') || r.includes('plata')) return '#cbd5e1';
    if (r.includes('bronz')) return '#d97706';
    return '#e2e8f0';
  }

  function render(stage, payload, onDone) {
    const isLoss = payload.type === 'loss';
    const sign = payload.rrChange > 0 ? '+' : '';
    const duration = Math.max(3000, Number(payload.durationMs) || 9000);

    const mediaHtml = payload.mediaUrl
      ? `<img class="alert-custom-gif" src="${esc(payload.mediaUrl)}" alt="Alert Media" />`
      : `
        <div class="alert-logo-medallion">
          <img src="/assets/channel-avatar.jpg" alt="gutaardo16_" />
        </div>
      `;

    const statsCells = [];
    statsCells.push({
      label: 'MAPA',
      val: payload.score ? `${payload.map} ${payload.score.replace(/\s+/g, '')}` : payload.map || 'Valorant'
    });
    if (payload.kda) {
      statsCells.push({ label: 'K / D / A', val: payload.kda });
    } else if (payload.agent) {
      statsCells.push({ label: 'AGENTE', val: payload.agent });
    }
    if (payload.kd != null) {
      statsCells.push({
        label: 'K/D',
        val: Number(payload.kd).toFixed(2),
        cls: Number(payload.kd) >= 1 ? 'accent-gain' : 'accent-loss'
      });
    }
    if (payload.acs != null) {
      statsCells.push({ label: 'ACS', val: String(payload.acs), cls: 'accent-gold' });
    }
    if (statsCells.length < 4 && payload.hsPercent != null) {
      statsCells.push({ label: 'HS%', val: `${payload.hsPercent}%` });
    }
    if (statsCells.length < 4 && payload.rankAfter) {
      statsCells.push({
        label: 'RR ACTUAL',
        val: payload.rrAfter != null ? `${payload.rrAfter} RR` : payload.rankAfter,
        cls: isLoss ? 'accent-loss' : 'accent-gain'
      });
    }

    const cols = Math.max(1, Math.min(4, statsCells.length));
    const statsHtml = statsCells
      .slice(0, 4)
      .map(
        (c) => `
          <div class="stat-cell">
            <span class="stat-label">${esc(c.label)}</span>
            <span class="stat-val ${c.cls || ''}">${esc(c.val)}</span>
          </div>
        `
      )
      .join('');

    // Tracker.gg-style extended individual stats strip
    let extStatsHtml = '';
    if (payload.showExtendedStats !== false) {
      const extCells = [];
      if (payload.adr != null) {
        extCells.push({ label: 'ADR', val: String(payload.adr) });
      }
      if (payload.ddDelta != null) {
        const ddSign = payload.ddDelta > 0 ? '+' : '';
        extCells.push({
          label: 'DDΔ',
          val: `${ddSign}${payload.ddDelta}`,
          cls: payload.ddDelta >= 0 ? 'accent-gain' : 'accent-loss'
        });
      }
      if (payload.hsPercent != null) {
        extCells.push({ label: 'HS%', val: `${payload.hsPercent}%` });
      }
      if (payload.kastPercent != null) {
        extCells.push({ label: 'KAST', val: `${payload.kastPercent}%` });
      }
      if (payload.firstKills != null && payload.firstDeaths != null) {
        extCells.push({
          label: 'FK / FD',
          val: `${payload.firstKills} / ${payload.firstDeaths}`,
          cls: payload.firstKills >= payload.firstDeaths ? 'accent-gain' : 'accent-loss'
        });
      }
      if (extCells.length > 0) {
        extStatsHtml = `
          <div class="stats-strip stats-strip-ext" style="grid-template-columns: repeat(${extCells.length}, 1fr)">
            ${extCells
              .map(
                (c) => `
                  <div class="stat-cell stat-cell-ext">
                    <span class="stat-label">${esc(c.label)}</span>
                    <span class="stat-val stat-val-ext ${c.cls || ''}">${esc(c.val)}</span>
                  </div>
                `
              )
              .join('')}
          </div>
        `;
      }
    }

    // Extra Tracker.gg badges (Agent, MVP/#Placement, Multi-kills)
    const extraPills = [];
    if (payload.agent) {
      const iconImg = payload.agentIcon
        ? `<img class="pill-agent-icon" src="${esc(payload.agentIcon)}" alt="" />`
        : '';
      extraPills.push(`<span class="gc-pill gc-pill-brand">${iconImg}${esc(payload.agent)}</span>`);
    }
    if (payload.mvpBadge) {
      const isMvp = payload.mvpBadge.includes('MVP');
      extraPills.push(`<span class="gc-pill ${isMvp ? 'gc-pill-mvp' : 'gc-pill-brand'}">${esc(payload.mvpBadge)}</span>`);
    }
    if (payload.multiKills) {
      const mkParts = [];
      if (payload.multiKills.ace > 0) mkParts.push(payload.multiKills.ace > 1 ? `${payload.multiKills.ace}× ACE` : 'ACE');
      if (payload.multiKills.k4 > 0) mkParts.push(payload.multiKills.k4 > 1 ? `${payload.multiKills.k4}× 4K` : '4K');
      if (payload.multiKills.k3 > 0) mkParts.push(payload.multiKills.k3 > 1 ? `${payload.multiKills.k3}× 3K` : '3K');
      if (mkParts.length > 0) {
        extraPills.push(`<span class="gc-pill gc-pill-mvp">${esc(mkParts.join(' • '))}</span>`);
      }
    }

    const slashHtml = isLoss
      ? `
        <div class="knife-slash-overlay" aria-hidden="true">
          <div class="slash-flash"></div>
          <svg class="knife-slash-svg" viewBox="0 0 600 320" preserveAspectRatio="none">
            <defs>
              <linearGradient id="bladeGrad" x1="100%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stop-color="#ffffff" />
                <stop offset="50%" stop-color="#e2e8f0" />
                <stop offset="85%" stop-color="#f43f5e" />
                <stop offset="100%" stop-color="#9f1239" />
              </linearGradient>
            </defs>
            <path class="slash-glow-path" d="M 560 -10 Q 320 120 35 330" />
            <path class="slash-blade-path" d="M 560 -10 Q 320 120 35 330" />
            <path class="slash-scar-path" d="M 560 -10 Q 320 120 35 330" />
          </svg>
        </div>
      `
      : '';

    const victoryOverlayHtml = !isLoss
      ? `
        <div class="victory-fx-overlay" aria-hidden="true">
          <div class="victory-glow-pulse"></div>
          <div class="victory-sweep-flash"></div>
        </div>
      `
      : '';

    const confettiColors = ['#34d399', '#10b981', '#fbbf24', '#f8fafc', '#6ee7b7'];
    const confettiHtml = !isLoss
      ? `<div class="victory-confetti-burst" aria-hidden="true">${Array.from({ length: 30 }, (_, i) => {
          const angle = (Math.PI * 2 * i) / 30 + (Math.random() * 0.25 - 0.125);
          const dist = 160 + Math.random() * 190;
          const tx = Math.round(Math.cos(angle) * dist);
          const ty = Math.round(Math.sin(angle) * dist * 0.72 - 55);
          const rot = Math.round((Math.random() > 0.5 ? 1 : -1) * (180 + Math.random() * 260));
          const w = 6 + Math.round(Math.random() * 5);
          const h = 9 + Math.round(Math.random() * 8);
          const dur = (1.45 + Math.random() * 0.75).toFixed(2);
          const delay = (0.08 + Math.random() * 0.16).toFixed(2);
          const color = confettiColors[i % confettiColors.length];
          return `<span class="confetti-piece" style="--tx:${tx}px;--ty:${ty}px;--rot:${rot}deg;--w:${w}px;--h:${h}px;--dur:${dur}s;--delay:${delay}s;--c:${color}"></span>`;
        }).join('')}</div>`
      : '';

    const goal = payload.goal;
    let goalHtml = '';
    if (goal && goal.enabled) {
      const statusCls = goal.reached ? 'reached' : goal.closer ? 'closer' : 'farther';
      const statusText = goal.reached
        ? '¡META ALCANZADA!'
        : goal.closer
          ? `▲ TE ACERCAS (${sign}${payload.rrChange} RR)`
          : `▼ TE ALEJAS (${payload.rrChange} RR)`;
      const remainingText = goal.reached
        ? `¡Ya eres ${esc(goal.goalName)}!`
        : `Faltan ${goal.rrRemainingAfter} RR para ${esc(goal.goalName)}`;

      const goalColor = getRankColor(goal.goalName);
      const currentColor = getRankColor(goal.currentRank);

      goalHtml = `
        <div class="goal-box">
          <div class="goal-header">
            <span class="goal-title">META: <strong style="color:${goalColor}">${esc(goal.goalName)}</strong></span>
            <span class="goal-delta-tag ${statusCls}">${statusText}</span>
          </div>
          <div class="goal-track">
            <div class="goal-fill" id="goalBarFill" style="width: ${goal.percentBefore}%"></div>
          </div>
          <div class="goal-footer">
            <span><strong style="color:${currentColor}">${esc(goal.currentRank)}</strong> • <strong>${goal.rrAfter}/100 RR</strong></span>
            <span><strong>${remainingText}</strong></span>
          </div>
        </div>
      `;
    }

    stage.innerHTML = `
      ${confettiHtml}
      <div class="twitch-alert ${isLoss ? 'loss' : 'gain'}" id="activeTwitchAlert">
        <div class="alert-media-wrap">${mediaHtml}</div>
        <div class="alert-card">
          <img class="alert-watermark" src="/assets/guta-logo.jpg" alt="" />
          ${slashHtml}
          ${victoryOverlayHtml}
          <div class="alert-content">
            <div class="alert-pills">
              <span class="gc-pill gc-pill-brand">GUTACREW • @GUTAARDO16_</span>
              <span class="gc-pill gc-pill-status">${isLoss ? 'DERROTA • RR PERDIDO' : 'VICTORIA • RR GANADO'}</span>
              ${extraPills.join('')}
            </div>
            <div class="alert-title">${highlightRR(payload.title)}</div>
            <div class="alert-subtitle">${esc(payload.subtitle)}</div>
            <div class="stats-strip" style="grid-template-columns: repeat(${cols}, 1fr)">
              ${statsHtml}
            </div>
            ${extStatsHtml}
            ${goalHtml}
          </div>
          <div class="alert-progress" id="alertProgress"></div>
        </div>
      </div>
    `;

    const el = document.getElementById('activeTwitchAlert');
    const prog = document.getElementById('alertProgress');
    const goalBar = document.getElementById('goalBarFill');

    playAlertAudio(payload);
    setTimeout(() => speakTts(payload), 650);

    requestAnimationFrame(() => {
      el.classList.add('show');
      prog.style.transition = `transform ${duration}ms linear`;
      requestAnimationFrame(() => {
        prog.style.transform = 'scaleX(0)';
      });
      if (goal && goalBar) {
        setTimeout(() => {
          goalBar.style.width = `${goal.percentAfter}%`;
        }, 550);
      }
    });

    setTimeout(() => {
      el.classList.remove('show');
      el.classList.add('hide');
      setTimeout(() => {
        stage.innerHTML = '';
        onDone();
      }, 400);
    }, duration);
  }

  function next(stage) {
    if (active || queue.length === 0) return;
    active = true;
    const item = queue.shift();
    render(stage, item, () => {
      active = false;
      next(stage);
    });
  }

  function enqueue(stage, payload) {
    queue.push(payload);
    next(stage);
  }

  return { enqueue };
})();
