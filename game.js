(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  if (!(canvas instanceof HTMLCanvasElement)) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const $ = (id) => document.getElementById(id);

  const frameEl = $("gameFrame");
  const startOverlay = $("startOverlay");
  const resultOverlay = $("resultOverlay");
  const pauseOverlay = $("pauseOverlay");
  const startButton = $("startButton");
  const playAgainButton = $("playAgainButton");
  const resumeButton = $("resumeButton");
  const quitButton = $("quitButton");
  const pauseButton = $("pauseButton");
  const muteButton = $("muteButton");
  const steerLeft = $("steerLeft");
  const steerRight = $("steerRight");
  const scoreDisplay = $("scoreDisplay");
  const fishDisplay = $("fishDisplay");
  const finalScore = $("finalScore");
  const finalFish = $("finalFish");
  const finalBest = $("finalBest");
  const newBestBadge = $("newBestBadge");
  const resultMessage = $("resultMessage");
  const announcements = $("gameAnnouncements");
  const bestNodes = Array.from(document.querySelectorAll("[data-best]"));
  const speedPips = Array.from(document.querySelectorAll(".speed-pips i"));

  if (
    !frameEl || !startOverlay || !resultOverlay || !pauseOverlay ||
    !startButton || !playAgainButton || !resumeButton || !quitButton ||
    !pauseButton || !muteButton || !steerLeft || !steerRight ||
    !scoreDisplay || !fishDisplay || !finalScore || !finalFish ||
    !finalBest || !newBestBadge || !resultMessage || !announcements
  ) return;

  const STORAGE_BEST = "pebble-club-best";
  const STORAGE_MUTED = "pebble-club-muted";
  const PLAYER_Z = 0.84;
  const LANES = [-0.62, 0, 0.62];
  const SPEED_START = 0.3;
  const SPEED_MAX = 0.88;
  const TAU = Math.PI * 2;
  const REDUCED_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const lerp = (a, b, amount) => a + (b - a) * amount;
  const randomBetween = (min, max) => min + Math.random() * (max - min);
  const readStore = (key) => {
    try { return window.localStorage.getItem(key); } catch { return null; }
  };
  const writeStore = (key, value) => {
    try { window.localStorage.setItem(key, String(value)); } catch { /* storage can be unavailable */ }
  };
  const formatScore = (value) => String(Math.max(0, Math.floor(value))).padStart(4, "0");

  /* ---------- Sound: all synthesized, no external files ---------- */
  const audio = (() => {
    let context = null;
    let master = null;
    let muted = readStore(STORAGE_MUTED) === "true";

    const ensure = () => {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return null;
      if (!context) {
        try {
          context = new AudioCtor();
          master = context.createGain();
          master.gain.value = muted ? 0 : 0.26;
          master.connect(context.destination);
        } catch {
          return null;
        }
      }
      if (context.state === "suspended") context.resume().catch(() => {});
      return context;
    };

    const tone = (frequency, duration, options = {}) => {
      if (muted) return;
      const ac = ensure();
      if (!ac || !master) return;
      const { type = "sine", gain = 0.14, endFrequency = null, delay = 0 } = options;
      const start = ac.currentTime + delay;
      const osc = ac.createOscillator();
      const envelope = ac.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(frequency, start);
      if (endFrequency) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), start + duration);
      }
      envelope.gain.setValueAtTime(0.0001, start);
      envelope.gain.exponentialRampToValueAtTime(gain, start + 0.012);
      envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(envelope);
      envelope.connect(master);
      osc.start(start);
      osc.stop(start + duration + 0.03);
    };

    const noise = (duration = 0.26, gain = 0.18) => {
      if (muted) return;
      const ac = ensure();
      if (!ac || !master) return;
      const length = Math.max(1, Math.floor(ac.sampleRate * duration));
      const buffer = ac.createBuffer(1, length, ac.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / length);
      }
      const source = ac.createBufferSource();
      source.buffer = buffer;
      const filter = ac.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(1100, ac.currentTime);
      filter.frequency.exponentialRampToValueAtTime(160, ac.currentTime + duration);
      const envelope = ac.createGain();
      envelope.gain.setValueAtTime(gain, ac.currentTime);
      envelope.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + duration);
      source.connect(filter);
      filter.connect(envelope);
      envelope.connect(master);
      source.start();
    };

    return {
      get muted() { return muted; },
      setMuted(value) {
        muted = Boolean(value);
        if (master && context) {
          master.gain.setTargetAtTime(muted ? 0 : 0.26, context.currentTime, 0.015);
        }
      },
      unlock: ensure,
      start() {
        tone(196, 0.12, { type: "triangle", gain: 0.13 });
        tone(294, 0.13, { type: "triangle", gain: 0.13, delay: 0.1 });
        tone(392, 0.2, { type: "triangle", gain: 0.13, delay: 0.2 });
      },
      collect(golden) {
        if (golden) {
          tone(660, 0.1, { type: "triangle", gain: 0.17 });
          tone(880, 0.14, { type: "triangle", gain: 0.15, delay: 0.08 });
          tone(1320, 0.22, { type: "sine", gain: 0.09, delay: 0.16 });
        } else {
          tone(520, 0.08, { type: "sine", gain: 0.11 });
          tone(780, 0.12, { type: "sine", gain: 0.08, delay: 0.06 });
        }
      },
      bump() {
        noise(0.34, 0.22);
        tone(130, 0.34, { type: "sawtooth", gain: 0.1, endFrequency: 42 });
      },
      pause() {
        tone(392, 0.1, { type: "sine", gain: 0.07 });
        tone(294, 0.16, { type: "sine", gain: 0.06, delay: 0.08 });
      },
      click() {
        tone(330, 0.06, { type: "sine", gain: 0.045 });
      },
    };
  })();

  const state = {
    mode: "idle",
    time: 0,
    elapsed: 0,
    distance: 0,
    speed: SPEED_START,
    score: 0,
    fish: 0,
    golden: 0,
    fishPoints: 0,
    playerX: 0,
    playerVX: 0,
    input: 0,
    keyDir: 0,
    touchDir: 0,
    dragging: false,
    pointerTarget: 0,
    pointerId: null,
    objects: [],
    particles: [],
    floaters: [],
    scenery: [],
    spawnTimer: 1,
    idleTimer: 0,
    sprayTimer: 0,
    resultTimer: 0,
    showResult: false,
    shake: 0,
    flash: 0,
    best: Math.max(0, Math.floor(Number(readStore(STORAGE_BEST)) || 0)),
    run: 0,
  };

  let W = 0;
  let H = 0;
  let DPR = 1;
  let horizonY = 0;
  let stars = [];
  let flakes = [];
  let mountains = [];
  let vignette = null;

  /* ---------- Geometry ---------- */
  function project(x, z) {
    const depth = Math.max(0, z);
    const center =
      W * 0.5 +
      Math.sin(state.distance * 0.008 + depth * 2.4) * W * 0.018 * Math.pow(depth, 1.6);
    const spread = W * (0.035 + 0.64 * Math.pow(depth, 1.75));
    return {
      x: center + x * spread,
      y: horizonY + (H - horizonY) * Math.pow(depth, 2),
      scale: 0.1 + 1.32 * Math.pow(depth, 1.9),
      half: spread,
    };
  }

  function roundedRect(x, y, width, height, radius) {
    const r = Math.min(radius, Math.abs(width) / 2, Math.abs(height) / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + width - r, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + r);
    ctx.lineTo(x + width, y + height - r);
    ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    ctx.lineTo(x + r, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  /* ---------- Background construction ---------- */
  function buildStars() {
    const count = Math.round(clamp(W / 11, 40, 110));
    stars = Array.from({ length: count }, () => ({
      x: Math.random() * W,
      y: Math.random() * horizonY * 0.8,
      size: randomBetween(0.35, 1.5),
      phase: Math.random() * TAU,
      warm: Math.random() < 0.2,
    }));
  }

  function buildFlakes() {
    const count = Math.round(clamp((W * H) / 9500, 28, 90));
    flakes = Array.from({ length: count }, () => ({
      x: Math.random() * W,
      y: Math.random() * H,
      size: randomBetween(0.6, 2.6),
      speed: randomBetween(12, 42),
      drift: randomBetween(-16, 16),
      sway: randomBetween(0.4, 1.3),
      phase: Math.random() * TAU,
      alpha: randomBetween(0.18, 0.6),
    }));
  }

  function buildMountains() {
    const configs = [
      { top: "#2e6a6d", bottom: "#1b4a52", min: 0.055, range: 0.1, offset: 0.4 },
      { top: "#1e5159", bottom: "#123b44", min: 0.045, range: 0.13, offset: 1.7 },
      { top: "#123a42", bottom: "#0b2a31", min: 0.025, range: 0.14, offset: 3.1 },
    ];
    mountains = configs.map((config, layer) => {
      const count = 11 + layer * 3;
      const points = [];
      for (let i = 0; i <= count; i += 1) {
        const x = (i / count) * W;
        const wave =
          Math.sin(i * 1.63 + config.offset) * 0.5 +
          Math.sin(i * 0.71 + config.offset * 2.1) * 0.35 +
          Math.sin(i * 2.37 + config.offset * 0.6) * 0.15;
        const height = H * (config.min + config.range * ((wave + 1) / 2));
        points.push({ x, y: horizonY - height });
      }
      return { ...config, points };
    });
  }

  function buildScenery() {
    const kinds = ["flag", "penguin", "flag", "flag", "penguin", "flag", "penguin", "flag"];
    const hues = ["#f8785c", "#ffce70", "#b8e8d5", "#f8785c", "#8ed3c6", "#ffce70", "#f8785c", "#b8e8d5"];
    state.scenery = kinds.map((kind, index) => ({
      z: 0.08 + ((index * 0.127 + Math.random() * 0.03) % 0.9),
      side: index % 2 === 0 ? -1 : 1,
      offset: randomBetween(1.16, 1.34),
      kind,
      hue: hues[index],
      seed: Math.random() * TAU,
    }));
  }

  function buildVignette() {
    vignette = ctx.createRadialGradient(
      W * 0.5, H * 0.46, Math.min(W, H) * 0.28,
      W * 0.5, H * 0.5, Math.max(W, H) * 0.72
    );
    vignette.addColorStop(0, "rgba(2, 18, 21, 0)");
    vignette.addColorStop(0.72, "rgba(2, 18, 21, 0.05)");
    vignette.addColorStop(1, "rgba(2, 12, 15, 0.42)");
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = rect.width;
    H = rect.height;
    const pixelWidth = Math.round(W * DPR);
    const pixelHeight = Math.round(H * DPR);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    horizonY = H * (H > W * 1.05 ? 0.315 : 0.345);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    buildStars();
    buildFlakes();
    buildMountains();
    buildVignette();
    if (!state.scenery.length) buildScenery();
  }

  /* ---------- Announcements ---------- */
  let announceTimer = 0;
  function announce(message) {
    window.clearTimeout(announceTimer);
    announcements.textContent = "";
    announceTimer = window.setTimeout(() => {
      announcements.textContent = message;
    }, 60);
  }

  /* ---------- HUD and overlays ---------- */
  function updateBestDisplay() {
    bestNodes.forEach((node) => {
      node.textContent = formatScore(state.best);
    });
  }

  function setHud() {
    scoreDisplay.textContent = formatScore(state.score);
    fishDisplay.textContent = String(state.fish);
    const ratio = clamp((state.speed - SPEED_START) / (SPEED_MAX - SPEED_START), 0, 1);
    const lit = Math.round(ratio * speedPips.length);
    speedPips.forEach((pip, index) => {
      pip.classList.toggle("is-on", index < lit);
    });
  }

  function setMode(mode) {
    state.mode = mode;
    frameEl.dataset.state = mode;
    pauseButton.disabled = mode !== "playing" && mode !== "paused";
    pauseButton.setAttribute("aria-label", mode === "paused" ? "Resume game" : "Pause game");
    const pauseIcon = pauseButton.querySelector(".icon-pause");
    const playIcon = pauseButton.querySelector(".icon-play");
    if (pauseIcon && playIcon) {
      pauseIcon.toggleAttribute("hidden", mode === "paused");
      playIcon.toggleAttribute("hidden", mode !== "paused");
    }
    steerLeft.disabled = mode !== "playing";
    steerRight.disabled = mode !== "playing";
    if (mode !== "playing") {
      state.touchDir = 0;
      state.dragging = false;
      state.pointerId = null;
      steerLeft.classList.remove("is-active");
      steerRight.classList.remove("is-active");
      updateInput();
    }
    startOverlay.hidden = mode !== "idle";
    pauseOverlay.hidden = mode !== "paused";
    resultOverlay.hidden = mode !== "over" || !state.showResult;
  }

  function revealResult() {
    if (!state.showResult) {
      state.showResult = true;
      resultOverlay.hidden = false;
      window.setTimeout(() => {
        if (state.mode === "over") playAgainButton.focus({ preventScroll: true });
      }, 90);
    }
  }

  function resultCopy(score, isBest) {
    if (isBest) return "A new club record. The fish are beside themselves.";
    if (score < 150) return "The glacier remains undefeated. Pip blames the fish.";
    if (score < 450) return "A short but spirited slide. The scarf did its best.";
    if (score < 900) return "Respectable form. The fish are taking notes.";
    if (score < 1500) return "The fish are talking about you.";
    return "A legendary glide. Pip needs a quiet moment.";
  }

  /* ---------- Run flow ---------- */
  function startRun() {
    audio.unlock();
    state.run += 1;
    state.elapsed = 0;
    state.distance = 0;
    state.speed = SPEED_START;
    state.score = 0;
    state.fish = 0;
    state.golden = 0;
    state.fishPoints = 0;
    state.playerX = 0;
    state.playerVX = 0;
    state.input = 0;
    state.keyDir = 0;
    state.touchDir = 0;
    state.dragging = false;
    state.pointerId = null;
    state.objects = [];
    state.particles = [];
    state.floaters = [];
    state.spawnTimer = 0.72;
    state.sprayTimer = 0;
    state.resultTimer = 0;
    state.showResult = false;
    state.shake = 0;
    state.flash = 0;
    newBestBadge.hidden = true;
    setMode("playing");
    setHud();
    seedOpening();
    audio.start();
    announce("Run started. Steer left and right to gather fish and dodge boulders. Press P to pause.");
    window.requestAnimationFrame(() => canvas.focus({ preventScroll: true }));
  }

  function finishRun() {
    if (state.mode !== "playing") return;
    state.speed = 0;
    state.resultTimer = REDUCED_MOTION ? 0.25 : 0.9;
    state.showResult = false;
    setMode("over");
    setHud();
    const score = Math.max(0, Math.floor(state.score));
    const isBest = score > state.best && score > 0;
    if (score > state.best) {
      state.best = score;
      writeStore(STORAGE_BEST, score);
    }
    updateBestDisplay();
    finalScore.textContent = formatScore(score);
    finalFish.textContent = String(state.fish);
    finalBest.textContent = formatScore(state.best);
    newBestBadge.hidden = !isBest;
    resultMessage.textContent = resultCopy(score, isBest);
    announce(
      `Run over. Score ${formatScore(score)}. ${state.fish} fish collected.`
      + (isBest ? " That is a new personal best." : "")
    );
  }

  function pauseGame() {
    if (state.mode !== "playing") return;
    setMode("paused");
    audio.pause();
    announce("Game paused. Press P or Escape to keep sliding.");
    window.setTimeout(() => {
      if (state.mode === "paused") resumeButton.focus({ preventScroll: true });
    }, 70);
  }

  function resumeGame() {
    if (state.mode !== "paused") return;
    setMode("playing");
    audio.click();
    announce("Back to the ice.");
    canvas.focus({ preventScroll: true });
  }

  function quitToStart() {
    state.run += 1;
    state.showResult = false;
    state.objects = [];
    state.particles = [];
    state.floaters = [];
    state.playerX = 0;
    state.playerVX = 0;
    state.input = 0;
    state.keyDir = 0;
    state.touchDir = 0;
    state.score = 0;
    state.fish = 0;
    state.golden = 0;
    state.fishPoints = 0;
    state.speed = SPEED_START;
    state.shake = 0;
    state.flash = 0;
    setMode("idle");
    setHud();
    audio.click();
    announce("Back at the top of the hill.");
    startButton.focus({ preventScroll: true });
  }

  function toggleMute() {
    const next = !audio.muted;
    audio.setMuted(next);
    writeStore(STORAGE_MUTED, next);
    muteButton.setAttribute("aria-pressed", String(next));
    muteButton.setAttribute("aria-label", next ? "Unmute sound" : "Mute sound");
    if (!next) audio.click();
    announce(next ? "Sound muted." : "Sound on.");
  }

  /* ---------- Input ---------- */
  const keys = new Set();

  function updateInput() {
    state.keyDir = (keys.has("left") ? -1 : 0) + (keys.has("right") ? 1 : 0);
    state.input = clamp(state.keyDir + state.touchDir, -1, 1);
  }

  function pointerTargetForX(clientX) {
    const rect = canvas.getBoundingClientRect();
    const localX = clientX - rect.left;
    const center = project(0, PLAYER_Z).x;
    const half = project(0, PLAYER_Z).half;
    return clamp((localX - center) / Math.max(1, half), -1, 1) * 0.9;
  }

  function isInteractiveTarget(target) {
    return Boolean(target && target.closest && target.closest("button, a, input, select, textarea"));
  }

  window.addEventListener("keydown", (event) => {
    const key = event.key;
    const lower = key.toLowerCase();
    const isSteer = key === "ArrowLeft" || key === "ArrowRight" || lower === "a" || lower === "d";

    if (state.mode === "playing" && isSteer) event.preventDefault();
    if (state.mode === "playing" && key === " ") event.preventDefault();

    if (isSteer) {
      if (key === "ArrowLeft" || lower === "a") keys.add("left");
      if (key === "ArrowRight" || lower === "d") keys.add("right");
      updateInput();
    }

    if (lower === "p" || key === "Escape") {
      if (state.mode === "playing") {
        event.preventDefault();
        pauseGame();
      } else if (state.mode === "paused") {
        event.preventDefault();
        resumeGame();
      }
    }

    if (lower === "m") {
      event.preventDefault();
      toggleMute();
    }

    if (state.mode === "idle" && (key === "Enter" || key === " ") && !isInteractiveTarget(event.target)) {
      event.preventDefault();
      startRun();
    }

    if (state.mode === "over" && state.showResult && (key === "Enter" || key === " ") && !isInteractiveTarget(event.target)) {
      event.preventDefault();
      startRun();
    }
  });

  window.addEventListener("keyup", (event) => {
    const lower = event.key.toLowerCase();
    if (event.key === "ArrowLeft" || lower === "a") keys.delete("left");
    if (event.key === "ArrowRight" || lower === "d") keys.delete("right");
    updateInput();
  });

  window.addEventListener("blur", () => {
    keys.clear();
    updateInput();
  });

  canvas.addEventListener("pointerdown", (event) => {
    if (state.mode === "idle") {
      event.preventDefault();
      startRun();
      return;
    }
    if (state.mode !== "playing") return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.preventDefault();
    state.dragging = true;
    state.pointerId = event.pointerId;
    state.pointerTarget = pointerTargetForX(event.clientX);
    try { canvas.setPointerCapture(event.pointerId); } catch { /* pointer capture is optional */ }
  });

  canvas.addEventListener("pointermove", (event) => {
    if (!state.dragging || event.pointerId !== state.pointerId) return;
    state.pointerTarget = pointerTargetForX(event.clientX);
  });

  function endDrag(event) {
    if (event.pointerId !== state.pointerId) return;
    state.dragging = false;
    state.pointerId = null;
  }

  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);
  canvas.addEventListener("lostpointercapture", endDrag);

  function bindHold(button, direction) {
    const release = () => {
      if (state.touchDir === direction) state.touchDir = 0;
      button.classList.remove("is-active");
      updateInput();
    };

    button.addEventListener("pointerdown", (event) => {
      if (state.mode !== "playing") return;
      event.preventDefault();
      try { button.setPointerCapture(event.pointerId); } catch { /* optional */ }
      state.touchDir = direction;
      button.classList.add("is-active");
      updateInput();
    });

    ["pointerup", "pointercancel", "lostpointercapture"].forEach((type) => {
      button.addEventListener(type, release);
    });
  }

  bindHold(steerLeft, -1);
  bindHold(steerRight, 1);

  startButton.addEventListener("click", startRun);
  playAgainButton.addEventListener("click", startRun);
  resumeButton.addEventListener("click", resumeGame);
  quitButton.addEventListener("click", quitToStart);
  pauseButton.addEventListener("click", () => {
    if (state.mode === "paused") resumeGame();
    else pauseGame();
  });
  muteButton.addEventListener("click", toggleMute);

  document.addEventListener("visibilitychange", () => {
    if (document.hidden && state.mode === "playing") pauseGame();
  });

  /* ---------- Spawning ---------- */
  function addFish(x, z, golden) {
    if (state.objects.length > 44) return;
    state.objects.push({
      type: "fish",
      x,
      z,
      golden,
      seed: Math.random() * TAU,
      bob: Math.random() * TAU,
      resolved: false,
      dead: false,
    });
  }

  function addBoulder(x, z) {
    if (state.objects.length > 44) return;
    state.objects.push({
      type: "boulder",
      x,
      z,
      shape: Array.from({ length: 9 }, () => randomBetween(0.72, 1)),
      seed: Math.random() * TAU,
      resolved: false,
      dead: false,
    });
  }

  function seedOpening() {
    addFish(LANES[1], -0.05, false);
    addFish(LANES[1], -0.2, false);
    addFish(LANES[0], -0.34, false);
    addFish(LANES[1], -0.46, false);
  }

  function spawnIdleFish() {
    const lane = LANES[Math.floor(Math.random() * LANES.length)];
    addFish(lane, randomBetween(0.08, 0.24), Math.random() < 0.12);
    if (Math.random() < 0.4) addFish(LANES[Math.floor(Math.random() * 3)], -0.14, false);
  }

  function spawnWave() {
    const difficulty = clamp((state.speed - SPEED_START) / (SPEED_MAX - SPEED_START), 0, 1);
    const roll = Math.random();
    const laneIndexes = [0, 1, 2];
    const pickLane = () => laneIndexes[Math.floor(Math.random() * 3)];

    if (roll < 0.36) {
      const lane = pickLane();
      const count = 3 + (Math.random() < 0.45 ? 1 : 0);
      for (let i = 0; i < count; i += 1) {
        addFish(LANES[lane], -0.05 - i * 0.085, false);
      }
      if (Math.random() < 0.14) {
        addFish(LANES[(lane + 1 + Math.floor(Math.random() * 2)) % 3], -0.22, true);
      }
    } else if (roll < 0.5) {
      const lane = pickLane();
      addFish(LANES[lane], -0.02, true);
      addFish(LANES[lane], -0.17, false);
      addFish(LANES[lane], -0.26, false);
    } else if (roll < 0.82) {
      const blocked = [];
      const target = Math.random() < 0.18 + difficulty * 0.22 ? 2 : 1;
      while (blocked.length < target) {
        const lane = pickLane();
        if (!blocked.includes(lane)) blocked.push(lane);
      }
      blocked.forEach((lane) => addBoulder(LANES[lane], randomBetween(-0.02, 0.04)));
      const free = laneIndexes.filter((lane) => !blocked.includes(lane));
      if (free.length && Math.random() < 0.55) {
        const lane = free[Math.floor(Math.random() * free.length)];
        addFish(LANES[lane], -0.18, Math.random() < 0.1);
      }
    } else {
      const blocked = pickLane();
      addBoulder(LANES[blocked], 0.02);
      const free = laneIndexes.filter((lane) => lane !== blocked);
      const lane = free[Math.floor(Math.random() * free.length)];
      addFish(LANES[lane], -0.06, false);
      addFish(LANES[lane], -0.22, false);
    }

    state.spawnTimer = Math.max(0.56, 1.02 - difficulty * 0.32) * randomBetween(0.84, 1.2);
  }

  /* ---------- Gameplay update ---------- */
  function collectFish(fish) {
    fish.dead = true;
    state.fish += 1;
    if (fish.golden) {
      state.golden += 1;
      state.fishPoints += 125;
    } else {
      state.fishPoints += 25;
    }
    state.score = state.fishPoints + state.distance * 0.7;

    const p = project(fish.x, fish.z);
    spawnBurst(p.x, p.y, fish.golden ? "#ffe29a" : "#ffab93", fish.golden ? 18 : 10, fish.golden ? 210 : 140);
    state.floaters.push({
      x: p.x,
      y: p.y - 10,
      text: fish.golden ? "+125" : "+25",
      color: fish.golden ? "#ffdc79" : "#ffd9c8",
      life: 0,
      ttl: 0.9,
    });
    audio.collect(fish.golden);

    if (fish.golden) {
      announce("Golden fish! One hundred and twenty five points.");
    } else if (state.fish % 10 === 0) {
      announce(`${state.fish} fish collected. Score ${formatScore(state.score)}.`);
    }
  }

  function collide() {
    for (const object of state.objects) {
      if (object.dead || object.resolved) continue;
      const windowLow = PLAYER_Z - 0.055;
      const windowHigh = PLAYER_Z + 0.05;

      if (object.z < windowLow) continue;
      if (object.z > windowHigh) {
        object.resolved = true;
        continue;
      }

      const reach = object.type === "fish" ? 0.205 : 0.175;
      if (Math.abs(object.x - state.playerX) > reach) continue;

      object.resolved = true;
      if (object.type === "fish") {
        collectFish(object);
      } else {
        object.dead = true;
        state.shake = 1;
        state.flash = 0.55;
        const p = project(state.playerX, PLAYER_Z);
        spawnBurst(p.x, p.y - H * 0.1, "#e1f2e9", 26, 250);
        spawnBurst(p.x, p.y - H * 0.02, "#9fd8d1", 18, 170);
        audio.bump();
        finishRun();
        return;
      }
    }
  }

  function updatePlaying(dt) {
    state.elapsed += dt;
    state.speed = Math.min(SPEED_MAX, SPEED_START + state.elapsed * 0.0092);
    const ratio = clamp((state.speed - SPEED_START) / (SPEED_MAX - SPEED_START), 0, 1);
    state.distance += (13 + state.speed * 44) * dt;
    state.score = state.fishPoints + state.distance * 0.7;

    if (state.dragging) {
      const difference = state.pointerTarget - state.playerX;
      const snap = Math.min(1, dt * 16);
      state.playerVX = lerp(state.playerVX, clamp(difference * 9, -3.2, 3.2), Math.min(1, dt * 10));
      state.playerX += difference * snap;
    } else {
      const targetVelocity = state.input * (2.15 - ratio * 0.28);
      state.playerVX = lerp(state.playerVX, targetVelocity, Math.min(1, dt * 12));
      state.playerX += state.playerVX * dt;
    }
    state.playerX = clamp(state.playerX, -0.9, 0.9);
    if (state.playerX <= -0.9 || state.playerX >= 0.9) state.playerVX *= 0.4;

    const zSpeed = 0.115 + state.speed * 0.46;
    for (const object of state.objects) {
      object.z += zSpeed * dt;
      if (object.type === "fish") object.bob += dt * 3;
    }

    collide();
    state.objects = state.objects.filter((object) => !object.dead && object.z < 1.06 && object.z > -0.6);

    state.spawnTimer -= dt;
    if (state.spawnTimer <= 0 && state.objects.length < 44) {
      spawnWave();
    }

    updateScenery(dt, zSpeed);

    state.sprayTimer += dt;
    if (state.sprayTimer > 0.042 && state.mode === "playing") {
      state.sprayTimer = 0;
      if (ratio > 0.08) emitSpray();
    }

    state.shake = Math.max(0, state.shake - dt * 2.2);
    state.flash = Math.max(0, state.flash - dt * 3.2);
    setHud();
  }

  function updateIdle(dt) {
    state.speed = SPEED_START;
    state.distance += dt * 9;
    state.playerX = 0.5 + Math.sin(state.time * 0.62) * 0.06;
    state.playerVX = Math.cos(state.time * 0.62) * 0.05;

    state.idleTimer -= dt;
    if (state.idleTimer <= 0) {
      state.idleTimer = randomBetween(0.9, 1.8);
      if (state.objects.length < 9) spawnIdleFish();
    }

    for (const object of state.objects) {
      object.z += dt * 0.075;
      if (object.type === "fish") object.bob += dt * 2.4;
    }
    state.objects = state.objects.filter((object) => object.z < 1.06 && !object.dead);

    updateScenery(dt, 0.075);
    setHud();
  }

  function updateOver(dt) {
    state.resultTimer -= dt;
    if (!state.showResult && state.resultTimer <= 0) revealResult();
  }

  function updateScenery(dt, zSpeed) {
    for (const item of state.scenery) {
      item.z += zSpeed * dt;
      if (item.z > 1.06) {
        item.z = randomBetween(-0.18, -0.03);
        item.side = Math.random() < 0.5 ? -1 : 1;
        item.offset = randomBetween(1.16, 1.34);
        item.kind = Math.random() < 0.58 ? "flag" : "penguin";
        item.hue = ["#f8785c", "#ffce70", "#b8e8d5", "#8ed3c6"][Math.floor(Math.random() * 4)];
        item.seed = Math.random() * TAU;
      }
    }
  }

  /* ---------- Particles and weather ---------- */
  function spawnBurst(x, y, color, count, spread) {
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * TAU;
      const speed = randomBetween(0.25, 1) * spread;
      state.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - spread * 0.22,
        gravity: 330,
        size: randomBetween(1.4, 4.2),
        color,
        life: 0,
        ttl: randomBetween(0.4, 0.9),
        shape: Math.random() < 0.3 ? "shard" : "dot",
        rotation: Math.random() * TAU,
        spin: randomBetween(-7, 7),
      });
    }
    if (state.particles.length > 220) {
      state.particles.splice(0, state.particles.length - 220);
    }
  }

  function emitSpray() {
    const base = project(state.playerX, PLAYER_Z);
    const side = state.playerVX >= 0 ? -1 : 1;
    state.particles.push({
      x: base.x + side * randomBetween(10, 24),
      y: base.y - randomBetween(0, 5),
      vx: side * randomBetween(20, 80) - state.playerVX * 28,
      vy: -randomBetween(20, 95),
      gravity: 220,
      size: randomBetween(1, 3),
      color: Math.random() < 0.45 ? "rgba(184,232,213,0.9)" : "rgba(255,255,255,0.85)",
      life: 0,
      ttl: randomBetween(0.25, 0.55),
      shape: "dot",
      rotation: 0,
      spin: 0,
    });
  }

  function updateParticles(dt) {
    for (const particle of state.particles) {
      particle.life += dt;
      particle.vy += particle.gravity * dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.rotation += particle.spin * dt;
    }
    state.particles = state.particles.filter((particle) => particle.life < particle.ttl);
  }

  function updateFloaters(dt) {
    for (const floater of state.floaters) {
      floater.life += dt;
      floater.y -= dt * 42;
    }
    state.floaters = state.floaters.filter((floater) => floater.life < floater.ttl);
  }

  function updateFlakes(dt) {
    const speedBoost = state.mode === "playing" ? 1 + (state.speed - SPEED_START) * 1.4 : 1;
    for (const flake of flakes) {
      flake.phase += dt * flake.sway;
      flake.y += flake.speed * speedBoost * dt;
      flake.x += (flake.drift + Math.sin(flake.phase) * 13) * dt;
      if (flake.y > H + 6) {
        flake.y = -6;
        flake.x = Math.random() * W;
      }
      if (flake.x < -8) flake.x = W + 8;
      if (flake.x > W + 8) flake.x = -8;
    }
  }

  /* ---------- Main loop ---------- */
  let lastFrame = performance.now();

  function loop(now) {
    const dt = clamp((now - lastFrame) / 1000, 0, 0.05);
    lastFrame = now;

    if (state.mode !== "paused") {
      state.time += dt;
      updateFlakes(dt);
      updateParticles(dt);
      updateFloaters(dt);
    }

    if (state.mode === "playing") updatePlaying(dt);
    else if (state.mode === "idle") updateIdle(dt);
    else if (state.mode === "over") updateOver(dt);

    draw(now / 1000);
    window.requestAnimationFrame(loop);
  }

  /* ---------- Scene painting ---------- */
  function drawSky(t) {
    const sky = ctx.createLinearGradient(0, 0, 0, horizonY + 2);
    sky.addColorStop(0, "#041820");
    sky.addColorStop(0.46, "#082a33");
    sky.addColorStop(0.8, "#175056");
    sky.addColorStop(1, "#3d7b78");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, horizonY + 2);

    const glow = ctx.createRadialGradient(
      W * 0.5, horizonY, 0,
      W * 0.5, horizonY, Math.max(W, H) * 0.55
    );
    glow.addColorStop(0, "rgba(170, 227, 202, 0.27)");
    glow.addColorStop(0.45, "rgba(96, 178, 164, 0.08)");
    glow.addColorStop(1, "rgba(8, 34, 40, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, horizonY + 2);

    for (const star of stars) {
      const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(t * 1.1 + star.phase));
      ctx.globalAlpha = twinkle * 0.85;
      ctx.fillStyle = star.warm ? "#ffe6b8" : "#f5fbf0";
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.size, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    const moonX = W * 0.81;
    const moonY = Math.max(30, horizonY * 0.23);
    const moonRadius = Math.min(W, H) * 0.036;
    const moonGlow = ctx.createRadialGradient(
      moonX, moonY, moonRadius * 0.5,
      moonX, moonY, moonRadius * 5
    );
    moonGlow.addColorStop(0, "rgba(255, 241, 199, 0.24)");
    moonGlow.addColorStop(0.45, "rgba(255, 233, 178, 0.08)");
    moonGlow.addColorStop(1, "rgba(255, 233, 178, 0)");
    ctx.fillStyle = moonGlow;
    ctx.fillRect(moonX - moonRadius * 5, moonY - moonRadius * 5, moonRadius * 10, moonRadius * 10);

    ctx.fillStyle = "#f7efd2";
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonRadius, 0, TAU);
    ctx.fill();

    ctx.fillStyle = "rgba(198, 196, 165, 0.36)";
    ctx.beginPath();
    ctx.arc(moonX - moonRadius * 0.28, moonY - moonRadius * 0.18, moonRadius * 0.19, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(moonX + moonRadius * 0.34, moonY + moonRadius * 0.25, moonRadius * 0.13, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(moonX + moonRadius * 0.12, moonY - moonRadius * 0.46, moonRadius * 0.09, 0, TAU);
    ctx.fill();
  }

  function drawAurora(t) {
    const bands = [
      { y: 0.18, amp: 0.045, color: "107, 214, 185", width: 0.12, alpha: 0.35 },
      { y: 0.28, amp: 0.06, color: "255, 206, 112", width: 0.075, alpha: 0.2 },
      { y: 0.11, amp: 0.035, color: "248, 120, 92", width: 0.05, alpha: 0.16 },
    ];

    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    bands.forEach((band, index) => {
      const baseY = horizonY * band.y;
      const amplitude = horizonY * band.amp;
      const gradient = ctx.createLinearGradient(0, 0, W, 0);
      gradient.addColorStop(0, `rgba(${band.color}, 0)`);
      gradient.addColorStop(0.22, `rgba(${band.color}, ${band.alpha * 0.6})`);
      gradient.addColorStop(0.5, `rgba(${band.color}, ${band.alpha})`);
      gradient.addColorStop(0.78, `rgba(${band.color}, ${band.alpha * 0.5})`);
      gradient.addColorStop(1, `rgba(${band.color}, 0)`);

      ctx.strokeStyle = gradient;
      ctx.beginPath();
      for (let x = -30; x <= W + 30; x += 14) {
        const wave =
          Math.sin(x * 0.0052 + t * 0.16 + index * 1.9) * amplitude +
          Math.sin(x * 0.012 - t * 0.1 + index * 0.7) * amplitude * 0.32;
        if (x === -30) ctx.moveTo(x, baseY + wave);
        else ctx.lineTo(x, baseY + wave);
      }
      ctx.lineWidth = Math.max(10, horizonY * band.width);
      ctx.stroke();

      ctx.lineWidth = Math.max(2, horizonY * band.width * 0.14);
      ctx.globalAlpha = 0.35;
      ctx.stroke();
      ctx.globalAlpha = 1;
    });

    ctx.restore();
  }

  function drawMountains() {
    for (const layer of mountains) {
      const gradient = ctx.createLinearGradient(0, horizonY - H * 0.2, 0, horizonY + 3);
      gradient.addColorStop(0, layer.top);
      gradient.addColorStop(1, layer.bottom);
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.moveTo(-20, horizonY + 3);
      for (const point of layer.points) ctx.lineTo(point.x, point.y);
      ctx.lineTo(W + 20, horizonY + 3);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = "rgba(214, 240, 224, 0.12)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      layer.points.forEach((point, index) => {
        if (index === 0) ctx.moveTo(point.x, point.y);
        else ctx.lineTo(point.x, point.y);
      });
      ctx.stroke();
    }

    const haze = ctx.createLinearGradient(0, horizonY - H * 0.11, 0, horizonY + 8);
    haze.addColorStop(0, "rgba(143, 205, 190, 0)");
    haze.addColorStop(0.7, "rgba(166, 222, 205, 0.12)");
    haze.addColorStop(1, "rgba(190, 231, 211, 0.28)");
    ctx.fillStyle = haze;
    ctx.fillRect(0, horizonY - H * 0.11, W, H * 0.11 + 8);
  }

  function traceTrack() {
    const samples = 32;
    ctx.beginPath();
    for (let i = 0; i <= samples; i += 1) {
      const z = i / samples;
      const point = project(-0.93, z);
      if (i === 0) ctx.moveTo(point.x, point.y);
      else ctx.lineTo(point.x, point.y);
    }
    for (let i = samples; i >= 0; i -= 1) {
      const z = i / samples;
      const point = project(0.93, z);
      ctx.lineTo(point.x, point.y);
    }
    ctx.closePath();
  }

  function drawTrack(t) {
    const snow = ctx.createLinearGradient(0, horizonY - 2, 0, H);
    snow.addColorStop(0, "#94c6bf");
    snow.addColorStop(0.22, "#cbe7d9");
    snow.addColorStop(0.62, "#e9f1e3");
    snow.addColorStop(1, "#f6f2e3");
    ctx.fillStyle = snow;
    ctx.fillRect(0, horizonY - 2, W, H - horizonY + 2);

    const shade = ctx.createLinearGradient(0, horizonY, 0, H);
    shade.addColorStop(0, "rgba(59, 117, 118, 0.14)");
    shade.addColorStop(0.7, "rgba(59, 117, 118, 0.07)");
    shade.addColorStop(1, "rgba(59, 117, 118, 0)");
    ctx.fillStyle = shade;
    ctx.fillRect(0, horizonY, W, H - horizonY);

    const trackGradient = ctx.createLinearGradient(0, horizonY, 0, H);
    trackGradient.addColorStop(0, "#a9d8d0");
    trackGradient.addColorStop(0.26, "#b8dfd6");
    trackGradient.addColorStop(0.62, "#d4ece0");
    trackGradient.addColorStop(1, "#b2ddd8");
    traceTrack();
    ctx.fillStyle = trackGradient;
    ctx.fill();

    ctx.save();
    traceTrack();
    ctx.clip();

    const sheen = ctx.createLinearGradient(0, horizonY, 0, H);
    sheen.addColorStop(0, "rgba(255, 255, 255, 0)");
    sheen.addColorStop(0.42, "rgba(255, 255, 255, 0.16)");
    sheen.addColorStop(0.75, "rgba(255, 255, 255, 0.05)");
    sheen.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = sheen;
    ctx.fillRect(0, horizonY, W, H - horizonY);

    for (let i = 0; i < 18; i += 1) {
      const z = (i * 0.061 + state.distance * 0.0017) % 1;
      if (z < 0.035) continue;
      const x = Math.sin(i * 5.37) * 0.84;
      const point = project(x, z);
      const width = W * (0.0025 + z * 0.012) * (0.7 + Math.abs(Math.sin(i * 2.2)) * 0.7);
      const height = H * (0.0015 + z * 0.0025);
      ctx.globalAlpha = 0.08 + z * 0.16;
      ctx.fillStyle = i % 3 === 0 ? "#ffffff" : "#72b8b2";
      ctx.beginPath();
      ctx.ellipse(point.x, point.y, width, height, -0.1, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    for (let i = 0; i < 9; i += 1) {
      const z = (i * 0.113 + state.distance * 0.001) % 1;
      if (z < 0.07) continue;
      const point = project(Math.sin(i * 12.9898) * 0.78, z);
      const twinkle = 0.2 + Math.max(0, Math.sin(t * 2.2 + i * 1.7)) * 0.55;
      const size = (0.8 + z * 2.1) * (0.7 + Math.sin(i * 3.1) * 0.3);
      ctx.globalAlpha = twinkle * z;
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(point.x - size, point.y);
      ctx.lineTo(point.x + size, point.y);
      ctx.moveTo(point.x, point.y - size);
      ctx.lineTo(point.x, point.y + size);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    for (let i = 0; i < 9; i += 1) {
      const z = (i * 0.105 + state.distance * 0.0018) % 1;
      if (z < 0.06) continue;
      const zEnd = Math.min(1, z + 0.022);
      for (const x of [-0.31, 0.31]) {
        const start = project(x, z);
        const end = project(x, zEnd);
        ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
        ctx.lineWidth = Math.max(1, z * 2.5);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(start.x, start.y);
        ctx.lineTo(end.x, end.y);
        ctx.stroke();
      }
    }

    ctx.restore();

    for (const side of [-1, 1]) {
      ctx.beginPath();
      for (let i = 0; i <= 26; i += 1) {
        const z = i / 26;
        const point = project(side * 0.94, z);
        if (i === 0) ctx.moveTo(point.x, point.y);
        else ctx.lineTo(point.x, point.y);
      }
      ctx.strokeStyle = "rgba(65, 124, 125, 0.22)";
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.6)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    for (let i = 0; i < 7; i += 1) {
      const z = (i * 0.143 + state.distance * 0.0019) % 1;
      if (z < 0.06) continue;
      for (const side of [-1, 1]) {
        const point = project(side * 1.08, z);
        ctx.globalAlpha = 0.35 + z * 0.25;
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.ellipse(point.x, point.y, (3 + z * 12) * 0.9, 1 + z * 2.2, 0, 0, TAU);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawScenery(t) {
    const ordered = [...state.scenery].sort((a, b) => a.z - b.z);
    for (const item of ordered) {
      if (item.z < 0.015 || item.z > 1.03) continue;
      const point = project(item.side * item.offset, item.z);
      if (point.x < -140 || point.x > W + 140) continue;
      if (item.kind === "penguin") drawSpectator(point, item, t);
      else drawFlag(point, item, t);
    }
  }

  function drawFlag(point, item, t) {
    const height = clamp(H * 0.058 * point.scale, 5, H * 0.15);
    const flutter = Math.sin(t * 3.4 + item.seed);
    const dir = item.side < 0 ? 1 : -1;

    ctx.fillStyle = "rgba(38, 86, 86, 0.18)";
    ctx.beginPath();
    ctx.ellipse(point.x, point.y + 1, height * 0.26, height * 0.07, 0, 0, TAU);
    ctx.fill();

    ctx.strokeStyle = "rgba(249, 241, 216, 0.9)";
    ctx.lineWidth = Math.max(1, height * 0.045);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(point.x, point.y);
    ctx.quadraticCurveTo(point.x - dir * 1.5, point.y - height * 0.5, point.x, point.y - height);
    ctx.stroke();

    ctx.fillStyle = item.hue;
    ctx.beginPath();
    ctx.moveTo(point.x, point.y - height);
    ctx.quadraticCurveTo(
      point.x + dir * height * 0.24,
      point.y - height * 0.94 + flutter * height * 0.06,
      point.x + dir * height * 0.5,
      point.y - height * 0.79 + flutter * height * 0.09
    );
    ctx.quadraticCurveTo(
      point.x + dir * height * 0.3,
      point.y - height * 0.72 + flutter * height * 0.04,
      point.x,
      point.y - height * 0.7
    );
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "rgba(255, 255, 255, 0.34)";
    ctx.beginPath();
    ctx.ellipse(point.x - dir * height * 0.02, point.y, height * 0.24, height * 0.055, 0, 0, TAU);
    ctx.fill();
  }

  function drawSpectator(point, item, t) {
    const height = clamp(H * 0.065 * point.scale, 6, H * 0.14);
    const direction = item.side < 0 ? 1 : -1;
    const bob = Math.sin(t * 3 + item.seed) * height * 0.018;
    const wave = Math.sin(t * 4.2 + item.seed) * 0.5 + 0.5;

    ctx.save();
    ctx.translate(point.x, point.y + bob);

    ctx.fillStyle = "rgba(30, 75, 76, 0.2)";
    ctx.beginPath();
    ctx.ellipse(0, 1, height * 0.23, height * 0.06, 0, 0, TAU);
    ctx.fill();

    ctx.fillStyle = "#112c31";
    ctx.beginPath();
    ctx.ellipse(0, -height * 0.42, height * 0.2, height * 0.3, 0, 0, TAU);
    ctx.fill();

    ctx.fillStyle = "#f2efe0";
    ctx.beginPath();
    ctx.ellipse(direction * height * 0.02, -height * 0.38, height * 0.125, height * 0.21, 0, 0, TAU);
    ctx.fill();

    ctx.fillStyle = "#0e292e";
    ctx.beginPath();
    ctx.arc(direction * height * 0.025, -height * 0.72, height * 0.155, 0, TAU);
    ctx.fill();

    ctx.fillStyle = "#f2efe0";
    ctx.beginPath();
    ctx.ellipse(direction * height * 0.07, -height * 0.735, height * 0.085, height * 0.065, 0.1, 0, TAU);
    ctx.fill();

    ctx.fillStyle = "#0a2024";
    ctx.beginPath();
    ctx.arc(direction * height * 0.11, -height * 0.75, height * 0.016, 0, TAU);
    ctx.fill();

    ctx.fillStyle = "#f4a55d";
    ctx.beginPath();
    ctx.moveTo(direction * height * 0.16, -height * 0.735);
    ctx.lineTo(direction * height * 0.27, -height * 0.715);
    ctx.lineTo(direction * height * 0.16, -height * 0.695);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = item.hue;
    ctx.lineWidth = Math.max(1, height * 0.052);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-height * 0.11, -height * 0.58);
    ctx.lineTo(height * 0.11, -height * 0.58);
    ctx.stroke();

    ctx.strokeStyle = item.hue;
    ctx.lineWidth = Math.max(1, height * 0.04);
    ctx.beginPath();
    ctx.moveTo(-height * 0.08, -height * 0.58);
    ctx.quadraticCurveTo(
      -height * 0.22,
      -height * 0.52 + wave * height * 0.04,
      -height * 0.28,
      -height * 0.38 + wave * height * 0.08
    );
    ctx.stroke();

    ctx.fillStyle = "#102b30";
    ctx.save();
    ctx.translate(direction * height * 0.16, -height * 0.5);
    ctx.rotate(-0.4 - wave * 0.7 * direction);
    ctx.beginPath();
    ctx.ellipse(0, height * 0.0, height * 0.055, height * 0.13, 0, 0, TAU);
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  /* ---------- Actors ---------- */
  function drawActors(t) {
    const actors = state.objects
      .filter((object) => !object.dead && object.z > 0.004 && object.z < 1.08)
      .sort((a, b) => a.z - b.z);

    let playerDrawn = false;
    for (const object of actors) {
      if (!playerDrawn && object.z > PLAYER_Z) {
        drawPlayer(t);
        playerDrawn = true;
      }
      if (object.type === "fish") drawFish(object, t);
      else drawBoulder(object, t);
    }
    if (!playerDrawn) drawPlayer(t);
  }

  function drawFish(object, t) {
    const point = project(object.x, object.z);
    if (point.y < horizonY - 20 || point.y > H + 30) return;
    const size = clamp(H * 0.06 * point.scale, 2.5, H * 0.15);
    const bob = Math.sin(t * 3.2 + object.bob) * size * 0.18;
    const tailWave = Math.sin(t * 7 + object.seed) * size * 0.13;
    const tilt = Math.sin(t * 2.4 + object.seed) * 0.08 + (object.x < 0 ? -0.06 : 0.06);
    const body = object.golden ? "#ffd166" : "#f57b5f";
    const fin = object.golden ? "#fff0b9" : "#ffb49e";

    ctx.save();
    ctx.translate(point.x, point.y);
    ctx.fillStyle = "rgba(28, 78, 78, 0.14)";
    ctx.beginPath();
    ctx.ellipse(0, size * 0.1, size * 0.34, size * 0.075, 0, 0, TAU);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(point.x, point.y + bob - size * 0.28);
    ctx.rotate(tilt);
    if (object.golden) {
      ctx.shadowColor = "rgba(255, 206, 112, 0.9)";
      ctx.shadowBlur = 22;
    }

    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(-size * 0.34, 0);
    ctx.lineTo(-size * 0.73, -size * 0.24 + tailWave);
    ctx.quadraticCurveTo(-size * 0.58, 0, -size * 0.73, size * 0.24 + tailWave);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(-size * 0.04, -size * 0.22);
    ctx.quadraticCurveTo(size * 0.08, -size * 0.42, size * 0.24, -size * 0.2);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.ellipse(0, 0, size * 0.48, size * 0.26, 0, 0, TAU);
    ctx.fill();

    ctx.fillStyle = fin;
    ctx.beginPath();
    ctx.ellipse(size * 0.05, size * 0.1, size * 0.31, size * 0.11, 0.05, 0, TAU);
    ctx.fill();

    ctx.strokeStyle = "rgba(255, 255, 255, 0.42)";
    ctx.lineWidth = Math.max(0.8, size * 0.025);
    ctx.beginPath();
    ctx.ellipse(-size * 0.08, -size * 0.05, size * 0.27, size * 0.11, 0.04, Math.PI * 1.05, Math.PI * 1.7);
    ctx.stroke();

    ctx.fillStyle = "#082a2e";
    ctx.beginPath();
    ctx.arc(size * 0.25, -size * 0.07, size * 0.055, 0, TAU);
    ctx.fill();

    ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
    ctx.beginPath();
    ctx.arc(size * 0.265, -size * 0.088, size * 0.017, 0, TAU);
    ctx.fill();

    ctx.restore();
  }

  function drawBoulder(object, t) {
    const point = project(object.x, object.z);
    if (point.y < horizonY - 20 || point.y > H + 45) return;
    const size = clamp(H * 0.076 * point.scale, 4, H * 0.19);
    const rock = ctx.createLinearGradient(-size * 0.5, -size * 1.2, size * 0.5, size * 0.15);
    rock.addColorStop(0, "#d0e7df");
    rock.addColorStop(0.38, "#92bcb9");
    rock.addColorStop(0.75, "#5d8b8e");
    rock.addColorStop(1, "#3f6b72");

    ctx.fillStyle = "rgba(24, 66, 67, 0.22)";
    ctx.beginPath();
    ctx.ellipse(point.x, point.y + size * 0.06, size * 0.8, size * 0.2, 0, 0, TAU);
    ctx.fill();

    ctx.save();
    ctx.translate(point.x, point.y);
    ctx.beginPath();
    for (let i = 0; i < object.shape.length; i += 1) {
      const angle = (i / object.shape.length) * TAU - Math.PI / 2;
      const radius = size * (0.62 + object.shape[i] * 0.27);
      const x = Math.cos(angle) * radius;
      const y = -size * 0.52 + Math.sin(angle) * radius * 0.82;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = rock;
    ctx.fill();
    ctx.strokeStyle = "rgba(246, 255, 246, 0.22)";
    ctx.lineWidth = Math.max(0.7, size * 0.025);
    ctx.stroke();

    ctx.save();
    ctx.clip();
    ctx.strokeStyle = "rgba(15, 52, 58, 0.22)";
    ctx.lineWidth = Math.max(0.7, size * 0.03);
    ctx.beginPath();
    ctx.moveTo(-size * 0.4, -size * 0.82);
    ctx.lineTo(-size * 0.05, -size * 0.5);
    ctx.lineTo(size * 0.16, -size * 0.66);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-size * 0.15, -size * 0.95);
    ctx.lineTo(size * 0.22, -size * 0.35);
    ctx.lineTo(size * 0.45, -size * 0.28);
    ctx.stroke();

    ctx.fillStyle = "rgba(245, 251, 238, 0.62)";
    ctx.beginPath();
    ctx.ellipse(-size * 0.1, -size * 0.91, size * 0.52, size * 0.2, -0.16, 0, TAU);
    ctx.fill();
    ctx.restore();

    const glint = 0.3 + Math.max(0, Math.sin(t * 1.8 + object.seed)) * 0.55;
    ctx.globalAlpha = glint * 0.6;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(-size * 0.16, -size * 0.68, Math.max(0.7, size * 0.04), 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.restore();
  }

  function drawPlayer(t) {
    const point = project(state.playerX, PLAYER_Z);
    const h = clamp(H * 0.155, 56, 138);
    const facing = clamp(state.playerVX / 2.3, -1, 1);
    const isOver = state.mode === "over";
    const bob = isOver
      ? 0
      : state.mode === "playing"
        ? Math.sin(t * 10) * 1.25
        : Math.sin(t * 2.1) * 2.2;

    ctx.save();
    ctx.translate(point.x, point.y + bob + (isOver ? 3 : 0));

    ctx.fillStyle = "rgba(16, 53, 55, 0.24)";
    ctx.beginPath();
    ctx.ellipse(0, 2, h * 0.28, h * 0.068, 0, 0, TAU);
    ctx.fill();

    ctx.rotate(facing * 0.055 + (isOver ? 0.16 : 0));

    drawSled(h);
    drawScarfTails(t, h, facing, isOver);

    const bodyGradient = ctx.createLinearGradient(0, -h * 0.66, 0, -h * 0.08);
    bodyGradient.addColorStop(0, "#1a3b40");
    bodyGradient.addColorStop(1, "#0a2227");
    ctx.fillStyle = bodyGradient;
    ctx.beginPath();
    ctx.ellipse(0, -h * 0.36, h * 0.195, h * 0.27, 0, 0, TAU);
    ctx.fill();

    ctx.fillStyle = "#f2efdf";
    ctx.beginPath();
    ctx.ellipse(facing * h * 0.015, -h * 0.33, h * 0.12, h * 0.215, 0.02, 0, TAU);
    ctx.fill();

    const flap = Math.sin(t * 5.2) * 0.12 + facing * 0.3;
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(side * h * 0.16, -h * 0.46);
      ctx.rotate(side * (0.22 + flap * side * 0.4) + (isOver ? side * 0.35 : 0));
      ctx.fillStyle = "#0b2227";
      ctx.beginPath();
      ctx.ellipse(0, h * 0.07, h * 0.055, h * 0.145, side * 0.22, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    ctx.fillStyle = "#0e292e";
    ctx.beginPath();
    ctx.arc(facing * h * 0.025, -h * 0.75, h * 0.155, 0, TAU);
    ctx.fill();

    ctx.fillStyle = "#f2efdf";
    ctx.beginPath();
    ctx.ellipse(h * 0.07, -h * 0.76, h * 0.086, h * 0.063, 0.12, 0, TAU);
    ctx.fill();

    ctx.fillStyle = "#0a2024";
    ctx.beginPath();
    ctx.arc(h * 0.108, -h * 0.775, h * 0.017, 0, TAU);
    ctx.fill();

    if (isOver) {
      ctx.strokeStyle = "#0a2024";
      ctx.lineWidth = Math.max(1, h * 0.012);
      ctx.beginPath();
      ctx.moveTo(h * 0.085, -h * 0.79);
      ctx.lineTo(h * 0.125, -h * 0.765);
      ctx.moveTo(h * 0.125, -h * 0.79);
      ctx.lineTo(h * 0.085, -h * 0.765);
      ctx.stroke();
    } else {
      ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
      ctx.beginPath();
      ctx.arc(h * 0.114, -h * 0.782, h * 0.005, 0, TAU);
      ctx.fill();
    }

    ctx.fillStyle = "#f4a55d";
    ctx.beginPath();
    ctx.moveTo(h * 0.152, -h * 0.758);
    ctx.lineTo(h * 0.255, -h * 0.735);
    ctx.lineTo(h * 0.152, -h * 0.712);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = "#f8785c";
    ctx.lineWidth = h * 0.058;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-h * 0.12, -h * 0.6);
    ctx.quadraticCurveTo(0, -h * 0.575, h * 0.13, -h * 0.6);
    ctx.stroke();

    ctx.fillStyle = "#f8785c";
    ctx.beginPath();
    ctx.arc(-h * 0.115, -h * 0.592, h * 0.036, 0, TAU);
    ctx.fill();

    ctx.restore();
  }

  function drawSled(h) {
    ctx.fillStyle = "#c4945e";
    roundedRect(-h * 0.23, -h * 0.103, h * 0.46, h * 0.066, h * 0.022);
    ctx.fill();
    ctx.fillStyle = "rgba(255, 246, 220, 0.42)";
    roundedRect(-h * 0.215, -h * 0.096, h * 0.43, h * 0.018, h * 0.009);
    ctx.fill();
    ctx.fillStyle = "#f8785c";
    ctx.fillRect(-h * 0.195, -h * 0.078, h * 0.39, h * 0.011);

    ctx.strokeStyle = "#ffce70";
    ctx.lineWidth = Math.max(1.2, h * 0.018);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-h * 0.255, -h * 0.011);
    ctx.quadraticCurveTo(-h * 0.21, -h * 0.035, -h * 0.11, -h * 0.035);
    ctx.lineTo(h * 0.16, -h * 0.035);
    ctx.quadraticCurveTo(h * 0.24, -h * 0.035, h * 0.258, -h * 0.002);
    ctx.stroke();
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    ctx.moveTo(-h * 0.22, h * 0.006);
    ctx.lineTo(h * 0.19, h * 0.006);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function drawScarfTails(t, h, facing, isOver) {
    const flutter = Math.sin(t * 6.4) * h * 0.022;
    const lift = isOver ? h * 0.05 : 0;

    for (let i = 0; i < 2; i += 1) {
      const alpha = i === 0 ? 1 : 0.8;
      const baseY = -h * 0.588 + i * h * 0.016;
      const tipX = -h * (0.34 + i * 0.055) - facing * h * 0.045;
      const tipY = -h * (0.57 + i * 0.035) + flutter * (1 + i * 0.4) + lift;
      const midX = -h * (0.2 + i * 0.03) - facing * h * 0.02;
      const midY = baseY + h * 0.015 + flutter * 0.4;

      ctx.globalAlpha = alpha;
      ctx.fillStyle = i === 0 ? "#f8785c" : "#f46e4d";
      ctx.beginPath();
      ctx.moveTo(-h * 0.035, baseY - h * 0.027);
      ctx.bezierCurveTo(
        -h * 0.13, baseY - h * 0.008 + flutter,
        midX, midY - h * 0.02,
        tipX, tipY + h * 0.006
      );
      ctx.bezierCurveTo(
        midX - h * 0.01,
        midY + h * 0.045,
        -h * 0.14, baseY + h * 0.045 + flutter * 0.5,
        -h * 0.035, baseY + h * 0.03
      );
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = "rgba(255, 220, 190, 0.4)";
      ctx.lineWidth = Math.max(0.7, h * 0.009);
      ctx.beginPath();
      ctx.moveTo(-h * 0.05, baseY);
      ctx.quadraticCurveTo(midX, midY + h * 0.006, tipX + h * 0.015, tipY + h * 0.018);
      ctx.stroke();

      ctx.strokeStyle = i === 0 ? "#f8785c" : "#f46e4d";
      ctx.lineWidth = Math.max(1, h * 0.014);
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.lineTo(tipX - h * 0.03, tipY - h * 0.012);
      ctx.moveTo(tipX + h * 0.008, tipY + h * 0.016);
      ctx.lineTo(tipX - h * 0.018, tipY + h * 0.005);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  /* ---------- Effects and finishing ---------- */
  function drawParticles() {
    for (const particle of state.particles) {
      const fade = clamp(1 - particle.life / particle.ttl, 0, 1);
      ctx.globalAlpha = fade;
      ctx.fillStyle = particle.color;
      if (particle.shape === "shard") {
        ctx.save();
        ctx.translate(particle.x, particle.y);
        ctx.rotate(particle.rotation);
        ctx.fillRect(-particle.size, -particle.size * 0.34, particle.size * 2, particle.size * 0.68);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, particle.size, 0, TAU);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawFloaters() {
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const floater of state.floaters) {
      const progress = floater.life / floater.ttl;
      const fade = clamp(1 - progress * progress, 0, 1);
      ctx.globalAlpha = fade;
      ctx.fillStyle = floater.color;
      ctx.shadowColor = "rgba(4, 26, 28, 0.5)";
      ctx.shadowBlur = 8;
      ctx.font = `600 ${clamp(H * 0.033, 13, 24)}px Fraunces, Georgia, serif`;
      ctx.fillText(floater.text, floater.x, floater.y);
      ctx.shadowBlur = 0;
    }
    ctx.globalAlpha = 1;
  }

  function drawSnow() {
    ctx.fillStyle = "#f8f6e7";
    for (const flake of flakes) {
      ctx.globalAlpha = flake.alpha;
      ctx.beginPath();
      ctx.arc(flake.x, flake.y, flake.size, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawSpeedStreaks() {
    if (state.mode !== "playing") return;
    const ratio = clamp((state.speed - SPEED_START) / (SPEED_MAX - SPEED_START), 0, 1);
    if (ratio < 0.1) return;

    ctx.save();
    ctx.lineCap = "round";
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i += 1) {
        const z = (state.distance * 0.014 + i * 0.25 + (side > 0 ? 0.1 : 0)) % 1;
        if (z < 0.16) continue;
        const start = project(side * 1.48, Math.max(0, z - 0.035));
        const end = project(side * 1.52, z);
        ctx.globalAlpha = ratio * (0.08 + z * 0.14);
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1 + z * 2.4;
        ctx.beginPath();
        ctx.moveTo(start.x, start.y);
        ctx.lineTo(end.x, end.y);
        ctx.stroke();
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function drawVignette() {
    if (!vignette) return;
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, W, H);

    const top = ctx.createLinearGradient(0, 0, 0, Math.min(120, H * 0.24));
    top.addColorStop(0, "rgba(3, 20, 24, 0.35)");
    top.addColorStop(1, "rgba(3, 20, 24, 0)");
    ctx.fillStyle = top;
    ctx.fillRect(0, 0, W, Math.min(120, H * 0.24));
  }

  function draw() {
    if (!W || !H) return;

    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "#08252c";
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    if (state.shake > 0 && !REDUCED_MOTION) {
      const strength = state.shake * state.shake;
      ctx.translate(
        randomBetween(-9, 9) * strength,
        randomBetween(-7, 7) * strength
      );
    }

    drawSky(state.time);
    drawAurora(state.time);
    drawMountains();
    drawTrack(state.time);
    drawScenery(state.time);
    drawActors(state.time);
    drawParticles();
    drawFloaters();
    drawSnow();
    drawSpeedStreaks();

    if (state.flash > 0) {
      ctx.fillStyle = `rgba(255, 226, 205, ${state.flash * 0.36})`;
      ctx.fillRect(0, 0, W, H);
    }

    ctx.restore();
    drawVignette();
  }

  /* ---------- Boot ---------- */
  function init() {
    muteButton.setAttribute("aria-pressed", String(audio.muted));
    muteButton.setAttribute("aria-label", audio.muted ? "Unmute sound" : "Mute sound");
    updateBestDisplay();
    setHud();
    setMode("idle");
    resize();
    addFish(-0.38, 0.55, false);
    addFish(0.34, 0.72, false);
    addFish(0.05, 0.9, true);

    if (typeof ResizeObserver === "function") {
      const observer = new ResizeObserver(() => resize());
      observer.observe(frameEl);
    }
    window.addEventListener("resize", resize);
    window.requestAnimationFrame(loop);
  }

  init();
})();
