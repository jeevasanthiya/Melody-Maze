const LOGICAL_WIDTH = 960;
const LOGICAL_HEIGHT = 600;

document.addEventListener("DOMContentLoaded", () => {
  const canvas = document.getElementById("game-canvas");
  if (!canvas) return;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const mainMenu = document.getElementById("main-menu");
  const levelSelect = document.getElementById("level-select");
  const gameScreen = document.getElementById("game-screen");
  const gameOverlay = document.getElementById("game-overlay");
  const startBtn = document.getElementById("start-btn");
  const levelSelectBtn = document.getElementById("level-select-btn");
  const backToMenuBtn = document.getElementById("back-to-menu-btn");
  const muteBtn = document.getElementById("mute-btn");
  const pauseBtn = document.getElementById("pause-btn");
  const resumeBtn = document.getElementById("resume-btn");
  const restartBtn = document.getElementById("restart-btn");
  const menuBtn = document.getElementById("menu-btn");
  const scoreValueEl = document.getElementById("score-value");
  const timerValueEl = document.getElementById("timer-value");
  const livesValueEl = document.getElementById("lives-value");
  const levelValueEl = document.getElementById("level-value");
  const progressValueEl = document.getElementById("progress-value");
  const overlayTitleEl = document.getElementById("overlay-title");
  const overlayMessageEl = document.getElementById("overlay-message");

  let animationFrameId = null;
  let lastTimestamp = 0;
  let audioCtx = null;
  let bgGradient = null;
  const audioState = {
    muted: false
  };
  const HIGH_SCORE_KEY = "melodyMazeHighScore";
  let highScore = 0;
  try {
    highScore = Number(window.localStorage.getItem(HIGH_SCORE_KEY)) || 0;
  } catch {
    highScore = 0;
  }

  function saveHighScore(score) {
    if (score <= highScore) return;
    highScore = score;
    try {
      window.localStorage.setItem(HIGH_SCORE_KEY, String(highScore));
    } catch {
      // Ignore storage errors
    }
  }

  const pressedKeys = new Set();
  const touchDirections = new Set();

  const GAME_STATES = {
    MENU: "MENU",
    PLAYING: "PLAYING",
    PAUSED: "PAUSED",
    LEVEL_COMPLETE: "LEVEL_COMPLETE",
    GAME_OVER: "GAME_OVER",
    VICTORY: "VICTORY"
  };

  const gameState = {
    status: GAME_STATES.MENU,
    score: 0,
    lives: 3,
    level: 1,
    trainingStage: 1,
    elapsedTime: 0,
    progress: 0,
    usedReplay: false,
    penaltyCooldown: 0
  };

  function formatTime(seconds) {
    const totalSeconds = Math.floor(seconds);
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  function updateHud() {
    saveHighScore(gameState.score);
    if (scoreValueEl) {
      scoreValueEl.textContent = String(gameState.score);
    }
    if (timerValueEl) {
      timerValueEl.textContent = formatTime(gameState.elapsedTime);
    }
    if (livesValueEl) {
      livesValueEl.textContent = "♥ ".repeat(gameState.lives).trim() || "0";
    }
    if (levelValueEl) {
      levelValueEl.textContent = String(gameState.level);
    }
    if (progressValueEl) {
      progressValueEl.textContent = `${gameState.progress}%`;
    }
  }

  const MOVEMENT_KEYS = new Set([
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    "w",
    "a",
    "s",
    "d"
  ]);

  const NOTE_TYPES = [
    { id: "C4", name: "C4", symbol: "♩", frequency: 261.63, color: "#00f5d4" },
    { id: "E4", name: "E4", symbol: "♪", frequency: 329.63, color: "#9d4edd" },
    { id: "G4", name: "G4", symbol: "♫", frequency: 392.0, color: "#ff007f" },
    { id: "B4", name: "B4", symbol: "♬", frequency: 493.88, color: "#f9c74f" }
  ];

  const SEQUENCE_LENGTH = 4;
  const MAX_TRAINING_STAGES = 3;
  const MAX_LEVEL2_STAGES = 2;
  const MAX_LEVEL3_STAGES = 2;
  const MAX_LEVEL = 3;
  let challengeSeed = 104729;
  let targetSequence = [];

  function createSeededRng(seed) {
    let state = seed >>> 0;
    return () => {
      state = (state + 0x6d2b79f5) | 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function generateTargetSequence(length, seed) {
    const rng = createSeededRng(seed);
    const sequence = [];
    for (let i = 0; i < length; i += 1) {
      const index = Math.floor(rng() * NOTE_TYPES.length);
      sequence.push(NOTE_TYPES[index]);
    }
    return sequence;
  }

  targetSequence = generateTargetSequence(SEQUENCE_LENGTH, challengeSeed);

  const mazePaths = [
    {
      id: "upper",
      label: "UPPER",
      x: 200,
      y: 56,
      width: 560,
      height: 64,
      color: "#00f5d4",
      sequence: targetSequence
    },
    {
      id: "middle",
      label: "MIDDLE",
      x: 394,
      y: 200,
      width: 172,
      height: 200,
      color: "#9d4edd",
      sequence: generateTargetSequence(SEQUENCE_LENGTH, challengeSeed + 17)
    },
    {
      id: "lower",
      label: "LOWER",
      x: 200,
      y: 480,
      width: 560,
      height: 64,
      color: "#ff007f",
      sequence: generateTargetSequence(SEQUENCE_LENGTH, challengeSeed + 53)
    }
  ];

  const pathValidation = {
    unlockedExit: false,
    feedbackMessage: "",
    feedbackColor: "#00f5d4",
    feedbackTimer: 0
  };

  const visualEffects = {
    ripple: null,
    flashAlpha: 0,
    flashColor: "#00f5d4"
  };

  const MAX_PARTICLES = 80;
  const particles = [];

  function spawnParticles(x, y, color, count = 14) {
    for (let i = 0; i < count; i += 1) {
      if (particles.length >= MAX_PARTICLES) {
        particles.shift();
      }
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const speed = 60 + Math.random() * 140;
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        radius: 2 + Math.random() * 3,
        alpha: 1,
        life: 0.45 + Math.random() * 0.3,
        maxLife: 0.75,
        color
      });
    }
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      p.alpha = Math.max(0, p.life / p.maxLife);
      if (p.life <= 0) {
        particles.splice(i, 1);
      }
    }
  }

  function drawParticles() {
    if (!particles.length) return;
    ctx.save();
    for (const p of particles) {
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function triggerVisualEffect(x, y, color) {
    visualEffects.ripple = { x, y, radius: player.radius, alpha: 0.9, color };
    visualEffects.flashAlpha = 0.22;
    visualEffects.flashColor = color;
  }

  const hazards = [
    {
      x: 310,
      y: 170,
      width: 18,
      height: 260,
      cycleTime: 0,
      period: 4.0,
      warningStart: 2.0,
      activeStart: 3.0,
      state: "idle"
    },
    {
      x: 632,
      y: 170,
      width: 18,
      height: 260,
      cycleTime: 2.0,
      period: 4.0,
      warningStart: 2.0,
      activeStart: 3.0,
      state: "idle"
    }
  ];

  function setupTrainingStage(stage) {
    gameState.trainingStage = stage;
    gameState.usedReplay = false;

    const seqLength = stage + 1; // 2 -> 3 -> 4 notes
    const stageSeed = challengeSeed + stage * 31;
    targetSequence = generateTargetSequence(seqLength, stageSeed);

    const correctIndex = (stage - 1) % mazePaths.length;
    mazePaths.forEach((path, index) => {
      if (index === correctIndex) {
        path.sequence = targetSequence;
      } else {
        path.sequence = generateTargetSequence(seqLength, stageSeed + (index + 1) * 19);
      }
    });

    player.x = startPosition.x;
    player.y = startPosition.y;
    player.vx = 0;
    player.vy = 0;
    pathValidation.unlockedExit = false;
    pathValidation.feedbackMessage = `Stage ${stage}/${MAX_TRAINING_STAGES}: Listen (R to replay) & pick the matching path!`;
    pathValidation.feedbackColor = "#00f5d4";
    pathValidation.feedbackTimer = 4.0;
    updateHud();
  }

  function setupLevel2Stage(stage) {
    gameState.level = 2;
    gameState.trainingStage = stage;
    gameState.usedReplay = false;

    const seqLength = 5; // More complex 5-note melodies
    const stageSeed = challengeSeed + 500 + stage * 43;
    targetSequence = generateTargetSequence(seqLength, stageSeed);

    const correctIndex = stage % mazePaths.length;
    mazePaths.forEach((path, index) => {
      if (index === correctIndex) {
        path.sequence = targetSequence;
      } else {
        path.sequence = generateTargetSequence(seqLength, stageSeed + (index + 1) * 23);
      }
    });

    player.x = startPosition.x;
    player.y = startPosition.y;
    player.vx = 0;
    player.vy = 0;
    pathValidation.unlockedExit = false;
    pathValidation.feedbackMessage = `Level 2 (${stage}/${MAX_LEVEL2_STAGES}): Watch for rhythm hazards!`;
    pathValidation.feedbackColor = "#f9c74f";
    pathValidation.feedbackTimer = 4.0;
    updateHud();
  }

  function setupLevel3Stage(stage) {
    gameState.level = 3;
    gameState.trainingStage = stage;
    gameState.usedReplay = false;

    const seqLength = 6;
    const stageSeed = challengeSeed + 900 + stage * 59;
    targetSequence = generateTargetSequence(seqLength, stageSeed);

    const correctIndex = (stage + 1) % mazePaths.length;
    mazePaths.forEach((path, index) => {
      if (index === correctIndex) {
        path.sequence = targetSequence;
      } else {
        path.sequence = generateTargetSequence(seqLength, stageSeed + (index + 1) * 29);
      }
    });

    player.x = startPosition.x;
    player.y = startPosition.y;
    player.vx = 0;
    player.vy = 0;
    pathValidation.unlockedExit = false;
    pathValidation.feedbackMessage = `Level 3 (${stage}/${MAX_LEVEL3_STAGES}): Master 6-note melody & fast hazards!`;
    pathValidation.feedbackColor = "#ff007f";
    pathValidation.feedbackTimer = 4.0;
    updateHud();
  }

  function loadLevel(level) {
    if (level === 1) {
      setupTrainingStage(1);
    } else if (level === 2) {
      setupLevel2Stage(1);
    } else if (level === 3) {
      setupLevel3Stage(1);
    }
  }

  function triggerLevelComplete() {
    gameState.status = GAME_STATES.LEVEL_COMPLETE;
    unlockedLevel = Math.max(unlockedLevel, Math.min(MAX_LEVEL, gameState.level + 1));
    updateLevelCards();
    stopLoop();
    pressedKeys.clear();
    touchDirections.clear();
    playSfx("levelComplete");
    spawnParticles(exitZone.x, exitZone.y, "#00f5d4", 20);
    spawnParticles(exitZone.x, exitZone.y, "#f9c74f", 14);
    const levelBonus = 150;
    gameState.score += levelBonus;
    updateHud();

    if (overlayTitleEl) overlayTitleEl.textContent = `Level ${gameState.level} Complete!`;
    if (overlayMessageEl) {
      overlayMessageEl.textContent = `Completion Bonus: +${levelBonus} pts | Score: ${gameState.score} | Time: ${formatTime(gameState.elapsedTime)}`;
    }
    if (resumeBtn) {
      resumeBtn.textContent = "Next Level";
      resumeBtn.hidden = false;
    }
    if (gameOverlay) gameOverlay.hidden = false;
  }

  function triggerVictory() {
    gameState.status = GAME_STATES.VICTORY;
    stopLoop();
    pressedKeys.clear();
    touchDirections.clear();
    playSfx("levelComplete");
    const victoryBonus = 300;
    gameState.score += victoryBonus;
    updateHud();

    if (overlayTitleEl) overlayTitleEl.textContent = "Victory!";
    if (overlayMessageEl) {
      overlayMessageEl.textContent = `All ${MAX_LEVEL} levels cleared! Victory Bonus: +${victoryBonus} pts | Final Score: ${gameState.score} | Time: ${formatTime(gameState.elapsedTime)} | Lives: ${gameState.lives}`;
    }
    if (resumeBtn) resumeBtn.hidden = true;
    if (gameOverlay) gameOverlay.hidden = false;
  }
  function sequencesMatch(seqA, seqB) {
    if (seqA.length !== seqB.length) return false;
    return seqA.every((note, index) => note.id === seqB[index].id);
  }

  const startPosition = {
    x: 88,
    y: 300
  };

  const exitZone = {
    x: 872,
    y: 300,
    radius: 26
  };

  const player = {
    x: startPosition.x,
    y: startPosition.y,
    vx: 0,
    vy: 0,
    radius: 22,
    speed: 280,
    acceleration: 1800,
    friction: 10,
    color: "#00f5d4",
    accentColor: "#ff007f",
    glowColor: "rgba(0, 245, 212, 0.85)",
    idleTime: 0,
    bobOffset: 0,
    pulseScale: 1
  };

  const mazeBounds = {
    x: 32,
    y: 32,
    width: LOGICAL_WIDTH - 64,
    height: LOGICAL_HEIGHT - 64
  };

  const walls = [
    // Left entrance dividers creating upper & lower corridors
    { x: 150, y: 32, width: 24, height: 188 },
    { x: 150, y: 380, width: 24, height: 188 },

    // Central horizontal dividers forming upper, middle, and lower lanes
    { x: 260, y: 140, width: 180, height: 24 },
    { x: 260, y: 436, width: 180, height: 24 },

    // Central intersection pillars
    { x: 350, y: 240, width: 24, height: 120 },
    { x: 586, y: 240, width: 24, height: 120 },

    // Right-side corridor dividers
    { x: 520, y: 140, width: 180, height: 24 },
    { x: 520, y: 436, width: 180, height: 24 },

    // Exit funnel walls
    { x: 786, y: 32, width: 24, height: 188 },
    { x: 786, y: 380, width: 24, height: 188 }
  ];

  const pathHighlights = [
    // Upper cyan melody path
    { x: 174, y: 56, width: 612, height: 64, color: "rgba(0, 245, 212, 0.08)" },
    // Lower magenta bass path
    { x: 174, y: 480, width: 612, height: 64, color: "rgba(255, 0, 127, 0.08)" },
    // Central purple harmony intersection
    { x: 394, y: 200, width: 172, height: 200, color: "rgba(157, 78, 221, 0.1)" }
  ];

  function initAudio() {
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return null;
      audioCtx = new AudioContextClass();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume();
    }
    return audioCtx;
  }

  function playNote(frequency, startTime, duration = 0.35) {
    if (!audioCtx) return;

    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    osc.type = "triangle";
    osc.frequency.setValueAtTime(frequency, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(0.22, startTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(audioCtx.destination);

    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  function playMelodySequence(sequence) {
    if (audioState.muted) return;
    const ctxAudio = initAudio();
    if (!ctxAudio || !sequence.length) return;

    const noteDuration = 0.35;
    const noteGap = 0.12;
    const startTime = ctxAudio.currentTime + 0.05;

    sequence.forEach((note, index) => {
      const noteStart = startTime + index * (noteDuration + noteGap);
      playNote(note.frequency, noteStart, noteDuration);
    });
  }

  function playSfx(type) {
    if (audioState.muted) return;
    const ctxAudio = initAudio();
    if (!ctxAudio) return;

    const now = ctxAudio.currentTime;
    if (type === "success") {
      playNote(523.25, now, 0.12);
      playNote(659.25, now + 0.09, 0.18);
    } else if (type === "failure") {
      playNote(220.0, now, 0.14);
      playNote(164.81, now + 0.11, 0.2);
    } else if (type === "levelComplete") {
      playNote(523.25, now, 0.12);
      playNote(659.25, now + 0.1, 0.12);
      playNote(783.99, now + 0.2, 0.22);
    }
  }

  function toggleMute() {
    audioState.muted = !audioState.muted;
    if (muteBtn) {
      muteBtn.textContent = audioState.muted ? "Unmute" : "Mute";
    }
  }

  function replayMelody(isInitial = false) {
    if (!isInitial) {
      gameState.usedReplay = true;
    }
    playMelodySequence(targetSequence);
  }

  function resizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = LOGICAL_WIDTH * dpr;
    canvas.height = LOGICAL_HEIGHT * dpr;
    canvas.style.aspectRatio = `${LOGICAL_WIDTH} / ${LOGICAL_HEIGHT}`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function resolveCircleRectCollision(cx, cy, radius, rect) {
    const closestX = Math.max(rect.x, Math.min(cx, rect.x + rect.width));
    const closestY = Math.max(rect.y, Math.min(cy, rect.y + rect.height));
    const dx = cx - closestX;
    const dy = cy - closestY;
    const distSq = dx * dx + dy * dy;

    if (distSq >= radius * radius) {
      return { x: cx, y: cy, collided: false };
    }

    const dist = Math.sqrt(distSq);
    if (dist === 0) {
      return { x: cx, y: cy - radius, collided: true };
    }

    const overlap = radius - dist;
    return {
      x: cx + (dx / dist) * overlap,
      y: cy + (dy / dist) * overlap,
      collided: true
    };
  }

  function resolveWallCollisions(axis) {
    for (const wall of walls) {
      const res = resolveCircleRectCollision(player.x, player.y, player.radius, wall);
      if (res.collided) {
        if (axis === "x") {
          player.x = res.x;
          player.vx = 0;
        } else {
          player.y = res.y;
          player.vy = 0;
        }
      }
    }
  }

  function clampToMazeBounds() {
    const minX = mazeBounds.x + player.radius;
    const maxX = mazeBounds.x + mazeBounds.width - player.radius;
    const minY = mazeBounds.y + player.radius;
    const maxY = mazeBounds.y + mazeBounds.height - player.radius;

    if (player.x < minX) {
      player.x = minX;
      player.vx = 0;
    } else if (player.x > maxX) {
      player.x = maxX;
      player.vx = 0;
    }

    if (player.y < minY) {
      player.y = minY;
      player.vy = 0;
    } else if (player.y > maxY) {
      player.y = maxY;
      player.vy = 0;
    }
  }

  function handleObjectCollisions() {
    // Blocked corridors / melody path gates
    for (const path of mazePaths) {
      const insidePath =
        player.x + player.radius > path.x &&
        player.x - player.radius < path.x + path.width &&
        player.y + player.radius > path.y &&
        player.y - player.radius < path.y + path.height;

      if (insidePath) {
        if (sequencesMatch(path.sequence, targetSequence)) {
          if (!pathValidation.unlockedExit) {
            pathValidation.unlockedExit = true;
            const bonus = gameState.usedReplay ? 0 : 50;
            gameState.score += 100 + bonus;
            updateHud();
            playSfx("success");
            triggerVisualEffect(player.x, player.y, "#00f5d4");
            spawnParticles(player.x, player.y, "#00f5d4", 16);
            pathValidation.feedbackMessage = bonus > 0
              ? "Correct Melody! +100 (+50 No-Replay Bonus)"
              : "Correct Melody! +100 — Proceed to EXIT";
            pathValidation.feedbackColor = "#00f5d4";
            pathValidation.feedbackTimer = 2.5;
          }
        } else {
          player.x = path.x - player.radius - 2;
          player.vx = 0;
          if (gameState.penaltyCooldown <= 0) {
            gameState.score = Math.max(0, gameState.score - 50);
            gameState.lives = Math.max(0, gameState.lives - 1);
            gameState.penaltyCooldown = 1.0;
            updateHud();
            playSfx("failure");
            triggerVisualEffect(player.x, player.y, "#ff007f");
            spawnParticles(player.x, player.y, "#ff007f", 14);

            if (gameState.lives <= 0) {
              triggerGameOver();
              return;
            }
          }
          pathValidation.feedbackMessage = "Incorrect Path! -50 pts, -1 Life";
          pathValidation.feedbackColor = "#ff007f";
          pathValidation.feedbackTimer = 2.0;
        }
      }
    }

    // Exit portal collision
    const distToExit = Math.hypot(player.x - exitZone.x, player.y - exitZone.y);
    if (distToExit < player.radius + exitZone.radius) {
      if (!pathValidation.unlockedExit) {
        const angle = Math.atan2(player.y - exitZone.y, player.x - exitZone.x);
        const minDist = player.radius + exitZone.radius + 2;
        player.x = exitZone.x + Math.cos(angle) * minDist;
        player.y = exitZone.y + Math.sin(angle) * minDist;
        player.vx = 0;
        player.vy = 0;
        pathValidation.feedbackMessage = "Exit Locked! Complete the melody path first";
        pathValidation.feedbackColor = "#ff007f";
        pathValidation.feedbackTimer = 2.0;
      } else {
        if (gameState.level === 1) {
          if (gameState.trainingStage < MAX_TRAINING_STAGES) {
            setupTrainingStage(gameState.trainingStage + 1);
            replayMelody(true);
          } else {
            triggerLevelComplete();
          }
        } else if (gameState.level === 2) {
          if (gameState.trainingStage < MAX_LEVEL2_STAGES) {
            setupLevel2Stage(gameState.trainingStage + 1);
            replayMelody(true);
          } else {
            triggerLevelComplete();
          }
        } else {
          if (gameState.trainingStage < MAX_LEVEL3_STAGES) {
            setupLevel3Stage(gameState.trainingStage + 1);
            replayMelody(true);
          } else {
            triggerVictory();
          }
        }
      }
    }
  }

  function updateHazards(dt) {
    if (gameState.level < 2) return;

    const speedMultiplier = gameState.level >= 3 ? 1.35 : 1.0;
    for (const hazard of hazards) {
      const prevState = hazard.state;
      hazard.cycleTime = (hazard.cycleTime + dt * speedMultiplier) % hazard.period;
      if (hazard.cycleTime >= hazard.activeStart) {
        hazard.state = "active";
      } else if (hazard.cycleTime >= hazard.warningStart) {
        hazard.state = "warning";
      } else {
        hazard.state = "idle";
      }

      if (prevState !== "active" && hazard.state === "active") {
        spawnParticles(
          hazard.x + hazard.width / 2,
          hazard.y + hazard.height / 2,
          "#ff007f",
          10
        );
      }

      if (hazard.state === "active") {
        const res = resolveCircleRectCollision(player.x, player.y, player.radius, hazard);
        if (res.collided && gameState.penaltyCooldown <= 0) {
          gameState.score = Math.max(0, gameState.score - 50);
          gameState.lives = Math.max(0, gameState.lives - 1);
          gameState.penaltyCooldown = 1.0;
          player.x = res.x;
          player.y = res.y;
          player.vx = 0;
          player.vy = 0;
          updateHud();

          if (gameState.lives <= 0) {
            triggerGameOver();
            return;
          }

          pathValidation.feedbackMessage = "Hit Rhythm Hazard! -50 pts, -1 Life";
          pathValidation.feedbackColor = "#ff007f";
          pathValidation.feedbackTimer = 2.0;
        }
      }
    }
  }

  function update(dt) {
    if (gameState.status !== GAME_STATES.PLAYING) return;

    gameState.elapsedTime += dt;

    const totalSpan = exitZone.x - startPosition.x;
    const rawProgress = totalSpan > 0
      ? Math.round(((player.x - startPosition.x) / totalSpan) * 100)
      : 0;
    gameState.progress = Math.max(0, Math.min(100, rawProgress));
    updateHud();

    player.idleTime += dt;
    player.bobOffset = Math.sin(player.idleTime * 3.5) * 6;
    player.pulseScale = 1 + Math.sin(player.idleTime * 5) * 0.08;

    let dx = 0;
    let dy = 0;

    if (pressedKeys.has("ArrowLeft") || pressedKeys.has("a") || touchDirections.has("left")) dx -= 1;
    if (pressedKeys.has("ArrowRight") || pressedKeys.has("d") || touchDirections.has("right")) dx += 1;
    if (pressedKeys.has("ArrowUp") || pressedKeys.has("w") || touchDirections.has("up")) dy -= 1;
    if (pressedKeys.has("ArrowDown") || pressedKeys.has("s") || touchDirections.has("down")) dy += 1;

    if (dx !== 0 || dy !== 0) {
      const length = Math.hypot(dx, dy);
      dx /= length;
      dy /= length;

      player.vx += dx * player.acceleration * dt;
      player.vy += dy * player.acceleration * dt;

      const currentSpeed = Math.hypot(player.vx, player.vy);
      if (currentSpeed > player.speed) {
        player.vx = (player.vx / currentSpeed) * player.speed;
        player.vy = (player.vy / currentSpeed) * player.speed;
      }
    } else {
      const damping = Math.max(0, 1 - player.friction * dt);
      player.vx *= damping;
      player.vy *= damping;
      if (Math.hypot(player.vx, player.vy) < 1) {
        player.vx = 0;
        player.vy = 0;
      }
    }

    // Axis-separated movement & collision-aware navigation
    player.x += player.vx * dt;
    resolveWallCollisions("x");

    player.y += player.vy * dt;
    resolveWallCollisions("y");

    clampToMazeBounds();

    if (pathValidation.feedbackTimer > 0) {
      pathValidation.feedbackTimer = Math.max(0, pathValidation.feedbackTimer - dt);
    }
    if (gameState.penaltyCooldown > 0) {
      gameState.penaltyCooldown = Math.max(0, gameState.penaltyCooldown - dt);
    }

    if (visualEffects.flashAlpha > 0) {
      visualEffects.flashAlpha = Math.max(0, visualEffects.flashAlpha - dt * 0.8);
    }
    if (visualEffects.ripple) {
      visualEffects.ripple.radius += 180 * dt;
      visualEffects.ripple.alpha -= 1.6 * dt;
      if (visualEffects.ripple.alpha <= 0) {
        visualEffects.ripple = null;
      }
    }

    handleObjectCollisions();
    updateHazards(dt);
    updateParticles(dt);
  }

  function drawMaze() {
    ctx.save();

    // Visually distinct path options
    for (const path of pathHighlights) {
      ctx.fillStyle = path.color;
      ctx.fillRect(path.x, path.y, path.width, path.height);
    }

    // Visually distinct path options with glowing note symbols
    const pulse = 0.5 + 0.5 * Math.sin(player.idleTime * 4);
    for (const path of mazePaths) {
      ctx.save();
      ctx.fillStyle = path.color;
      ctx.shadowColor = path.color;
      ctx.shadowBlur = 8 + pulse * 10;
      ctx.font = "700 16px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const floatY = Math.sin(player.idleTime * 3 + path.y) * 2.5;
      const symbols = path.sequence.map((n) => n.symbol).join("  ");
      ctx.fillText(symbols, path.x + path.width / 2, path.y + path.height / 2 + floatY);
      ctx.restore();
    }

    // Subtle musical staff lines across the maze
    ctx.strokeStyle = "rgba(154, 165, 206, 0.08)";
    ctx.lineWidth = 1;
    for (let y = 80; y < mazeBounds.y + mazeBounds.height; y += 55) {
      ctx.beginPath();
      ctx.moveTo(mazeBounds.x, y);
      ctx.lineTo(mazeBounds.x + mazeBounds.width, y);
      ctx.stroke();
    }

    // Start position marker
    ctx.beginPath();
    ctx.arc(startPosition.x, startPosition.y, 26, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(0, 245, 212, 0.12)";
    ctx.fill();
    ctx.strokeStyle = "rgba(0, 245, 212, 0.65)";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = "#00f5d4";
    ctx.font = "700 11px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("START", startPosition.x, startPosition.y + 42);

    // Exit portal marker
    ctx.beginPath();
    ctx.arc(exitZone.x, exitZone.y, exitZone.radius, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255, 0, 127, 0.2)";
    ctx.fill();
    ctx.shadowColor = "rgba(255, 0, 127, 0.8)";
    ctx.shadowBlur = 16;
    ctx.strokeStyle = "#ff007f";
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.fillStyle = "#ff007f";
    ctx.fillText("EXIT", exitZone.x, exitZone.y + 42);

    // Maze outer boundary
    ctx.strokeStyle = "rgba(0, 245, 212, 0.55)";
    ctx.lineWidth = 3;
    ctx.shadowColor = "rgba(0, 245, 212, 0.45)";
    ctx.shadowBlur = 12;
    ctx.strokeRect(mazeBounds.x, mazeBounds.y, mazeBounds.width, mazeBounds.height);

    // Maze walls
    ctx.fillStyle = "rgba(157, 78, 221, 0.35)";
    ctx.strokeStyle = "#9d4edd";
    ctx.lineWidth = 2;
    ctx.shadowColor = "rgba(157, 78, 221, 0.6)";
    ctx.shadowBlur = 10;

    for (const wall of walls) {
      ctx.fillRect(wall.x, wall.y, wall.width, wall.height);
      ctx.strokeRect(wall.x, wall.y, wall.width, wall.height);
    }

    ctx.restore();
  }

  function drawHazards() {
    if (gameState.level < 2) return;

    ctx.save();
    for (const hazard of hazards) {
      if (hazard.state === "warning") {
        ctx.strokeStyle = "#f9c74f";
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 6]);
        ctx.fillStyle = "rgba(249, 199, 79, 0.2)";
        ctx.fillRect(hazard.x, hazard.y, hazard.width, hazard.height);
        ctx.strokeRect(hazard.x, hazard.y, hazard.width, hazard.height);

        ctx.setLineDash([]);
        ctx.fillStyle = "#f9c74f";
        ctx.font = "700 12px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("!", hazard.x + hazard.width / 2, hazard.y - 10);
      } else if (hazard.state === "active") {
        ctx.fillStyle = "rgba(255, 0, 127, 0.85)";
        ctx.shadowColor = "#ff007f";
        ctx.shadowBlur = 18;
        ctx.fillRect(hazard.x, hazard.y, hazard.width, hazard.height);
      }
    }
    ctx.restore();
  }

  function drawTargetSequence() {
    if (!targetSequence.length) return;

    ctx.save();
    const boxWidth = 280;
    const boxHeight = 40;
    const boxX = (LOGICAL_WIDTH - boxWidth) / 2;
    const boxY = 6;

    ctx.fillStyle = "rgba(7, 9, 25, 0.85)";
    ctx.strokeStyle = "rgba(0, 245, 212, 0.5)";
    ctx.lineWidth = 1.5;
    ctx.fillRect(boxX, boxY, boxWidth, boxHeight);
    ctx.strokeRect(boxX, boxY, boxWidth, boxHeight);

    ctx.font = "700 11px system-ui, sans-serif";
    ctx.fillStyle = "#9aa5ce";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("TARGET:", boxX + 12, boxY + boxHeight / 2);

    const startX = boxX + 86;
    const stepX = 46;
    targetSequence.forEach((note, index) => {
      const x = startX + index * stepX;
      const y = boxY + boxHeight / 2;
      ctx.font = "700 22px system-ui, sans-serif";
      ctx.fillStyle = note.color;
      ctx.shadowColor = note.color;
      ctx.shadowBlur = 8;
      ctx.textAlign = "center";
      ctx.fillText(note.symbol, x, y);
    });

    ctx.restore();
  }

  function drawPlayer() {
    const px = player.x;
    const py = player.y + player.bobOffset;
    const r = player.radius * player.pulseScale;

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(player.vx * 0.0006);
    ctx.translate(-px, -py);

    // Outer pulsing aura
    ctx.beginPath();
    ctx.arc(px, py, r * 1.45, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(0, 245, 212, 0.14)";
    ctx.fill();

    // Glowing note head
    ctx.shadowColor = player.glowColor;
    ctx.shadowBlur = 20;
    ctx.beginPath();
    ctx.ellipse(px - 3, py + 4, r * 0.72, r * 0.56, -0.35, 0, Math.PI * 2);
    ctx.fillStyle = player.color;
    ctx.fill();

    // Note stem
    ctx.lineCap = "round";
    ctx.lineWidth = 5;
    ctx.strokeStyle = player.color;
    ctx.beginPath();
    ctx.moveTo(px + r * 0.45, py + 2);
    ctx.lineTo(px + r * 0.45, py - r * 1.35);
    ctx.stroke();

    // Note flag
    ctx.strokeStyle = player.accentColor;
    ctx.shadowColor = player.accentColor;
    ctx.beginPath();
    ctx.moveTo(px + r * 0.45, py - r * 1.35);
    ctx.quadraticCurveTo(
      px + r * 1.25,
      py - r * 0.95,
      px + r * 0.85,
      py - r * 0.35
    );
    ctx.stroke();

    ctx.restore();
  }

  function render() {
    if (!bgGradient) {
      bgGradient = ctx.createRadialGradient(
        LOGICAL_WIDTH / 2,
        LOGICAL_HEIGHT / 2,
        40,
        LOGICAL_WIDTH / 2,
        LOGICAL_HEIGHT / 2,
        LOGICAL_WIDTH * 0.7
      );
      bgGradient.addColorStop(0, "#11163b");
      bgGradient.addColorStop(1, "#060814");
    }

    ctx.fillStyle = bgGradient;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    drawMaze();
    drawHazards();
    drawPlayer();
    drawParticles();
    drawTargetSequence();

    // Expanding selection ripple & subtle screen flash
    if (visualEffects.ripple) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(
        visualEffects.ripple.x,
        visualEffects.ripple.y,
        visualEffects.ripple.radius,
        0,
        Math.PI * 2
      );
      ctx.strokeStyle = visualEffects.ripple.color;
      ctx.globalAlpha = Math.max(0, visualEffects.ripple.alpha);
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();
    }

    if (visualEffects.flashAlpha > 0) {
      ctx.save();
      ctx.fillStyle = visualEffects.flashColor;
      ctx.globalAlpha = visualEffects.flashAlpha;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
      ctx.restore();
    }

    // Lives & High Score indicator
    ctx.save();
    ctx.font = "700 14px system-ui, sans-serif";
    ctx.fillStyle = "#ff007f";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    const hearts = "♥ ".repeat(gameState.lives).trim() || "0";
    ctx.fillText(`LIVES: ${hearts}  |  BEST: ${highScore}`, LOGICAL_WIDTH - 40, 26);
    ctx.restore();

    if (pathValidation.feedbackTimer > 0 && pathValidation.feedbackMessage) {
      ctx.save();
      ctx.fillStyle = "rgba(7, 9, 25, 0.9)";
      ctx.strokeStyle = pathValidation.feedbackColor;
      ctx.lineWidth = 2;
      const msgWidth = 420;
      const msgHeight = 38;
      const msgX = (LOGICAL_WIDTH - msgWidth) / 2;
      const msgY = LOGICAL_HEIGHT - 46;
      ctx.fillRect(msgX, msgY, msgWidth, msgHeight);
      ctx.strokeRect(msgX, msgY, msgWidth, msgHeight);

      ctx.fillStyle = pathValidation.feedbackColor;
      ctx.font = "700 14px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(pathValidation.feedbackMessage, LOGICAL_WIDTH / 2, msgY + msgHeight / 2);
      ctx.restore();
    }
  }

  function gameLoop(timestamp) {
    if (lastTimestamp === 0) {
      lastTimestamp = timestamp;
    }

    const dt = Math.min((timestamp - lastTimestamp) / 1000, 0.1);
    lastTimestamp = timestamp;

    update(dt);
    render();

    animationFrameId = window.requestAnimationFrame(gameLoop);
  }

  function startLoop() {
    if (animationFrameId !== null) return;
    lastTimestamp = 0;
    animationFrameId = window.requestAnimationFrame(gameLoop);
  }

  function stopLoop() {
    if (animationFrameId === null) return;
    window.cancelAnimationFrame(animationFrameId);
    animationFrameId = null;
    lastTimestamp = 0;
  }

  function triggerGameOver() {
    gameState.status = GAME_STATES.GAME_OVER;
    stopLoop();
    pressedKeys.clear();
    touchDirections.clear();
    if (overlayTitleEl) overlayTitleEl.textContent = "Game Over";
    if (overlayMessageEl) {
      overlayMessageEl.textContent = `Out of lives! Final Score: ${gameState.score}`;
    }
    if (resumeBtn) resumeBtn.hidden = true;
    if (gameOverlay) gameOverlay.hidden = false;
  }

  let unlockedLevel = 1;

  function updateLevelCards() {
    const cards = document.querySelectorAll(".level-card");
    cards.forEach((card) => {
      const lvl = Number(card.dataset.level);
      const isUnlocked = lvl <= unlockedLevel;
      card.classList.toggle("is-locked", !isUnlocked);
      const badge = card.querySelector(".level-badge");
      const btn = card.querySelector(".level-play-btn");
      if (badge) {
        badge.textContent = isUnlocked ? "Unlocked" : "Locked";
        badge.classList.toggle("unlocked", isUnlocked);
        badge.classList.toggle("locked", !isUnlocked);
      }
      if (btn) {
        btn.disabled = !isUnlocked;
        btn.textContent = isUnlocked ? `Play Level ${lvl}` : "Locked";
      }
    });
  }

  function showLevelSelect() {
    gameState.status = GAME_STATES.MENU;
    stopLoop();
    updateLevelCards();
    if (mainMenu) mainMenu.hidden = true;
    if (gameScreen) gameScreen.hidden = true;
    if (gameOverlay) gameOverlay.hidden = true;
    if (levelSelect) levelSelect.hidden = false;
  }

  function startLevel(level = 1) {
    gameState.status = GAME_STATES.PLAYING;
    pressedKeys.clear();
    touchDirections.clear();
    gameState.score = 0;
    gameState.lives = 3;
    gameState.level = level;
    gameState.elapsedTime = 0;
    gameState.progress = 0;
    gameState.penaltyCooldown = 0;
    loadLevel(level);

    if (overlayTitleEl) overlayTitleEl.textContent = "Paused";
    if (overlayMessageEl) overlayMessageEl.textContent = "Game is paused.";
    if (resumeBtn) {
      resumeBtn.textContent = "Resume";
      resumeBtn.hidden = false;
    }
    if (mainMenu) mainMenu.hidden = true;
    if (levelSelect) levelSelect.hidden = true;
    if (gameOverlay) gameOverlay.hidden = true;
    if (gameScreen) gameScreen.hidden = false;
    resizeCanvas();
    startLoop();
    replayMelody(true);
  }

  function showGameScreen() {
    startLevel(1);
  }

  function pauseGame() {
    if (gameState.status !== GAME_STATES.PLAYING) return;
    gameState.status = GAME_STATES.PAUSED;
    stopLoop();
    pressedKeys.clear();
    touchDirections.clear();
    if (overlayTitleEl) overlayTitleEl.textContent = "Paused";
    if (overlayMessageEl) overlayMessageEl.textContent = "Game is paused.";
    if (resumeBtn) {
      resumeBtn.textContent = "Resume";
      resumeBtn.hidden = false;
    }
    if (gameOverlay) gameOverlay.hidden = false;
  }

  function resumeGame() {
    if (gameState.status === GAME_STATES.LEVEL_COMPLETE) {
      gameState.status = GAME_STATES.PLAYING;
      if (gameOverlay) gameOverlay.hidden = true;
      if (resumeBtn) resumeBtn.textContent = "Resume";
      loadLevel(gameState.level + 1);
      startLoop();
      replayMelody(true);
      return;
    }
    if (gameState.status !== GAME_STATES.PAUSED) return;
    gameState.status = GAME_STATES.PLAYING;
    if (gameOverlay) gameOverlay.hidden = true;
    startLoop();
  }

  function showMainMenu() {
    gameState.status = GAME_STATES.MENU;
    stopLoop();
    pressedKeys.clear();
    touchDirections.clear();
    if (gameOverlay) gameOverlay.hidden = true;
    if (levelSelect) levelSelect.hidden = true;
    if (gameScreen) gameScreen.hidden = true;
    if (mainMenu) mainMenu.hidden = false;
  }

  if (startBtn) startBtn.addEventListener("click", showGameScreen);
  if (levelSelectBtn) levelSelectBtn.addEventListener("click", showLevelSelect);
  if (backToMenuBtn) backToMenuBtn.addEventListener("click", showMainMenu);
  document.querySelectorAll(".level-play-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const lvl = Number(btn.dataset.level) || 1;
      if (lvl <= unlockedLevel) {
        startLevel(lvl);
      }
    });
  });
  if (muteBtn) muteBtn.addEventListener("click", toggleMute);
  if (pauseBtn) pauseBtn.addEventListener("click", pauseGame);
  if (resumeBtn) resumeBtn.addEventListener("click", resumeGame);
  if (restartBtn) restartBtn.addEventListener("click", showGameScreen);
  if (menuBtn) menuBtn.addEventListener("click", showMainMenu);

  resizeCanvas();
  render();

  // Mobile directional controls (isolated from keyboard pressedKeys)
  const mobileButtons = [
    { id: "btn-up", dir: "up" },
    { id: "btn-down", dir: "down" },
    { id: "btn-left", dir: "left" },
    { id: "btn-right", dir: "right" }
  ];

  for (const { id, dir } of mobileButtons) {
    const btn = document.getElementById(id);
    if (!btn) continue;

    btn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      touchDirections.add(dir);
    });
    const release = () => touchDirections.delete(dir);
    btn.addEventListener("pointerup", release);
    btn.addEventListener("pointerleave", release);
    btn.addEventListener("pointercancel", release);
  }

  // Touch-based path selection on canvas
  canvas.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "touch" || gameState.status !== GAME_STATES.PLAYING) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = LOGICAL_WIDTH / rect.width;
    const scaleY = LOGICAL_HEIGHT / rect.height;
    const tapX = (e.clientX - rect.left) * scaleX;
    const tapY = (e.clientY - rect.top) * scaleY;

    for (const path of mazePaths) {
      if (
        tapX >= path.x &&
        tapX <= path.x + path.width &&
        tapY >= path.y &&
        tapY <= path.y + path.height
      ) {
        player.x = path.x + player.radius + 8;
        player.y = path.y + path.height / 2;
        player.vx = 0;
        player.vy = 0;
        break;
      }
    }
  });

  window.addEventListener("keydown", (e) => {
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (key === "r" && gameScreen && !gameScreen.hidden) {
      replayMelody();
      return;
    }
    if (MOVEMENT_KEYS.has(key)) {
      if (key.startsWith("Arrow")) {
        e.preventDefault();
      }
      pressedKeys.add(key);
    }
  });

  window.addEventListener("keyup", (e) => {
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    pressedKeys.delete(key);
  });

  window.addEventListener("blur", () => {
    pressedKeys.clear();
    touchDirections.clear();
  });

  window.addEventListener("resize", () => {
    resizeCanvas();
    render();
  });
});
