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

  function resizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = LOGICAL_WIDTH * dpr;
    canvas.height = LOGICAL_HEIGHT * dpr;
    canvas.style.aspectRatio = `${LOGICAL_WIDTH} / ${LOGICAL_HEIGHT}`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function update(dt) {
    // Game state updates will go here; dt is in seconds.
    void dt;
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

  window.addEventListener("resize", () => {
    resizeCanvas();
    render();
  });
});
