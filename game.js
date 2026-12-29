/* ============================================================================
   HARPOON ARCHIMEDES — Phase 1: Sky-Whale Cloud Dock Foundation
   2D HTML5 Canvas Game Engine
   ============================================================================ */

(() => {
  'use strict';

  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');

  // HUD Elements
  const hudCisternFill = document.getElementById('hud-cistern-fill');
  const hudCisternPct = document.getElementById('hud-cistern-pct');
  const hudLiftFill = document.getElementById('hud-lift-fill');
  const hudLiftPct = document.getElementById('hud-lift-pct');
  const hudLevel = document.getElementById('hud-level');
  const hudTimer = document.getElementById('hud-timer');
  const hudTensionFill = document.getElementById('hud-tension-fill');
  const hudTensionPct = document.getElementById('hud-tension-pct');
  const hudParcels = document.getElementById('hud-parcels');
  const hudWinch = document.getElementById('hud-winch');
  const hudScore = document.getElementById('hud-score');
  const pumpStateEl = document.getElementById('pump-state');
  const spotlightStateEl = document.getElementById('spotlight-state');
  const btnSpotlight = document.getElementById('btn-spotlight');
  const btnPump = document.getElementById('btn-pump');
  const btnSound = document.getElementById('btn-sound');
  const btnReset = document.getElementById('btn-reset');
  const btnStart = document.getElementById('btn-start');
  const titleOverlay = document.getElementById('title-overlay');
  const victoryOverlay = document.getElementById('victory-overlay');
  const victoryStats = document.getElementById('victory-stats');
  const btnReplay = document.getElementById('btn-replay');
  const btnNextLevel = document.getElementById('btn-next-level');

  // Logical World Coordinates (scaled responsively to fill viewport)
  const WORLD_W = 1280;
  const WORLD_H = 720;

  let viewScale = 1;
  let offsetX = 0;
  let offsetY = 0;

  // Game State
  const state = {
    started: false,
    won: false,
    time: 0,
    elapsed: 0,
    level: 1,
    score: 0,
    parcelsDelivered: 0,
    parcelGoal: 12,
    pumpBoost: false,
    pumpBoostTimer: 0,
    soundEnabled: true,
    shake: 0,
    cableTension: 0,
    snapCooldown: 0,
    spotlightEnabled: true,
    spotlightAngle: 0,
  };

  // Offscreen lighting canvas for the rotating spotlight cone
  const lightCanvas = document.createElement('canvas');
  lightCanvas.width = WORLD_W;
  lightCanvas.height = WORLD_H;
  const lightCtx = lightCanvas.getContext('2d');

  // Input
  const keys = new Set();
  const mouse = { x: WORLD_W * 0.5, y: WORLD_H * 0.4, down: false };

  // Audio (lightweight Web Audio SFX)
  let audioCtx = null;
  function playTone(freq, duration = 0.12, type = 'triangle', gainVal = 0.08, endFreq = null) {
    if (!state.soundEnabled) return;
    try {
      if (!audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        audioCtx = new AC();
      }
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), audioCtx.currentTime + duration);
      }
      gain.gain.setValueAtTime(gainVal, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + duration);
    } catch (_) {
      // Ignore audio errors when autoplay blocked
    }
  }

  // World Entities
  let clouds = [];
  let floatingIslands = [];
  let distantWhales = [];
  let waterStations = [];
  let floatingPlatforms = [];
  let screwPumps = [];
  let cisterns = [];
  let winchCables = [];
  let waterParcels = [];
  let particles = [];
  let floatingTexts = [];
  let skyWhale = null;

  // Player (Small Mechanical Winch Operator Automaton)
  const player = {
    x: 420,
    y: 430,
    w: 28,
    h: 44,
    vx: 0,
    vy: 0,
    onGround: false,
    facing: 1,
    aimAngle: -0.35,
    walkPhase: 0,
    idlePhase: 0,
    keyAngle: 0,
    interactTimer: 0,
    steamTimer: 0,
  };

  // Harpoon & Winch Tether
  const harpoon = {
    state: 'ready', // 'ready' | 'flying' | 'attached' | 'retracting'
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    maxRange: 440,
    attachedParcel: null,
    ropePoints: [],
  };

  function buildWorld(levelNum = 1) {
    state.level = levelNum;
    state.parcelGoal = levelNum === 2 ? 16 : 12;
    state.score = 0;
    state.won = false;
    state.elapsed = 0;
    state.parcelsDelivered = 0;
    state.cableTension = 0;
    state.snapCooldown = 0;
    if (victoryOverlay) victoryOverlay.classList.add('hidden');
    state.pumpBoost = false;
    state.pumpBoostTimer = 0;
    state.shake = 0;

    // Drifting Clouds (3 parallax layers)
    clouds = [];
    for (let i = 0; i < 18; i++) {
      const layer = i < 6 ? 0 : i < 12 ? 1 : 2;
      clouds.push({
        x: Math.random() * (WORLD_W + 300) - 150,
        y: layer === 0 ? 80 + Math.random() * 200 : layer === 1 ? 260 + Math.random() * 220 : 540 + Math.random() * 160,
        scale: layer === 0 ? 0.6 + Math.random() * 0.45 : layer === 1 ? 0.85 + Math.random() * 0.5 : 1.1 + Math.random() * 0.7,
        speed: (layer + 1) * (6 + Math.random() * 6),
        layer,
        alpha: layer === 0 ? 0.45 : layer === 1 ? 0.62 : 0.82,
      });
    }

    // Floating Islands in the sky background
    floatingIslands = [
      { x: 180, y: 215, rx: 92, ry: 30, depth: 58, hasWaterfall: true, hasTree: true, hasWindmill: false, bobPhase: 0.4 },
      { x: 640, y: 170, rx: 118, ry: 34, depth: 74, hasWaterfall: true, hasTree: true, hasWindmill: true, bobPhase: 1.9 },
      { x: 1110, y: 250, rx: 86, ry: 26, depth: 54, hasWaterfall: false, hasTree: true, hasWindmill: false, bobPhase: 3.1 },
    ];

    // Distant Sky Whales gliding across the horizon
    distantWhales = [
      { x: 260, y: 120, scale: 0.34, speed: 12, phase: 0.5, hue: '#4c88b0', belly: '#b9e4f2' },
      { x: 960, y: 195, scale: 0.24, speed: 8.5, phase: 2.2, hue: '#6c7ab8', belly: '#d2dcf7' },
    ];

    // Mechanical Water Stations on the dock flanks
    waterStations = [
      { x: 120, y: 368, label: 'INTAKE WHEEL', wheelAngle: 0, wheelDir: 1, gaugePhase: 0.2 },
      { x: 848, y: 406, label: 'PRESSURE MILL', wheelAngle: 1.1, wheelDir: -1, gaugePhase: 1.7 },
    ];

    // Gentle Sky-Whale moored beneath the Cloud Dock
    skyWhale = {
      x: 640,
      y: 590,
      baseY: 590,
      length: 560,
      phase: 0,
    };

    // Floating Platforms (timber & riveted brass decks, including beginner-friendly moving platforms)
    floatingPlatforms = [
      { id: 'main', x: 300, y: 472, w: 360, h: 30, bobAmp: 3, bobFreq: 0.9, phase: 0, lanterns: true },
      { id: 'left_dock', x: 70, y: 410, w: 190, h: 24, bobAmp: 5, bobFreq: 1.1, phase: 1.2, lanterns: true },
      { id: 'right_dock', x: 740, y: 448, w: 220, h: 26, bobAmp: 4, bobFreq: 0.85, phase: 2.4, lanterns: true },
      { id: 'mid_bridge', x: 470, baseX: 470, moveAmp: 85, moveFreq: 0.55, y: 345, w: 170, h: 20, bobAmp: 2.5, bobFreq: 1.25, phase: 0.7, lanterns: false },
      { id: 'upper_left', x: 110, y: 245, w: 210, h: 24, bobAmp: 2, bobFreq: 0.75, phase: 3.1, lanterns: true },
      { id: 'upper_right', x: 930, baseX: 930, moveAmp: 36, moveFreq: 0.45, y: 252, w: 240, h: 26, bobAmp: 2.2, bobFreq: 0.8, phase: 1.8, lanterns: true },
    ];

    // Upper Cisterns (ornate elevated glass & copper water reservoirs)
    cisterns = [
      { id: 'west', x: 165, y: 120, w: 100, h: 125, fill: 0.36, targetFill: 0.36, wavePhase: 0 },
      { id: 'east', x: 995, y: 116, w: 130, h: 136, fill: 0.28, targetFill: 0.28, wavePhase: 1.5 },
    ];

    // Archimedes Screw-Pumps lifting water from lower catch-basins to upper cisterns
    screwPumps = [
      {
        id: 'pump_west',
        x1: 235, y1: 412, // bottom intake
        x2: 205, y2: 225, // top outlet into west cistern
        radius: 22,
        angle: 0,
        speed: 4.5,
        spin: 0.25, // current normalized rotation speed (0..1.8)
        cranking: false,
        cisternIdx: 0,
        bubbles: Array.from({ length: 10 }, (_, i) => i / 10),
      },
      {
        id: 'pump_east',
        x1: 890, y1: 450,
        x2: 1020, y2: 228,
        radius: 25,
        angle: 1.2,
        speed: 4.5,
        spin: 0.25,
        cranking: false,
        cisternIdx: 1,
        bubbles: Array.from({ length: 12 }, (_, i) => i / 12),
      },
    ];

    // Overhead Winch Cables & Brass Pulleys
    winchCables = [
      { x1: 215, y1: 120, x2: 565, y2: 160, sag: 34, hasHook: true, hookT: 0.35, hookDir: 1 },
      { x1: 565, y1: 160, x2: 1040, y2: 116, sag: 42, hasHook: true, hookT: 0.62, hookDir: -1 },
      { x1: 170, y1: 410, x2: 330, y2: 472, sag: 22, hasHook: false },
      { x1: 640, y1: 472, x2: 780, y2: 448, sag: 26, hasHook: false },
    ];

    // Reset player & harpoon
    player.x = 460;
    player.y = 420;
    player.vx = 0;
    player.vy = 0;
    player.onGround = false;
    player.carriedParcel = null;
    harpoon.state = 'ready';
    harpoon.attachedParcel = null;

    // Level 2: two separate lifting lanes & higher difficulty requiring both cistern targets
    if (state.level === 2) {
      for (const p of floatingPlatforms) {
        if (p.moveAmp) {
          p.moveFreq *= 1.45;
          p.moveAmp *= 1.15;
        }
      }
      cisterns[0].fill = 0.2;
      cisterns[0].targetFill = 0.2;
      cisterns[1].fill = 0.2;
      cisterns[1].targetFill = 0.2;
    }

    // Spawn buoyant Water Parcels at the lower dock catch-basins
    waterParcels = [];
    const spawnSpots = [160, 225, 390, 520, 810, 900];
    for (let i = 0; i < spawnSpots.length; i++) {
      spawnWaterParcel(spawnSpots[i]);
    }

    particles = [];
    floatingTexts = [];
    updateHUD();
  }

  function spawnWaterParcel(customX = null) {
    // Lower dock spawn zones (left_dock, main dock, right_dock)
    const zones = [
      { x: 165, y: 382 },
      { x: 390, y: 444 },
      { x: 540, y: 444 },
      { x: 830, y: 420 },
    ];
    const z = zones[Math.floor(Math.random() * zones.length)];
    const x = customX !== null ? customX : z.x + (Math.random() - 0.5) * 60;
    const y = customX !== null ? (x < 280 ? 382 : x > 700 ? 420 : 444) : z.y;
    waterParcels.push({
      x,
      y,
      baseY: y,
      r: 15 + Math.random() * 4,
      vx: (Math.random() < 0.5 ? -1 : 1) * (6 + Math.random() * 8),
      vy: 0,
      phase: Math.random() * Math.PI * 2,
      snagged: false,
      carried: false,
      onWinch: false,
      winchIdx: -1,
      winchT: 0,
      winchDir: 1,
      value: 100,
    });
  }

  function addParticles(x, y, count, color, speed = 80, life = 0.6) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = (0.3 + Math.random() * 0.85) * speed;
      particles.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s - 25,
        life,
        maxLife: life,
        size: 2 + Math.random() * 4,
        color,
      });
    }
  }

  function addFloatingText(x, y, text, color = '#f2cf7e') {
    floatingTexts.push({ x, y, text, color, life: 1.0, maxLife: 1.0 });
  }

  // Responsive DPR Canvas Resize
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    viewScale = Math.max(w / WORLD_W, h / WORLD_H);
    // Keep whole dock comfortably visible on wide & narrow screens
    const fitScale = Math.min(w / WORLD_W, h / WORLD_H);
    viewScale = fitScale * 1.0;
    offsetX = (w - WORLD_W * viewScale) * 0.5;
    offsetY = (h - WORLD_H * viewScale) * 0.5;
  }

  function screenToWorld(sx, sy) {
    return {
      x: (sx - offsetX) / viewScale,
      y: (sy - offsetY) / viewScale,
    };
  }

  function fireHarpoon() {
    if (!state.started) return;
    if (harpoon.state !== 'ready') return;
    const originX = player.x + player.w * 0.5;
    const originY = player.y + 18;
    const speed = 780;
    harpoon.state = 'flying';
    harpoon.x = originX;
    harpoon.y = originY;
    harpoon.vx = Math.cos(player.aimAngle) * speed;
    harpoon.vy = Math.sin(player.aimAngle) * speed;
    harpoon.attachedParcel = null;
    state.shake = 2.5;
    playTone(320, 0.14, 'sawtooth', 0.06, 140);
    addParticles(originX, originY, 6, '#f2cf7e', 90, 0.35);
    updateHUD();
  }

  function togglePumpBoost() {
    state.pumpBoost = !state.pumpBoost;
    player.interactTimer = 0.7;
    if (state.pumpBoost) {
      state.pumpBoostTimer = 6.0;
      playTone(220, 0.2, 'triangle', 0.08, 440);
      addParticles(player.x + player.w * 0.5, player.y + 8, 8, '#f8f3e6', 55, 0.45);
    } else {
      state.pumpBoostTimer = 0;
    }
    pumpStateEl.textContent = state.pumpBoost ? 'BOOST' : 'AUTO';
  }

  function deliverParcel(parcel) {
    // Choose the lower-filled cistern to reward the player visibly
    const targetIdx = cisterns[0].fill <= cisterns[1].fill ? 0 : 1;
    const cistern = cisterns[targetIdx];
    cistern.targetFill = Math.min(1, cistern.targetFill + 0.085);

    state.parcelsDelivered += 1;
    state.score += parcel.value;
    state.shake = 4;

    addParticles(parcel.x, parcel.y, 16, '#55d6e6', 140, 0.7);
    addFloatingText(parcel.x, parcel.y - 18, `+${parcel.value} WATER`, '#55d6e6');
    playTone(440, 0.18, 'sine', 0.09, 680);

    // Replace parcel after delivery
    const idx = waterParcels.indexOf(parcel);
    if (idx !== -1) waterParcels.splice(idx, 1);
    spawnWaterParcel();
    updateHUD();

    // Level winning condition
    const bothFull = cisterns[0].targetFill >= 0.99 && cisterns[1].targetFill >= 0.99;
    const wonNow = state.level === 2 ? bothFull : state.parcelsDelivered >= state.parcelGoal;
    if (!state.won && wonNow) {
      state.won = true;
      state.spotlightEnabled = false;
      if (spotlightStateEl) spotlightStateEl.textContent = 'OFF';
      for (let i = 0; i < 6; i++) {
        addParticles(180 + i * 180, 180 + (i % 2) * 80, 18, i % 2 === 0 ? '#55d6e6' : '#f2cf7e', 180, 1.4);
      }
      playTone(440, 0.16, 'triangle', 0.1, 554);
      setTimeout(() => playTone(554, 0.16, 'triangle', 0.1, 659), 150);
      setTimeout(() => playTone(659, 0.35, 'triangle', 0.12, 880), 300);

      const secs = Math.floor(state.elapsed);
      const mm = String(Math.floor(secs / 60)).padStart(2, '0');
      const ss = String(secs % 60).padStart(2, '0');
      const heading = victoryOverlay ? victoryOverlay.querySelector('h2') : null;
      if (heading) {
        heading.textContent = state.level === 2 ? 'LEVEL 2 COMPLETE!' : 'LEVEL 1 COMPLETE!';
      }
      if (btnNextLevel) {
        btnNextLevel.style.display = state.level === 2 ? 'none' : 'inline-block';
      }
      if (victoryStats) {
        victoryStats.innerHTML = `You delivered <strong>${state.parcelsDelivered} / ${state.parcelGoal}</strong> water parcels!<br>Time: <strong>${mm}:${ss}</strong> · Score: <strong>${state.score}</strong>`;
      }
      if (victoryOverlay) victoryOverlay.classList.remove('hidden');
    }
  }

  function snapCable() {
    state.cableTension = 0;
    state.snapCooldown = 1.1;
    state.shake = 10;
    playTone(140, 0.28, 'sawtooth', 0.12, 48);

    // Drop any parcel attached to the harpoon tether
    if (harpoon.attachedParcel) {
      const p = harpoon.attachedParcel;
      p.snagged = false;
      p.falling = true;
      p.vy = -40;
      addParticles(p.x, p.y, 16, '#f2cf7e', 140, 0.55);
      addFloatingText(p.x, p.y - 22, 'CABLE SNAPPED!', '#ff6b6b');
      harpoon.attachedParcel = null;
      harpoon.state = 'retracting';
    }

    // Drop any parcel riding on a screw-pump winch
    for (const wp of waterParcels) {
      if (wp.onWinch) {
        wp.onWinch = false;
        wp.falling = true;
        wp.vy = -30;
        addParticles(wp.x, wp.y, 14, '#ff6b6b', 130, 0.55);
        addFloatingText(wp.x, wp.y - 22, 'CABLE SNAPPED!', '#ff6b6b');
      }
    }
    updateHUD();
  }

  function updateHUD() {
    if (hudLevel) hudLevel.textContent = String(state.level);
    if (hudTimer) {
      const secs = Math.floor(state.elapsed);
      const mm = String(Math.floor(secs / 60)).padStart(2, '0');
      const ss = String(secs % 60).padStart(2, '0');
      hudTimer.textContent = `${mm}:${ss}`;
    }

    const avgFill = Math.round(((cisterns[0].fill + cisterns[1].fill) * 0.5) * 100);
    hudCisternFill.style.width = `${avgFill}%`;
    hudCisternPct.textContent = avgFill >= 100 ? 'FULL' : `${avgFill}%`;

    // Lifting progress (highest active parcel climbing a screw-pump)
    let liftProg = 0;
    for (const wp of waterParcels) {
      if (wp.onWinch && wp.winchT > liftProg) liftProg = wp.winchT;
    }
    const liftPct = Math.round(liftProg * 100);
    if (hudLiftFill) hudLiftFill.style.width = `${liftPct}%`;
    if (hudLiftPct) hudLiftPct.textContent = `${liftPct}%`;

    const tensionPct = Math.round(state.cableTension * 100);
    if (hudTensionFill) hudTensionFill.style.width = `${tensionPct}%`;
    if (hudTensionPct) {
      hudTensionPct.textContent = state.snapCooldown > 0 ? 'SNAP!' : `${tensionPct}%`;
      hudTensionPct.style.color =
        tensionPct >= 75 || state.snapCooldown > 0 ? '#ff6b6b' : tensionPct >= 45 ? '#f2cf7e' : '#f8f3e6';
    }
    hudParcels.textContent = `${state.parcelsDelivered} / ${state.parcelGoal}`;
    hudScore.textContent = String(state.score).padStart(4, '0');
    hudWinch.textContent =
      harpoon.state === 'ready'
        ? 'READY'
        : harpoon.state === 'flying'
        ? 'FIRING'
        : harpoon.state === 'attached'
        ? 'REELING'
        : 'REWIND';
  }

  // Update Simulation
  function update(dt) {
    state.time += dt;
    if (state.started) state.elapsed += dt;
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 18);

    // Clouds drift
    for (const c of clouds) {
      c.x += c.speed * dt;
      if (c.x > WORLD_W + 240) c.x = -240;
    }

    // Distant sky whales glide across the sky
    for (const dw of distantWhales) {
      dw.x += dw.speed * dt;
      dw.phase += dt * 0.9;
      if (dw.x > WORLD_W + 220) dw.x = -220;
    }

    // Rotating spotlight sweeps gently across the cloud dock
    state.spotlightAngle = Math.PI * 0.5 + Math.sin(state.time * 0.55) * 0.72;

    // Mechanical water stations spin waterwheels & pulse gauges
    const wheelMul = state.pumpBoost ? 2.4 : 1.0;
    for (const ws of waterStations) {
      ws.wheelAngle += dt * 1.6 * wheelMul * ws.wheelDir;
      ws.gaugePhase += dt * (state.pumpBoost ? 4.5 : 1.8);
    }

    // Sky-whale gentle swim
    skyWhale.phase += dt * 0.45;
    skyWhale.y = skyWhale.baseY + Math.sin(skyWhale.phase) * 12;

    // Platform bobbing & horizontal moving-platform obstacles
    for (const p of floatingPlatforms) {
      p.renderY = p.y + Math.sin(state.time * p.bobFreq + p.phase) * p.bobAmp;
      if (p.moveAmp) {
        const prevX = p.x;
        p.x = p.baseX + Math.sin(state.time * p.moveFreq + p.phase) * p.moveAmp;
        p.dx = p.x - prevX;
      } else {
        p.dx = 0;
      }
    }

    // Pump boost timer
    if (state.pumpBoost) {
      state.pumpBoostTimer -= dt;
      if (state.pumpBoostTimer <= 0) {
        state.pumpBoost = false;
        pumpStateEl.textContent = 'AUTO';
      }
    }

    // Archimedes Screw-Pumps rotation & water lift bubbles
    const holdingCrank = state.started && keys.has('KeyE');
    const rotatingWithKeys =
      state.started && (keys.has('KeyA') || keys.has('KeyD') || keys.has('ArrowLeft') || keys.has('ArrowRight'));
    const px = player.x + player.w * 0.5;
    const py = player.y + player.h * 0.5;

    for (const pump of screwPumps) {
      const distToIntake = Math.hypot(px - pump.x1, py - pump.y1);
      const isPlayerCranking = (holdingCrank && distToIntake < 260) || rotatingWithKeys || state.pumpBoost;
      pump.cranking = isPlayerCranking;

      const targetSpin = isPlayerCranking ? (rotatingWithKeys ? 1.45 : 1.75) : 0.18;
      pump.spin += (targetSpin - pump.spin) * Math.min(1, dt * 4.5);

      if (isPlayerCranking) {
        player.interactTimer = 0.2;
      }

      pump.angle += pump.speed * pump.spin * dt;
      for (let i = 0; i < pump.bubbles.length; i++) {
        pump.bubbles[i] += dt * 0.36 * pump.spin;
        if (pump.bubbles[i] >= 1) {
          pump.bubbles[i] -= 1;
          if (pump.spin > 0.35) {
            // Pour lifted water into upper cistern
            cisterns[pump.cisternIdx].targetFill = Math.min(
              1,
              cisterns[pump.cisternIdx].targetFill + 0.004 * pump.spin
            );
            addParticles(pump.x2, pump.y2, 2, '#55d6e6', 45, 0.4);
          }
        }
      }
    }

    // Cistern smooth fill & wave
    for (const c of cisterns) {
      c.fill += (c.targetFill - c.fill) * Math.min(1, dt * 3);
      c.wavePhase += dt * (state.pumpBoost ? 4.2 : 2.2);
    }

    // Winch cable realistic sway & keyboard/mouse winding
    const winding = state.started && (keys.has('KeyE') || mouse.down);
    const unwinding = state.started && keys.has('KeyQ');

    // Cable tension system
    if (state.snapCooldown > 0) {
      state.snapCooldown = Math.max(0, state.snapCooldown - dt);
    } else {
      const haulingLoad = harpoon.state === 'attached' || waterParcels.some((wp) => wp.onWinch);
      const excessPull = winding || state.pumpBoost;
      if (excessPull && haulingLoad) {
        state.cableTension = Math.min(1, state.cableTension + dt * (state.pumpBoost ? 0.48 : 0.34));
        if (state.cableTension >= 1) {
          snapCable();
        }
      } else if (excessPull) {
        state.cableTension = Math.min(0.62, state.cableTension + dt * 0.18);
      } else {
        state.cableTension = Math.max(0, state.cableTension - dt * (unwinding ? 0.75 : 0.55));
      }
    }
    updateHUD();
    for (const wc of winchCables) {
      if (wc.sway === undefined) {
        wc.sway = 0;
        wc.swayVel = 0;
      }
      if (wc.hasHook) {
        if (winding) {
          wc.hookT = Math.max(0.16, wc.hookT - dt * 0.24);
          wc.sag = Math.max(16, wc.sag - dt * 28);
          wc.swayVel += Math.sin(state.time * 7) * 0.9 * dt;
        } else if (unwinding) {
          wc.hookT = Math.min(0.84, wc.hookT + dt * 0.24);
          wc.sag = Math.min(62, wc.sag + dt * 28);
          wc.swayVel -= Math.sin(state.time * 5) * 0.6 * dt;
        } else {
          wc.hookT += dt * 0.05 * wc.hookDir;
          if (wc.hookT > 0.82) { wc.hookT = 0.82; wc.hookDir = -1; }
          if (wc.hookT < 0.18) { wc.hookT = 0.18; wc.hookDir = 1; }
          // Relax sag gently toward neutral
          wc.sag += (36 - wc.sag) * Math.min(1, dt * 1.5);
        }
        // Damped harmonic pendulum sway
        const spring = -wc.sway * 10;
        const damping = -wc.swayVel * 2.2;
        wc.swayVel += (spring + damping) * dt;
        wc.sway += wc.swayVel * dt;
      }
    }

    // Water parcels drift, carried by player, or riding winch-tether cables
    for (let i = waterParcels.length - 1; i >= 0; i--) {
      const wp = waterParcels[i];
      if (wp.snagged) continue;

      if (wp.carried) {
        wp.x = player.x + player.w * 0.5;
        wp.y = player.y - 16;
        // Auto-attach to winch-tether system when near a screw-pump intake or overhead cable hook
        for (let pIdx = 0; pIdx < screwPumps.length; pIdx++) {
          const sp = screwPumps[pIdx];
          if (Math.hypot(wp.x - sp.x1, wp.y - sp.y1) < 58) {
            wp.carried = false;
            player.carriedParcel = null;
            wp.onWinch = true;
            wp.winchIdx = pIdx; // ride up to upper cistern via cable/pump
            wp.winchT = 0;
            player.interactTimer = 0.6;
            playTone(520, 0.14, 'triangle', 0.08, 720);
            addFloatingText(wp.x, wp.y - 16, 'ATTACHED!', '#f2cf7e');
            addParticles(wp.x, wp.y, 10, '#f2cf7e', 75, 0.45);
            break;
          }
        }
        continue;
      }

      if (wp.falling) {
        wp.vy = (wp.vy || 0) + 520 * dt;
        wp.y += wp.vy * dt;
        const dockFloor = wp.x < 280 ? 382 : wp.x > 700 ? 420 : 444;
        if (wp.y >= dockFloor) {
          wp.y = dockFloor;
          wp.baseY = dockFloor;
          wp.vy = 0;
          wp.falling = false;
          addParticles(wp.x, wp.y, 8, '#55d6e6', 70, 0.4);
          playTone(220, 0.12, 'sine', 0.06, 140);
        }
        continue;
      }

      if (wp.onWinch) {
        const sp = screwPumps[wp.winchIdx];
        if (sp.spin > 0.35) {
          // Screw-pump rotation lifts the water parcel upward
          wp.vy = 0;
          wp.winchT += dt * sp.spin * 0.52;
        } else {
          // Gravity pulls the water parcel downward when lifting stops
          wp.vy = Math.min(1.1, (wp.vy || 0) + 0.95 * dt);
          wp.winchT -= wp.vy * dt;
          if (Math.random() < 0.25) {
            addParticles(wp.x, wp.y + wp.r, 1, '#55d6e6', 25, 0.3);
          }
        }
        wp.x = sp.x1 + (sp.x2 - sp.x1) * wp.winchT;
        wp.y = sp.y1 + (sp.y2 - sp.y1) * wp.winchT;
        if (wp.winchT >= 1) {
          deliverParcel(wp);
        } else if (wp.winchT <= 0) {
          // Returned to the lower dock basin under gravity
          wp.onWinch = false;
          wp.winchT = 0;
          wp.vy = 0;
          wp.baseY = wp.y;
          addParticles(wp.x, wp.y, 6, '#55d6e6', 50, 0.35);
          addFloatingText(wp.x, wp.y - 16, 'GRAVITY!', '#ffcf5c');
        }
        continue;
      }

      wp.phase += dt * 1.8;
      wp.x += wp.vx * dt;
      wp.y = wp.baseY + Math.sin(wp.phase) * 8;
      // Gently patrol lower dock bounds
      if (wp.x < 95) { wp.x = 95; wp.vx = Math.abs(wp.vx); }
      if (wp.x > WORLD_W - 95) { wp.x = WORLD_W - 95; wp.vx = -Math.abs(wp.vx); }

      // Player direct pickup at the lower dock when walking right up to a parcel
      if (state.started && !player.carriedParcel) {
        const px = player.x + player.w * 0.5;
        const py = player.y + player.h * 0.5;
        if (Math.hypot(wp.x - px, wp.y - py) < 34) {
          wp.carried = true;
          player.carriedParcel = wp;
          player.interactTimer = 0.35;
          playTone(390, 0.1, 'sine', 0.07, 520);
          addFloatingText(wp.x, wp.y - 18, 'TO PUMP →', '#55d6e6');
        }
      }
    }

    // Player physics & controls (active once started)
    if (state.started) {
      const moveLeft = keys.has('KeyA') || keys.has('ArrowLeft');
      const moveRight = keys.has('KeyD') || keys.has('ArrowRight');
      const speed = 260;

      if (moveLeft && !moveRight) {
        player.vx = -speed;
        player.facing = -1;
        player.walkPhase += dt * 10;
      } else if (moveRight && !moveLeft) {
        player.vx = speed;
        player.facing = 1;
        player.walkPhase += dt * 10;
      } else {
        player.vx *= Math.pow(0.001, dt);
        player.walkPhase = 0;
      }

      player.vy += 980 * dt; // Gravity
      const prevBottom = player.y + player.h;
      player.x += player.vx * dt;
      player.y += player.vy * dt;

      // Clamp horizontal world bounds
      if (player.x < 24) player.x = 24;
      if (player.x > WORLD_W - player.w - 24) player.x = WORLD_W - player.w - 24;

      // Platform landing collisions (one-way from above)
      player.onGround = false;
      for (const p of floatingPlatforms) {
        const py = p.renderY;
        const withinX = player.x + player.w > p.x + 4 && player.x < p.x + p.w - 4;
        if (withinX && player.vy >= 0 && prevBottom <= py + 10 && player.y + player.h >= py) {
          player.y = py - player.h;
          player.vy = 0;
          player.onGround = true;
          if (p.dx) player.x += p.dx; // carry player smoothly on moving platforms
          break;
        }
      }

      // Respawn softly on main dock if player falls into the cloud sea
      if (player.y > WORLD_H + 80) {
        player.x = 460;
        player.y = 380;
        player.vy = -120;
        addParticles(player.x + 14, player.y + 20, 12, '#ffffff', 90, 0.5);
      }

      // Mechanical operator animations (idle, walk, winch interaction)
      const isMoving = Math.abs(player.vx) > 12;
      const isInteracting = harpoon.state !== 'ready' || player.interactTimer > 0;
      if (player.interactTimer > 0) player.interactTimer = Math.max(0, player.interactTimer - dt);

      player.idlePhase += dt * (isMoving ? 1.5 : 3.2);
      player.keyAngle += dt * (isInteracting ? 10 : isMoving ? 5.5 : 2.2);

      player.steamTimer -= dt;
      if (player.steamTimer <= 0) {
        player.steamTimer = isInteracting ? 0.16 : isMoving ? 0.28 : 0.7;
        addParticles(
          player.x + player.w * 0.5 - player.facing * 10,
          player.y + 12,
          1,
          'rgba(245, 250, 255, 0.85)',
          24,
          0.45
        );
      }

      // Aim angle toward mouse
      const originX = player.x + player.w * 0.5;
      const originY = player.y + 18;
      player.aimAngle = Math.atan2(mouse.y - originY, mouse.x - originX);

      // Harpoon state machine
      if (harpoon.state === 'flying') {
        harpoon.x += harpoon.vx * dt;
        harpoon.y += harpoon.vy * dt;

        // Check collision with water parcels
        for (const wp of waterParcels) {
          const dx = wp.x - harpoon.x;
          const dy = wp.y - harpoon.y;
          if (Math.hypot(dx, dy) < wp.r + 14) {
            wp.snagged = true;
            harpoon.attachedParcel = wp;
            harpoon.state = 'attached';
            playTone(580, 0.1, 'triangle', 0.08, 420);
            addParticles(wp.x, wp.y, 10, '#55d6e6', 90, 0.45);
            updateHUD();
            break;
          }
        }

        const dist = Math.hypot(harpoon.x - originX, harpoon.y - originY);
        if (
          harpoon.state === 'flying' &&
          (dist > harpoon.maxRange || harpoon.x < 0 || harpoon.x > WORLD_W || harpoon.y < 0 || harpoon.y > WORLD_H)
        ) {
          harpoon.state = 'retracting';
          updateHUD();
        }
      } else if (harpoon.state === 'attached' || harpoon.state === 'retracting') {
        const dx = originX - harpoon.x;
        const dy = originY - harpoon.y;
        const dist = Math.hypot(dx, dy);
        const reelSpeed = harpoon.state === 'attached' ? 420 : 680;
        if (dist < 28) {
          if (harpoon.attachedParcel) {
            deliverParcel(harpoon.attachedParcel);
            harpoon.attachedParcel = null;
          }
          harpoon.state = 'ready';
          updateHUD();
        } else {
          harpoon.x += (dx / dist) * reelSpeed * dt;
          harpoon.y += (dy / dist) * reelSpeed * dt;
          if (harpoon.attachedParcel) {
            harpoon.attachedParcel.x = harpoon.x;
            harpoon.attachedParcel.y = harpoon.y;
          }
        }
      }
    }

    // Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 120 * dt;
      pt.life -= dt;
      if (pt.life <= 0) particles.splice(i, 1);
    }

    // Floating score texts
    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const ft = floatingTexts[i];
      ft.y -= 34 * dt;
      ft.life -= dt;
      if (ft.life <= 0) floatingTexts.splice(i, 1);
    }
  }

  // Rendering Helpers
  function drawSky() {
    const grad = ctx.createLinearGradient(0, 0, 0, WORLD_H);
    grad.addColorStop(0, '#2a7fd4');
    grad.addColorStop(0.36, '#58b4e8');
    grad.addColorStop(0.72, '#a7e2f2');
    grad.addColorStop(1, '#ffe4b5');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Warm sunlit crepuscular rays
    const sunX = 1040;
    const sunY = 128;
    ctx.save();
    ctx.translate(sunX, sunY);
    for (let i = 0; i < 6; i++) {
      const a = 2.0 + i * 0.24 + Math.sin(state.time * 0.25 + i) * 0.03;
      ctx.rotate(a);
      const rayGrad = ctx.createLinearGradient(0, 0, 620, 0);
      rayGrad.addColorStop(0, 'rgba(255, 248, 210, 0.16)');
      rayGrad.addColorStop(1, 'rgba(255, 248, 210, 0)');
      ctx.fillStyle = rayGrad;
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(620, -48);
      ctx.lineTo(620, 48);
      ctx.lineTo(0, 14);
      ctx.closePath();
      ctx.fill();
      ctx.rotate(-a);
    }
    ctx.restore();

    // Sun halo
    const halo = ctx.createRadialGradient(sunX, sunY, 16, sunX, sunY, 200);
    halo.addColorStop(0, 'rgba(255, 252, 224, 0.96)');
    halo.addColorStop(0.24, 'rgba(255, 232, 160, 0.48)');
    halo.addColorStop(1, 'rgba(255, 215, 130, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 200, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawFloatingIsland(isl) {
    const by = isl.y + Math.sin(state.time * 0.55 + isl.bobPhase) * 6;
    ctx.save();
    ctx.translate(isl.x, by);

    // Optional cascading sky waterfall
    if (isl.hasWaterfall) {
      const wfGrad = ctx.createLinearGradient(0, 6, 0, isl.depth + 85);
      wfGrad.addColorStop(0, 'rgba(92, 224, 246, 0.8)');
      wfGrad.addColorStop(0.7, 'rgba(165, 238, 252, 0.45)');
      wfGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = wfGrad;
      ctx.fillRect(-10, 6, 20, isl.depth + 85);

      // Animated white foam streaks
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 2;
      const foamOffset = (state.time * 38) % 24;
      for (let y = 12 + foamOffset; y < isl.depth + 60; y += 24) {
        ctx.beginPath();
        ctx.moveTo(-4, y);
        ctx.lineTo(-4, y + 10);
        ctx.moveTo(5, y - 6);
        ctx.lineTo(5, y + 4);
        ctx.stroke();
      }
    }

    // Layered sandstone / terracotta rock underside
    const rockGrad = ctx.createLinearGradient(0, 0, 0, isl.depth);
    rockGrad.addColorStop(0, '#c88959');
    rockGrad.addColorStop(0.55, '#9e6844');
    rockGrad.addColorStop(1, '#6f4b3c');
    ctx.fillStyle = rockGrad;
    ctx.beginPath();
    ctx.moveTo(-isl.rx, 4);
    ctx.lineTo(-isl.rx * 0.65, isl.depth * 0.62);
    ctx.lineTo(-isl.rx * 0.18, isl.depth * 0.92);
    ctx.lineTo(isl.rx * 0.12, isl.depth);
    ctx.lineTo(isl.rx * 0.55, isl.depth * 0.68);
    ctx.lineTo(isl.rx, 4);
    ctx.closePath();
    ctx.fill();

    // Lush emerald grass cap
    const grassGrad = ctx.createLinearGradient(0, -isl.ry, 0, 12);
    grassGrad.addColorStop(0, '#72d46e');
    grassGrad.addColorStop(1, '#3ca358');
    ctx.fillStyle = grassGrad;
    ctx.beginPath();
    ctx.ellipse(0, 0, isl.rx + 4, isl.ry, 0, Math.PI, 0, false);
    ctx.lineTo(isl.rx + 4, 8);
    ctx.quadraticCurveTo(isl.rx * 0.4, 16, 0, 10);
    ctx.quadraticCurveTo(-isl.rx * 0.4, 18, -isl.rx - 4, 8);
    ctx.closePath();
    ctx.fill();

    // Little adventure trees
    if (isl.hasTree) {
      for (const tx of [-isl.rx * 0.48, isl.rx * 0.44]) {
        ctx.fillStyle = '#734b2c';
        ctx.fillRect(tx - 3, -24, 6, 18);
        ctx.fillStyle = '#4ec468';
        ctx.beginPath();
        ctx.arc(tx, -30, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#82e088';
        ctx.beginPath();
        ctx.arc(tx - 4, -34, 7, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Mini educational windmill on center island
    if (isl.hasWindmill) {
      const mx = 12;
      const my = -12;
      ctx.fillStyle = '#f2e8cf';
      ctx.beginPath();
      ctx.moveTo(mx - 10, my);
      ctx.lineTo(mx - 6, my - 34);
      ctx.lineTo(mx + 6, my - 34);
      ctx.lineTo(mx + 10, my);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#d16b4f';
      ctx.beginPath();
      ctx.moveTo(mx - 9, my - 34);
      ctx.lineTo(mx, my - 46);
      ctx.lineTo(mx + 9, my - 34);
      ctx.closePath();
      ctx.fill();

      ctx.save();
      ctx.translate(mx, my - 30);
      ctx.rotate(state.time * 1.1);
      ctx.fillStyle = '#f8f3e6';
      ctx.strokeStyle = '#9c6e3b';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 4; i++) {
        ctx.rotate(Math.PI * 0.5);
        ctx.fillRect(2, -3, 22, 6);
        ctx.strokeRect(2, -3, 22, 6);
      }
      ctx.restore();
    }

    ctx.restore();
  }

  function drawDistantWhale(dw) {
    const wy = dw.y + Math.sin(dw.phase) * 9;
    ctx.save();
    ctx.translate(dw.x, wy);
    ctx.scale(dw.scale, dw.scale);
    ctx.globalAlpha = 0.68;

    // Gentle cloud wake behind whale
    ctx.fillStyle = 'rgba(255, 255, 255, 0.38)';
    ctx.beginPath();
    ctx.ellipse(-280, 0, 75, 16, 0, 0, Math.PI * 2);
    ctx.fill();

    // Whale body
    ctx.fillStyle = dw.hue;
    ctx.beginPath();
    ctx.moveTo(-210, 0);
    ctx.bezierCurveTo(-170, -68, -20, -72, 110, -34);
    ctx.bezierCurveTo(185, -14, 225, -42, 255, -58);
    ctx.lineTo(222, -4);
    ctx.lineTo(252, 36);
    ctx.bezierCurveTo(210, 26, 175, 14, 120, 18);
    ctx.bezierCurveTo(15, 58, -140, 56, -210, 0);
    ctx.closePath();
    ctx.fill();

    // Soft belly
    ctx.fillStyle = dw.belly;
    ctx.beginPath();
    ctx.ellipse(-40, 20, 110, 22, 0.04, 0, Math.PI);
    ctx.fill();

    ctx.restore();
  }

  function drawWaterStation(ws) {
    ctx.save();
    ctx.translate(ws.x, ws.y);

    // Colorful station house (teal & brass adventure aesthetic)
    ctx.fillStyle = '#2a6f8a';
    ctx.strokeStyle = '#f2cf7e';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(-24, -10, 48, 52, 6);
    ctx.fill();
    ctx.stroke();

    // Copper pitched roof
    ctx.fillStyle = '#c97848';
    ctx.beginPath();
    ctx.moveTo(-30, -10);
    ctx.lineTo(0, -28);
    ctx.lineTo(30, -10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Spinning brass waterwheel
    ctx.save();
    ctx.translate(-24, 16);
    ctx.rotate(ws.wheelAngle);
    ctx.strokeStyle = '#f2cf7e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 6; i++) {
      ctx.rotate(Math.PI / 3);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(20, 0);
      ctx.stroke();
      ctx.fillStyle = '#55d6e6';
      ctx.fillRect(15, -3, 7, 6);
    }
    ctx.restore();

    // Round pressure gauge dial
    ctx.fillStyle = '#f8f3e6';
    ctx.beginPath();
    ctx.arc(4, 10, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#d4a14c';
    ctx.lineWidth = 2;
    ctx.stroke();

    const needleAng = -0.8 + Math.sin(ws.gaugePhase) * 0.9;
    ctx.strokeStyle = '#d14b4b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(4, 10);
    ctx.lineTo(4 + Math.cos(needleAng) * 7, 10 + Math.sin(needleAng) * 7);
    ctx.stroke();

    // Small educational plaque label
    ctx.fillStyle = 'rgba(20, 40, 58, 0.8)';
    ctx.beginPath();
    ctx.roundRect(-42, -46, 84, 15, 4);
    ctx.fill();
    ctx.fillStyle = '#f2cf7e';
    ctx.font = 'bold 8.5px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(ws.label, 0, -35.5);

    ctx.restore();
  }

  function drawCloud(c) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.scale(c.scale, c.scale);
    ctx.fillStyle = c.layer === 2 ? `rgba(255, 248, 232, ${c.alpha})` : `rgba(232, 243, 248, ${c.alpha})`;
    ctx.beginPath();
    ctx.arc(0, 0, 38, 0, Math.PI * 2);
    ctx.arc(36, -12, 32, 0, Math.PI * 2);
    ctx.arc(74, 0, 34, 0, Math.PI * 2);
    ctx.arc(-36, 4, 28, 0, Math.PI * 2);
    ctx.arc(18, 12, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawSkyWhale() {
    const w = skyWhale;
    ctx.save();
    ctx.translate(w.x, w.y);

    // Brass mooring tether connecting whale to main dock
    ctx.strokeStyle = 'rgba(212, 161, 76, 0.55)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.moveTo(-140, -52);
    ctx.lineTo(-165, -110);
    ctx.moveTo(90, -45);
    ctx.lineTo(130, -115);
    ctx.stroke();
    ctx.setLineDash([]);

    // Whale body silhouette
    const bodyGrad = ctx.createLinearGradient(0, -70, 0, 80);
    bodyGrad.addColorStop(0, '#274d68');
    bodyGrad.addColorStop(0.55, '#1b384e');
    bodyGrad.addColorStop(1, '#3b6c82');

    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(-260, -8);
    ctx.bezierCurveTo(-220, -84, -40, -90, 120, -46);
    ctx.bezierCurveTo(210, -22, 260, -58, 300, -74); // tail sweep up
    ctx.bezierCurveTo(285, -36, 265, -18, 250, -6);
    ctx.bezierCurveTo(275, 16, 290, 34, 296, 52); // lower fluke
    ctx.bezierCurveTo(255, 42, 210, 18, 145, 22);
    ctx.bezierCurveTo(20, 74, -170, 72, -260, -8);
    ctx.closePath();
    ctx.fill();

    // Belly ridges
    ctx.strokeStyle = 'rgba(130, 198, 214, 0.25)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(-190 + i * 28, 26 + i * 4);
      ctx.quadraticCurveTo(-50, 56 - i * 4, 80, 18);
      ctx.stroke();
    }

    // Glowing lantern harness & eye
    ctx.fillStyle = '#f2cf7e';
    ctx.beginPath();
    ctx.arc(-198, -2, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Side flipper (animated gently)
    const finSwing = Math.sin(w.phase * 1.4) * 6;
    ctx.fillStyle = '#183247';
    ctx.beginPath();
    ctx.moveTo(-60, 12);
    ctx.quadraticCurveTo(-25, 58 + finSwing, 20, 52 + finSwing);
    ctx.quadraticCurveTo(-5, 28, -20, 14);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  function drawWinchCables() {
    for (const wc of winchCables) {
      const midX = (wc.x1 + wc.x2) * 0.5;
      const midY = (wc.y1 + wc.y2) * 0.5 + wc.sag;

      // Cable shadow/glow
      ctx.strokeStyle = '#332413';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(wc.x1, wc.y1);
      ctx.quadraticCurveTo(midX, midY, wc.x2, wc.y2);
      ctx.stroke();

      ctx.strokeStyle = '#c89b4b';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(wc.x1, wc.y1);
      ctx.quadraticCurveTo(midX, midY, wc.x2, wc.y2);
      ctx.stroke();

      // Pulley wheels at endpoints
      for (const [px, py] of [[wc.x1, wc.y1], [wc.x2, wc.y2]]) {
        ctx.fillStyle = '#7a541d';
        ctx.beginPath();
        ctx.arc(px, py, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#f2cf7e';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      // Moving winch hook with realistic pendulum tether
      if (wc.hasHook) {
        const t = wc.hookT;
        const hx = (1 - t) * (1 - t) * wc.x1 + 2 * (1 - t) * t * midX + t * t * wc.x2;
        const hy = (1 - t) * (1 - t) * wc.y1 + 2 * (1 - t) * t * midY + t * t * wc.y2;
        const tetherLen = 28 + (wc.sag - 16) * 0.65;
        const swayX = (wc.sway || 0) * 18;
        const tipX = hx + swayX;
        const tipY = hy + tetherLen;

        ctx.fillStyle = '#d4a14c';
        ctx.fillRect(hx - 5, hy - 4, 10, 12);
        ctx.strokeStyle = '#f2cf7e';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(hx, hy + 8);
        ctx.quadraticCurveTo(hx + swayX * 0.4, hy + tetherLen * 0.55, tipX, tipY);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(tipX, tipY + 4, 5.5, 0, Math.PI);
        ctx.stroke();
      }
    }
  }

  function drawScrewPump(pump) {
    const dx = pump.x2 - pump.x1;
    const dy = pump.y2 - pump.y1;
    const len = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);

    ctx.save();
    ctx.translate(pump.x1, pump.y1);
    ctx.rotate(angle);

    // Glass cylinder casing
    ctx.fillStyle = 'rgba(26, 62, 86, 0.55)';
    ctx.strokeStyle = '#d4a14c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(0, -pump.radius, len, pump.radius * 2, 10);
    ctx.fill();
    ctx.stroke();

    // Central brass shaft
    ctx.fillStyle = '#b98635';
    ctx.fillRect(0, -4, len, 8);

    // Animated Archimedes helical blades
    ctx.save();
    ctx.beginPath();
    ctx.rect(4, -pump.radius + 3, len - 8, pump.radius * 2 - 6);
    ctx.clip();

    const step = 22;
    const phaseOffset = (pump.angle * 6) % step;
    ctx.strokeStyle = state.pumpBoost ? '#9ef0ff' : '#f2cf7e';
    ctx.lineWidth = 4;
    for (let x = -step; x < len + step; x += step) {
      const bx = x + phaseOffset;
      ctx.beginPath();
      ctx.moveTo(bx, -pump.radius + 4);
      ctx.lineTo(bx + 10, pump.radius - 4);
      ctx.stroke();
    }

    // Rising water droplets inside screw
    ctx.fillStyle = 'rgba(85, 214, 230, 0.85)';
    for (const b of pump.bubbles) {
      const bx = b * len;
      const by = Math.sin(b * Math.PI * 5 - pump.angle) * (pump.radius * 0.45);
      ctx.beginPath();
      ctx.arc(bx, by, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Brass end collars
    for (const ex of [0, len - 12]) {
      ctx.fillStyle = '#8d6223';
      ctx.fillRect(ex, -pump.radius - 3, 12, pump.radius * 2 + 6);
      ctx.strokeStyle = '#f2cf7e';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(ex, -pump.radius - 3, 12, pump.radius * 2 + 6);
    }

    ctx.restore();

    // Hand crank wheel & rotation readout at bottom intake
    ctx.save();
    ctx.translate(pump.x1, pump.y1);
    ctx.rotate(pump.angle * 0.85);
    ctx.strokeStyle = pump.cranking ? '#9ef0ff' : '#f2cf7e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-14, 0);
    ctx.lineTo(14, 0);
    ctx.moveTo(0, -14);
    ctx.lineTo(0, 14);
    ctx.stroke();
    ctx.fillStyle = pump.cranking ? '#ffdf6b' : '#d4a14c';
    ctx.beginPath();
    ctx.arc(14, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Diegetic RPM badge
    const rpm = Math.round(pump.spin * 60);
    ctx.save();
    ctx.fillStyle = pump.cranking ? 'rgba(20, 82, 108, 0.9)' : 'rgba(18, 36, 52, 0.78)';
    ctx.beginPath();
    ctx.roundRect(pump.x1 - 38, pump.y1 + 20, 76, 17, 6);
    ctx.fill();
    ctx.fillStyle = pump.cranking ? '#9ef0ff' : '#f2cf7e';
    ctx.font = 'bold 9.5px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(pump.cranking ? `↻ ${rpm} RPM` : `HOLD [E]`, pump.x1, pump.y1 + 32);
    ctx.restore();
  }

  function drawCistern(c) {
    ctx.save();
    // Legs / support collar
    ctx.fillStyle = '#5c3c16';
    ctx.fillRect(c.x + 8, c.y + c.h - 4, 14, 22);
    ctx.fillRect(c.x + c.w - 22, c.y + c.h - 4, 14, 22);

    // Outer glass tank
    ctx.fillStyle = 'rgba(18, 42, 60, 0.62)';
    ctx.strokeStyle = '#d4a14c';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(c.x, c.y, c.w, c.h, 14);
    ctx.fill();

    // Animated water inside tank
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(c.x + 3, c.y + 3, c.w - 6, c.h - 6, 11);
    ctx.clip();

    const waterH = c.h * c.fill;
    const topY = c.y + c.h - waterH;
    const waterGrad = ctx.createLinearGradient(0, topY, 0, c.y + c.h);
    waterGrad.addColorStop(0, 'rgba(98, 228, 244, 0.88)');
    waterGrad.addColorStop(1, 'rgba(22, 116, 152, 0.94)');

    ctx.fillStyle = waterGrad;
    ctx.beginPath();
    ctx.moveTo(c.x, c.y + c.h);
    for (let x = c.x; x <= c.x + c.w; x += 6) {
      const wave = Math.sin((x - c.x) * 0.09 + c.wavePhase) * 3.5;
      ctx.lineTo(x, topY + wave);
    }
    ctx.lineTo(c.x + c.w, c.y + c.h);
    ctx.closePath();
    ctx.fill();

    // Glass reflection glint
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(c.x + 10, c.y + 8, 12, c.h - 16);
    ctx.restore();

    // Brass frame stroke & top dome
    ctx.strokeStyle = '#f2cf7e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(c.x, c.y, c.w, c.h, 14);
    ctx.stroke();

    // Horizontal brass bands
    ctx.strokeStyle = 'rgba(212, 161, 76, 0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(c.x, c.y + c.h * 0.33);
    ctx.lineTo(c.x + c.w, c.y + c.h * 0.33);
    ctx.moveTo(c.x, c.y + c.h * 0.66);
    ctx.lineTo(c.x + c.w, c.y + c.h * 0.66);
    ctx.stroke();

    // Fill readout on cistern
    ctx.fillStyle = '#f8f3e6';
    ctx.font = 'bold 12px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.round(c.fill * 100)}%`, c.x + c.w * 0.5, c.y - 8);

    ctx.restore();
  }

  function drawPlatform(p) {
    const py = p.renderY;
    ctx.save();

    // Underside timber & keel
    ctx.fillStyle = '#4e351c';
    ctx.beginPath();
    ctx.moveTo(p.x + 8, py + p.h);
    ctx.lineTo(p.x + p.w - 8, py + p.h);
    ctx.lineTo(p.x + p.w - 28, py + p.h + 18);
    ctx.lineTo(p.x + 28, py + p.h + 18);
    ctx.closePath();
    ctx.fill();

    // Top deck planks
    const deckGrad = ctx.createLinearGradient(0, py, 0, py + p.h);
    deckGrad.addColorStop(0, '#9c6e3b');
    deckGrad.addColorStop(1, '#5a3b1d');
    ctx.fillStyle = deckGrad;
    ctx.beginPath();
    ctx.roundRect(p.x, py, p.w, p.h, 6);
    ctx.fill();

    // Brass rim trim
    ctx.strokeStyle = '#d4a14c';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Rivets
    ctx.fillStyle = '#f2cf7e';
    for (let rx = p.x + 18; rx < p.x + p.w - 14; rx += 32) {
      ctx.beginPath();
      ctx.arc(rx, py + p.h * 0.5, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Hanging deck lanterns
    if (p.lanterns) {
      for (const lx of [p.x + 22, p.x + p.w - 22]) {
        const glow = ctx.createRadialGradient(lx, py + p.h + 24, 2, lx, py + p.h + 24, 22);
        glow.addColorStop(0, 'rgba(255, 225, 130, 0.75)');
        glow.addColorStop(1, 'rgba(255, 200, 90, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(lx, py + p.h + 24, 22, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffe299';
        ctx.beginPath();
        ctx.arc(lx, py + p.h + 24, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  function drawWaterParcel(wp) {
    ctx.save();
    ctx.translate(wp.x, wp.y);

    // Outer buoyant glow
    const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, wp.r * 1.9);
    glow.addColorStop(0, 'rgba(85, 214, 230, 0.55)');
    glow.addColorStop(1, 'rgba(85, 214, 230, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, wp.r * 1.9, 0, Math.PI * 2);
    ctx.fill();

    // Water bubble body
    const bubble = ctx.createRadialGradient(-wp.r * 0.3, -wp.r * 0.3, 2, 0, 0, wp.r);
    bubble.addColorStop(0, '#c8f8ff');
    bubble.addColorStop(0.55, '#46c6dc');
    bubble.addColorStop(1, '#1a7a9e');
    ctx.fillStyle = bubble;
    ctx.beginPath();
    ctx.arc(0, 0, wp.r, 0, Math.PI * 2);
    ctx.fill();

    // Brass parcel strap
    ctx.strokeStyle = wp.snagged ? '#f2cf7e' : 'rgba(242, 207, 126, 0.72)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, wp.r, 0, Math.PI * 2);
    ctx.stroke();

    // Highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.beginPath();
    ctx.ellipse(-wp.r * 0.32, -wp.r * 0.32, wp.r * 0.28, wp.r * 0.16, -0.6, 0, Math.PI * 2);
    ctx.fill();

    // Winch-tether clip ring when riding or carried
    if (wp.onWinch || wp.carried) {
      ctx.strokeStyle = '#f2cf7e';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, -wp.r - 4, 5, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawPlayerAndHarpoon() {
    const cx = player.x + player.w * 0.5;
    const cy = player.y + 18;

    // Harpoon rope & spear
    if (harpoon.state !== 'ready') {
      ctx.save();
      ctx.strokeStyle = '#f2cf7e';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(harpoon.x, harpoon.y);
      ctx.stroke();

      const ang = Math.atan2(harpoon.y - cy, harpoon.x - cx);
      ctx.translate(harpoon.x, harpoon.y);
      ctx.rotate(ang);
      ctx.fillStyle = '#d4a14c';
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(-8, -6);
      ctx.lineTo(-4, 0);
      ctx.lineTo(-8, 6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Subtle aim sightline when ready
    if (state.started && harpoon.state === 'ready') {
      ctx.save();
      ctx.strokeStyle = 'rgba(242, 207, 126, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(player.aimAngle) * 140, cy + Math.sin(player.aimAngle) * 140);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Small Mechanical Winch Operator Character
    const isMoving = Math.abs(player.vx) > 12;
    const isInteracting = harpoon.state !== 'ready' || player.interactTimer > 0;
    const idleBob = isMoving ? 0 : Math.sin(player.idlePhase) * 2.2;
    const lean = isInteracting ? -player.facing * 0.12 : isMoving ? player.facing * 0.08 : 0;

    ctx.save();
    ctx.translate(cx, player.y + player.h + idleBob);
    ctx.rotate(lean);

    // Spinning brass wind-up key on back
    ctx.save();
    ctx.translate(-player.facing * 14, -22);
    ctx.fillStyle = '#f2cf7e';
    ctx.strokeStyle = '#7a541d';
    ctx.lineWidth = 1.2;
    ctx.fillRect(player.facing * 0 - 3, -2, 6, 4);
    const keyLoopH = Math.max(2, Math.abs(Math.cos(player.keyAngle)) * 7);
    ctx.beginPath();
    ctx.ellipse(-player.facing * 6, -4, 4, keyLoopH, 0, 0, Math.PI * 2);
    ctx.ellipse(-player.facing * 6, 4, 4, keyLoopH, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Articulated little piston boots
    const step = isMoving ? Math.sin(player.walkPhase) * 5.5 : 0;
    const liftL = isMoving ? Math.max(0, Math.cos(player.walkPhase)) * 3 : 0;
    const liftR = isMoving ? Math.max(0, -Math.cos(player.walkPhase)) * 3 : 0;
    ctx.fillStyle = '#5c3c16';
    ctx.strokeStyle = '#f2cf7e';
    ctx.lineWidth = 1;
    ctx.fillRect(-9 + step, -10 - liftL, 7, 10);
    ctx.strokeRect(-9 + step, -10 - liftL, 7, 10);
    ctx.fillRect(2 - step, -10 - liftR, 7, 10);
    ctx.strokeRect(2 - step, -10 - liftR, 7, 10);

    // Compact riveted brass & teal chassis torso
    ctx.fillStyle = '#256c85';
    ctx.strokeStyle = '#f2cf7e';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-12, -29, 24, 21, 6);
    ctx.fill();
    ctx.stroke();

    // Chest winch crank dial (spins during interaction!)
    ctx.save();
    ctx.translate(player.facing * 2, -19);
    ctx.rotate(isInteracting ? player.keyAngle * 1.4 : player.idlePhase * 0.25);
    ctx.strokeStyle = '#f2cf7e';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-5, 0);
    ctx.lineTo(5, 0);
    ctx.stroke();
    ctx.restore();

    // Round clockwork dome head + glowing antenna
    ctx.fillStyle = '#d4a14c';
    ctx.beginPath();
    ctx.arc(0, -37, 10.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#7a541d';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Antenna bobbing
    const antTipX = -player.facing * 2 + Math.sin(player.idlePhase * 1.3) * 2;
    ctx.strokeStyle = '#f2cf7e';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-player.facing * 2, -47);
    ctx.lineTo(antTipX, -55);
    ctx.stroke();
    ctx.fillStyle = isInteracting ? '#ffdf6b' : '#55d6e6';
    ctx.beginPath();
    ctx.arc(antTipX, -56, 3, 0, Math.PI * 2);
    ctx.fill();

    // Glowing automaton visor eye
    const visorPulse = 0.78 + Math.sin(player.idlePhase * 1.8) * 0.22;
    ctx.fillStyle = isInteracting ? '#ffcf5c' : `rgba(85, 214, 230, ${visorPulse})`;
    ctx.beginPath();
    ctx.roundRect(player.facing * 1 - 3, -40, 8, 5.5, 2.5);
    ctx.fill();

    // Harpoon winch arm
    ctx.translate(0, -23);
    ctx.rotate(player.aimAngle);
    ctx.fillStyle = '#8d6223';
    ctx.fillRect(-2, -3.5, 22, 7);
    ctx.fillStyle = '#f2cf7e';
    ctx.fillRect(16, -2.5, 6, 5);

    ctx.restore();
  }

  function render() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    ctx.clearRect(0, 0, w, h);

    // Fill outer letterbox with sky tones
    ctx.fillStyle = '#0f2537';
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    const sx = (Math.random() - 0.5) * state.shake;
    const sy = (Math.random() - 0.5) * state.shake;
    ctx.translate(offsetX + sx, offsetY + sy);
    ctx.scale(viewScale, viewScale);

    drawSky();
    clouds.filter((c) => c.layer === 0).forEach(drawCloud);
    distantWhales.forEach(drawDistantWhale);
    floatingIslands.forEach(drawFloatingIsland);
    drawSkyWhale();
    clouds.filter((c) => c.layer === 1).forEach(drawCloud);

    drawWinchCables();
    waterStations.forEach(drawWaterStation);
    screwPumps.forEach(drawScrewPump);
    cisterns.forEach(drawCistern);
    floatingPlatforms.forEach(drawPlatform);
    waterParcels.forEach(drawWaterParcel);
    drawPlayerAndHarpoon();

    // Particles
    for (const pt of particles) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Floating Texts
    for (const ft of floatingTexts) {
      ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
      ctx.fillStyle = ft.color;
      ctx.font = 'bold 14px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.globalAlpha = 1;

    // Foreground cloud sea layer
    clouds.filter((c) => c.layer === 2).forEach(drawCloud);

    // Rotating spotlight cone overlay (objects outside become darker)
    if (state.spotlightEnabled) {
      const originX = WORLD_W * 0.5;
      const originY = 26;
      const coneLen = 860;
      const halfSpread = 0.27;
      const ang = state.spotlightAngle;

      lightCtx.clearRect(0, 0, WORLD_W, WORLD_H);
      lightCtx.globalCompositeOperation = 'source-over';
      lightCtx.fillStyle = 'rgba(6, 16, 30, 0.74)';
      lightCtx.fillRect(0, 0, WORLD_W, WORLD_H);

      // Punch out the rotating spotlight cone
      lightCtx.globalCompositeOperation = 'destination-out';
      const coneGrad = lightCtx.createRadialGradient(originX, originY, 16, originX, originY, coneLen);
      coneGrad.addColorStop(0, 'rgba(255, 255, 255, 1)');
      coneGrad.addColorStop(0.75, 'rgba(255, 255, 255, 0.95)');
      coneGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      lightCtx.fillStyle = coneGrad;
      lightCtx.beginPath();
      lightCtx.moveTo(originX, originY);
      lightCtx.arc(originX, originY, coneLen, ang - halfSpread, ang + halfSpread);
      lightCtx.closePath();
      lightCtx.fill();

      // Soft personal lantern halo around the mechanical operator
      const px = player.x + player.w * 0.5;
      const py = player.y + player.h * 0.45;
      const haloGrad = lightCtx.createRadialGradient(px, py, 10, px, py, 95);
      haloGrad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
      haloGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      lightCtx.fillStyle = haloGrad;
      lightCtx.beginPath();
      lightCtx.arc(px, py, 95, 0, Math.PI * 2);
      lightCtx.fill();

      lightCtx.globalCompositeOperation = 'source-over';
      ctx.drawImage(lightCanvas, 0, 0);

      // Warm visible spotlight beam tint
      ctx.save();
      const beamGrad = ctx.createRadialGradient(originX, originY, 12, originX, originY, coneLen * 0.85);
      beamGrad.addColorStop(0, 'rgba(255, 240, 175, 0.28)');
      beamGrad.addColorStop(1, 'rgba(255, 240, 175, 0)');
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(originX, originY);
      ctx.arc(originX, originY, coneLen * 0.85, ang - halfSpread, ang + halfSpread);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  // Main Game Loop
  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  // Event Listeners
  window.addEventListener('resize', resize);

  window.addEventListener('keydown', (e) => {
    keys.add(e.code);
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
      if (state.started && player.onGround) {
        player.vy = -500;
        player.onGround = false;
        playTone(180, 0.1, 'triangle', 0.05, 320);
      }
      if (e.code === 'Space') e.preventDefault();
    }
    if (e.code === 'KeyE' && state.started) {
      togglePumpBoost();
    }
    if (e.code === 'KeyF' && state.started) {
      fireHarpoon();
    }
  });

  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
  });

  canvas.addEventListener('mousemove', (e) => {
    const pt = screenToWorld(e.clientX, e.clientY);
    mouse.x = pt.x;
    mouse.y = pt.y;
  });

  canvas.addEventListener('mousedown', (e) => {
    if (e.button === 0) {
      const pt = screenToWorld(e.clientX, e.clientY);
      mouse.x = pt.x;
      mouse.y = pt.y;
      mouse.down = true;
      fireHarpoon();
    }
  });

  window.addEventListener('mouseup', (e) => {
    if (e.button === 0) mouse.down = false;
  });

  btnStart.addEventListener('click', () => {
    state.started = true;
    titleOverlay.classList.add('hidden');
    playTone(330, 0.22, 'sine', 0.09, 550);
  });

  btnSpotlight.addEventListener('click', () => {
    state.spotlightEnabled = !state.spotlightEnabled;
    if (spotlightStateEl) spotlightStateEl.textContent = state.spotlightEnabled ? 'ON' : 'OFF';
    playTone(state.spotlightEnabled ? 420 : 220, 0.1, 'triangle', 0.06);
  });

  btnPump.addEventListener('click', togglePumpBoost);

  btnSound.addEventListener('click', () => {
    state.soundEnabled = !state.soundEnabled;
    btnSound.textContent = state.soundEnabled ? '🔊' : '🔇';
  });

  btnReset.addEventListener('click', () => {
    buildWorld();
    playTone(260, 0.15, 'triangle', 0.07, 180);
  });

  if (btnReplay) {
    btnReplay.addEventListener('click', () => {
      buildWorld(state.level);
      state.started = true;
      playTone(330, 0.22, 'sine', 0.09, 550);
    });
  }

  if (btnNextLevel) {
    btnNextLevel.addEventListener('click', () => {
      buildWorld(2);
      state.started = true;
      state.spotlightEnabled = true;
      if (spotlightStateEl) spotlightStateEl.textContent = 'ON';
      playTone(392, 0.2, 'triangle', 0.1, 587);
    });
  }

  // Boot
  resize();
  buildWorld();
  requestAnimationFrame(loop);
})();
