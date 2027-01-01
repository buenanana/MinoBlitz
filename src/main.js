// MINO BLITZ INTERFACE
// This file connects the game engine to the page. Visual design lives in style.css.

import "./style.css";
import { GameEngine, BOARD_WIDTH, BOARD_VISIBLE_HEIGHT, BUFFER_ROWS } from "./game.js";
import { audio } from "./audio.js";
import { initOnlineProfile, tournamentRequest, refreshWallet, shopRequest } from "./online.js?v=shop-inventory-1";
import { initTournamentUI } from "./tournaments.js?v=hub-3";

// Preload the curtain texture while the menu is starting up. The transition
// overlay is hidden initially, so its CSS background may otherwise load late.
const loadingCurtainPreload = new Image();
loadingCurtainPreload.src = new URL("../assets/loading_curtain.png", import.meta.url).href;
loadingCurtainPreload.decode?.().catch(() => {});

const $ = id => document.getElementById(id);
const ui = {
  home: $("home-screen"), game: $("game-screen"), loadout: $("loadout-screen"),
  tournament: $("tournament-screen"), battles: $("battles-screen"),
  bonus: $("bonus-spin-screen"), pause: $("pause-overlay"),
  results: $("results-overlay"), help: $("help-overlay"), settings: $("settings-overlay"),
  play: $("play-button"), howTo: $("how-to-button"), closeHelp: $("close-help-button"),
  settingsButton: $("settings-button"), closeSettings: $("close-settings-button"),
  pauseButton: $("pause-button"), resume: $("resume-button"), quit: $("quit-button"),
  replay: $("replay-button"), cycleButton: $("cycle-button"), homeButton: $("home-button"), timer: $("timer"),
  score: $("score"), best: $("best-score"), homeBest: $("home-best-score"),
  lines: $("lines"), finalScore: $("final-score"), resultBest: $("result-best-score"),
  resultHeading: $("result-heading"), board: $("game-canvas"),
  multiplier: $("multiplier-value"), frenzyFill: $("frenzy-meter-fill"), coins: $("coin-count"),
  lastHurrahBanner: $("last-hurrah-banner"),
  actionText: $("action-text"), multiplierText: $("multiplier-text"), scoreText: $("score-text"),
  actionTextLayer: document.querySelector(".action-text-layer"),
  hold: $("hold-canvas"), queue: [...document.querySelectorAll("#next-queue canvas")],
  powerupQueue: $("powerup-queue")
};

const context = ui.board.getContext("2d");
const holdContext = ui.hold.getContext("2d");
const nextContexts = ui.queue.map(canvas => canvas.getContext("2d"));
const game = new GameEngine();

const BEST_SCORE_KEY = "stack-blitz-best-score";
const SETTINGS_KEY = "stack-blitz-settings";
const ACTIONS = ["place1", "place2", "place3", "place4", "hold", "cycle", "pause"];
const DEFAULT_KEYS = { place1:"1", place2:"2", place3:"3", place4:"4", hold:"c", cycle:"x", pause:"Escape" };

function defaultSettings() {
  return {
    keys:{...DEFAULT_KEYS},
    touch:["place1","place2","place3","place4"],
    audio:{ enabled:true, music:72, effects:90 },
    reducedFlashing:false
  };
}
let settings = { ...defaultSettings(), ...(JSON.parse(localStorage.getItem(SETTINGS_KEY) || "null") || {}) };
settings.keys = { ...DEFAULT_KEYS, ...(settings.keys || {}) };
settings.touch = Array.isArray(settings.touch) ? settings.touch : ["place1","place2","place3","place4"];
settings.audio = { enabled:true, music:72, effects:90, ...(settings.audio || {}) };
settings.reducedFlashing = Boolean(settings.reducedFlashing);
audio.setMusicVolume(settings.audio.music / 100);
audio.setEffectsVolume(settings.audio.effects / 100);
audio.setMuted(!settings.audio.enabled);
document.body.classList.toggle("reduced-flashing", settings.reducedFlashing);


let bestScore = Number(localStorage.getItem(BEST_SCORE_KEY)) || 0;
let previousFrame = 0;
let animationId = null;
let resultShown = false;
let activeTournamentAttempt = null;
let activeBattle = null;
let pendingBattle = null;
let pendingBattleSeek = false;
let activeBattleSeekRound = false;
let activeGameRunId = null;
let pendingTournamentLoadout = null;
let tournamentRequiredPowerups = new Set();
let savedNormalPowerups = null;
let savedNormalFinisher = null;
let transitionBusy = false;
let roundIntroRunning = false;
let roundIntroToken = 0;
let waitingForBind = null;
let placementOptions = [];
let allPlacementOptions = [];
let seenPlacementKeys = new Set();
let placementPiece = null;
let placementBoardSignature = null;
let selectedPlacement = 0;
let placementAnimating = false;
let cascadeAnimationActive = false;
let cascadeFrames = [];
let cascadeFrameIndex = 0;
let cascadeFrameElapsed = 0;
let placementToken = 0;
let horizontalDirection = 0;
let horizontalCharge = 0;
let repeatClock = 0;
let dcdClock = 0;
let previousPiece = null;
let previousMultiplier = 1;
let lockFlashPieceId = null;
let lockFlashUntil = 0;

function saveSettings(render = true) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  if (render) renderSettings();
}
function formatTime(seconds) {
  const whole = Math.ceil(seconds);
  return Math.floor(whole / 60) + ":" + String(whole % 60).padStart(2, "0");
}
function showScreen(name) {
  // Main screens are mutually exclusive. Online hubs are opened by the
  // tournament UI module, but must also be hidden when the game switches
  // to a loadout or gameplay screen.
  ui.home.hidden = name !== "home";
  ui.game.hidden = name !== "game";
  ui.loadout.hidden = name !== "loadout";
  if (ui.tournament) ui.tournament.hidden = true;
  if (ui.battles) ui.battles.hidden = true;
  if (ui.bonus) ui.bonus.hidden = name !== "bonus";
}
function updateBestScore() {
  if (game.score > bestScore) {
    bestScore = game.score;
    localStorage.setItem(BEST_SCORE_KEY, String(bestScore));
  }
  ui.homeBest.textContent = bestScore.toLocaleString();
  ui.resultBest.textContent = bestScore.toLocaleString();
}
function updateHUD() {
  ui.timer.textContent = formatTime(game.timeLeft);
  ui.score.textContent = game.score.toLocaleString();
  ui.multiplier.textContent = "×" + game.multiplier;
  if (game.multiplier !== previousMultiplier) {
    showGameText(ui.multiplierText, `×${game.multiplier}`, "multiplier-pop");
    previousMultiplier = game.multiplier;
  }
  ui.coins.textContent = game.coins.toLocaleString();
  ui.frenzyFill.style.width = (game.frenzyMeter / 7 * 100) + "%";
  document.body.classList.toggle("frenzy-mode", game.frenzy);
  if (game.frenzy && audio.trackName !== "frenzy") audio.playTrack("frenzy");
  else if (!game.frenzy && audio.trackName === "frenzy") audio.playTrack("game");
  updateBestScore();
}
const minoPatterns = new Map();
let frenzyMinoPattern = null;

const MINO_TEXTURES = {
  "#35d7ed": "mino-cyan.png",
  "#ffd34e": "mino-yellow.png",
  "#b36bff": "mino-purple.png",
  "#64df83": "mino-green.png",
  "#ff647c": "mino-red.png",
  "#e74c3c": "mino-red.png", // Frenzy rows become this red when Frenzy ends.
  "#568bff": "mino-blue.png",
  "#ff9b45": "mino-orange.png",
  "#f5f5f5": "mino-white.png",
  "#popcorn-unpopped": "unpopped-popcorn-mino.png",
  "#popcorn-popped": "popped-popcorn-mino.png"
};

function loadMinoTexture(filename, onReady) {
  const image = new Image();
  const sourceUrl = new URL(`../assets/minos/${filename}`, import.meta.url).href;
  image.onload = () => {
    onReady(image);
    render();
  };
  image.onerror = () => {
    console.error("Mino Blitz: failed to load bundled mino texture", filename, sourceUrl);
  };
  image.src = sourceUrl;
}

for (const [color, filename] of Object.entries(MINO_TEXTURES)) {
  loadMinoTexture(filename, image => minoPatterns.set(color, image));
}
loadMinoTexture("mino-frenzy.png", image => { frenzyMinoPattern = image; });
const POWERUP_MINO_TEXTURES = {
  "Lasers": "OriginalPowerupLazers.png",
  "Time Shift": "OriginalPowerupTimeShift.png",
  "Magnet": "OriginalPowerupMagnet.png",
  "Multiplier": "OriginalPowerupMultiplier.png",
  "Three Strikes": "OriginalPowerupThreeStrikes.png",
  "Super Seven": "OriginalPowerupLucky7.png",
  "Amplifier": "OriginalPowerupAmplifier.png",
  "Repeater": "OriginalPowerupRepeater.png",
  "Mini Popcorn": "NewPowerupMiniPopcorn.png",
  "Nuke": "OriginalPowerupNuke.png",
  "Jubilee Flair": "OriginalPowerupJubileeFlair.png",
};
const powerupMinoPatterns = new Map();

function loadPowerupMinoTexture(name, filename) {
  const image = new Image();
  const sources = [
    new URL(`${import.meta.env.BASE_URL}assets/powerups/${encodeURIComponent(filename)}`, window.location.origin).href,
    `https://raw.githubusercontent.com/buenanana/MinoBlitz/main/assets/powerups/${encodeURIComponent(filename)}`
  ];
  let attempt = 0;
  image.onload = () => {
    powerupMinoPatterns.set(name, image);
    render();
  };
  image.onerror = () => {
    attempt++;
    if (attempt < sources.length) image.src = sources[attempt];
    else console.error("Mino Blitz: failed to load power-up mino texture", name);
  };
  image.src = sources[0];
}

for (const [name, filename] of Object.entries(POWERUP_MINO_TEXTURES)) {
  loadPowerupMinoTexture(name, filename);
}

const repeaterEffectImage = new Image();
repeaterEffectImage.onload = () => render();
repeaterEffectImage.onerror = () => console.error("Mino Blitz: failed to load Repeater effect texture");
repeaterEffectImage.src = new URL("../assets/minos/repeater-effect.png", import.meta.url).href;

const coinMinoImage = new Image();
coinMinoImage.onload = () => render();
coinMinoImage.onerror = () => console.error("Mino Blitz: failed to load coin mino texture");
coinMinoImage.src = new URL("../assets/minos/coin_mino.png", import.meta.url).href;

