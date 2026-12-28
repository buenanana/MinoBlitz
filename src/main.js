// STACK BLITZ INTERFACE
// This file connects the game engine to the page.
// Most visual changes belong in style.css or index.html, not here.

import "./style.css";
import { GameEngine, BOARD_WIDTH, BOARD_HEIGHT } from "./game.js";

// Find an HTML element by its ID. Keeping these in one place makes the UI
// easier to connect and helps avoid repeating document.getElementById everywhere.
const element = id => document.getElementById(id);

const ui = {
  home: element("home-screen"),
  game: element("game-screen"),
  pause: element("pause-overlay"),
  results: element("results-overlay"),
  help: element("help-overlay"),
  play: element("play-button"),
  howTo: element("how-to-button"),
  closeHelp: element("close-help-button"),
  pauseButton: element("pause-button"),
  resume: element("resume-button"),
  quit: element("quit-button"),
  replay: element("replay-button"),
  homeButton: element("home-button"),
  timer: element("timer"),
  score: element("score"),
  best: element("best-score"),
  homeBest: element("home-best-score"),
  lines: element("lines"),
  finalScore: element("final-score"),
  resultBest: element("result-best-score"),
  resultHeading: element("result-heading"),
  board: element("game-canvas"),
  next: element("next-canvas"),
  hold: element("hold-canvas")
};

const context = ui.board.getContext("2d");
const nextContext = ui.next.getContext("2d");
const holdContext = ui.hold.getContext("2d");
const game = new GameEngine();

// EDIT: Change the storage key only if you intentionally want to reset saved scores.
const BEST_SCORE_KEY = "stack-blitz-best-score";
let bestScore = Number(localStorage.getItem(BEST_SCORE_KEY)) || 0;

let previousFrame = 0;
let animationId = null;
let resultShown = false;

// Show one screen and hide the others.
function showScreen(screenName) {
  ui.home.hidden = screenName !== "home";
  ui.game.hidden = screenName !== "game";
}

function updateBestScore() {
  if (game.score > bestScore) {
    bestScore = game.score;
    localStorage.setItem(BEST_SCORE_KEY, String(bestScore));
  }

  ui.best.textContent = bestScore.toLocaleString();
  ui.homeBest.textContent = bestScore.toLocaleString();
  ui.resultBest.textContent = bestScore.toLocaleString();
}

function updateHUD() {
  ui.score.textContent = game.score.toLocaleString();
  ui.lines.textContent = game.lines;
  ui.timer.textContent = formatTime(game.timeLeft);
  updateBestScore();
}

function formatTime(seconds) {
  const wholeSeconds = Math.ceil(seconds);
  const minutes = Math.floor(wholeSeconds / 60);
  const remainder = wholeSeconds % 60;
  return minutes + ":" + String(remainder).padStart(2, "0");
}

// Draw one block cell. The CSS controls the canvas size; this function
// controls the little gaps and highlights inside each block.
function drawCell(ctx, x, y, size, color, gap = 2) {
  ctx.fillStyle = color;
  ctx.fillRect(x + gap, y + gap, size - gap * 2, size - gap * 2);

  ctx.fillStyle = "rgba(255, 255, 255, 0.22)";
  ctx.fillRect(x + gap, y + gap, size - gap * 2, Math.max(2, size * 0.1));
}

function drawBoard() {
  const width = ui.board.width;
  const height = ui.board.height;
  const cellWidth = width / BOARD_WIDTH;
  const cellHeight = height / BOARD_HEIGHT;

  context.clearRect(0, 0, width, height);

  // EDIT: This is the board's background color.
  context.fillStyle = "#101a34";
  context.fillRect(0, 0, width, height);

  // Draw the faint grid behind the blocks.
  context.strokeStyle = "rgba(120, 160, 220, 0.13)";
  context.lineWidth = 1;
  for (let col = 0; col <= BOARD_WIDTH; col++) {
    context.beginPath();
    context.moveTo(col * cellWidth, 0);
    context.lineTo(col * cellWidth, height);
    context.stroke();
  }
  for (let row = 0; row <= BOARD_HEIGHT; row++) {
    context.beginPath();
    context.moveTo(0, row * cellHeight);
    context.lineTo(width, row * cellHeight);
    context.stroke();
  }

  // Draw blocks that have already landed.
  game.board.forEach((row, y) => {
    row.forEach((color, x) => {
      if (color) drawCell(context, x * cellWidth, y * cellHeight, cellWidth, color);
    });
  });

  // Draw a translucent landing guide (ghost piece).
  const piece = game.currentPiece;
  let ghostY = piece.y;
  while (!game.collides(piece, 0, ghostY - piece.y + 1)) ghostY++;

  piece.shape.forEach((row, y) => {
    row.forEach((filled, x) => {
      if (!filled) return;
      context.fillStyle = "rgba(255, 255, 255, 0.16)";
      context.fillRect(
        (piece.x + x) * cellWidth + 2,
        (ghostY + y) * cellHeight + 2,
        cellWidth - 4,
        cellHeight - 4
      );
    });
  });

  // Draw the active falling block.
  piece.shape.forEach((row, y) => {
    row.forEach((filled, x) => {
      if (filled) drawCell(context, (piece.x + x) * cellWidth, (piece.y + y) * cellHeight, cellWidth, piece.color);
    });
  });
}

