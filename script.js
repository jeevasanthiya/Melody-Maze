const LOGICAL_WIDTH = 960;
const LOGICAL_HEIGHT = 600;

document.addEventListener("DOMContentLoaded", () => {
  const canvas = document.getElementById("game-canvas");
  if (!canvas) return;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const mainMenu = document.getElementById("main-menu");
  const gameScreen = document.getElementById("game-screen");
  const gameOverlay = document.getElementById("game-overlay");
  const startBtn = document.getElementById("start-btn");
  const pauseBtn = document.getElementById("pause-btn");
  const resumeBtn = document.getElementById("resume-btn");
  const restartBtn = document.getElementById("restart-btn");
  const menuBtn = document.getElementById("menu-btn");

  let animationFrameId = null;
  let lastTimestamp = 0;
  const pressedKeys = new Set();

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

  const player = {
    x: LOGICAL_WIDTH / 2,
    y: LOGICAL_HEIGHT / 2,
    radius: 22,
    speed: 260,
    color: "#00f5d4",
    accentColor: "#ff007f",
    glowColor: "rgba(0, 245, 212, 0.85)",
    idleTime: 0,
    bobOffset: 0,
    pulseScale: 1
  };

  function resizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = LOGICAL_WIDTH * dpr;
    canvas.height = LOGICAL_HEIGHT * dpr;
    canvas.style.aspectRatio = `${LOGICAL_WIDTH} / ${LOGICAL_HEIGHT}`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function update(dt) {
    player.idleTime += dt;
    player.bobOffset = Math.sin(player.idleTime * 3.5) * 6;
    player.pulseScale = 1 + Math.sin(player.idleTime * 5) * 0.08;

    let dx = 0;
    let dy = 0;

    if (pressedKeys.has("ArrowLeft") || pressedKeys.has("a")) dx -= 1;
    if (pressedKeys.has("ArrowRight") || pressedKeys.has("d")) dx += 1;
    if (pressedKeys.has("ArrowUp") || pressedKeys.has("w")) dy -= 1;
    if (pressedKeys.has("ArrowDown") || pressedKeys.has("s")) dy += 1;

    if (dx !== 0 || dy !== 0) {
      const length = Math.hypot(dx, dy);
      dx /= length;
      dy /= length;

      player.x += dx * player.speed * dt;
      player.y += dy * player.speed * dt;

      const margin = player.radius * 1.45;
      player.x = Math.max(margin, Math.min(LOGICAL_WIDTH - margin, player.x));
      player.y = Math.max(margin, Math.min(LOGICAL_HEIGHT - margin, player.y));
    }
  }

  function drawPlayer() {
    const px = player.x;
    const py = player.y + player.bobOffset;
    const r = player.radius * player.pulseScale;

    ctx.save();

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
    const gradient = ctx.createRadialGradient(
      LOGICAL_WIDTH / 2,
      LOGICAL_HEIGHT / 2,
      40,
      LOGICAL_WIDTH / 2,
      LOGICAL_HEIGHT / 2,
      LOGICAL_WIDTH * 0.7
    );
    gradient.addColorStop(0, "#11163b");
    gradient.addColorStop(1, "#060814");

    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    drawPlayer();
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

  function showGameScreen() {
    if (mainMenu) mainMenu.hidden = true;
    if (gameOverlay) gameOverlay.hidden = true;
    if (gameScreen) gameScreen.hidden = false;
    resizeCanvas();
    startLoop();
  }

  function pauseGame() {
    stopLoop();
    if (gameOverlay) gameOverlay.hidden = false;
  }

  function resumeGame() {
    if (gameOverlay) gameOverlay.hidden = true;
    startLoop();
  }

  function showMainMenu() {
    stopLoop();
    if (gameOverlay) gameOverlay.hidden = true;
    if (gameScreen) gameScreen.hidden = true;
    if (mainMenu) mainMenu.hidden = false;
  }

  if (startBtn) startBtn.addEventListener("click", showGameScreen);
  if (pauseBtn) pauseBtn.addEventListener("click", pauseGame);
  if (resumeBtn) resumeBtn.addEventListener("click", resumeGame);
  if (restartBtn) restartBtn.addEventListener("click", showGameScreen);
  if (menuBtn) menuBtn.addEventListener("click", showMainMenu);

  resizeCanvas();
  render();

  window.addEventListener("keydown", (e) => {
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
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
  });

  window.addEventListener("resize", () => {
    resizeCanvas();
    render();
  });
});