function drawCoinMino(ctx, x, y, size, inset = 2) {
  if (coinMinoImage.complete && coinMinoImage.naturalWidth) {
    ctx.drawImage(coinMinoImage, x + inset, y + inset, size - inset * 2, size - inset * 2);
    return;
  }
  const cx = x + size / 2, cy = y + size / 2;
  ctx.fillStyle = "#ffd34e";
  ctx.beginPath();
  ctx.arc(cx, cy, size * .24, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#fff1a2";
  ctx.lineWidth = Math.max(1, size * .055);
  ctx.stroke();
}

function drawPowerupMino(ctx, name, x, y, size, inset = 2) {
  if (!name) return;
  const image = powerupMinoPatterns.get(name);
  if (image) {
    ctx.drawImage(image, x + inset, y + inset, size - inset * 2, size - inset * 2);
  } else {
    ctx.fillStyle = "#fff7a6";
    ctx.font = `bold ${Math.max(9, size * .62)}px "Stack Blitz"`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("★", x + size / 2, y + size / 2);
  }
}


function drawCell(ctx, x, y, size, color, gap = 2, pattern = minoPattern) {
  ctx.fillStyle = color;
  ctx.fillRect(x + gap, y + gap, size - gap * 2, size - gap * 2);
  if (pattern) {
    ctx.drawImage(pattern, x + gap, y + gap, size - gap * 2, size - gap * 2);
  }
  ctx.fillStyle = "rgba(255,255,255,.22)";
  ctx.fillRect(x + gap, y + gap, size - gap * 2, Math.max(2, size * .1));
}

// Draw one mino while hiding seams on sides shared with the same piece.
function drawConnectedCell(ctx, x, y, width, height, color, neighbors, gap = 2, pattern = null) {
  const left = neighbors.left ? 0 : gap;
  const right = neighbors.right ? 0 : gap;
  const top = neighbors.top ? 0 : gap;
  const bottom = neighbors.bottom ? 0 : gap;
  const cellX = x + left;
  const cellY = y + top;
  const cellWidth = width - left - right;
  const cellHeight = height - top - bottom;

  const texture = pattern || minoPatterns.get(color) || null;
  ctx.fillStyle = color;
  ctx.fillRect(cellX, cellY, cellWidth, cellHeight);
  if (texture) {
    // Each mino gets one complete, independently scaled texture image.
    // No neighbor-based stretching: every cell keeps the same undistorted image.
    ctx.save();
    ctx.beginPath();
    ctx.rect(cellX, cellY, cellWidth, cellHeight);
    ctx.clip();
    ctx.drawImage(texture, cellX, cellY, cellWidth, cellHeight);
    ctx.restore();
  }
  if (!neighbors.top) {
    ctx.fillStyle = "rgba(255,255,255,.22)";
    ctx.fillRect(cellX, cellY, cellWidth, Math.max(2, height * .1));
  }
}
function drawBoard() {
  const w = ui.board.width, h = ui.board.height;
  const visual = cascadeAnimationActive && cascadeFrames[cascadeFrameIndex] ? cascadeFrames[cascadeFrameIndex] : game;
  const cw = w / BOARD_WIDTH, ch = h / BOARD_VISIBLE_HEIGHT;

  context.clearRect(0, 0, w, h);
  context.fillStyle = "#101a34";
  context.fillRect(0, 0, w, h);

  // The engine has a hidden 20-row buffer above the visible playfield.
  context.strokeStyle = "rgba(120,160,220,.13)";
  context.lineWidth = 1;
  for (let x = 0; x <= BOARD_WIDTH; x++) {
    context.beginPath(); context.moveTo(x * cw, 0); context.lineTo(x * cw, h); context.stroke();
  }
  for (let y = 0; y <= BOARD_VISIBLE_HEIGHT; y++) {
    context.beginPath(); context.moveTo(0, y * ch); context.lineTo(w, y * ch); context.stroke();
  }

  // Interpolate each connected piece between cascade snapshots. The engine
  // still resolves gravity one row at a time; this only smooths its rendering.
  const previous = cascadeAnimationActive ? cascadeFrames[cascadeFrameIndex - 1] : null;
  const visualFrameDuration = visual.holdDuration || (visual.clearedRows?.length ? 0.5 : game.superSevenAnimation ? 0.018 : 0.065);
  const progress = cascadeAnimationActive ? Math.min(1, cascadeFrameElapsed / visualFrameDuration) : 1;
  const previousMinY = new Map();
  const previousIds = visual.preClearPieceIdBoard || previous?.pieceIdBoard;
  if (previousIds) {
    // Interpolate against the same visible rows used by currentMinY.
    // Including hidden-buffer cells here makes a formation appear to jump
    // as its leading edge enters the visible playfield.
    for (let py = BUFFER_ROWS; py < previousIds.length; py++) {
      for (let px = 0; px < BOARD_WIDTH; px++) {
        const id = previousIds[py][px];
        // Piece IDs are only stored in occupied cells. The first frame after
        // a line clear has pre-clear IDs but intentionally has no prior frame.
        if (id == null) continue;
        const found = previousMinY.get(id);
        if (found == null || py < found) previousMinY.set(id, py);
      }
    }
  }
  const currentMinY = new Map();
  for (let by = BUFFER_ROWS; by < visual.board.length; by++) {
    for (let x = 0; x < BOARD_WIDTH; x++) {
      const id = visual.pieceIdBoard?.[by]?.[x];
      if (id == null || !visual.board[by][x]) continue;
      const found = currentMinY.get(id);
      if (found == null || by < found) currentMinY.set(id, by);
    }
  }
  // Cleared rows compress vertically, while small fragments fall away and fade.
  // The particles finish after 0.25s; the full clear/compression frame lasts 0.5s.
  if (visual.clearedRows?.length && cascadeAnimationActive) {
    const compressionProgress = Math.min(1, cascadeFrameElapsed / 0.25);
    const particleProgress = Math.min(1, cascadeFrameElapsed / 0.25);
    for (const clearedRow of visual.clearedRows) {
      const screenY = (clearedRow.y - BUFFER_ROWS) * ch;
      if (screenY < -ch || screenY > h) continue;
      const centerY = screenY + ch / 2;
      const rowScale = 1 - compressionProgress;
      if (rowScale > 0.01) {
        context.save();
        context.translate(0, centerY);
        context.scale(1, rowScale);
        context.translate(0, -centerY);
        clearedRow.cells.forEach((color, x) => {
          if (!color) return;
          drawConnectedCell(context, x * cw, screenY, cw, ch, color, {
            left: x > 0, right: x < BOARD_WIDTH - 1, top: false, bottom: false
          }, 1, clearedRow.frenzy ? frenzyMinoPattern : null);
        });
        context.restore();
      }
      if (particleProgress < 1) {
        const particleAlpha = 1 - particleProgress;
        context.save();
        context.globalAlpha = particleAlpha;
        clearedRow.cells.forEach((color, x) => {
          if (!color) return;
          // Two deterministic fragments per mino keep the animation stable
          // across redraws without storing random particle state.
          for (let particle = 0; particle < 2; particle++) {
            const seed = (x * 17 + clearedRow.y * 31 + particle * 13) % 23;
            const startX = (x + 0.25 + particle * 0.5) * cw;
            const drift = ((seed % 7) - 3) * cw * 0.035 * particleProgress;
            const fall = (ch * (0.35 + (seed % 5) * 0.12)) * particleProgress;
            const size = Math.max(1.5, Math.min(cw, ch) * (0.09 + (seed % 3) * 0.025));
            context.fillStyle = "#ffffff";
            context.beginPath();
            context.arc(startX + drift, centerY + fall, size / 2, 0, Math.PI * 2);
            context.fill();
          }
        });
        context.restore();
      }
    }
  }

  visual.board.slice(BUFFER_ROWS).forEach((row, y) => row.forEach((color, x) => {
    if (color) {
      const boardY = BUFFER_ROWS + y;
      const id = visual.pieceIdBoard?.[boardY]?.[x];
      const oldY = id == null ? null : previousMinY.get(id);
      const newY = id == null ? null : currentMinY.get(id);
      const offsetRows = previous && oldY != null && newY != null ? (newY - oldY) * (1 - progress) : 0;
      const drawY = (y - offsetRows) * ch;
      const same = (nx, ny) => ny >= 0 && ny < visual.board.length
        && nx >= 0 && nx < BOARD_WIDTH && id != null
        && visual.pieceIdBoard?.[ny]?.[nx] === id;
      const isFrenzyMino = visual.frenzyRowIds?.has(id);
      const isLockFlashing = id != null && id === lockFlashPieceId && performance.now() < lockFlashUntil;
      drawConnectedCell(context, x * cw, drawY, cw, ch, isLockFlashing ? "#ffffff" : color, {
        left: same(x - 1, boardY), right: same(x + 1, boardY),
        top: same(x, boardY - 1), bottom: same(x, boardY + 1)
      }, 1, isLockFlashing ? null : (isFrenzyMino ? frenzyMinoPattern : null));
    }
    if (visual.coinBoard[BUFFER_ROWS+y]?.[x]) {
      const coinId = visual.pieceIdBoard?.[BUFFER_ROWS+y]?.[x];
      const oldY = coinId == null ? null : previousMinY.get(coinId);
      const newY = coinId == null ? null : currentMinY.get(coinId);
      const offsetRows = previous && oldY != null && newY != null ? (newY - oldY) * (1 - progress) : 0;
      drawCoinMino(context, x * cw, (y - offsetRows) * ch, Math.min(cw, ch), 1);
    }
    const boardPowerup = visual.powerupBoard[BUFFER_ROWS+y]?.[x];
    if (visual.repeaterBoard?.[BUFFER_ROWS+y]?.[x] && repeaterEffectImage.complete && repeaterEffectImage.naturalWidth) {
      const markerSize = Math.min(cw, ch);
      const markerX = x * cw, markerY = y * ch;
      context.save();
      context.translate(markerX + markerSize / 2, markerY + markerSize / 2);
      context.rotate(performance.now() * 0.0025);
      context.drawImage(repeaterEffectImage, -markerSize / 2, -markerSize / 2, markerSize, markerSize);
      context.restore();
    }
    if (visual.shinyBoard?.[BUFFER_ROWS+y]?.[x]) {
      const markerSize = Math.min(cw, ch);
      const markerX = x * cw, markerY = y * ch;
      const pulse = 0.72 + Math.sin(performance.now() * 0.006 + x * 1.7 + y) * 0.18;
      context.save();
      context.globalAlpha = pulse;
      context.strokeStyle = "#ffd84d";
      context.lineWidth = Math.max(1.5, markerSize * 0.075);
      context.shadowColor = "#ffcf33";
      context.shadowBlur = markerSize * 0.28;
      context.strokeRect(markerX + 1.5, markerY + 1.5, cw - 3, ch - 3);
      context.fillStyle = "#fff2a8";
      const sparkle = (sx, sy, radius) => {
        context.beginPath();
        context.moveTo(sx, sy - radius);
        context.lineTo(sx + radius * 0.32, sy - radius * 0.32);
        context.lineTo(sx + radius, sy);
        context.lineTo(sx + radius * 0.32, sy + radius * 0.32);
        context.lineTo(sx, sy + radius);
        context.lineTo(sx - radius * 0.32, sy + radius * 0.32);
        context.lineTo(sx - radius, sy);
        context.lineTo(sx - radius * 0.32, sy - radius * 0.32);
        context.closePath();
        context.fill();
      };
      sparkle(markerX + cw * 0.78, markerY + ch * 0.22, markerSize * 0.16);
      sparkle(markerX + cw * 0.22, markerY + ch * 0.76, markerSize * 0.1);
      context.restore();
    }
    if (boardPowerup) {
      const powerId = visual.pieceIdBoard?.[BUFFER_ROWS+y]?.[x];
      const oldY = powerId == null ? null : previousMinY.get(powerId);
      const newY = powerId == null ? null : currentMinY.get(powerId);
      const offsetRows = previous && oldY != null && newY != null ? (newY - oldY) * (1 - progress) : 0;
      drawPowerupMino(context, boardPowerup, x * cw, (y - offsetRows) * ch, Math.min(cw, ch), 1);
    }
  }));

  if (visual.popcornPopCells?.length && cascadeAnimationActive) {
    const burstProgress = Math.min(1, cascadeFrameElapsed / (visual.holdDuration || 0.48));
    context.save();
    context.globalAlpha = 1 - burstProgress * 0.75;
    visual.popcornPopCells.forEach(({ x, y }) => {
      const px = (x + 0.5) * cw;
      const py = (y - BUFFER_ROWS + 0.5) * ch;
      if (py < -ch || py > h + ch) return;
      const radius = Math.min(cw, ch) * (0.12 + burstProgress * 0.42);
      context.strokeStyle = "#fff4c7";
      context.lineWidth = Math.max(1.5, Math.min(cw, ch) * 0.07);
      context.beginPath();
      context.arc(px, py, radius, 0, Math.PI * 2);
      context.stroke();
      for (let particle = 0; particle < 4; particle++) {
        const angle = particle * Math.PI / 2 + Math.PI / 4;
        const distance = radius * (1.15 + burstProgress * 0.65);
        context.fillStyle = particle % 2 ? "#ffd34e" : "#ffffff";
        context.beginPath();
        context.arc(px + Math.cos(angle) * distance, py + Math.sin(angle) * distance, Math.max(1.5, radius * 0.16), 0, Math.PI * 2);
        context.fill();
      }
    });
    context.restore();
  }

  if (!cascadeAnimationActive && !game.inLastHurrah) {
    const piece = game.currentPiece;
    let ghostY = piece.y;
    while (!game.collides(piece, 0, ghostY - piece.y + 1)) ghostY++;
  
    // Draw each placement as one connected silhouette. Shared cell edges
    // are not outlined, so every tetromino reads as a single ghost piece.
    placementOptions.forEach((option, index) => {
      option.shape.forEach((row,y) => row.forEach((filled,x) => {
        const sy = option.y + y - BUFFER_ROWS;
        if (!filled || sy < 0 || sy >= BOARD_VISIBLE_HEIGHT) return;
        const gx = option.x + x, left = gx * cw, top = sy * ch;
        context.strokeStyle = "#ffffff";
        context.lineWidth = 2;
        context.beginPath();
        if (!option.shape[y][x-1]) { context.moveTo(left+1,top+1); context.lineTo(left+1,top+ch-1); }
        if (!option.shape[y][x+1]) { context.moveTo(left+cw-1,top+1); context.lineTo(left+cw-1,top+ch-1); }
        if (!option.shape[y-1]?.[x]) { context.moveTo(left+1,top+1); context.lineTo(left+cw-1,top+1); }
        if (!option.shape[y+1]?.[x]) { context.moveTo(left+1,top+ch-1); context.lineTo(left+cw-1,top+ch-1); }
        context.stroke();
      }));
      const firstRow = option.shape.findIndex(row => row.some(Boolean));
      const firstCol = option.shape[firstRow].findIndex(Boolean);
      const lx = option.x + firstCol, ly = option.y + firstRow - BUFFER_ROWS;
      if (ly >= 0 && ly < BOARD_VISIBLE_HEIGHT) {
        context.fillStyle = "#ffffff";
        context.font = 'bold 12px "Stack Blitz"';
        context.textAlign = "center";
        context.textBaseline = "middle";
        context.fillText(String(index+1), (lx+.5)*cw, (ly+.5)*ch);
      }
    });
    piece.shape.forEach((row, y) => row.forEach((filled, x) => {
      const screenY = piece.y + y - BUFFER_ROWS;
      if (filled && screenY >= 0 && screenY < BOARD_VISIBLE_HEIGHT) {
        drawConnectedCell(context, (piece.x + x) * cw, screenY * ch, cw, ch, piece.color, {
          left: Boolean(row[x - 1]), right: Boolean(row[x + 1]),
          top: Boolean(piece.shape[y - 1]?.[x]), bottom: Boolean(piece.shape[y + 1]?.[x])
        }, 2, minoPatterns.get(piece.color) || null);
        if (piece.powerup) {
          drawPowerupMino(context, piece.powerup, (piece.x + x) * cw, screenY * ch, Math.min(cw, ch), 2);
        } else if (piece.coin) {
          drawCoinMino(context, (piece.x + x) * cw, screenY * ch, Math.min(cw, ch), 2);
        }
      }
    }));
  }
}
function drawMini(ctx, canvas, piece) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!piece) return;
  const cell = Math.min(16, canvas.width / (piece.shape[0].length + 1), canvas.height / (piece.shape.length + 1));
  const x0 = (canvas.width - piece.shape[0].length * cell) / 2;
  const y0 = (canvas.height - piece.shape.length * cell) / 2;
  piece.shape.forEach((row, y) => row.forEach((filled, x) => {
    if (!filled) return;
    drawConnectedCell(ctx, x0 + x * cell, y0 + y * cell, cell, cell, piece.color, {
      left: Boolean(row[x - 1]), right: Boolean(row[x + 1]),
      top: Boolean(piece.shape[y - 1]?.[x]), bottom: Boolean(piece.shape[y + 1]?.[x])
    }, 1, minoPatterns.get(piece.color) || null);
    if (piece.powerup) {
      drawPowerupMino(ctx, piece.powerup, x0 + x * cell, y0 + y * cell, cell, 1);
    } else if (piece.coin) {
      drawCoinMino(ctx, x0 + x * cell, y0 + y * cell, cell, 1);
    }
  }));
}
function placementKey(option) {
  return `${option.x},${option.y},${option.rotation}`;
}

// Rebuild the one-tap ghosts whenever either the active piece or board changes.
function preparePlacementDiscovery() {
  const boardSignature = game.board.map(row => row.map(cell => cell || "").join(",")).join(";");
  if (placementPiece === game.currentPiece && placementBoardSignature === boardSignature) return;
  placementPiece = game.currentPiece;
  placementBoardSignature = boardSignature;
  allPlacementOptions = game.getPlacementOptions();
  seenPlacementKeys = new Set();
  showNextPlacementBatch(false);
}