function drawMiniPiece(ctx, canvas, piece) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!piece) return;

  const cellSize = 17;
  const shapeWidth = piece.shape[0].length * cellSize;
  const shapeHeight = piece.shape.length * cellSize;
  const startX = (canvas.width - shapeWidth) / 2;
  const startY = (canvas.height - shapeHeight) / 2;

  piece.shape.forEach((row, y) => {
    row.forEach((filled, x) => {
      if (filled) drawCell(ctx, startX + x * cellSize, startY + y * cellSize, cellSize, piece.color, 1);
    });
  });
}

function render() {
  drawBoard();
  drawMiniPiece(nextContext, ui.next, game.nextPiece);
  updateHUD();
}

function finishRound() {
  if (resultShown) return;
  resultShown = true;
  cancelAnimationFrame(animationId);
  updateBestScore();

  ui.finalScore.textContent = game.score.toLocaleString();
  ui.resultHeading.textContent = game.timeLeft <= 0 ? "TIME'S UP!" : "ROUND OVER";
  ui.results.hidden = false;
}

function gameLoop(timestamp) {
  if (!previousFrame) previousFrame = timestamp;
  const deltaSeconds = Math.min((timestamp - previousFrame) / 1000, 0.05);
  previousFrame = timestamp;

  game.update(deltaSeconds);
  render();

  if (game.gameOver) {
    finishRound();
    return;
  }

  animationId = requestAnimationFrame(gameLoop);
}

function startRound() {
  cancelAnimationFrame(animationId);
  game.reset();
  previousFrame = 0;
  resultShown = false;
  ui.pause.hidden = true;
  ui.results.hidden = true;
  showScreen("game");
  render();
  animationId = requestAnimationFrame(gameLoop);
}

function pauseRound() {
  game.togglePause();
  ui.pause.hidden = !game.paused;

  if (!game.paused) {
    previousFrame = 0;
    animationId = requestAnimationFrame(gameLoop);
  } else {
    cancelAnimationFrame(animationId);
  }
}

function returnHome() {
  cancelAnimationFrame(animationId);
  ui.pause.hidden = true;
  ui.results.hidden = true;
  showScreen("home");
}

// Handle a control action from either the keyboard or touch buttons.
function handleControl(action) {
  if (game.paused || game.gameOver) return;

  if (action === "left") game.move(-1);
  if (action === "right") game.move(1);
  if (action === "rotate") game.rotate();
  if (action === "down") game.softDrop();
  if (action === "drop") game.hardDrop();

  render();
}

// Main menu buttons.
ui.play.addEventListener("click", startRound);
ui.replay.addEventListener("click", startRound);
ui.pauseButton.addEventListener("click", pauseRound);
ui.resume.addEventListener("click", pauseRound);
ui.quit.addEventListener("click", returnHome);
ui.homeButton.addEventListener("click", returnHome);

ui.howTo.addEventListener("click", () => { ui.help.hidden = false; });
ui.closeHelp.addEventListener("click", () => { ui.help.hidden = true; });

// On-screen controls.
document.querySelectorAll("[data-control]").forEach(button => {
  button.addEventListener("pointerdown", event => {
    event.preventDefault();
    handleControl(button.dataset.control);
  });
});

// Keyboard controls for Chromebook and desktop browsers.
window.addEventListener("keydown", event => {
  const key = event.key.toLowerCase();
  const controls = {
    arrowleft: "left", a: "left",
    arrowright: "right", d: "right",
    arrowup: "rotate", w: "rotate",
    arrowdown: "down", s: "down",
    " ": "drop"
  };

  if (key === "p" || key === "escape") {
    if (!ui.game.hidden && ui.results.hidden) pauseRound();
    return;
  }

  if (controls[key]) {
    event.preventDefault();
    handleControl(controls[key]);
  }
});

// Simple swipe controls for playing directly on the board.
let touchStart = null;
ui.board.addEventListener("pointerdown", event => {
  touchStart = { x: event.clientX, y: event.clientY };
});
ui.board.addEventListener("pointerup", event => {
  if (!touchStart) return;

  const deltaX = event.clientX - touchStart.x;
  const deltaY = event.clientY - touchStart.y;
  touchStart = null;

  if (Math.max(Math.abs(deltaX), Math.abs(deltaY)) < 18) {
    handleControl("rotate");
  } else if (Math.abs(deltaX) > Math.abs(deltaY)) {
    handleControl(deltaX > 0 ? "right" : "left");
  } else {
    handleControl(deltaY > 0 ? "down" : "rotate");
  }
});

// Keep the best score visible on the home screen.
updateBestScore();
showScreen("home");