// Display up to four positions that have not appeared in this pass yet.
function showNextPlacementBatch(wrapWhenFinished = true) {
  let unseen = allPlacementOptions.filter(option => !seenPlacementKeys.has(placementKey(option)));
  if (!unseen.length && wrapWhenFinished && allPlacementOptions.length) {
    seenPlacementKeys.clear();
    unseen = allPlacementOptions;
  }

  // A reachable quad remains an available one-tap choice, even when it is
  // not among the four highest raw scores.
  const bestQuad = allPlacementOptions.find(option => option.cleared === 4);
  const chosen = [];
  const occupiedCells = new Set();
  const cellsFor = option => {
    const cells = [];
    option.shape.forEach((row,y) => row.forEach((filled,x) => {
      if (filled) cells.push(`${option.x+x},${option.y+y}`);
    }));
    return cells;
  };
  const canAdd = option => cellsFor(option).every(cell => !occupiedCells.has(cell));
  const add = option => {
    if (!option || chosen.includes(option) || !canAdd(option)) return false;
    chosen.push(option);
    cellsFor(option).forEach(cell => occupiedCells.add(cell));
    return true;
  };

  if (bestQuad) add(bestQuad);

  // Spread the remaining one-tap choices across the board, then fill any
  // unused slots with the strongest remaining non-interfering placements.
  const zones = [
    option => option.x + option.shape.length / 2 < BOARD_WIDTH / 3,
    option => option.x + option.shape.length / 2 >= BOARD_WIDTH / 3
      && option.x + option.shape.length / 2 < BOARD_WIDTH * 2 / 3,
    option => option.x + option.shape.length / 2 >= BOARD_WIDTH * 2 / 3
  ];
  const ranked = [...unseen].sort((a,b) => b.score - a.score);
  for (const inZone of zones) {
    const candidate = ranked.find(option =>
      !chosen.includes(option) && inZone(option) && canAdd(option)
    );
    if (candidate) add(candidate);
  }

  for (const option of ranked) {
    if (chosen.length >= 4) break;
    add(option);
  }

  placementOptions = chosen.slice(0,4);
  placementOptions.forEach(option => seenPlacementKeys.add(placementKey(option)));
  selectedPlacement = 0;
}

function render() {
  if (!cascadeAnimationActive && game.cascadeFrames?.length) {
    cascadeAnimationActive = true;
    cascadeFrames = game.cascadeFrames;
    cascadeFrameIndex = 0;
    cascadeFrameElapsed = 0;
    placementPiece = null;
    placementOptions = [];
    allPlacementOptions = [];
    seenPlacementKeys.clear();
    horizontalDirection = 0;
  }
  if (!cascadeAnimationActive && !placementAnimating && !game.gameOver && !game.paused && !game.inLastHurrah && !game.timeExpired) preparePlacementDiscovery();
  drawBoard();
  drawMini(holdContext, ui.hold, game.holdPiece);
  game.queue.slice(0, nextContexts.length).forEach((piece, i) => drawMini(nextContexts[i], ui.queue[i], piece));
  renderPowerupQueue();
  updateHUD();
  consumeGameTextEvents();
}
function showGameText(element, message, animationClass) {
  if (!element || !message) return;
  element.textContent = message;
  element.classList.remove(animationClass);
  void element.offsetWidth;
  element.classList.add(animationClass);
}
function showScorePopup(event, suffix = "") {
  if (!ui.actionTextLayer || !event?.amount) return;
  const popup = document.createElement("div");
  popup.className = "game-score-text score-pop score-popup-instance";
  popup.textContent = `+${event.amount.toLocaleString()}${suffix}`;
  popup.style.left = `${10 + Math.random() * 80}%`;
  const rowY = Number.isFinite(event.rowY) ? event.rowY : (BOARD_VISIBLE_HEIGHT - 1) / 2;
  popup.style.top = `${((rowY + 0.5) / BOARD_VISIBLE_HEIGHT) * 100}%`;
  ui.actionTextLayer.appendChild(popup);
  window.setTimeout(() => popup.remove(), 1250);
}
function consumeGameTextEvents() {
  for (const message of game.actionEvents.splice(0)) showGameText(ui.actionText, message, "action-pop");
  for (const event of game.scoreEvents.splice(0)) {
    const suffix = event.amplified ? " AMPLIFIED" : "";
    showScorePopup(event, suffix);
  }
}
async function awardCompletedGame(gameRunId, score) {
  const amountNode = $("score-coin-reward");
  const statusNode = $("score-coin-reward-status");
  if (!gameRunId || !Number.isSafeInteger(score) || score < 0) {
    if (amountNode) amountNode.textContent = "0";
    if (statusNode) statusNode.textContent = "No score reward this round.";
    return;
  }
  try {
    const result = await tournamentRequest("award_game_coins", {
      game_run_id: gameRunId,
      score
    });
    const awarded = Number(result.coins_awarded) || 0;
    const tickets = Number(result.tickets_awarded) || 0;
    if (amountNode) amountNode.textContent = awarded.toLocaleString();
    if (statusNode) statusNode.textContent = `+${awarded.toLocaleString()} coins and +${tickets} Blitz Spin ticket${tickets === 1 ? "" : "s"} earned.`;
    await refreshWallet();
  } catch (error) {
    if (amountNode) amountNode.textContent = "—";
    if (statusNode) statusNode.textContent = "Wallet reward failed: " + (error.message || "Reconnect and try again.");
  }
}


const BONUS_TILES = [
  ...Array.from({length:15},(_,i)=>({type:"coins",icon:"◉",label:["1K","1.5K","2.5K","3.5K","4.5K","5K","10K"][i%7]})),
  ...Array.from({length:5},(_,i)=>({type:"gems",icon:"◆",label:["5","8","10","12","15"][i]})),
  ...Array.from({length:3},(_,i)=>({type:"powerup",icon:"✦",label:"POWERUP"})),
  ...Array.from({length:2},(_,i)=>({type:"finisher",icon:"★",label:"FINISHER"}))
];
let bonusTickets = 0;
let bonusSpinBusy = false;
function renderBonusBoard() {
  const board = $("bonus-prize-board");
  if (!board || board.children.length) return;
  BONUS_TILES.forEach((prize,index)=>{
    const tile=document.createElement("div");
    tile.className="bonus-prize-tile "+prize.type;
    tile.dataset.index=String(index);
    const icon=document.createElement("span");icon.className="bonus-tile-icon";icon.textContent=prize.icon;
    const label=document.createElement("span");label.textContent=prize.label;
    tile.append(icon,label);board.append(tile);
  });
}
async function loadBlitzSpinStatus() {
  try {
    const result=await tournamentRequest("blitz_spin_status");
    bonusTickets=Number(result.tickets)||0;
    $("bonus-ticket-count").textContent=bonusTickets.toLocaleString();
    const coins=$("bonus-coins"),gems=$("bonus-gems");
    if(coins) coins.textContent=($("wallet-coins")?.textContent||"0");
    if(gems) gems.textContent=($("wallet-gems")?.textContent||"0");
    $("bonus-spin-button").disabled=bonusTickets<1;
    $("bonus-use-all-button").disabled=bonusTickets<1;
    $("bonus-spin-status").textContent=bonusTickets ? "A ticket is ready. Let it rip!" : "Complete a game to earn your next ticket.";
  } catch(error) {
    $("bonus-spin-status").textContent=error.message||"Connect online to load your tickets.";
    $("bonus-spin-button").disabled=true;
    $("bonus-use-all-button").disabled=true;
  }
}
function openBlitzSpin() {
  renderBonusBoard();
  showScreen("bonus");
  $("tournament-screen").hidden=true;
  void refreshWallet().then(()=>{ $("bonus-coins").textContent=$("wallet-coins")?.textContent||"0"; $("bonus-gems").textContent=$("wallet-gems")?.textContent||"0"; });
  void loadBlitzSpinStatus();
}
async function spinBlitzWheel() {
  if(bonusSpinBusy||bonusTickets<1)return;
  bonusSpinBusy=true;
  const button=$("bonus-spin-button"),status=$("bonus-spin-status"),resultNode=$("bonus-result"),tiles=[...document.querySelectorAll(".bonus-prize-tile")];
  button.disabled=true;button.textContent="SPINNING...";
  resultNode.hidden=true;
  status.textContent="The board is rolling...";
  let cursor=0,steps=0;
  const timer=window.setInterval(()=>{tiles.forEach(tile=>tile.classList.remove("active"));tiles[cursor%tiles.length].classList.add("active");cursor++;steps++;},65);
  try {
    const response=await tournamentRequest("blitz_spin",{spin_id:crypto.randomUUID()});
    const prize=response.spin;
    const category=prize.category;
    const targetIndex=BONUS_TILES.findIndex((tile,index)=>tile.type===category && !tiles[index].dataset.winner);
    const finalIndex=targetIndex<0?BONUS_TILES.findIndex(tile=>tile.type===category):targetIndex;
    const extra=Math.max(0,Math.ceil((28-steps)/1));
    await new Promise(resolve=>{let remaining=extra;const finish=()=>{window.clearInterval(timer);tiles.forEach(tile=>tile.classList.remove("active"));if(tiles[finalIndex])tiles[finalIndex].classList.add("active");resolve();};if(!remaining){finish();return;}const slow=setInterval(()=>{tiles.forEach(tile=>tile.classList.remove("active"));tiles[cursor%tiles.length].classList.add("active");cursor++;remaining--;if(!remaining){clearInterval(slow);finish();}},105);});
    let headline="",detail="";
    if(category==="coins"){headline=prize.reward_value.toLocaleString()+" COINS";detail="Added to your wallet.";}
    else if(category==="gems"){headline=prize.reward_value+" GEMS";detail="Added to your wallet.";}
    else {headline=(prize.item_id||"").toUpperCase();detail="+"+prize.quantity+" uses added to your inventory.";}
    resultNode.innerHTML="";
    const strong=document.createElement("strong");strong.textContent="YOU WON "+headline;
    const small=document.createElement("small");small.textContent=detail;
    resultNode.append(strong,small);resultNode.hidden=false;
    status.textContent="Ticket used. Enjoy your reward!";
    bonusTickets=Number(prize.tickets)||Math.max(0,bonusTickets-1);
    $("bonus-ticket-count").textContent=bonusTickets.toLocaleString();
    await Promise.all([refreshWallet(),loadShopInventory()]);
    $("bonus-coins").textContent=$("wallet-coins")?.textContent||"0";
    $("bonus-gems").textContent=$("wallet-gems")?.textContent||"0";
  } catch(error) {
    window.clearInterval(timer);
    tiles.forEach(tile=>tile.classList.remove("active"));
    status.textContent=error.message||"Spin failed. Your ticket has not been spent.";
  } finally {
    bonusSpinBusy=false;
    button.disabled=bonusTickets<1;
    $("bonus-use-all-button").disabled=bonusTickets<1;
    button.textContent="SPIN ↻";
  }
}

async function useAllBlitzTickets() {
  if (bonusSpinBusy || bonusTickets < 1) return;
  bonusSpinBusy = true;
  const spinButton = $("bonus-spin-button");
  const allButton = $("bonus-use-all-button");
  const status = $("bonus-spin-status");
  const resultNode = $("bonus-result");
  const total = bonusTickets;
  const rewards = new Map();
  let used = 0;

  spinButton.disabled = true;
  allButton.disabled = true;
  spinButton.textContent = "SPINNING...";
  resultNode.hidden = true;

  try {
    while (bonusTickets > 0) {
      const response = await tournamentRequest("blitz_spin", { spin_id: crypto.randomUUID() });
      const prize = response.spin;
      const key = prize.category === "coins" || prize.category === "gems"
        ? prize.category
        : `${prize.category}:${prize.item_id || "unknown"}`;
      const entry = rewards.get(key) || {
        category: prize.category,
        item_id: prize.item_id || "",
        quantity: 0,
        value: 0
      };
      if (prize.category === "coins" || prize.category === "gems") {
        entry.value += Number(prize.reward_value) || 0;
      } else {
        entry.quantity += Number(prize.quantity) || 0;
      }
      rewards.set(key, entry);
      used++;
      bonusTickets = Number(prize.tickets ?? Math.max(0, bonusTickets - 1));
      $("bonus-ticket-count").textContent = bonusTickets.toLocaleString();
      status.textContent = `Using tickets... ${used} of ${total} complete.`;
    }

    const lines = [...rewards.values()].map(reward => {
      if (reward.category === "coins") return `+${reward.value.toLocaleString()} coins`;
      if (reward.category === "gems") return `+${reward.value.toLocaleString()} gems`;
      return `+${reward.quantity.toLocaleString()} ${reward.item_id.replaceAll("_", " ")} uses`;
    });
    resultNode.innerHTML = "";
    const heading = document.createElement("strong");
    heading.textContent = `ALL ${used} TICKETS USED!`;
    const details = document.createElement("small");
    details.textContent = lines.join(" · ");
    resultNode.append(heading, details);
    resultNode.hidden = false;
    status.textContent = `Finished! ${used} reward spins collected.`;

    await Promise.all([refreshWallet(), loadShopInventory()]);
    $("bonus-coins").textContent = $("wallet-coins")?.textContent || "0";
    $("bonus-gems").textContent = $("wallet-gems")?.textContent || "0";
  } catch (error) {
    status.textContent = `${used} ticket${used === 1 ? "" : "s"} used before the next spin failed: ${error.message || "Please try again."}`;
    if (used > 0) {
      const heading = document.createElement("strong");
      heading.textContent = ` ${used} REWARDS COLLECTED`;
      resultNode.append(heading);
      resultNode.hidden = false;
      await Promise.all([refreshWallet(), loadShopInventory()]);
      $("bonus-coins").textContent = $("wallet-coins")?.textContent || "0";
      $("bonus-gems").textContent = $("wallet-gems")?.textContent || "0";
    }
  } finally {
    bonusSpinBusy = false;
    spinButton.disabled = bonusTickets < 1;
    allButton.disabled = bonusTickets < 1;
    spinButton.textContent = "SPIN ↻";
  }
}

async function consumeRoundInventory() {
  // Snapshot this round before awaiting anything. The player may start another
  // round while the inventory request is still in flight.
  const gameRunId = activeGameRunId;
  if (!gameRunId) return;
  const used = new Map();
  for (const name of game.powerupsUsed || []) used.set(name,(used.get(name) || 0) + 1);
  const requiredPowerups = new Set(game.requiredPowerups || []);
  for (const name of requiredPowerups) used.delete(name);
  const finisherName = game.finisherUsed && game.selectedFinisher !== "none"
    && game.selectedFinisher !== activeTournamentAttempt?.required_finisher
    ? game.selectedFinisher : null;

  try {
    if (!shopInventoryReady) await loadShopInventory();
    if (!shopInventoryReady) throw new Error("Player inventory could not be loaded.");

    // Repeater can legitimately queue extra activations. Only charge stock
    // that actually exists, otherwise one overdraw would roll back every item
    // in the server's atomic inventory transaction.
    const powerupsUsed = Object.fromEntries(
      [...used].map(([name,quantity]) => [name,Math.min(quantity,inventoryCount(name))])
        .filter(([,quantity]) => quantity > 0)
    );
    const finisherUsed = finisherName && inventoryCount(finisherName) > 0 ? finisherName : null;
    if (!Object.keys(powerupsUsed).length && !finisherUsed) {
      selectedPowerups = selectedPowerups.filter(name => inventoryCount(name) > 0);
      if (selectedFinisher !== "none" && inventoryCount(selectedFinisher) <= 0) selectedFinisher = "none";
      renderLoadout();
      return;
    }

    await shopRequest("consume_inventory", {
      game_run_id: gameRunId,
      powerups_used: powerupsUsed,
      finisher_used: finisherUsed
    });

    // Re-read the server's authoritative quantities instead of subtracting
    // from a potentially stale client snapshot.
    await loadShopInventory();
    selectedPowerups = selectedPowerups.filter(name =>
      inventoryCount(name) > 0 || requiredPowerups.has(name)
    );
    if (selectedFinisher !== "none" && inventoryCount(selectedFinisher) <= 0
      && selectedFinisher !== activeTournamentAttempt?.required_finisher) {
      selectedFinisher = "none";
    }
    renderLoadout();
  } catch (error) {
    console.error("Mino Blitz: inventory usage could not be recorded",error);
    const status = $("score-coin-reward-status");
    if (status) status.textContent = "Inventory sync failed: " + (error.message || "Reconnect and retry.");
  }
}

function finishRound() {
  if (resultShown) return;
  roundIntroRunning = false;
  roundIntroToken++;
  const introLayer = $("round-intro-layer");
  if (introLayer) introLayer.hidden = true;
  resultShown = true;
  void consumeRoundInventory();
  cancelAnimationFrame(animationId);
  updateBestScore();
  if (game.finisherUsed && Number.isFinite(game.finisherScoreBaseline)) {
    game.finisherPoints = Math.max(0, game.score - game.finisherScoreBaseline);
  }
  const finisherPoints = game.finisherPoints || 0;
  const roundScore = Math.max(0, game.score - finisherPoints);
  const powerupCounts = new Map();
  for (const name of game.powerupsUsed || []) powerupCounts.set(name, (powerupCounts.get(name) || 0) + 1);
  $("result-score").textContent = roundScore.toLocaleString();
  $("result-lines").textContent = game.lines.toLocaleString();
  $("result-multiplier").textContent = "×" + game.multiplier;
  $("result-powerup-count").textContent = String((game.powerupsUsed || []).length);
  $("result-powerups-used").textContent = powerupCounts.size
    ? [...powerupCounts].map(([name, count]) => count > 1 ? name + " ×" + count : name).join(", ")
    : "None";
  const finisherName = game.finisherUsed
    ? (FINISHERS.find(item => item[0] === game.selectedFinisher)?.[1] || game.selectedFinisher)
    : "None";
  $("result-finisher-used").textContent = finisherName;
  $("result-finisher-points").textContent = finisherPoints.toLocaleString();
  $("result-coins").textContent = game.coins.toLocaleString();
  $("score-coin-reward").textContent = "Calculating…";
  $("score-coin-reward-status").textContent = "";
  ui.finalScore.textContent = game.score.toLocaleString();
  ui.resultHeading.textContent = game.timeLeft <= 0 ? "TIME'S UP!" : "ROUND OVER";
  ui.results.hidden = false;
  void awardCompletedGame(activeGameRunId, Math.max(0, Math.floor(game.score)));
  const tournamentStatus = $("tournament-result-status");
  const retryButton = $("tournament-submit-retry");
  const battleStatus = $("battle-result-status");
  const battleRetry = $("battle-submit-retry");
  if (battleStatus) { battleStatus.hidden = true; battleStatus.textContent = ""; }
  if (battleRetry) battleRetry.hidden = true;
  if (activeBattle) {
    ui.replay.hidden = true;
    if (battleStatus) { battleStatus.hidden = false; battleStatus.textContent = "Submitting your battle result..."; }
    void submitBattleResult(activeBattle);
  } else if (activeTournamentAttempt) {
    ui.replay.hidden = true;
    if (tournamentStatus) { tournamentStatus.hidden = false; tournamentStatus.textContent = "Submitting tournament score..."; }
    if (retryButton) retryButton.hidden = true;
    void submitTournamentResult(activeTournamentAttempt);
  } else {
    ui.replay.hidden = false;
    if (tournamentStatus) tournamentStatus.hidden = true;
    if (retryButton) retryButton.hidden = true;
    if (activeBattleSeekRound) {
      activeBattleSeekRound = false;
      if (battleStatus) { battleStatus.hidden = false; battleStatus.textContent = "Posting your Battle Seek..."; }
      void createBattleSeek();
    }
  }
}

async function createBattleSeek() {
  const status = $("battle-result-status");
  if (activeTournamentAttempt || activeBattle) return;
  if (status) { status.hidden = false; status.textContent = "Posting your Battle Seek..."; }
  try {
    const result = await tournamentRequest("create_battle_seek", {
      round_time_seconds: 120,
      scoring_mode: "classic",
      score: Math.max(0, Math.floor(game.score)),
      lines_cleared: Math.max(0, Math.floor(game.lines)),
      t_spins: Math.max(0, Math.floor(game.tSpins || 0)),
      loadout: {
        powerups: [...(game.equippedPowerups || selectedPowerups)],
        finisher: game.selectedFinisher || selectedFinisher
      },
      run_stats: {
        powerups_used: [...(game.powerupsUsed || [])],
        multiplier: game.multiplier,
        coins_earned: game.coins,
        finisher_used: game.finisherUsed ? game.selectedFinisher : null
      }
    });
    if (status) status.textContent = "Your Battle Seek is live! Other players can accept it from the Battles Hub.";
    console.info("Mino Blitz: Battle Seek created", result.battle);
  } catch (error) {
    if (status) { status.hidden = false; status.textContent = "Could not post Battle Seek: " + (error.message || "Try again."); }
  }
}

async function submitBattleResult(battle) {
  const status = $("battle-result-status");
  const retry = $("battle-submit-retry");
  if (!battle || battle.submitted || battle.submitting) return;
  battle.submitting = true;
  if (status) { status.hidden = false; status.textContent = "Submitting your battle result..."; }
  if (retry) retry.hidden = true;
  try {
    const result = await tournamentRequest("submit_battle_result", {
      battle_id: battle.id || battle.battle_id,
      score: Math.max(0, Math.floor(game.score)),
      lines_cleared: Math.max(0, Math.floor(game.lines)),
      t_spins: Math.max(0, Math.floor(game.tSpins || 0)),
      loadout: {
        powerups: [...(game.equippedPowerups || selectedPowerups)],
        finisher: game.selectedFinisher || selectedFinisher
      },
      run_stats: {
        powerups_used: [...(game.powerupsUsed || [])],
        multiplier: game.multiplier,
        coins_earned: game.coins,
        finisher_used: game.finisherUsed ? game.selectedFinisher : null
      }
    });
    battle.submitted = true;
    const outcome = result.result?.is_draw ? "It's a draw!" :
      result.result?.winner_id === battle.created_by ? "The creator won!" : "You won!";
    const delta = Number(result.result?.opponent_rating_change || 0);
    if (status) status.textContent = "Battle complete — " + outcome + " Your rating " + (delta >= 0 ? "+" : "") + delta + ".";
  } catch (error) {
    if (status) status.textContent = "Battle result submission failed: " + (error.message || "Please retry.");
    if (retry) retry.hidden = false;
  } finally {
    battle.submitting = false;
  }
}

async function submitTournamentResult(activeAttempt) {
  const status = $("tournament-result-status");
  const retryButton = $("tournament-submit-retry");
  if (!activeAttempt || activeAttempt.submitted || activeAttempt.submitting) return;
  activeAttempt.submitting = true;
  if (status) { status.hidden = false; status.textContent = "Submitting tournament score..."; }
  if (retryButton) retryButton.hidden = true;
  try {
    const result = await tournamentRequest("submit_attempt", {
      attempt_id: activeAttempt.attempt_id,
      score: Math.max(0, Math.floor(game.score)),
      lines_cleared: Math.max(0, Math.floor(game.lines)),
      t_spins: Math.max(0, Math.floor(game.tSpins || 0)),
      run_stats: { powerups_used: [...(game.powerupsUsed || [])], multiplier: game.multiplier, coins_earned: game.coins, finisher_used: game.finisherUsed ? game.selectedFinisher : null }
    });
    activeAttempt.submitted = true;
    if (status) status.textContent = "Score submitted. Attempt " + (result.submission?.attempt_number || activeAttempt.attempt_number) + " recorded.";
  } catch (error) {
    if (status) status.textContent = "Score submission failed: " + (error.message || "Please try again.");
    if (retryButton) retryButton.hidden = false;
  } finally { activeAttempt.submitting = false; }
}
function consumeLockAudio() {
  const event = game.lastLockEvent;
  if (!event) return;
  game.lastLockEvent = null;
  lockFlashPieceId = settings.reducedFlashing ? null : (event.pieceId ?? null);
  lockFlashUntil = settings.reducedFlashing ? 0 : performance.now() + 160;
  audio.playEffect("pieceLock");
  if (event.toppedOut) audio.playEffect("topout");
  else if (event.allClear) audio.playEffect("allClear");
  else if (event.spin) audio.playSpin(event.spin);
  if (event.cleared) audio.playLineClear(event.cleared);
}

function choosePlacement(index) {
  if (cascadeAnimationActive || game.powerupBusy || game.paused || game.gameOver || game.inLastHurrah || game.timeExpired || placementAnimating) return;
  const option = placementOptions[index]; if (!option) return;
  seenPlacementKeys.add(placementKey(option));
  placementAnimating = true; const token = ++placementToken; const path = [...option.path];
  const animate = () => {
    if (token !== placementToken || game.paused || game.gameOver) { placementAnimating = false; return; }
    const action = path.shift();
    if (action === "left") game.move(-1); else if (action === "right") game.move(1);
    else if (action === "down") game.stepDown(); else if (action === "cw") game.rotate(1); else if (action === "ccw") game.rotate(-1);
    render();
    if (path.length) setTimeout(animate, 8);
    else { placementAnimating = false; if (game.isGrounded()) game.lockPiece(); consumeLockAudio(); render(); }
  };
  if (!path.length) { placementAnimating = false; game.hardDrop(); consumeLockAudio(); render(); } else setTimeout(animate, 0);
}
function cyclePlacement() {
  if (cascadeAnimationActive || game.powerupBusy || placementAnimating || game.paused || game.gameOver || game.inLastHurrah || game.timeExpired) return;
  preparePlacementDiscovery();
  if (!allPlacementOptions.length) return;
  showNextPlacementBatch(true);
  audio.playEffect("cycle");
  render();
}
function pressAction(action) {
  if (transitionBusy) return;
  if (((cascadeAnimationActive || game.powerupBusy) && action !== "pause") || game.paused || game.gameOver || game.inLastHurrah || game.timeExpired || placementAnimating) return;
  if (action.startsWith("place")) choosePlacement(Number(action.slice(5)) - 1);
  else if (action === "hold") { if (game.hold()) { audio.playEffect("hold"); placementPiece = null; placementOptions = []; allPlacementOptions = []; selectedPlacement = 0; } }
  else if (action === "cycle") cyclePlacement();
  else if (action === "pause") pauseRound();
  render();
}
function releaseAction(action) {
  if (action === "left" || action === "right") {
    if (horizontalDirection === (action === "left" ? -1 : 1)) {
      horizontalDirection = 0; horizontalCharge = 0; repeatClock = 0;
    }
  }
}
function updateHandling(delta) {
  if (!horizontalDirection || cascadeAnimationActive || game.paused || game.gameOver) return;
  const pieceChanged = previousPiece !== game.currentPiece;
  if (pieceChanged) {
    previousPiece = game.currentPiece;
    horizontalCharge = 0;
    repeatClock = 0;
    dcdClock = settings.dcd / 60;
  }
  if (dcdClock > 0) { dcdClock = Math.max(0, dcdClock - delta); return; }

  horizontalCharge += delta;
  const dasSeconds = settings.das / 60;
  if (horizontalCharge < dasSeconds) return;
  if (settings.arr === 0) {
    while (game.move(horizontalDirection)) {}
    repeatClock = 0;
  } else {
    repeatClock += delta;
    const arrSeconds = settings.arr / 60;
    while (repeatClock >= arrSeconds) {
      repeatClock -= arrSeconds;
      if (!game.move(horizontalDirection)) break;
    }
  }
}
const POWERUPS = [
  ["Lasers","Lazers three random rows"],["Time Shift","Adds five extra seconds to the timer"],
  ["Magnet","Pulls all minos toward the left"],["Multiplier","Raises the multiplier"],
  ["Three Strikes","Turns the next three pieces into I pieces"],
  ["Super Seven","Finds and places 7 best-fitting tetrominoes"],
  ["Amplifier","Doubles the previous line-clear award"],["Repeater","Gives mino/s the repeater effect"],
  ["Jubilee Flair","Gives you points for how high your stack is and makes minos shiny"],
  ["Mini Popcorn","Pops 9 random minos around the board"],
  ["Nuke","Makes a big explosion and loosens minos around it"]
];
const FINISHERS = [
  ["none","No Finisher","No finisher will be played"],
  ["Mino Rain","Mino Rain","Rains minos on top of the board, scoring big"],
  ["Inversion","Inversion","Inverts the board, scoring big"],
  ["Popcorn","Popcorn","Popcorn spawns under the board, popping to score big"],
  ["Starfall","Starfall","Drop a meteor-like mino formation onto the board"],
  ["Gifting Tree","Gifting Tree","Its christmas time for all! Gifts you powerups and big scores"],
  ["Lucky Spin","Lucky Spin","Gives you a random extra score and multiplies your score randomly"],
  ["Birthday Cake","Birthday Cake","Happy birthday! Gifts you powerups and big scores"],
  ["Elevate","Elevate","Elevate your score with this red&white finisher"]
];
let selectedPowerups=["Lasers","Time Shift","Magnet"], selectedFinisher="none", finisherPageIndex=0, lastHurrahRunning=false, lastHurrahFinishPending=false, lastHurrahPhase="idle";
let shopCatalog = new Map();
let playerInventory = new Map();
let playerPowerupLevels = new Map(POWERUPS.map(([name]) => [name, 1]));
let playerGems = 0;
let shopInventoryReady = false;
let shopBusy = new Set();
const FALLBACK_SHOP_PRICES = {
  "Lasers":1500,"Time Shift":1500,"Magnet":1500,"Multiplier":5000,
  "Three Strikes":6000,"Super Seven":7000,"Amplifier":8000,"Repeater":9000,"Mini Popcorn":10000,"Nuke":11000,"Jubilee Flair":12000,
  "Mino Rain":10000,"Inversion":11000,"Popcorn":12000,"Starfall":13000,
  "Gifting Tree":14000,"Birthday Cake":15000,"Lucky Spin":16777,"Elevate":17000
};
function inventoryCount(itemId) { return Number(playerInventory.get(itemId) || 0); }
function shopPrice(itemId) { return Number(shopCatalog.get(itemId)?.price_coins ?? FALLBACK_SHOP_PRICES[itemId] ?? 0); }
async function loadShopInventory() {
  try {
    const result = await shopRequest("inventory");
    shopCatalog = new Map((result.items || []).map(item => [item.item_id,item]));
    playerInventory = new Map((result.inventory || []).map(item => [item.item_id,Number(item.quantity || 0)]));
    playerPowerupLevels = new Map(POWERUPS.map(([name]) => [name, 1]));
    for (const item of result.powerup_upgrades || []) playerPowerupLevels.set(item.powerup_id, Math.max(1, Math.min(5, Number(item.level) || 1)));
    playerGems = Number(result.wallet?.gems || 0);
    shopInventoryReady = true;
    const coins = $("wallet-coins");
    const gems = $("wallet-gems");
    if (coins && result.wallet) coins.textContent = Number(result.wallet.coins || 0).toLocaleString();
    if (gems && result.wallet) gems.textContent = Number(result.wallet.gems || 0).toLocaleString();
    renderLoadout();
    const openPopup = document.getElementById("powerup-info-popup");
    if (openPopup?.dataset.powerup) openPowerupPopup(openPopup.dataset.powerup);
  } catch (error) {
    console.warn("Mino Blitz: shop inventory unavailable", error);
    shopInventoryReady = false;
    renderLoadout();
  }
}
async function purchaseLoadoutItem(itemId, button, quantity = 1) {
  if (shopBusy.has(itemId)) return;
  shopBusy.add(itemId);
  if (button) { button.disabled = true; button.textContent = "BUYING..."; }
  try {
    const amount = Math.max(1, Math.min(100, Math.floor(Number(quantity) || 1)));
    const result = await shopRequest("purchase_item", {
      purchase_id: crypto.randomUUID(),
      item_id: itemId,
      quantity: amount
    });
    playerInventory.set(itemId,Number(result.purchase?.quantity || (inventoryCount(itemId)+1)));
    if (result.purchase?.wallet) {
      const coins = $("wallet-coins");
      const gems = $("wallet-gems");
      if (coins) coins.textContent = Number(result.purchase.wallet.coins || 0).toLocaleString();
      if (gems) gems.textContent = Number(result.purchase.wallet.gems || 0).toLocaleString();
    } else {
      await refreshWallet();
    }
    renderLoadout();
    if (FINISHERS.some(([id]) => id === itemId) && itemId !== "none") audio.playEffect("purchaseFinisher");
    if ($("finisher-picker") && !$("finisher-picker").hidden) openFinisherPicker();
  } catch (error) {
    alert(error.message || "Could not purchase this item.");
    if (button) { button.disabled = false; button.textContent = "BUY"; }
  } finally {
    shopBusy.delete(itemId);
  }
}
const POWERUP_ICON_FILES = {
  "Lasers":"OriginalPowerupLazers.png",
  "Time Shift":"OriginalPowerupTimeShift.png",
  "Magnet":"OriginalPowerupMagnet.png",
  "Multiplier":"OriginalPowerupMultiplier.png",
  "Three Strikes":"OriginalPowerupThreeStrikes.png",
  "Super Seven":"OriginalPowerupLucky7.png",
  "Amplifier":"OriginalPowerupAmplifier.png",
  "Repeater":"OriginalPowerupRepeater.png",
  "Mini Popcorn":"NewPowerupMiniPopcorn.png",
  "Nuke":"OriginalPowerupNuke.png",
  "Jubilee Flair":"OriginalPowerupJubileeFlair.png"
};
function powerupIconPath(name) {
  const file=encodeURIComponent(POWERUP_ICON_FILES[name] || "");
  return [
    new URL(`${import.meta.env.BASE_URL}assets/powerups/${file}`,window.location.origin).href,
    `https://raw.githubusercontent.com/buenanana/MinoBlitz/main/assets/powerups/${file}`
  ];
}
function makePowerupIcon(name) {
  const img=document.createElement("img");
  img.className="powerup-icon";
  img.alt=`${name} icon`;
  img.loading="eager";
  const sources=powerupIconPath(name);
  let attempt=0;
  img.onerror=()=>{attempt++;if(attempt<sources.length)img.src=sources[attempt];else img.classList.add("powerup-icon-missing");};
  img.src=sources[0];
  return img;
}
function renderPowerupQueue(){
  if (!ui.powerupQueue) return;
  const queued = game.powerupQueue || [];
  const signature = queued.join("\\u0000");
  if (ui.powerupQueue.dataset.signature === signature) return;
  ui.powerupQueue.dataset.signature = signature;
  ui.powerupQueue.innerHTML = "";
  const visible = queued.length > 5 ? queued.slice(0,4) : queued.slice(0,5);
  visible.forEach((name,index) => {
    const tile = document.createElement("div");
    tile.className = "powerup-queue-item";
    tile.title = name;
    tile.setAttribute("aria-label", name);
    tile.append(makePowerupIcon(name));
    ui.powerupQueue.append(tile);
  });
  if (queued.length > 5) {
    const overflow = document.createElement("div");
    overflow.className = "powerup-queue-item powerup-queue-overflow";
    overflow.textContent = `+${queued.length - 4}`;
    overflow.setAttribute("aria-label", `${queued.length - 4} more power-ups`);
    ui.powerupQueue.append(overflow);
  }
}
function powerupUpgradeCost(nextLevel) {
  return ({2:2,3:4,4:7,5:10})[nextLevel] || null;
}
function openPowerupPopup(name) {
  document.getElementById("powerup-info-popup")?.remove();
  const definition=POWERUPS.find(([item])=>item===name);
  if(!definition)return;
  const level=playerPowerupLevels.get(name)||1;
  const overlay=document.createElement("div"); overlay.id="powerup-info-popup"; overlay.dataset.powerup=name; overlay.className="picker-overlay";
  const panel=document.createElement("section"); panel.className="picker-panel powerup-info-panel";
  const close=document.createElement("button"); close.type="button"; close.className="picker-close"; close.textContent="×";
  close.addEventListener("click",()=>overlay.remove());
  const title=document.createElement("h2"); title.textContent=name;
  const description=document.createElement("p"); description.className="powerup-info-description"; description.textContent=definition[1];
  const levelLabel=document.createElement("strong"); levelLabel.className="powerup-info-level"; levelLabel.textContent="CURRENT LEVEL · "+level;
  const effect=document.createElement("p"); effect.className="powerup-info-effect";
  effect.textContent=({
    "Lasers":"Each extra level clears one additional row.",
    "Time Shift":"Each extra level adds one additional second.",
    "Magnet":"Each extra level adds 100 bonus points when it finishes.",
    "Multiplier":"Level 1: +1×. Level 2: +2×. Level 3: +2× or +3× (50% chance). Level 4: +3×. Level 5: +3× or +4× (50% chance).",
    "Three Strikes":"Each extra level adds one additional I piece.",
    "Super Seven":"Each extra level places one additional piece.",
    "Amplifier":"Each extra level adds 250 points to every amplified score burst."
  })[name];
  panel.append(close,title,description,levelLabel,effect);
  overlay.addEventListener("click",event=>{if(event.target===overlay)overlay.remove();});
  panel.addEventListener("click",event=>event.stopPropagation());
  overlay.append(panel); document.body.append(overlay);
}
function openPowerupUpgradeDialog(name) {
  document.getElementById("powerup-upgrade-popup")?.remove();
  const level=playerPowerupLevels.get(name)||1;
  const nextLevel=level+1, cost=powerupUpgradeCost(nextLevel);
  const overlay=document.createElement("div"); overlay.id="powerup-upgrade-popup"; overlay.dataset.powerup=name; overlay.className="picker-overlay";
  const panel=document.createElement("section"); panel.className="picker-panel powerup-upgrade-panel";
  const close=document.createElement("button"); close.type="button"; close.className="picker-close"; close.textContent="×";
  close.addEventListener("click",()=>overlay.remove());
  const title=document.createElement("h2"); title.textContent="UPGRADE "+name.toUpperCase();
  const current=document.createElement("p"); current.className="powerup-info-level"; current.textContent="CURRENT LEVEL · "+level;
  const arrow=document.createElement("div"); arrow.className="powerup-upgrade-arrow"; arrow.textContent=level>=5?"MAX LEVEL":"LEVEL "+level+"  →  LEVEL "+nextLevel;
  const balance=document.createElement("p"); balance.className="powerup-info-effect"; balance.textContent="YOUR GEMS · "+playerGems.toLocaleString();
  const upgrade=document.createElement("button"); upgrade.type="button"; upgrade.className="loadout-play powerup-upgrade-button";
  upgrade.textContent=level>=5?"MAX LEVEL REACHED":"UPGRADE · "+cost+" GEMS";
  upgrade.disabled=level>=5 || !shopInventoryReady || playerGems<cost || shopBusy.has("upgrade:"+name);
  upgrade.addEventListener("click",()=>void upgradePowerup(name,upgrade,overlay));
  panel.append(close,title,current,arrow,balance,upgrade);
  overlay.addEventListener("click",event=>{if(event.target===overlay)overlay.remove();});
  panel.addEventListener("click",event=>event.stopPropagation());
  overlay.append(panel); document.body.append(overlay);
}
async function upgradePowerup(name,button,overlay) {
  const key="upgrade:"+name;
  if(shopBusy.has(key))return;
  shopBusy.add(key); button.disabled=true; button.textContent="UPGRADING...";
  let upgraded=false;
  try {
    const result=await shopRequest("upgrade_powerup",{purchase_id:crypto.randomUUID(),powerup_id:name});
    const upgrade=result.upgrade||{};
    playerPowerupLevels.set(name,Math.max(1,Math.min(5,Number(upgrade.level)||1)));
    if(upgrade.wallet) {
      playerGems=Number(upgrade.wallet.gems||0);
      const gems=$("wallet-gems"); if(gems)gems.textContent=playerGems.toLocaleString();
    } else {
      const wallet=await refreshWallet();
      if(wallet)playerGems=Number(wallet.gems||0);
    }
    upgraded=true;
  } catch(error) {
    alert(error.message||"Could not upgrade this power-up.");
    button.disabled=false;
    button.textContent="UPGRADE";
  } finally {
    shopBusy.delete(key);
  }
  if(upgraded) {
    renderLoadout();
    openPowerupUpgradeDialog(name);
  }
}
function renderLoadout(){
  const tournamentMode = Boolean(pendingTournamentLoadout);
  const allowed = tournamentMode ? new Set(pendingTournamentLoadout.allowed_powerups || []) : null;
  const required = tournamentMode ? tournamentRequiredPowerups : new Set();
  const allowedFinishers = tournamentMode ? new Set(pendingTournamentLoadout.allowed_finishers || ["none"]) : null;
  if (tournamentMode) {
    const requiredFinisher = pendingTournamentLoadout.required_finisher;
    if (requiredFinisher) selectedFinisher = requiredFinisher;
    else if (!allowedFinishers.has(selectedFinisher)) selectedFinisher = [...allowedFinishers][0] || "none";
  }
  const title = $("loadout-title");
  if (title) title.textContent = tournamentMode ? "TOURNAMENT LOADOUT" : pendingBattle ? "BATTLE LOADOUT" : "CHOOSE YOUR POWER-UPS";
  const finisherChoice = document.querySelector(".finisher-choice");
  if (finisherChoice) finisherChoice.hidden = false;
  const finisherButton = $("change-finisher");
  if (finisherButton) {
    finisherButton.disabled = Boolean(tournamentMode && pendingTournamentLoadout.required_finisher);
    finisherButton.textContent = tournamentMode && pendingTournamentLoadout.required_finisher ? "REQUIRED" : "CHANGE";
  }
  if (tournamentMode) {
    selectedPowerups = [...new Set([...(pendingTournamentLoadout.required_powerups || []), ...selectedPowerups.filter(name => allowed.has(name))])].filter(name => allowed.has(name)).slice(0, 3);
  }
  const slots=$("selected-powerups"); slots.innerHTML="";
  for(let i=0;i<3;i++){
    const name=selectedPowerups[i], slot=document.createElement("button");
    slot.type="button"; slot.className="selected-slot"+(name?" filled":"");
    if(name) slot.append(makePowerupIcon(name),document.createTextNode(name)); else slot.textContent="EMPTY";
    slot.addEventListener("click",()=>{if(name && !required.has(name)){selectedPowerups=selectedPowerups.filter(item=>item!==name);audio.playEffect("unequipPowerup");renderLoadout();}});
    slots.append(slot);
  }
  $("selected-finisher-name").textContent=FINISHERS.find(item=>item[0]===selectedFinisher)?.[1].toUpperCase()||"NO FINISHER";
  const list=$("powerup-list"); list.innerHTML="";
  POWERUPS.filter(([name]) => !tournamentMode || allowed.has(name)).forEach(([name,description])=>{
    const row=document.createElement("div"); row.className="powerup-row"+(selectedPowerups.includes(name)?" selected":"");
    row.tabIndex=0; row.setAttribute("role","button");
    const icon=document.createElement("div"); icon.className="powerup-placeholder"; icon.append(makePowerupIcon(name));
    const copy=document.createElement("div"); copy.className="powerup-copy";
    const title=document.createElement("strong"); title.textContent=name;
    const level=document.createElement("small"); level.className="powerup-level-label";
    const personalLevel=playerPowerupLevels.get(name)||1;
    const effectiveLevel=tournamentMode && pendingTournamentLoadout.override_powerup_levels
      ? Number(pendingTournamentLoadout.powerup_level_override)||1 : personalLevel;
    level.textContent="LEVEL "+personalLevel+(effectiveLevel!==personalLevel?" · TOURNAMENT LEVEL "+effectiveLevel:"");
    const desc=document.createElement("small"); desc.textContent=description; copy.append(title,level,desc);
    const supplied = tournamentMode && required.has(name);
    const quantity = inventoryCount(name);
    const owned = supplied || quantity > 0;
    const active=selectedPowerups.includes(name), locked=required.has(name);
    const count=document.createElement("span"); count.className="powerup-count";
    count.textContent = supplied ? "FREE" : !shopInventoryReady ? "…" : quantity > 0 ? "×"+quantity : shopPrice(name).toLocaleString()+" COINS";
    const actions=document.createElement("div"); actions.className="powerup-row-actions";
    const levelUp=document.createElement("button"); levelUp.type="button"; levelUp.className="powerup-level-up";
    levelUp.textContent=personalLevel>=5?"MAX":"LEVEL UP";
    levelUp.disabled=personalLevel>=5 || !shopInventoryReady;
    levelUp.setAttribute("aria-label","Upgrade "+name+" level");
    levelUp.addEventListener("click",event=>{event.stopPropagation();openPowerupUpgradeDialog(name);});
    const help=document.createElement("button"); help.type="button"; help.className="powerup-help";
    help.setAttribute("aria-label","About "+name);
    help.addEventListener("click",event=>{event.stopPropagation();openPowerupPopup(name);});
    actions.append(levelUp,help);
    row.append(icon,copy,count,actions);
    const activate=()=>{
      if(locked || shopBusy.has(name)) return;
      if(owned) {
        if(active) {
          selectedPowerups=selectedPowerups.filter(item=>item!==name);
          audio.playEffect("unequipPowerup");
        } else if(selectedPowerups.length<3) {
          selectedPowerups.push(name);
          audio.playEffect("equipPowerup");
        } else return;
        renderLoadout();
      } else if(shopInventoryReady) {
        void purchaseLoadoutItem(name,null,1);
      }
    };
    row.addEventListener("click",activate);
    row.addEventListener("keydown",event=>{if(event.target!==row)return;if(event.key==="Enter"||event.key===" "){event.preventDefault();activate();}});
    list.append(row);
  });
}
function finisherIconPath(name) {
  const explicitFiles = { none: "None.png", "No Finisher": "None.png", "Birthday Cake": "Birthday Cake.png", "Gifting Tree": "Gifting Tree.png", "Elevate": "Elevate.png" };
  const file = explicitFiles[name] || `${name}.png`;
  const encoded = encodeURIComponent(file);
  return [
    new URL(`${import.meta.env.BASE_URL}assets/finishers/${encoded}`, window.location.origin).href,
    `https://raw.githubusercontent.com/buenanana/MinoBlitz/main/assets/finishers/${encoded}`
  ];
}
function makeFinisherIcon(name, className) {
  const img=document.createElement("img");
  img.className=className;
  img.alt=`${name === "none" ? "No Finisher" : name} icon`;
  img.decoding="async";
  img.loading="eager";
  const sources=finisherIconPath(name);
  let attempt=0;
  img.onerror=()=>{
    attempt++;
    if(attempt<sources.length) img.src=sources[attempt];
    else {
      img.classList.add("finisher-icon-missing");
      console.error("Mino Blitz: could not load finisher icon", name, sources);
    }
  };
  img.src=sources[0];
  return img;
}
function openFinisherPicker(){
  const list=$("finisher-options"); list.replaceChildren();
  const tournamentMode = Boolean(pendingTournamentLoadout);
  const allowed = tournamentMode ? new Set(pendingTournamentLoadout.allowed_finishers || ["none"]) : null;
  const required = tournamentMode ? pendingTournamentLoadout.required_finisher : null;
  const finishers=FINISHERS.filter(([id]) => !tournamentMode || (allowed.has(id) && (!required || required === id)));
  if(!finishers.length) return;
  finisherPageIndex=Math.max(0,Math.min(finisherPageIndex,finishers.length-1));
  const [id,name,description]=finishers[finisherPageIndex];
  const supplied=tournamentMode && required===id;
  const quantity=id==="none"?Infinity:inventoryCount(id);
  const owned=id==="none" || supplied || quantity>0;
  const page=document.createElement("div"); page.className="finisher-page";
  const nav=document.createElement("div"); nav.className="finisher-page-nav";
  const previous=document.createElement("button"); previous.type="button"; previous.className="finisher-page-arrow"; previous.textContent="◀"; previous.disabled=finisherPageIndex===0;
  previous.setAttribute("aria-label","Previous finisher");
  previous.addEventListener("click",()=>{finisherPageIndex--;openFinisherPicker();});
  const pageNumber=document.createElement("span"); pageNumber.className="finisher-page-number"; pageNumber.textContent=(finisherPageIndex+1)+" / "+finishers.length;
  const next=document.createElement("button"); next.type="button"; next.className="finisher-page-arrow"; next.textContent="▶"; next.disabled=finisherPageIndex>=finishers.length-1;
  next.setAttribute("aria-label","Next finisher");
  next.addEventListener("click",()=>{finisherPageIndex++;openFinisherPicker();});
  nav.append(previous,pageNumber,next);
  const art=document.createElement("div"); art.className="finisher-page-art"; art.append(makeFinisherIcon(id,"finisher-page-icon"));
  const title=document.createElement("strong"); title.className="finisher-page-title"; title.textContent=name;
  const desc=document.createElement("p"); desc.className="finisher-page-description"; desc.textContent=description;
  const status=document.createElement("p"); status.className="finisher-page-stock";
  status.textContent=supplied?"FREE FOR THIS TOURNAMENT":id==="none"?"ALWAYS AVAILABLE":shopInventoryReady?(quantity>0?"IN STOCK · "+quantity+" USE"+(quantity===1?"":"S"):"PRICE · "+shopPrice(id).toLocaleString()+" COINS"):"LOADING INVENTORY";
  const action=document.createElement("button"); action.type="button"; action.className="loadout-play finisher-page-action";
  if(required) {
    action.textContent="REQUIRED FOR THIS TOURNAMENT"; action.disabled=true;
  } else if(owned) {
    action.textContent=selectedFinisher===id?"CURRENTLY EQUIPPED":"EQUIP FINISHER";
    action.disabled=selectedFinisher===id;
    action.addEventListener("click",()=>{selectedFinisher=id;audio.playEffect("selectFinisher");$("finisher-picker").hidden=true;renderLoadout();});
  } else {
    action.textContent="BUY ONE USE · "+shopPrice(id).toLocaleString()+" COINS";
    action.disabled=!shopInventoryReady || shopBusy.has(id);
    action.addEventListener("click",()=>void purchaseLoadoutItem(id,action,1));
  }
  page.append(nav,art,title,desc,status,action);
  list.append(page);
  $("finisher-picker").hidden=false;
}
function showLastHurrahFinisher(name) {
  const banner = ui.lastHurrahBanner;
  banner.replaceChildren();
  const icon = makeFinisherIcon(name, "last-hurrah-finisher-icon");
  const label = document.createElement("span");
  label.style.cssText = "display:block;text-align:center;";
  label.textContent = name.toUpperCase();
  banner.append(icon, label);
  banner.hidden = false;
}

function finishLastHurrah() {
  lastHurrahFinishPending = false;
  lastHurrahRunning = false;
  game.gameOver = true;
  game.inLastHurrah = false;
  if (game.finisherUsed && Number.isFinite(game.finisherScoreBaseline)) {
    game.finisherPoints = Math.max(0, game.score - game.finisherScoreBaseline);
  }
  audio.playEffect("timeout");
  render();
  finishRound();
}

function startLastHurrahMinoFall(stage) {
  lastHurrahPhase = stage;
  game.resolveLastHurrahBoard();
  lastHurrahFinishPending = true;
  if (game.cascadeFrames.length > 1) {
    previousFrame = 0;
    render();
    animationId = requestAnimationFrame(gameLoop);
  } else {
    game.cascadeFrames = [];
    setTimeout(completeLastHurrahMinoFall, 1100);
  }
}

const MAP_FINISHER_POWERUPS = ["Lasers", "Time Shift", "Magnet", "Multiplier", "Three Strikes", "Super Seven", "Amplifier", "Repeater", "Mini Popcorn", "Nuke", "Jubilee Flair"];

function animateFinisherMapPowerups() {
  const cells = [];
  for (let y = 0; y < game.powerupBoard.length; y++) {
    for (let x = 0; x < game.powerupBoard[y].length; x++) {
      if (game.powerupBoard[y][x]) cells.push({ x, y });
    }
  }
  if (!cells.length) return Promise.resolve();
  const finalNames = cells.map(() => {
    const pool = game.equippedPowerups?.length ? game.equippedPowerups : MAP_FINISHER_POWERUPS;
    return pool[Math.floor(Math.random() * pool.length)];
  });
  return new Promise(resolve => {
    const started = performance.now();
    const tick = now => {
      const elapsed = now - started;
      if (elapsed >= 2400) {
        cells.forEach((cell, index) => {
          game.powerupBoard[cell.y][cell.x] = finalNames[index];
        });
        render();
        resolve(finalNames);
        return;
      }
      cells.forEach((cell, index) => {
        const offset = Math.floor(elapsed / 100) + index * 3;
        game.powerupBoard[cell.y][cell.x] = MAP_FINISHER_POWERUPS[offset % MAP_FINISHER_POWERUPS.length];
      });
      render();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

async function completeLastHurrahMinoFall() {
  if (lastHurrahPhase === "finisher") {
    // Mino Rain, Popcorn and Inversion have completed their own finale.
    lastHurrahFinishPending = false;
    setTimeout(finishLastHurrah, 950);
    return;
  }
  if (lastHurrahPhase === "starfall") {
    // Starfall's fall and impact are complete. Its cleared map powerups now
    // resolve through the regular queue before Last Hurrah finishes.
    lastHurrahFinishPending = false;
    lastHurrahPhase = "powerups";
    return;
  }
  if (lastHurrahPhase === "first") {
    const hasFinisher = !game.finisherUsed && game.selectedFinisher !== "none";
    if (!hasFinisher) { setTimeout(finishLastHurrah, 1200); return; }
    setTimeout(async () => {
      showLastHurrahFinisher(game.selectedFinisher);
      render();
      // Give the finisher title a moment before the new formation appears.
      await new Promise(resolve => setTimeout(resolve, 900));
      game.applyFinisher(game.selectedFinisher);
      if (game.selectedFinisher === "Popcorn") audio.playEffect("popcornPopping");
      cascadeAnimationActive = false;
      cascadeFrames = [];
      cascadeFrameIndex = 0;
      cascadeFrameElapsed = 0;
      if (game.selectedFinisher === "Starfall") {
        // The map's authored fall and its impact cascade are already queued
        // by applyFinisher. Let them play before draining collected powerups.
        lastHurrahPhase = "starfall";
        lastHurrahFinishPending = true;
      } else if (["Mino Rain", "Popcorn", "Inversion"].includes(game.selectedFinisher)
          && game.cascadeFrames.length > 1) {
        // These redesigned finishers have their own falling/pop/clear sequence.
        // Play it before the round finale instead of discarding the frames.
        lastHurrahPhase = "finisher";
        lastHurrahFinishPending = true;
      } else {
        game.cascadeFrames = [];
        if (game.selectedFinisher === "Birthday Cake" || game.selectedFinisher === "Gifting Tree" || game.selectedFinisher === "Elevate") {
          const randomizedPowerups = await animateFinisherMapPowerups();
          game.queueTriggeredPowerups(randomizedPowerups);
        }
        lastHurrahPhase = "powerups";
      }
      render();
      previousFrame = 0;
      animationId = requestAnimationFrame(gameLoop);
      setTimeout(() => {
        ui.lastHurrahBanner.hidden = true;
      }, 1100);
    }, 900);
    return;
  }
  setTimeout(finishLastHurrah, 1100);
}

function beginLastHurrah(){
  if(lastHurrahRunning||game.gameOver||placementAnimating||cascadeAnimationActive)return;
  lastHurrahRunning=true;
  if(game.timeExpired) game.hardDrop();
  game.collectLastHurrah();
  game.cascadeFrames = [];
  cascadeAnimationActive = false;
  cascadeFrames = [];
  cascadeFrameIndex = 0;
  cascadeFrameElapsed = 0;
  ui.lastHurrahBanner.textContent = "LAST HURRAH!";
  ui.lastHurrahBanner.hidden=false;
  ui.board.classList.add("finisher-impact");
  render();
  setTimeout(()=>{
    ui.lastHurrahBanner.hidden=true;
    ui.board.classList.remove("finisher-impact");
    // Resolve collected power-ups before the first Last Hurrah fall.
    // Any power-up-created cascades must finish before the finale starts.
    lastHurrahPhase = "powerups";
    previousFrame = 0;
    animationId = requestAnimationFrame(gameLoop);
  },900);
}

function gameLoop(timestamp) {
  if (!previousFrame) previousFrame = timestamp;
  const delta = Math.min((timestamp - previousFrame) / 1000, 0.05);
  previousFrame = timestamp;
  const timeBeforePowerup = game.timeLeft;
  if (!cascadeAnimationActive) {
    const activatedPowerup = game.updatePowerupQueue(delta);
    if (activatedPowerup) {
      audio.playEffect("powerupActivate");
      const specificPowerupSounds = {
        "Lasers": "lasers",
        "Magnet": "magnet",
        "Time Shift": "timeShift",
        "Mini Popcorn": "popcornPopping"
      };
      const specificSound = specificPowerupSounds[activatedPowerup];
      if (specificSound) audio.playEffect(specificSound);
    }
  }
  // A time extension during Last Hurrah's pre-cascade power-up phase
  // cancels the finale and returns control to normal gameplay.
  if (lastHurrahRunning && lastHurrahPhase === "powerups" &&
      game.timeLeft > timeBeforePowerup) {
    lastHurrahRunning = false;
    lastHurrahPhase = "idle";
    game.inLastHurrah = false;
    game.disableFrenzy = false;
  }
  if (cascadeAnimationActive) {
    game.updateTimer(delta);
    cascadeFrameElapsed += delta;
    const activeCascadeFrame = cascadeFrames[cascadeFrameIndex];
    const frameDuration = activeCascadeFrame?.holdDuration || (activeCascadeFrame?.clearedRows?.length
      ? 0.5
      : game.superSevenAnimation ? 0.018 : 0.065);
    while (cascadeFrameElapsed >= frameDuration && cascadeAnimationActive) {
      cascadeFrameElapsed -= frameDuration;
      cascadeFrameIndex++;
      for (const sound of game.superSevenSoundEvents || []) {
        if (sound.frame === cascadeFrameIndex) {
          if (sound.index) audio.playLuckySevenLanding(sound.index);
          if (sound.lineClear) audio.playLineClear(sound.lineClear, false);
        }
      }
      for (const sound of game.cascadeSoundEvents || []) {
        if (sound.frame === cascadeFrameIndex) {
          if (sound.lineClear) audio.playLineClear(sound.lineClear, false);
          if (sound.chain) {
            audio.playCascadeCombo(sound.chain);
            showGameText(ui.actionText, `CHAIN ${sound.chain}`, "action-pop");
          }
        }
      }
      if (cascadeFrameIndex >= cascadeFrames.length) {
        cascadeAnimationActive = false;
        cascadeFrames = [];
        game.cascadeFrames = [];
        // Always flush deferred Super Seven points at cascade completion.
        // The scoring method is idempotent, so this is safe for ordinary cascades too.
        game.completeSuperSevenScoring();
        game.superSevenAnimation = false;
        game.superSevenSoundEvents = [];
        game.cascadeSoundEvents = [];
        if (game.powerupBusy) game.powerupBusy = false;
        if (!lastHurrahFinishPending) game.recoverBlockedSpawn();
        placementPiece = null;
        placementBoardSignature = null;
        placementOptions = [];
        allPlacementOptions = [];
        horizontalDirection = 0;
        horizontalCharge = 0;
        repeatClock = 0;
      }
    }
    if (!cascadeAnimationActive && lastHurrahFinishPending) {
      lastHurrahFinishPending = false;
      completeLastHurrahMinoFall();
      if (cascadeAnimationActive || game.gameOver || lastHurrahRunning) return;
    }
  } else if (placementAnimating || game.powerupBusy) game.updateTimer(delta);
  else if (!lastHurrahRunning) game.update(delta);
  if (game.timeExpired && !lastHurrahRunning && !placementAnimating && !cascadeAnimationActive) { beginLastHurrah(); return; }
  if (game.finisherUsed && Number.isFinite(game.finisherScoreBaseline)) {
    game.finisherPoints = Math.max(0, game.score - game.finisherScoreBaseline);
  }
  audio.countdown(game.timeLeft);
  consumeLockAudio();
  render();
  if (lastHurrahRunning && lastHurrahPhase === "powerups" &&
      game.powerupQueue.length === 0 && !cascadeAnimationActive &&
      !game.cascadeFrames.length) {
    startLastHurrahMinoFall("first");
  }
  if (game.gameOver) { audio.playEffect("timeout"); finishRound(); return; }
  animationId = requestAnimationFrame(gameLoop);
}
function initializeRound() {
  activeGameRunId = crypto.randomUUID();
  audio.stopTrack();
  audio.unlock();
  document.body.classList.remove("frenzy-mode");
  audio.lastCountdownSecond = null;
  cancelAnimationFrame(animationId);
  cascadeAnimationActive = false; cascadeFrames = []; cascadeFrameIndex = 0; cascadeFrameElapsed = 0; lastHurrahFinishPending = false; lastHurrahPhase = "idle";
  const tournamentAttempt = activeTournamentAttempt;
  game.equippedPowerups = tournamentAttempt ? [...(tournamentAttempt.selected_powerups || [])] : [...selectedPowerups];
  game.powerupLevels = Object.fromEntries(POWERUPS.map(([name]) => [name,
    tournamentAttempt?.override_powerup_levels
      ? Math.max(1, Math.min(5, Number(tournamentAttempt.powerup_level_override) || 1))
      : (playerPowerupLevels.get(name) || 1)
  ]));
  game.requiredPowerups = tournamentAttempt ? [...(tournamentAttempt.required_powerups || [])] : [];
  game.powerupSpawnMultiplier = tournamentAttempt ? Number(tournamentAttempt.powerup_spawn_multiplier) || 1 : 1;
  game.selectedFinisher = tournamentAttempt ? (tournamentAttempt.selected_finisher || "none") : selectedFinisher;
  game.reset();
  if (tournamentAttempt) game.timeLeft = Math.max(30, Math.min(600, Number(tournamentAttempt.round_time_seconds) || 120));
  if (activeBattle) game.timeLeft = Math.max(30, Math.min(600, Number(activeBattle.round_time_seconds) || 120));
  ui.replay.hidden = false;
  $("tournament-result-status").hidden = true;
  $("tournament-submit-retry").hidden = true;
  previousMultiplier = game.multiplier;
  [ui.actionText, ui.multiplierText, ui.scoreText].forEach(el => { if (el) { el.textContent = ""; el.className = el.className.replace(/\b(action-pop|multiplier-pop|score-pop)\b/g, ""); } });
  ui.actionTextLayer?.querySelectorAll(".score-popup-instance").forEach(el => el.remove());
  lastHurrahRunning=false;
  ui.lastHurrahBanner.hidden=true;
  placementPiece = null; placementBoardSignature = null; placementOptions = []; allPlacementOptions = []; seenPlacementKeys.clear();
  lockFlashPieceId = null; lockFlashUntil = 0;
  previousFrame = 0;
  previousPiece = game.currentPiece;
  horizontalDirection = 0; horizontalCharge = 0; repeatClock = 0; dcdClock = 0;
  resultShown = false;
  ui.pause.hidden = true; ui.results.hidden = true;
  showScreen("game"); render();
}
async function runDoorTransition(prepare, afterOpen) {
  if (transitionBusy) return;
  transitionBusy = true;
  const doors = $("screen-transition");
  doors.hidden = false;
  audio.playEffect("loadingScreen");
  doors.classList.remove("is-opening", "is-closing");
  void doors.offsetWidth;
  doors.classList.add("is-closing");
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  try {
    await wait(440);
    prepare();
    await wait(180);
    doors.classList.remove("is-closing");
    doors.classList.add("is-opening");
    await wait(440);
    doors.hidden = true;
    doors.classList.remove("is-opening");
    if (afterOpen) afterOpen();
  } finally {
    doors.hidden = true;
    doors.classList.remove("is-closing", "is-opening");
    transitionBusy = false;
  }
}
async function runRoundIntro() {
  const token = ++roundIntroToken;
  roundIntroRunning = true;
  const layer = $("round-intro-layer");
  const timeLabel = $("round-intro-time");
  const countLabel = $("round-intro-countdown");
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const stillCurrent = () => token === roundIntroToken && roundIntroRunning;
  const hideIntro = () => { layer.hidden = true; timeLabel.className = "round-intro-time"; countLabel.className = "round-intro-countdown"; };
  const startTime = Math.max(0, game.timeLeft);
  layer.hidden = false;
  timeLabel.textContent = formatTime(startTime);
  countLabel.textContent = "";
  timeLabel.style.left = "50vw"; timeLabel.style.top = "48vh";
  timeLabel.className = "round-intro-time";
  void timeLabel.offsetWidth;
  timeLabel.classList.add("is-visible");
  const appearVoice = audio.playEffect("roundIntroTimeAppear");
  if (appearVoice) {
    await new Promise(resolve => {
      if (appearVoice.ended) resolve();
      else appearVoice.addEventListener("ended", resolve, { once: true });
    });
  }
  await wait(750);
  if (!stillCurrent()) return;
  const timerRect = ui.timer.getBoundingClientRect();
  timeLabel.style.left = (timerRect.left + timerRect.width / 2) + "px";
  timeLabel.style.top = (timerRect.top + timerRect.height / 2) + "px";
  timeLabel.classList.add("is-flying");
  audio.playEffect("roundIntroTimeFly");
  await wait(700);
  if (!stillCurrent()) return;
  timeLabel.classList.remove("is-visible");
  ui.timer.textContent = "0:00";
  await wait(180);
  if (!stillCurrent()) return;
  const countStarted = performance.now();
  await new Promise(resolve => {
    const tick = now => {
      if (!stillCurrent()) { resolve(); return; }
      const progress = Math.min(1, (now - countStarted) / 500);
      ui.timer.textContent = formatTime(startTime * progress);
      if (progress < 1) requestAnimationFrame(tick); else resolve();
    };
    requestAnimationFrame(tick);
  });
  if (!stillCurrent()) return;
  ui.timer.textContent = formatTime(startTime);
  audio.playEffect("roundIntro321");
  for (const numeral of ["3", "2", "1"]) {
    if (!stillCurrent()) return;
    countLabel.textContent = numeral;
    countLabel.className = "round-intro-countdown";
    void countLabel.offsetWidth;
    countLabel.classList.add("is-visible");
    await wait(760);
    if (!stillCurrent()) return;
    countLabel.classList.add("is-exiting");
    await wait(240);
  }
  if (!stillCurrent()) return;
  hideIntro();
  audio.playTrack("game");

  // Let the six-row opening rain finish before gameplay and the clock begin.
  const rainFrames = game.createInitialMinoRain();
  cascadeFrames = rainFrames;
  cascadeFrameIndex = 0;
  cascadeFrameElapsed = 0;
  cascadeAnimationActive = true;
  await new Promise(resolve => {
    let lastFrame = 0;
    const animateRain = timestamp => {
      if (!stillCurrent()) {
        cascadeAnimationActive = false;
        cascadeFrames = [];
        game.cascadeFrames = [];
        resolve();
        return;
      }
      if (!lastFrame) lastFrame = timestamp;
      const elapsed = timestamp - lastFrame;
      if (elapsed >= 30) {
        lastFrame = timestamp - (elapsed % 30);
        cascadeFrameIndex++;
        if (cascadeFrameIndex >= rainFrames.length) {
          cascadeFrameIndex = rainFrames.length - 1;
          cascadeAnimationActive = false;
          cascadeFrames = [];
          game.cascadeFrames = [];
          render();
          resolve();
          return;
        }
      }
      cascadeFrameElapsed = Math.min(1, (timestamp - lastFrame) / 30) * 0.065;
      render();
      requestAnimationFrame(animateRain);
    };
    requestAnimationFrame(animateRain);
  });
  if (!stillCurrent()) return;
  cascadeAnimationActive = false;
  cascadeFrames = [];
  game.cascadeFrames = [];
  render();
  roundIntroRunning = false;
  previousFrame = 0;
  animationId = requestAnimationFrame(gameLoop);
}

async function startRound() {
  if (!shopInventoryReady) await loadShopInventory();
  runDoorTransition(initializeRound, () => { runRoundIntro(); });
}
function startTournamentRound(tournament, attempt) {
  activeTournamentAttempt = { tournament, ...attempt, submitted: false, submitting: false };
  pendingTournamentLoadout = null;
  tournamentRequiredPowerups = new Set();
  if (savedNormalPowerups) selectedPowerups = savedNormalPowerups;
  if (savedNormalFinisher) selectedFinisher = savedNormalFinisher;
  savedNormalPowerups = null;
  savedNormalFinisher = null;
  $("loadout-play").disabled = false;
  $("loadout-play").textContent = "PLAY ▶";
  startRound();
}
function openBattleSeekLoadout() {
  pendingBattleSeek = true;
  pendingBattle = null;
  pendingTournamentLoadout = null;
  activeTournamentAttempt = null;
  tournamentRequiredPowerups = new Set();
  $("loadout-title").textContent = "BATTLE SEEK LOADOUT";
  $("loadout-play").textContent = "PLAY ▶";
  $("loadout-play").disabled = false;
  renderLoadout();
  void loadShopInventory();
  void refreshWallet();
  showScreen("loadout");
}
function openBattleLoadout(battle) {
  pendingBattle = battle;
  pendingTournamentLoadout = null;
  activeTournamentAttempt = null;
  tournamentRequiredPowerups = new Set();
  $("loadout-title").textContent = "BATTLE LOADOUT";
  $("loadout-play").textContent = "PLAY BATTLE ▶";
  $("loadout-play").disabled = false;
  renderLoadout();
  void loadShopInventory();
  void refreshWallet();
  showScreen("loadout");
}
function openTournamentLoadout(tournament) {
  const allowed = tournament.allowed_powerups || [];
  const required = tournament.required_powerups || [];
  const allowedFinishers = tournament.allowed_finishers || ["none"];
  if (!allowedFinishers.length || (tournament.required_finisher && !allowedFinishers.includes(tournament.required_finisher))) {
    alert("This tournament has invalid finisher rules and cannot be entered yet.");
    return;
  }
  if (required.length > 3) {
    alert("This tournament requires more than the three available power-up slots. It cannot be entered yet.");
    return;
  }
  savedNormalPowerups = [...selectedPowerups];
  savedNormalFinisher = selectedFinisher;
  pendingTournamentLoadout = tournament;
  tournamentRequiredPowerups = new Set(required);
  selectedPowerups = [...new Set([...required, ...selectedPowerups.filter(name => allowed.includes(name))])].filter(name => allowed.includes(name)).slice(0, 3);
  selectedFinisher = tournament.required_finisher || (allowedFinishers.includes(selectedFinisher) ? selectedFinisher : allowedFinishers[0]);
  $("loadout-play").textContent = "START TOURNAMENT ▶";
  renderLoadout();
  void loadShopInventory();
  void refreshWallet();
  showScreen("loadout");
}
async function beginSelectedRound() {
  if (pendingBattleSeek) {
    pendingBattleSeek = false;
    activeBattleSeekRound = true;
    $("loadout-play").disabled = false;
    $("loadout-play").textContent = "PLAY ▶";
    startRound();
    return;
  }
  if (pendingBattle) {
    const button = $("loadout-play");
    button.disabled = true;
    button.textContent = "STARTING BATTLE...";
    activeBattle = { ...pendingBattle, id: pendingBattle.id || pendingBattle.battle_id, submitted: false, submitting: false };
    pendingBattle = null;
    activeTournamentAttempt = null;
    pendingTournamentLoadout = null;
    tournamentRequiredPowerups = new Set();
    button.disabled = false;
    button.textContent = "PLAY ▶";
    startRound();
    return;
  }
  if (!pendingTournamentLoadout) {
    startRound();
    return;
  }
  const tournament = pendingTournamentLoadout;
  const selected = [...selectedPowerups];
  if ((tournament.required_powerups || []).some(name => !selected.includes(name))) {
    alert("All required power-ups must be selected.");
    return;
  }
  const allowedFinishers = tournament.allowed_finishers || ["none"];
  if (!allowedFinishers.includes(selectedFinisher) || (tournament.required_finisher && selectedFinisher !== tournament.required_finisher)) {
    alert("Choose a finisher permitted by this tournament.");
    return;
  }
  const button = $("loadout-play");
  button.disabled = true;
  button.textContent = "STARTING...";
  try {
    const result = await tournamentRequest("start_attempt", { tournament_id: tournament.id });
    if (!result.attempt?.attempt_id) throw new Error("The server did not return a valid tournament attempt.");
    startTournamentRound(tournament, { ...tournament, ...result.attempt, selected_powerups: selected, selected_finisher: selectedFinisher });
  } catch (error) {
    alert(error.message || "Could not start this tournament attempt.");
    button.disabled = false;
    button.textContent = "START TOURNAMENT ▶";
  }
}
function pauseRound() {
  if (roundIntroRunning) return;
  game.togglePause();
  ui.pause.hidden = !game.paused;
  if (!game.paused) {
    previousFrame = 0;
    animationId = requestAnimationFrame(gameLoop);
  } else cancelAnimationFrame(animationId);
}
function initializeHome() {
  roundIntroRunning = false;
  roundIntroToken++;
  const introLayer = $("round-intro-layer");
  if (introLayer) introLayer.hidden = true;
  document.body.classList.remove("frenzy-mode");
  cancelAnimationFrame(animationId);
  horizontalDirection = 0;
  ui.pause.hidden = true; ui.results.hidden = true;
  showScreen("home");
  activeTournamentAttempt = null;
  activeBattle = null;
  pendingBattle = null;
  pendingTournamentLoadout = null;
  tournamentRequiredPowerups = new Set();
  if (savedNormalPowerups) selectedPowerups = savedNormalPowerups;
  if (savedNormalFinisher) selectedFinisher = savedNormalFinisher;
  savedNormalPowerups = null;
  savedNormalFinisher = null;
  $("loadout-play").disabled = false;
  $("loadout-play").textContent = "PLAY ▶";
  $("loadout-title").textContent = "CHOOSE YOUR POWER-UPS";
}
function returnHome() {
  runDoorTransition(initializeHome, () => audio.playTrack("menu"));
}
function renderSettings() {
  const list = $("keybind-list");
  list.innerHTML = "";
  ACTIONS.forEach(action => {
    const row = document.createElement("div");
    row.className = "bind-row";
    const label = document.createElement("span");
    label.textContent = actionLabels[action];
    const button = document.createElement("button");
    button.className = "bind-button";
    button.textContent = waitingForBind === action ? "PRESS A KEY..." : displayKey(settings.keys[action]);
    button.addEventListener("click", () => { waitingForBind = action; renderSettings(); });
    row.append(label, button); list.append(row);
  });

  const enabled = $("audio-enabled");
  const music = $("music-volume");
  const effects = $("effects-volume");
  const reducedFlashing = $("reduced-flashing");
  enabled.checked = settings.audio.enabled;
  music.value = settings.audio.music;
  effects.value = settings.audio.effects;
  $("music-volume-value").textContent = settings.audio.music + "%";
  $("effects-volume-value").textContent = settings.audio.effects + "%";
  reducedFlashing.checked = settings.reducedFlashing;
  enabled.onchange = () => {
    settings.audio.enabled = enabled.checked;
    audio.setMuted(!enabled.checked);
    saveSettings();
  };
  music.oninput = () => {
    settings.audio.music = Number(music.value);
    $("music-volume-value").textContent = settings.audio.music + "%";
    audio.setMusicVolume(settings.audio.music / 100);
    saveSettings(false);
  };
  effects.oninput = () => {
    settings.audio.effects = Number(effects.value);
    $("effects-volume-value").textContent = settings.audio.effects + "%";
    audio.setEffectsVolume(settings.audio.effects / 100);
    saveSettings(false);
  };
  reducedFlashing.onchange = () => {
    settings.reducedFlashing = reducedFlashing.checked;
    document.body.classList.toggle("reduced-flashing", settings.reducedFlashing);
    saveSettings();
  };
}
const actionLabels = { hold:"Hold piece", cycle:"Cycle placements", place1:"Placement 1", place2:"Placement 2", place3:"Placement 3", place4:"Placement 4", pause:"Pause" };
function displayKey(key) {
  if (key === " ") return "Space";
  if (key.startsWith("Arrow")) return key.replace("Arrow", "");
  return key.length === 1 ? key.toUpperCase() : key;
}

$("bonus-spin-button-home").addEventListener("click",openBlitzSpin);
$("bonus-back").addEventListener("click",()=>showScreen("home"));
$("bonus-spin-button").addEventListener("click",spinBlitzWheel);
$("bonus-use-all-button").addEventListener("click",useAllBlitzTickets);
renderBonusBoard();
ui.play.addEventListener("click",()=>{pendingTournamentLoadout=null;tournamentRequiredPowerups=new Set();$("loadout-play").disabled=false;$("loadout-play").textContent="PLAY ▶";renderLoadout();void refreshWallet();void loadShopInventory();showScreen("loadout");});
$("loadout-back").addEventListener("click",()=>{if(pendingBattleSeek){pendingBattleSeek=false;$("loadout-title").textContent="CHOOSE YOUR POWER-UPS";$("loadout-play").textContent="PLAY ▶";$("battles-screen").hidden=false;$("home-screen").hidden=true;$("loadout-screen").hidden=true;}else if(pendingTournamentLoadout){pendingTournamentLoadout=null;tournamentRequiredPowerups=new Set();if(savedNormalPowerups)selectedPowerups=savedNormalPowerups;if(savedNormalFinisher)selectedFinisher=savedNormalFinisher;savedNormalPowerups=null;savedNormalFinisher=null;$("loadout-play").disabled=false;$("loadout-play").textContent="PLAY ▶";renderLoadout();$("tournament-screen").hidden=false;$("home-screen").hidden=true;$("loadout-screen").hidden=true;}else showScreen("home");});
$("loadout-play").addEventListener("click",beginSelectedRound);
$("change-finisher").addEventListener("click",openFinisherPicker);
$("close-finisher-picker").addEventListener("click",()=>$("finisher-picker").hidden=true);
renderLoadout();
document.addEventListener("click", event => {
  const button = event.target.closest("button");
  if (button && !button.classList.contains("selected-slot") && button.id !== "hold-button" && button.id !== "cycle-button") audio.playEffect("buttonPress");
});
document.addEventListener("pointerdown", () => {
  audio.unlock();
  if (!ui.home.hidden && audio.trackName !== "menu") audio.playTrack("menu");
}, { once: true });

// Keep the arcade splash visible while every current game asset is fetched.
async function preloadInitialAssets() {
  const overlay = $("asset-loading-screen");
  const bar = $("asset-loading-progress");
  const count = $("asset-loading-count");
  const message = $("asset-loading-message");
  const assets = [
    "assets/321.wav",
    "assets/AllClear.wav",
    "assets/LAST_10_SEC_CLICK.wav",
    "assets/MenuMusic.mp3",
    "assets/OriginalGameBackgroundBlue.png",
    "assets/OriginalGameBackgroundFrenzy.png",
    "assets/Piece-Lock.mp3",
    "assets/StandardButton_Green_Small.png",
    "assets/Tspin.mp3",
    "assets/button-grey.png",
    "assets/button-orange.png",
    "assets/coins.png",
    "assets/cycle.wav",
    "assets/finisher-maps/birthdaycake.json",
    "assets/finisher-maps/giftingtree.json",
    "assets/finisher-maps/starfall.json",
    "assets/finisher-maps/corolla.json",
    "assets/finishers/Birthday Cake.png",
    "assets/finishers/Gifting Tree.png",
    "assets/finishers/Inversion.png",
    "assets/finishers/Lucky Spin.png",
    "assets/finishers/Mino Rain.png",
    "assets/finishers/None.png",
    "assets/finishers/Popcorn.png",
    "assets/finishers/Starfall.png",
    "assets/finishers/Elevate.png",
    "assets/hold.wav",
    "assets/popcorn-popping.wav",
    "assets/loading_curtain.png",
    "assets/loadingscreen.wav",
    "assets/logo.png",
    "assets/mino-frenzy.png",
    "assets/mino.png",
    "assets/minos/coin_mino.png",
    "assets/minos/mino-blue.png",
    "assets/minos/mino-cyan.png",
    "assets/minos/mino-frenzy.png",
    "assets/minos/mino-green.png",
    "assets/minos/mino-orange.png",
    "assets/minos/mino-purple.png",
    "assets/minos/mino-red.png",
    "assets/minos/mino-white.png",
    "assets/minos/mino-yellow.png",
    "assets/minos/unpopped-popcorn-mino.png",
    "assets/minos/popped-popcorn-mino.png",
    "assets/minos/repeater-effect.png",
    "assets/lineclear/double.mp3",
    "assets/lineclear/quad.mp3",
    "assets/lineclear/quadplus.mp3",
    "assets/lineclear/single.mp3",
    "assets/lineclear/triple.mp3",
    "assets/powerups/OriginalPowerupAmplifier.png",
    "assets/powerups/OriginalPowerupRepeater.png",
    "assets/powerups/OriginalPowerupAmplifier.png",
    "assets/powerups/NewPowerupMiniPopcorn.png",
    "assets/minos/popped-popcorn-mino.png",
    "assets/powerups/OriginalPowerupLazers.png",
    "assets/powerups/OriginalPowerupLucky7.png",
    "assets/powerups/OriginalPowerupMagnet.png",
    "assets/powerups/OriginalPowerupMultiplier.png",
    "assets/powerups/OriginalPowerupThreeStrikes.png",
    "assets/powerups/OriginalPowerupTimeShift.png",
    "assets/superseven/SFX_Lucky7_Mino_land_1.mp3",
    "assets/superseven/SFX_Lucky7_Mino_land_2.mp3",
    "assets/superseven/SFX_Lucky7_Mino_land_3.mp3",
    "assets/superseven/SFX_Lucky7_Mino_land_4.mp3",
    "assets/superseven/SFX_Lucky7_Mino_land_5.mp3",
    "assets/superseven/SFX_Lucky7_Mino_land_6.mp3",
    "assets/superseven/SFX_Lucky7_Mino_land_7.mp3",
    "assets/time_out.wav",
    "assets/timeanim_sequence_1.wav",
    "assets/timeanim_sequence_2.wav",
    "assets/topout.wav"
  ];
  let loaded = 0;
  let failed = 0;
  const total = assets.length;
  const update = () => {
    const percent = Math.round(loaded / total * 100);
    bar.style.width = percent + "%";
    count.textContent = percent + "%";
    message.textContent = loaded === total
      ? (failed ? "Arena ready with missing assets" : "Arena ready!")
      : `Loading assets... ${loaded} / ${total}`;
  };
  update();

  await Promise.all(assets.map(path => new Promise(resolve => {
    const url = new URL(`../${path}`, import.meta.url).href;
    const isImage = /\\.(png|jpe?g|webp|gif|svg)$/i.test(path);
    const finish = (ok) => {
      if (ok === false) failed++;
      loaded++;
      update();
      resolve();
    };

    if (isImage) {
      const image = new Image();
      let settled = false;
      const done = (ok) => {
        if (settled) return;
        settled = true;
        finish(ok);
      };
      image.onload = () => {
        if (image.decode) image.decode().then(() => done(true)).catch(() => done(true));
        else done(true);
      };
      image.onerror = () => done(false);
      image.src = url;
      if (image.complete && image.naturalWidth) done(true);
      return;
    }

    fetch(url, { cache: "force-cache" })
      .then(response => {
        if (!response.ok) throw new Error(`Asset request failed: ${response.status}`);
        return response.arrayBuffer();
      })
      .then(() => finish(true))
      .catch(() => finish(false));
  })));

  await new Promise(resolve => setTimeout(resolve, 650));
  overlay.classList.add("is-loaded");
  await new Promise(resolve => setTimeout(resolve, 420));
  overlay.hidden = true;
}
void preloadInitialAssets();
document.addEventListener("pointerdown", () => {
  audio.unlock();
  if (!ui.home.hidden && !ui.settings.hidden && audio.trackName !== "menu") audio.playTrack("menu");
}, { once: true });
ui.cycleButton.addEventListener("click", cyclePlacement);
$("hold-button").addEventListener("click", () => pressAction("hold"));
ui.replay.addEventListener("click", startRound);
ui.pauseButton.addEventListener("click", pauseRound);
ui.resume.addEventListener("click", pauseRound);
ui.quit.addEventListener("click", returnHome);
ui.homeButton.addEventListener("click", returnHome);
$("tournament-submit-retry").addEventListener("click", () => { if (activeTournamentAttempt) void submitTournamentResult(activeTournamentAttempt); });
$("battle-submit-retry").addEventListener("click", () => { if (activeBattle) void submitBattleResult(activeBattle); });
ui.howTo.addEventListener("click", () => { ui.help.hidden = false; });
ui.closeHelp.addEventListener("click", () => { ui.help.hidden = true; });
ui.settingsButton.addEventListener("click", () => { ui.settings.hidden = false; renderSettings(); });
ui.closeSettings.addEventListener("click", () => { ui.settings.hidden = true; waitingForBind = null; });
$("reset-settings-button").addEventListener("click", () => {
  settings = defaultSettings();
  waitingForBind = null;
  audio.setMusicVolume(settings.audio.music / 100);
  audio.setEffectsVolume(settings.audio.effects / 100);
  audio.setMuted(!settings.audio.enabled);
  document.body.classList.toggle("reduced-flashing", settings.reducedFlashing);
  saveSettings();
});

// Placement ghosts are the touch controls; no separate numbered buttons.

window.addEventListener("keydown", event => {
  if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable="true"], [role="textbox"]')) return;
  if (roundIntroRunning) { event.preventDefault(); return; }
  if (transitionBusy) { event.preventDefault(); return; }
  if (waitingForBind) {
    event.preventDefault();
    settings.keys[waitingForBind] = event.key;
    waitingForBind = null; saveSettings(); return;
  }
  if (event.repeat) return;
  const action = ACTIONS.find(name => settings.keys[name].toLowerCase() === event.key.toLowerCase());
  if (action) { event.preventDefault(); pressAction(action); }
});
window.addEventListener("keyup", event => {
  if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable="true"], [role="textbox"]')) return;
  if (roundIntroRunning) return;
  const action = ACTIONS.find(name => settings.keys[name].toLowerCase() === event.key.toLowerCase());
  if (action) releaseAction(action);
});
window.addEventListener("blur", () => { horizontalDirection = 0; });

ui.board.addEventListener("pointerdown", event => {
  if (cascadeAnimationActive || game.powerupBusy || placementAnimating || game.paused || game.gameOver || game.inLastHurrah || game.timeExpired || !placementOptions.length) return;
  event.preventDefault();
  const rect = ui.board.getBoundingClientRect();
  const px = (event.clientX - rect.left) * (ui.board.width / rect.width);
  const py = (event.clientY - rect.top) * (ui.board.height / rect.height);
  const cellW = ui.board.width / BOARD_WIDTH;
  const cellH = ui.board.height / BOARD_VISIBLE_HEIGHT;
  const boardX = Math.floor(px / cellW);
  const boardY = Math.floor(py / cellH) + BUFFER_ROWS;

  // Tapping any occupied cell selects its entire ghost placement.
  for (let i = placementOptions.length - 1; i >= 0; i--) {
    const option = placementOptions[i];
    const localX = boardX - option.x;
    const localY = boardY - option.y;
    if (localY >= 0 && localY < option.shape.length
      && localX >= 0 && localX < option.shape[localY].length
      && option.shape[localY][localX]) {
      choosePlacement(i);
      return;
    }
  }
});

renderSettings();
void initOnlineProfile().then(loadShopInventory);
initTournamentUI(openTournamentLoadout, openBattleLoadout, openBattleSeekLoadout);
updateBestScore();
showScreen("home");
audio.playTrack("menu");
