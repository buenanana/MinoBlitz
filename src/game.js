// STACK BLITZ GAME ENGINE
import birthdayCakeMap from "../assets/finisher-maps/birthdaycake.json";
import giftingTreeMap from "../assets/finisher-maps/giftingtree.json";
import starfallMap from "../assets/finisher-maps/starfall.json";
import corollaMap from "../assets/finisher-maps/corolla.json";
// Game rules live here. Visual styling belongs in style.css and index.html.

export const BOARD_WIDTH = 10;
export const BOARD_VISIBLE_HEIGHT = 20;
export const BUFFER_ROWS = 20;
export const BOARD_HEIGHT = BOARD_VISIBLE_HEIGHT + BUFFER_ROWS;
export const ROUND_LENGTH_SECONDS = 120;

const LOCK_DELAY_SECONDS = 0.5;
const PLACEMENT_LIMIT = 4;
const MAX_LOCK_RESETS = 15;

// SRS uses fixed square rotation boxes so every piece keeps its proper pivot.
const PIECES = [
  {
    name: "I", color: "#35d7ed",
    shape: [
      [0, 0, 0, 0],
      [1, 1, 1, 1],
      [0, 0, 0, 0],
      [0, 0, 0, 0]
    ]
  },
  { name: "O", color: "#ffd34e", shape: [[1, 1], [1, 1]] },
  {
    name: "T", color: "#b36bff",
    shape: [[0, 1, 0], [1, 1, 1], [0, 0, 0]]
  },
  {
    name: "S", color: "#64df83",
    shape: [[0, 1, 1], [1, 1, 0], [0, 0, 0]]
  },
  {
    name: "Z", color: "#ff647c",
    shape: [[1, 1, 0], [0, 1, 1], [0, 0, 0]]
  },
  {
    name: "J", color: "#568bff",
    shape: [[1, 0, 0], [1, 1, 1], [0, 0, 0]]
  },
  {
    name: "L", color: "#ff9b45",
    shape: [[0, 0, 1], [1, 1, 1], [0, 0, 0]]
  }
];

// SRS kick coordinates use positive Y = up.
// The engine converts that to canvas coordinates when testing a kick.
const JLSTZ_KICKS = {
  "0>1": [[0,0],[-1,0],[-1,1],[0,-2],[-1,-2]],
  "1>0": [[0,0],[1,0],[1,-1],[0,2],[1,2]],
  "1>2": [[0,0],[1,0],[1,-1],[0,2],[1,2]],
  "2>1": [[0,0],[-1,0],[-1,1],[0,-2],[-1,-2]],
  "2>3": [[0,0],[1,0],[1,1],[0,-2],[1,-2]],
  "3>2": [[0,0],[-1,0],[-1,-1],[0,2],[-1,2]],
  "3>0": [[0,0],[-1,0],[-1,-1],[0,2],[-1,2]],
  "0>3": [[0,0],[1,0],[1,1],[0,-2],[1,-2]]
};

const I_KICKS = {
  "0>1": [[0,0],[-2,0],[1,0],[-2,-1],[1,2]],
  "1>0": [[0,0],[2,0],[-1,0],[2,1],[-1,-2]],
  "1>2": [[0,0],[-1,0],[2,0],[-1,2],[2,-1]],
  "2>1": [[0,0],[1,0],[-2,0],[1,-2],[-2,1]],
  "2>3": [[0,0],[2,0],[-1,0],[2,1],[-1,-2]],
  "3>2": [[0,0],[-2,0],[1,0],[-2,-1],[1,2]],
  "3>0": [[0,0],[1,0],[-2,0],[1,2],[-2,-1]],
  "0>3": [[0,0],[-1,0],[2,0],[-1,2],[2,-1]]
};

const copyShape = shape => shape.map(row => [...row]);
const emptyBoard = () =>
  Array.from({ length: BOARD_HEIGHT }, () => Array(BOARD_WIDTH).fill(null));

function rotateMatrix(shape, direction) {
  const size = shape.length;
  const rotated = Array.from({ length: size }, () => Array(size).fill(0));

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (direction === 1) rotated[x][size - 1 - y] = shape[y][x];
      else rotated[size - 1 - x][y] = shape[y][x];
    }
  }
  return rotated;
}

function shuffledBag() {
  const bag = [...PIECES];
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [bag[i], bag[j]] = [bag[j], bag[i]];
  }
  return bag;
}

export class GameEngine {
  constructor() {
    this.reset();
  }

  reset() {
    this.board = emptyBoard();
    this.coinBoard = emptyBoard();
    this.powerupBoard = emptyBoard();
    this.repeaterBoard = emptyBoard();
    this.shinyBoard = emptyBoard();
    this.jubileeFlairActive = false;
    this.jubileeMinosPlaced = 0;
    this.pieceIdBoard = emptyBoard();
    this.nextPieceId = 1;
    this.score = 0;
    this.scoreFirst30 = 0;
    this.lines = 0;
    this.combo = -1;
    this.backToBack = false;
    this.multiplier = 1;
    this.frenzyMeter = 0;
    this.frenzy = false;
    this.frenzyNoClear = 0;
    this.frenzyPieceCounter = 0;
    this.frenzyRowIds = new Set();
    this.frenzyPlacedPieceIds = new Set();
    this.clearedLineAnimations = [];
    this.preClearPieceIdBoardForAnimation = null;
    this.cascadeFrames = [];
    this.cascadeSoundEvents = [];
    this.superSevenSoundEvents = [];
    this.cascadeCombos = 0;
    this.actionEvents = [];
    this.scoreEvents = [];
    this.lastClearedLineY = null;
    this.coins = 0;
    this.powerupsUsed = [];
    this.tSpins = 0;
    this.requiredPowerupQueue = [...(this.requiredPowerups || [])];
    this.powerupSpawnMultiplier = Number.isFinite(Number(this.powerupSpawnMultiplier)) ? Number(this.powerupSpawnMultiplier) : 1;
    this.finisherPoints = 0;
    this.pendingTriggeredPowerups = [];
    this.pendingNukeOrigins = [];
    this.powerupQueue = [];
    this.powerupQueueOrigins = [];
    this.lastNukeOrigin = null;
    this.starfallImpactPending = false;
    this.powerupQueueDelay = 0;
    this.powerupBusy = false;
    this.amplifierNext = false;
    this.threeStrikes = 0;
    this.equippedPowerups = this.equippedPowerups || [];
    this.powerupLevels = this.powerupLevels || {};
    this.selectedFinisher = this.selectedFinisher || "none";
    this.finisherUsed = false;
    this.lastHurrahCount = 0;
    this.inLastHurrah = false;
    this.disableFrenzy = false;
    this.timeLeft = ROUND_LENGTH_SECONDS;
    this.timeExpired = false;
    this.gameOver = false;
    this.paused = false;
    this.dropTimer = 0;
    this.lockTimer = 0;
    this.lockResets = 0;
    this.bag = [];
    this.queue = [];
    this.holdPiece = null;
    this.holdUsed = false;
    this.lastMoveWasRotation = false;
    this.lastKickIndex = -1;
    this.lastLockEvent = null;
    this.fillQueue();
    this.currentPiece = this.takeNextPiece();
  }

  createInitialMinoRain() {
    // Six connected garbage-style rows fall in together. Every mino gets
    // its own random standard color, while all rows share the same well.
    const well = Math.floor(Math.random() * BOARD_WIDTH);
    let extraHole = Math.floor(Math.random() * (BOARD_WIDTH - 1));
    if (extraHole >= well) extraHole++;
    const colors = ["#35d7ed", "#ffd34e", "#b36bff", "#64df83", "#ff647c", "#568bff", "#ff9b45"];
    const rows = Array.from({ length: 6 }, (_, rowIndex) =>
      Array.from({ length: BOARD_WIDTH }, (_, x) => {
        if (x === well || (rowIndex === 0 && x === extraHole)) return null;
        return colors[Math.floor(Math.random() * colors.length)];
      })
    );
    const rowIds = rows.map(() => this.nextPieceId++);
    const frames = [];
    const startY = 0;
    const endY = BOARD_HEIGHT - rows.length;

    for (let step = 0; step <= endY - startY; step++) {
      const board = emptyBoard();
      const pieceIdBoard = emptyBoard();
      rows.forEach((row, rowIndex) => {
        const y = startY + step + rowIndex;
        row.forEach((color, x) => {
          if (!color) return;
          board[y][x] = color;
          pieceIdBoard[y][x] = rowIds[rowIndex];
        });
      });
      frames.push({
        board,
        pieceIdBoard,
        coinBoard: emptyBoard(),
        powerupBoard: emptyBoard(),
        repeaterBoard: emptyBoard(), shinyBoard: emptyBoard(),
        frenzyRowIds: new Set(),
        clearedRows: []
      });
    }

    const finalFrame = frames[frames.length - 1];
    this.board = finalFrame.board.map(row => [...row]);
    this.pieceIdBoard = finalFrame.pieceIdBoard.map(row => [...row]);
    this.coinBoard = emptyBoard();
    this.powerupBoard = emptyBoard();
    this.repeaterBoard = emptyBoard();
    this.shinyBoard = emptyBoard();
    this.cascadeFrames = frames;
    return frames;
  }

  fillQueue() {
    while (this.queue.length < 6) {
      if (!this.bag.length) this.bag = shuffledBag();
      const template = this.bag.pop();
      this.queue.push({
        name: template.name,
        color: template.color,
        shape: copyShape(template.shape)
      });
    }
  }

  makePiece(template) {
    if (this.threeStrikes > 0) {
      template = PIECES.find(piece => piece.name === "I");
      this.threeStrikes--;
    }
    const shape = copyShape(template.shape);
    const availablePowerups = this.equippedPowerups || [];
    const requiredPowerup = this.requiredPowerupQueue?.shift() || null;
    const spawnChance = Math.min(1, 0.16 * Math.max(0, Number(this.powerupSpawnMultiplier) || 1));
    const powerup = requiredPowerup || template.powerup || (availablePowerups.length && Math.random() < spawnChance
      ? availablePowerups[Math.floor(Math.random() * availablePowerups.length)]
      : null);
    const coin = !powerup && Math.random() < (1 - Math.pow(0.975, 4));
    const piece = {
      name: template.name,
      color: template.color,
      shape,
      powerup,
      coin,
      pieceId: this.nextPieceId++,
      rotation: 0,
      x: Math.floor((BOARD_WIDTH - shape.length) / 2),
      // Spawn in the hidden buffer, then step down once as Guideline games do.
      y: template.name === "I" ? 17 : 18
    };

    piece.y++;
    this.lockTimer = 0;
    this.lockResets = 0;
    this.dropTimer = 0;
    return piece;
  }

  takeNextPiece() {
    const piece = this.makePiece(this.queue.shift());
    this.fillQueue();
    return piece;
  }

  collides(piece, dx = 0, dy = 0, shape = piece.shape) {
    for (let row = 0; row < shape.length; row++) {
      for (let col = 0; col < shape[row].length; col++) {
        if (!shape[row][col]) continue;
        const x = piece.x + col + dx;
        const y = piece.y + row + dy;

        if (x < 0 || x >= BOARD_WIDTH || y >= BOARD_HEIGHT) return true;
        if (y >= 0 && this.board[y][x]) return true;
      }
    }
    return false;
  }

  isGrounded(piece = this.currentPiece) {
    return this.collides(piece, 0, 1);
  }

  resetLockAfterPlayerMove(wasGrounded) {
    if (wasGrounded && this.lockResets < MAX_LOCK_RESETS) {
      this.lockTimer = 0;
      this.lockResets++;
    }

    // A piece that moves off a ledge is airborne again.
    if (!this.isGrounded()) this.lockTimer = 0;
  }

  move(direction) {
    if (this.gameOver || this.paused || this.powerupBusy) return false;
    const wasGrounded = this.isGrounded();

    if (this.collides(this.currentPiece, direction, 0)) return false;
    this.currentPiece.x += direction;
    this.lastMoveWasRotation = false;
    this.lastKickIndex = -1;
    this.resetLockAfterPlayerMove(wasGrounded);
    return true;
  }

  rotate(direction = 1) {
    if (this.gameOver || this.paused || this.powerupBusy) return false;

    const piece = this.currentPiece;
    const wasGrounded = this.isGrounded();

    // O has no visible rotation or wall-kick movement in standard SRS.
    if (piece.name === "O") {
      this.lastMoveWasRotation = true;
      this.lastKickIndex = 0;
      this.resetLockAfterPlayerMove(wasGrounded);
      return true;
    }

    const from = piece.rotation;
    const to = (from + (direction === 1 ? 1 : 3)) % 4;
    const rotated = rotateMatrix(piece.shape, direction);
    const table = piece.name === "I" ? I_KICKS : JLSTZ_KICKS;
    const tests = table[`${from}>${to}`];

    for (let i = 0; i < tests.length; i++) {
      const [dx, up] = tests[i];
      const dy = -up;

      if (!this.collides(piece, dx, dy, rotated)) {
        piece.x += dx;
        piece.y += dy;
        piece.shape = rotated;
        piece.rotation = to;
        this.lastMoveWasRotation = true;
        this.lastKickIndex = i;
        this.resetLockAfterPlayerMove(wasGrounded);
        return true;
      }
    }
    return false;
  }

  hold() {
    if (this.gameOver || this.paused || this.powerupBusy) return false;

    const outgoing = {
      name: this.currentPiece.name,
      color: this.currentPiece.color,
      shape: copyShape(PIECES.find(p => p.name === this.currentPiece.name).shape),
      powerup: this.currentPiece.powerup || null
    };

    if (this.holdPiece) {
      const incoming = this.holdPiece;
      this.holdPiece = outgoing;
      this.currentPiece = this.makePiece(incoming);
    } else {
      this.holdPiece = outgoing;
      this.currentPiece = this.takeNextPiece();
    }

    this.holdUsed = false;
    this.lastMoveWasRotation = false;
    this.lastKickIndex = -1;
    if (this.collides(this.currentPiece)) this.clearTopFiveVisibleRows();
    return true;
  }

  stepDown() {
    if (this.gameOver || this.paused || this.powerupBusy) return false;
    if (this.collides(this.currentPiece, 0, 1)) return false;

    this.currentPiece.y++;
    this.lastMoveWasRotation = false;
    this.lastKickIndex = -1;
    this.lockTimer = 0;
    return true;
  }

  hardDrop() {
    if (this.gameOver || this.paused || this.powerupBusy) return 0;
    let distance = 0;

    while (!this.collides(this.currentPiece, 0, 1)) {
      this.currentPiece.y++;
      distance++;
    }

    this.lockPiece();
    return distance;
  }

  isOccupiedCorner(x, y, board = this.board) {
    // Guideline-style T-spin checks count walls and the floor as occupied.
    if (x < 0 || x >= BOARD_WIDTH || y < 0 || y >= BOARD_HEIGHT) return true;
    return Boolean(board[y][x]);
  }

  pieceCollidesOnBoard(piece, dx, dy, board = this.board) {
    for (let row = 0; row < piece.shape.length; row++) {
      for (let col = 0; col < piece.shape[row].length; col++) {
        if (!piece.shape[row][col]) continue;
        const x = piece.x + col + dx;
        const y = piece.y + row + dy;
        if (x < 0 || x >= BOARD_WIDTH || y >= BOARD_HEIGHT) return true;
        if (y >= 0 && board[y][x]) return true;
      }
    }
    return false;
  }

  detectSpin(piece, board = this.board, lastMoveWasRotation = this.lastMoveWasRotation, lastKickIndex = this.lastKickIndex) {
    // A spin must finish with a successful rotation. A later shift or fall
    // cancels the spin attempt, even if the final position is cramped.
    if (!lastMoveWasRotation || piece.name === "O") return null;

    const centerX = piece.x + 1;
    const centerY = piece.y + 1;
    const corners = [
      [-1, -1], [1, -1],
      [-1, 1], [1, 1]
    ];
    const occupiedCorners = corners.filter(([dx, dy]) =>
      this.isOccupiedCorner(centerX + dx, centerY + dy, board)
    ).length;

    if (piece.name === "T") {
      // Guideline T-spins use the three-corner rule, then classify Mini
      // versus normal by the two front corners and the SRS fifth-kick rule.
      if (occupiedCorners < 3) return null;
      const frontCorners = [
        [[-1, -1], [1, -1]],
        [[1, -1], [1, 1]],
        [[-1, 1], [1, 1]],
        [[-1, -1], [-1, 1]]
      ][piece.rotation];
      const frontCount = frontCorners.filter(([dx, dy]) =>
        this.isOccupiedCorner(centerX + dx, centerY + dy, board)
      ).length;

      return frontCount === 2 || lastKickIndex === 4
        ? "t-spin"
        : "t-spin-mini";
    }

    // Non-T twists use the immobility test: after rotating into place,
    // the tetromino must be unable to move left, right, OR upward.
    // This rejects ordinary edge rotations where the piece can still escape.
    const trapped = this.pieceCollidesOnBoard(piece, -1, 0, board)
      && this.pieceCollidesOnBoard(piece, 1, 0, board)
      && this.pieceCollidesOnBoard(piece, 0, -1, board);
    if (!trapped) return null;

    // For all-spins, four blocked pivot corners is a normal spin;
    // a tighter three-corner twist is classified as a Mini.
    return occupiedCorners === 4 ? "all-spin" : "all-spin-mini";
  }

  isSpin() {
    return this.detectSpin(this.currentPiece);
  }

  lockPiece() {
    const piece = this.currentPiece;
    const spin = this.isSpin();
    if (piece.name === "T" && spin === "t-spin") this.tSpins++;
    // Give this lock a guaranteed-fresh board identity. This prevents any
    // stale/reused piece IDs from making older tetrominoes join a Frenzy split.
    const lockedPieceId = this.nextPieceId++;
    piece.pieceId = lockedPieceId;
    let minY = BOARD_HEIGHT;
    let toppedOut = false;
    for (let row = 0; row < piece.shape.length; row++) {
      for (let col = 0; col < piece.shape[row].length; col++) {
        if (!piece.shape[row][col]) continue;

        const y = piece.y + row;
        const x = piece.x + col;

        // Anything above the hidden buffer counts as overflow. Do not write
        // negative rows into the board array.
        if (y < BUFFER_ROWS) toppedOut = true;
        if (y < 0) continue;

        this.board[y][x] = piece.color;
        this.pieceIdBoard[y][x] = lockedPieceId;
        if (piece.powerup) this.powerupBoard[y][x] = piece.powerup;
        if (piece.coin) this.coinBoard[y][x] = true;
        minY = Math.min(minY, y);
      }
    }

    // Clear the five visible top rows AND the hidden buffer above them.
    // This keeps the board dimensions fixed while ensuring the next spawn
    // cannot remain blocked by leftover overflow cells.
    if (toppedOut || minY < BUFFER_ROWS) this.clearTopFiveVisibleRows();

    this.score += 80;
    if (this.timeLeft >= ROUND_LENGTH_SECONDS - 30) this.scoreFirst30 += 80;
    if (this.jubileeFlairActive) this.jubileeMinosPlaced += 4;
    const cleared = this.clearLines();
    const wasBackToBack = this.backToBack;
    const triggeredPowerups = [...this.pendingTriggeredPowerups];
    if (triggeredPowerups.includes("Amplifier")) this.amplifierNext = true;
    this.applyScore(cleared, spin);
    if (cleared > 0) {
      if (cleared === 4) this.actionEvents.push(wasBackToBack ? "TETRIS+" : "TETRIS");
      else if (spin) this.actionEvents.push(spin === "t-spin" ? "T-SPIN" : spin === "t-spin-mini" ? "T-SPIN MINI" : "ALL SPIN");
      else this.actionEvents.push(["", "SINGLE", "DOUBLE", "TRIPLE"][cleared] || "LINE CLEAR");
    }
    this.queueTriggeredPowerups(triggeredPowerups.filter(name => name !== "Amplifier"));
    this.pendingTriggeredPowerups = [];

    // Track only player-placed tetrominoes that lock while Frenzy is active.
    // Frenzy rows and every piece already on the board are deliberately excluded.
    if (this.frenzy) this.frenzyPlacedPieceIds.add(lockedPieceId);
    this.updateFrenzyMeter(cleared);
    // Resolve gravity after every lock, splitting only the tracked Frenzy pieces.
    this.cascadeGravity({ initialCascadeClears: cleared });

    // An all-clear starts a fresh randomized opening rain. Keep its falling
    // frames, then let the normal cascade resolver check and clear any lines
    // created by the new formation.
    const allClear = this.board.every(row => row.every(cell => !cell));
    if (allClear) {
      this.createInitialMinoRain();
      this.cascadeGravity({ preserveExistingFrames: true });
    }

    this.lastLockEvent = {
      pieceId: lockedPieceId, spin, cleared, toppedOut, triggeredPowerups, allClear
    };
    if (this.timeExpired) return;

    this.currentPiece = this.takeNextPiece();
    this.holdUsed = false;
    this.lastMoveWasRotation = false;
    this.lastKickIndex = -1;

    // Defer spawn recovery until any cascade animation has finished.
    if (!this.cascadeFrames.length) this.recoverBlockedSpawn();
  }

  recoverBlockedSpawn() {
    if (this.collides(this.currentPiece)) {
      this.clearTopFiveVisibleRows();
      if (this.collides(this.currentPiece)) {
        this.currentPiece.y = Math.max(0, BUFFER_ROWS - this.currentPiece.shape.length);
      }
    }
  }

  clearTopFiveVisibleRows() {
    // The visible board starts after BUFFER_ROWS. Clear its top five rows,
    // plus hidden overflow cells so they cannot block the next spawn.
    const recoveryEnd = Math.min(BUFFER_ROWS + 5, BOARD_HEIGHT);
    for (let y = 0; y < recoveryEnd; y++) {
      this.board[y].fill(null);
      this.pieceIdBoard[y].fill(null);
      this.coinBoard[y].fill(null);
      this.powerupBoard[y].fill(null);
      this.repeaterBoard[y].fill(null);
      this.shinyBoard[y].fill(false);
    }

    // Do not shift rows or change board height. Reset timers for a clean
    // continuation after recovery.
    this.dropTimer = 0;
    this.lockTimer = 0;
    this.lockResets = 0;
  }

  getPlacementOptions(limit = PLACEMENT_LIMIT) {
    const start = {
      x: this.currentPiece.x, y: this.currentPiece.y,
      rotation: this.currentPiece.rotation,
      shape: copyShape(this.currentPiece.shape), path: [],
      lastRotation: false, lastKickIndex: -1
    };
    const queue = [start];
    const seen = new Set([this.placementStateKey(start)]);
    const landings = new Map();

    // Breadth-first search explores every legal horizontal, downward and
    // SRS rotation state. This includes reachable overhangs and spin setups.
    while (queue.length) {
      const p = queue.shift();
      const probe = { ...this.currentPiece, x:p.x, y:p.y, rotation:p.rotation, shape:p.shape };

      const grounded = this.collides(probe, 0, 1);
      if (grounded) {
        const landingKey = `${p.x},${p.y},${p.rotation},${p.lastRotation},${p.lastKickIndex}`;
        if (!landings.has(landingKey)) landings.set(landingKey, p);
      }

      // Grounded states remain searchable: lock delay allows a piece to
      // slide or rotate into a tuck, overhang or spin before it locks.
      const moves = [
        {a:"left",dx:-1,dy:0}, {a:"right",dx:1,dy:0},
        ...(grounded ? [] : [{a:"down",dx:0,dy:1}]),
        {a:"cw",rot:1}, {a:"ccw",rot:-1}
      ];

      for (const move of moves) {
        const next = { ...probe, shape:copyShape(p.shape) };
        let lastRotation = false;
        let lastKickIndex = -1;

        if (move.rot) {
          if (next.name === "O") continue;
          const from = next.rotation;
          const to = (from + (move.rot === 1 ? 1 : 3)) % 4;
          const rotated = rotateMatrix(next.shape, move.rot);
          const table = next.name === "I" ? I_KICKS : JLSTZ_KICKS;
          let valid = false;

          for (let i = 0; i < table[`${from}>${to}`].length; i++) {
            const [dx, up] = table[`${from}>${to}`][i];
            const dy = -up;
            if (!this.collides(next, dx, dy, rotated)) {
              next.x += dx; next.y += dy; next.shape = rotated;
              next.rotation = to; valid = true;
              lastRotation = true; lastKickIndex = i;
              break;
            }
          }
          if (!valid) continue;
        } else {
          if (this.collides(next, move.dx, move.dy)) continue;
          next.x += move.dx; next.y += move.dy;
        }

        const state = {
          x:next.x, y:next.y, rotation:next.rotation, shape:next.shape,
          path:p.path.concat(move.a), lastRotation, lastKickIndex
        };
        const stateKey = this.placementStateKey(state);
        if (seen.has(stateKey)) continue;
        seen.add(stateKey);
        queue.push(state);
      }
    }

    const evaluate = option => {
      const board = this.board.map(row => [...row]);
      for (let row = 0; row < option.shape.length; row++) {
        for (let col = 0; col < option.shape[row].length; col++) {
          if (!option.shape[row][col]) continue;
          const y = option.y + row, x = option.x + col;
          if (y >= 0 && y < BOARD_HEIGHT) board[y][x] = this.currentPiece.color;
        }
      }

      const remaining = board.filter(row => !row.every(Boolean));
      const cleared = BOARD_HEIGHT - remaining.length;
      while (remaining.length < BOARD_HEIGHT) remaining.unshift(Array(BOARD_WIDTH).fill(null));

      const countHoles = source => {
        let count = 0;
        for (let x = 0; x < BOARD_WIDTH; x++) {
          let foundBlock = false;
          for (let y = BUFFER_ROWS; y < BOARD_HEIGHT; y++) {
            if (source[y][x]) foundBlock = true;
            else if (foundBlock) count++;
          }
        }
        return count;
      };
      const holesBefore = countHoles(this.board);
      const heights = Array(BOARD_WIDTH).fill(0);
      let holes = 0, deepHoles = 0, hiddenBlocks = 0;
      for (let x = 0; x < BOARD_WIDTH; x++) {
        let firstBlock = -1;
        for (let y = BUFFER_ROWS; y < BOARD_HEIGHT; y++) {
          if (remaining[y][x]) {
            if (firstBlock < 0) firstBlock = y;
          } else if (firstBlock >= 0) {
            holes++;
            // A hole is harder to recover when more board sits above it.
            deepHoles += y - firstBlock;
          }
        }
        if (firstBlock >= 0) heights[x] = BOARD_HEIGHT - firstBlock;
      }
      for (let y = 0; y < BUFFER_ROWS; y++) {
        for (let x = 0; x < BOARD_WIDTH; x++) if (remaining[y][x]) hiddenBlocks++;
      }

      const holesFilled = Math.max(0, holesBefore - holes);
      const aggregateHeight = heights.reduce((sum, h) => sum + h, 0);
      const bumpiness = heights.slice(1).reduce((sum, h, i) => sum + Math.abs(h - heights[i]), 0);
      const maxHeight = Math.max(...heights);
      let wellPenalty = 0;
      for (let x = 0; x < BOARD_WIDTH; x++) {
        const left = x === 0 ? BOARD_VISIBLE_HEIGHT : heights[x - 1];
        const right = x === BOARD_WIDTH - 1 ? BOARD_VISIBLE_HEIGHT : heights[x + 1];
        const depth = Math.max(0, Math.min(left, right) - heights[x]);
        wellPenalty += depth * depth;
      }

      // Use the same spin detector for placement previews and actual locks.
      // The detector reads the pre-placement board, matching lock-time rules.
      const optionPiece = {
        ...this.currentPiece,
        x: option.x, y: option.y,
        rotation: option.rotation, shape: option.shape
      };
      const spin = this.detectSpin(optionPiece, this.board, option.lastRotation, option.lastKickIndex);

      // Block Blitz remaster-style placement ranking:
      // clear value + special T-spin-double bonus, then board-quality penalties.
      // The T-spin double bonus is the documented +1,200 over a normal double.
      const clearValue = [0, 100, 300, 500, 800][cleared] ?? cleared * 250;
      const spinBonus = spin === "t-spin" && cleared === 2 ? 1200 : 0;

      let lowestFilledRow = -1;
      option.shape.forEach((row, index) => {
        if (row.some(Boolean)) lowestFilledRow = index;
      });
      const pieceBottom = option.y + lowestFilledRow;
      const rowsAboveBottom = Math.max(0, BOARD_HEIGHT - 1 - pieceBottom);

      const score = clearValue + spinBonus
        + holesFilled * 750
        - holes * 500
        - deepHoles * 45
        - hiddenBlocks * 1200
        - aggregateHeight * 10
        - bumpiness * 5
        - wellPenalty * 12
        - maxHeight * 20
        - rowsAboveBottom * 20;

      return {
        score, cleared, spin, heights, holes, deepHoles, holesFilled,
        hiddenBlocks, wellPenalty, maxHeight,
        clearValue, spinBonus, rowsAboveBottom
      };
    };

    const bestByLanding = new Map();
    for (const option of landings.values()) {
      const evaluated = { ...option, ...evaluate(option) };
      const key = `${option.x},${option.y},${option.rotation}`;
      const previous = bestByLanding.get(key);
      if (!previous || evaluated.score > previous.score) bestByLanding.set(key, evaluated);
    }

    return [...bestByLanding.values()]
      .sort((a,b) => b.score - a.score || a.x - b.x || a.rotation - b.rotation);
  }

  placementStateKey(state) {
    return `${state.x},${state.y},${state.rotation},${state.lastRotation},${state.lastKickIndex}`;
  }

  applyScore(cleared, spin) {
    // Tetris Blitz line-clear scoring. The documented values are retained
    // for 1-4 lines; 5+ follows the quadratic 70*n^2 pattern, including
    // the previously undocumented 22-28 range and any larger clear.
    const lineScores = [0, 200, 600, 1000, 1600];
    const tSpinScores = [800, 1600, 2400, 3200];
    const miniSpinScores = [200, 400, 800];
    const isTSpin = spin === "t-spin" || spin === "all-spin";
    const isMiniSpin = spin === "t-spin-mini" || spin === "all-spin-mini";
    let points = cleared <= 4
      ? (lineScores[cleared] ?? 0)
      : 70 * cleared * cleared;

    if (isTSpin) points = tSpinScores[cleared] ?? points;
    else if (isMiniSpin) points = miniSpinScores[cleared] ?? points;

    // Blitz Back-to-Back applies to Tetrises/Tetris+ and non-mini spin clears.
    const difficult = cleared >= 4 || (spin && cleared > 0 && !(isMiniSpin && cleared === 2));
    if (cleared > 0) {
      if (difficult && this.backToBack) points = Math.floor(points * 1.5);
      this.backToBack = difficult ? true : false;
      this.lines += cleared;
      this.combo++;
    } else {
      this.combo = -1;
    }

    // An All Clear is awarded in addition to the line-clear score.
    const allClearBonus = cleared > 0 && this.board.every(row => row.every(cell => !cell))
      ? 7500
      : 0;
    points += allClearBonus;

    if (cleared >= 4) this.multiplier++;
    const frenzyFactor = this.frenzy ? 2 : 1;
    const amplifierFactor = this.amplifierNext ? 2 : 1;
    const amplifierBonus = this.amplifierNext ? (this.getPowerupLevel("Amplifier") - 1) * 250 : 0;
    const awarded = Math.floor(points * this.multiplier * frenzyFactor * amplifierFactor) + amplifierBonus;
    this.score += awarded;
    if (this.timeLeft >= ROUND_LENGTH_SECONDS - 30) this.scoreFirst30 += awarded;
    if (awarded > 0) this.scoreEvents.push({ amount: awarded, amplified: amplifierFactor > 1, rowY: this.lastClearedLineY });
    this.amplifierNext = false;
  }

  clearLines() {
    this.lastClearedLineY = null;
    let cleared = 0;
    const clearedRowsForAnimation = [];
    let clearedFrenzyRows = 0;
    let clearedCoinMinos = 0;
    const collectedPowerupPieces = new Map();
    const consumedSpecialPieceIds = new Set();
    const clearedFrenzyRowIds = new Set();
    const nextBoard = [], nextIds = [], nextCoins = [], nextPowerups = [], nextRepeaters = [], nextShinies = [];
    const preClearPieceIdBoard = this.pieceIdBoard.map(row => [...row]);
    let repeaterBonusCount = 0;
    let shinyBonusCount = 0;
    const repeaterPowerupsToDuplicate = new Map();
    const collectedNukeOrigins = new Map();
    const clearedRowYs = [];
    for (let y = 0; y < this.board.length; y++) {
      if (this.board[y].every(cell => cell !== null)) {
        cleared++;
        clearedRowYs.push(y);
        clearedRowsForAnimation.push({
          y,
          cells: [...this.board[y]],
          frenzy: this.pieceIdBoard[y].some(id => id != null && this.frenzyRowIds.has(id))
        });
        const frenzyIdsInRow = new Set(
          this.pieceIdBoard[y].filter(id => id != null && this.frenzyRowIds.has(id))
        );
        if (this.frenzy && frenzyIdsInRow.size) {
          // A Nuke can split one Frenzy row into many independent piece IDs.
          // Replenishment is per cleared row, not per resulting mino ID.
          for (const id of frenzyIdsInRow) clearedFrenzyRowIds.add(id);
          clearedFrenzyRows++;
        }
        for (let x = 0; x < BOARD_WIDTH; x++) {
          const pieceId = this.pieceIdBoard[y][x];
          const powerup = this.powerupBoard[y][x];
          if (this.repeaterBoard[y][x]) repeaterBonusCount++;
          if (this.shinyBoard[y][x]) shinyBonusCount++;
          if (powerup) {
            repeaterPowerupsToDuplicate.set(pieceId ?? Symbol(), powerup);
            if (pieceId != null) collectedPowerupPieces.set(pieceId, powerup);
            else this.pendingTriggeredPowerups.push(powerup);
            if (powerup === "Nuke") {
              const nukeKey = pieceId ?? Symbol();
              if (!collectedNukeOrigins.has(nukeKey)) collectedNukeOrigins.set(nukeKey, { x, y });
            }
          }
          if (this.coinBoard[y][x]) {
            clearedCoinMinos++;
            if (pieceId != null) consumedSpecialPieceIds.add(pieceId);
          }
          if (powerup && pieceId != null) consumedSpecialPieceIds.add(pieceId);
        }
      } else {
        nextBoard.push(this.board[y]);
        nextIds.push(this.pieceIdBoard[y]);
        nextCoins.push(this.coinBoard[y]);
        nextPowerups.push(this.powerupBoard[y]);
        nextRepeaters.push(this.repeaterBoard[y]);
        nextShinies.push(this.shinyBoard[y]);
      }
    }
    for (const origin of collectedNukeOrigins.values()) {
      this.pendingNukeOrigins.push({
        x: origin.x,
        y: origin.y + clearedRowYs.filter(clearedY => clearedY > origin.y).length
      });
    }
    if (repeaterBonusCount > 0 && repeaterPowerupsToDuplicate.size) {
      for (const powerup of repeaterPowerupsToDuplicate.values()) {
        for (let duplicate = 0; duplicate < repeaterBonusCount; duplicate++) {
          this.pendingTriggeredPowerups.push(powerup);
        }
      }
    }
    if (cleared > 0 && clearedCoinMinos > 0) {
      const coinMultiplier = cleared >= 5 ? 8 : [0, 2, 3, 4, 6][cleared];
      const awardedCoins = clearedCoinMinos * 10 * coinMultiplier;
      this.coins += awardedCoins;
      this.score += clearedCoinMinos * 50;
    }
    for (const [pieceId, name] of collectedPowerupPieces) {
      this.pendingTriggeredPowerups.push(name);
      consumedSpecialPieceIds.add(pieceId);
    }
    if (clearedRowsForAnimation.length) {
      this.preClearPieceIdBoardForAnimation = preClearPieceIdBoard;
      const visibleRows = clearedRowsForAnimation.map(row => row.y - BUFFER_ROWS).filter(y => y >= 0 && y < BOARD_VISIBLE_HEIGHT);
      if (visibleRows.length) this.lastClearedLineY = visibleRows.reduce((sum, y) => sum + y, 0) / visibleRows.length;
    }
    this.clearedLineAnimations.push(...clearedRowsForAnimation);
    this.board = nextBoard; this.pieceIdBoard = nextIds; this.coinBoard = nextCoins; this.powerupBoard = nextPowerups; this.repeaterBoard = nextRepeaters; this.shinyBoard = nextShinies;
    while (this.board.length < BOARD_HEIGHT) {
      this.board.unshift(Array(BOARD_WIDTH).fill(null));
      this.pieceIdBoard.unshift(Array(BOARD_WIDTH).fill(null));
      this.coinBoard.unshift(Array(BOARD_WIDTH).fill(null));
      this.powerupBoard.unshift(Array(BOARD_WIDTH).fill(null));
      this.repeaterBoard.unshift(Array(BOARD_WIDTH).fill(false));
      this.shinyBoard.unshift(Array(BOARD_WIDTH).fill(false));
    }
    // Collecting any part of a special piece consumes its special status.
    // Its surviving cells remain on the board as ordinary minos.
    if (consumedSpecialPieceIds.size) {
      for (let y = 0; y < BOARD_HEIGHT; y++) {
        for (let x = 0; x < BOARD_WIDTH; x++) {
          if (consumedSpecialPieceIds.has(this.pieceIdBoard[y][x])) {
            this.coinBoard[y][x] = false;
            this.powerupBoard[y][x] = null;
          }
        }
      }
    }
    if (repeaterBonusCount > 0) {
      const awarded = repeaterBonusCount * 1000;
      this.score += awarded;
      if (this.timeLeft >= ROUND_LENGTH_SECONDS - 30) this.scoreFirst30 += awarded;
      this.scoreEvents.push({ amount: awarded, amplified: false });
    }
    if (shinyBonusCount > 0) {
      const awarded = shinyBonusCount * 1000;
      this.score += awarded;
      if (this.timeLeft >= ROUND_LENGTH_SECONDS - 30) this.scoreFirst30 += awarded;
      this.scoreEvents.push({ amount: awarded, amplified: false });
    }
    if (cleared > 0 && this.jubileeFlairActive) {
      const awarded = this.jubileeMinosPlaced * 100 * this.multiplier;
      if (awarded > 0) {
        this.score += awarded;
        if (this.timeLeft >= ROUND_LENGTH_SECONDS - 30) this.scoreFirst30 += awarded;
        this.scoreEvents.push({ amount: awarded, amplified: false });
      }
      this.jubileeFlairActive = false;
      this.jubileeMinosPlaced = 0;
    }
    if (repeaterPowerupsToDuplicate.length) this.pendingTriggeredPowerups.push(...repeaterPowerupsToDuplicate);
    for (const id of clearedFrenzyRowIds) this.frenzyRowIds.delete(id);
    // Keep five Frenzy rows in circulation. Each cleared Frenzy row is
    // replaced immediately, while ordinary cleared rows are not replenished.
    if (this.frenzy && clearedFrenzyRows > 0) this.addFrenzyRows(clearedFrenzyRows);
    return cleared;
  }

  deactivateFrenzyRows() {
    for (let y = 0; y < BOARD_HEIGHT; y++) {
      for (let x = 0; x < BOARD_WIDTH; x++) {
        if (this.frenzyRowIds.has(this.pieceIdBoard[y][x])) this.board[y][x] = "#e74c3c";
      }
    }
    this.frenzyRowIds.clear();
  }

  addFrenzyMeter(amount = 1) {
    if (this.disableFrenzy || this.frenzy || amount <= 0) return;
    this.frenzyMeter = Math.min(7, this.frenzyMeter + amount);
    if (this.frenzyMeter >= 7) {
      this.frenzyMeter = 7;
      this.frenzy = true;
      this.frenzyPieceCounter = 0;
      this.frenzyNoClear = 0;
      this.frenzyRowIds = new Set();
      this.frenzyPlacedPieceIds = new Set();
      this.addFrenzyRows(5);
    }
  }

  updateFrenzyMeter(clearedLines = 0) {
    if (this.disableFrenzy) return;

    if (this.frenzy) {
      // Line clears neither fill nor drain the meter during Frenzy.
      if (clearedLines > 0) return;

      // Each piece that locks without a line clear removes half a point.
      this.frenzyMeter = Math.max(0, this.frenzyMeter - 0.5);
      if (this.frenzyMeter <= 0) {
        this.frenzyMeter = 0;
        this.frenzy = false;
        this.frenzyNoClear = 0;
        this.deactivateFrenzyRows();
      }
      return;
    }

    this.frenzyPieceCounter++;
    if (this.frenzyPieceCounter >= 2) {
      this.frenzyPieceCounter = 0;
      this.frenzyMeter = Math.max(0, this.frenzyMeter - 1);
    }
    if (clearedLines > 0) this.addFrenzyMeter(clearedLines);
  }

  breakPiecesIntoMinos(pieceIds) {
    if (!pieceIds?.size) return;
    for (let y = 0; y < BOARD_HEIGHT; y++) {
      for (let x = 0; x < BOARD_WIDTH; x++) {
        const pieceId = this.pieceIdBoard[y][x];
        // Keep special tetromino identity intact until its collectible is
        // consumed. Ordinary pieces still split into individual Frenzy minos.
        if (this.board[y][x] && pieceIds.has(pieceId) &&
            !this.coinBoard[y][x] && !this.powerupBoard[y][x]) {
          this.pieceIdBoard[y][x] = this.nextPieceId++;
        }
      }
    }
  }

  addFrenzyRows(count = 5) {
    for (let i = 0; i < count; i++) {
      const gap = Math.floor(Math.random() * BOARD_WIDTH);
      const row = Array.from({length: BOARD_WIDTH}, (_, x) => x === gap ? null : "#54d9ef");
      this.board.shift(); this.pieceIdBoard.shift(); this.coinBoard.shift(); this.powerupBoard.shift(); this.repeaterBoard.shift(); this.shinyBoard.shift();
      this.board.push(row);
      const rowPieceId = this.nextPieceId++;
      this.frenzyRowIds.add(rowPieceId);
      this.pieceIdBoard.push(row.map(cell => cell ? rowPieceId : null));
      this.coinBoard.push(Array(BOARD_WIDTH).fill(null));
      this.powerupBoard.push(Array(BOARD_WIDTH).fill(null));
      this.repeaterBoard.push(Array(BOARD_WIDTH).fill(false));
      this.shinyBoard.push(Array(BOARD_WIDTH).fill(false));
    }
  }

  queueTriggeredPowerups(names) {
    if (!names?.length) return;
    if (names.includes("Amplifier")) this.amplifierNext = true;
    for (const name of names) {
      if (!name || name === "Amplifier") continue;
      this.powerupQueue.push(name);
      if (name === "Nuke") {
        const origin = this.pendingNukeOrigins.shift() || this.lastNukeOrigin || {
          x: Math.floor(BOARD_WIDTH / 2),
          y: BUFFER_ROWS + Math.floor(BOARD_VISIBLE_HEIGHT / 2)
        };
        this.lastNukeOrigin = origin;
        this.powerupQueueOrigins.push(origin);
      } else {
        this.powerupQueueOrigins.push(null);
      }
    }
  }

  updatePowerupQueue(deltaSeconds) {
    if (!this.powerupQueue.length || this.paused || this.gameOver || this.powerupBusy) return null;
    if (this.powerupQueueDelay > 0) {
      this.powerupQueueDelay = Math.max(0, this.powerupQueueDelay - deltaSeconds);
      if (this.powerupQueueDelay > 0) return null;
    }
    const nextPowerup = this.powerupQueue.shift();
    const nextOrigin = this.powerupQueueOrigins.shift() || null;
    this.powerupBusy = true;
    this.activatePowerup(nextPowerup, nextOrigin);
    // Animated power-ups keep the active piece locked until their sequence ends.
    if (!this.cascadeFrames.length) this.powerupBusy = false;
    this.powerupQueueDelay = this.powerupQueue.length ? 0.45 : 0;
    return nextPowerup;
  }

  getPowerupLevel(name) {
    const level = Number(this.powerupLevels?.[name] ?? 1);
    return Number.isInteger(level) ? Math.max(1, Math.min(5, level)) : 1;
  }

  activatePowerup(name, origin = null) {
    if (!name) return;
    this.powerupsUsed.push(name);
    const level = this.getPowerupLevel(name);
    if (name === "Lasers") {
      const rowsToLaser = 3 + level - 1;
      for (let i = 0; i < rowsToLaser; i++) {
        const y = BUFFER_ROWS + Math.floor(Math.random() * BOARD_VISIBLE_HEIGHT);
        this.board.splice(y, 1); this.pieceIdBoard.splice(y, 1); this.coinBoard.splice(y, 1); this.powerupBoard.splice(y, 1); this.repeaterBoard.splice(y, 1); this.shinyBoard.splice(y, 1);
        this.board.unshift(Array(BOARD_WIDTH).fill(null));
        this.pieceIdBoard.unshift(Array(BOARD_WIDTH).fill(null));
        this.coinBoard.unshift(Array(BOARD_WIDTH).fill(null));
        this.powerupBoard.unshift(Array(BOARD_WIDTH).fill(null)); this.repeaterBoard.unshift(Array(BOARD_WIDTH).fill(false)); this.shinyBoard.unshift(Array(BOARD_WIDTH).fill(false));
      this.shinyBoard.unshift(Array(BOARD_WIDTH).fill(false));
      }
      this.applyScore(rowsToLaser, null);
    } else if (name === "Time Shift") {
      this.timeLeft += 5 + level - 1; this.timeExpired = false;
    } else if (name === "Magnet") {
      if (this.inLastHurrah) {
        const awarded = 1000 * this.multiplier + (level - 1) * 100;
        this.score += awarded;
        if (this.timeLeft >= ROUND_LENGTH_SECONDS - 30) this.scoreFirst30 += awarded;
        this.scoreEvents.push({ amount: awarded, amplified: false });
        return;
      }
      for (let y = 0; y < BOARD_HEIGHT; y++) {
        const cells = this.board[y].map((block,x)=>({block,id:this.pieceIdBoard[y][x],coin:this.coinBoard[y][x],powerup:this.powerupBoard[y][x],repeater:this.repeaterBoard[y][x],shiny:this.shinyBoard[y][x]})).filter(cell=>cell.block);
        this.board[y] = [...cells.map(cell=>cell.block), ...Array(BOARD_WIDTH-cells.length).fill(null)];
        this.pieceIdBoard[y] = [...cells.map(cell=>cell.id), ...Array(BOARD_WIDTH-cells.length).fill(null)];
        this.coinBoard[y] = [...cells.map(cell=>cell.coin), ...Array(BOARD_WIDTH-cells.length).fill(null)];
        this.powerupBoard[y] = [...cells.map(cell=>cell.powerup), ...Array(BOARD_WIDTH-cells.length).fill(null)];
        this.repeaterBoard[y] = [...cells.map(cell=>cell.repeater), ...Array(BOARD_WIDTH-cells.length).fill(false)];
        this.shinyBoard[y] = [...cells.map(cell=>cell.shiny), ...Array(BOARD_WIDTH-cells.length).fill(false)];
      }
      const magnetBonus = (level - 1) * 100;
      if (magnetBonus > 0) {
        this.score += magnetBonus;
        if (this.timeLeft >= ROUND_LENGTH_SECONDS - 30) this.scoreFirst30 += magnetBonus;
        this.scoreEvents.push({ amount: magnetBonus, amplified: false });
      }
    } else if (name === "Multiplier") {
      const multiplierBonus = level === 1 ? 1 : level === 2 ? 2 : level === 3 ? (Math.random() < 0.5 ? 2 : 3) : level === 4 ? 3 : (Math.random() < 0.5 ? 3 : 4);
      this.multiplier += multiplierBonus;
    } else if (name === "Three Strikes") this.threeStrikes = 3 + level - 1;
    else if (name === "Amplifier") this.amplifierNext = true;
    else if (name === "Nuke") {
      const radius = 3 + level - 1;
      const centerX = Math.max(0, Math.min(BOARD_WIDTH - 1, Number(origin?.x ?? Math.floor(BOARD_WIDTH / 2))));
      const centerY = Math.max(0, Math.min(BOARD_HEIGHT - 1, Number(origin?.y ?? (BUFFER_ROWS + Math.floor(BOARD_VISIBLE_HEIGHT / 2)))));
      let loosened = 0;
      for (let y = Math.max(0, centerY - radius); y <= Math.min(BOARD_HEIGHT - 1, centerY + radius); y++) {
        for (let x = Math.max(0, centerX - radius); x <= Math.min(BOARD_WIDTH - 1, centerX + radius); x++) {
          if (!this.board[y][x]) continue;
          const previousPieceId = this.pieceIdBoard[y][x];
          const wasFrenzyMino = this.frenzyRowIds.has(previousPieceId);
          const loosenedPieceId = this.nextPieceId++;
          this.pieceIdBoard[y][x] = loosenedPieceId;
          // Nuke separates every affected cell into its own falling mino.
          // Preserve Frenzy identity so its texture, clearing and replenishment
          // continue to work after those minos split apart.
          if (wasFrenzyMino) this.frenzyRowIds.add(loosenedPieceId);
          loosened++;
        }
      }
      this.actionEvents.push("NUKE!");
      if (loosened) this.cascadeGravity();
    } else if (name === "Repeater") {
      const candidates = [];
      for (let y = BUFFER_ROWS; y < BOARD_HEIGHT; y++) for (let x = 0; x < BOARD_WIDTH; x++) {
        if (this.board[y][x] && !this.repeaterBoard[y][x]) candidates.push([y, x]);
      }
      for (let i = candidates.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [candidates[i], candidates[j]] = [candidates[j], candidates[i]]; }
      const markCount = Math.min(candidates.length, 1 + level - 1);
      for (let i = 0; i < markCount; i++) { const [y, x] = candidates[i]; this.repeaterBoard[y][x] = true; }
    } else if (name === "Jubilee Flair") {
      this.jubileeFlairActive = true;
      this.jubileeMinosPlaced = 0;
      const candidates = [];
      for (let y = BUFFER_ROWS; y < BOARD_HEIGHT; y++) {
        for (let x = 0; x < BOARD_WIDTH; x++) if (this.board[y][x] && !this.shinyBoard[y][x]) candidates.push([y, x]);
      }
      for (let i = candidates.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [candidates[i], candidates[j]] = [candidates[j], candidates[i]]; }
      const shinyCount = Math.min(candidates.length, 1 + level);
      for (let i = 0; i < shinyCount; i++) { const [y, x] = candidates[i]; this.shinyBoard[y][x] = true; }
      this.actionEvents.push("JUBILEE FLAIR!");
    } else if (name === "Mini Popcorn") {
      const targets = [];
      for (let y = BUFFER_ROWS; y < BOARD_HEIGHT; y++) {
        for (let x = 0; x < BOARD_WIDTH; x++) if (this.board[y][x]) targets.push({ x, y });
      }
      for (let i = targets.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [targets[i], targets[j]] = [targets[j], targets[i]];
      }
      const targetCount = Math.min(targets.length, 9 + (level - 1) * 2);
      const selectedTargets = targets.slice(0, targetCount);
      const targetKeys = new Set(selectedTargets.map(cell => cell.x + "," + cell.y));
      const spawned = new Set();
      for (const target of selectedTargets) {
        const candidates = [];
        for (let y = BUFFER_ROWS; y < BOARD_HEIGHT; y++) {
          for (let x = 0; x < BOARD_WIDTH; x++) {
            const key = x + "," + y;
            if (this.board[y][x] || targetKeys.has(key) || spawned.has(key)) continue;
            const distance = Math.max(Math.abs(x - target.x), Math.abs(y - target.y));
            candidates.push({ x, y, key, distance, tie: Math.random() });
          }
        }
        candidates.sort((a, b) => a.distance - b.distance || a.tie - b.tie);
        for (const cell of candidates.slice(0, 3)) {
          this.board[cell.y][cell.x] = "#popcorn-popped";
          this.pieceIdBoard[cell.y][cell.x] = this.nextPieceId++;
          this.coinBoard[cell.y][cell.x] = null;
          this.powerupBoard[cell.y][cell.x] = null;
          this.repeaterBoard[cell.y][cell.x] = false;
            this.shinyBoard[cell.y][cell.x] = false;
          this.shinyBoard[cell.y][cell.x] = false;
          spawned.add(cell.key);
          this.cascadeFrames.push({
            board: this.board.map(row => [...row]),
            pieceIdBoard: this.pieceIdBoard.map(row => [...row]),
            coinBoard: this.coinBoard.map(row => [...row]),
            powerupBoard: this.powerupBoard.map(row => [...row]),
            repeaterBoard: this.repeaterBoard.map(row => [...row]),
            shinyBoard: this.shinyBoard.map(row => [...row]),
            frenzyRowIds: new Set(this.frenzyRowIds),
            clearedRows: [],
            popcornPopCells: [{ x: target.x, y: target.y }, { x: cell.x, y: cell.y }],
            holdDuration: 0.08
          });
        }
      }
      this.actionEvents.push("MINI POPCORN!");

      // Resolve lines only after every popcorn mino has spawned, then let
      // the spawned minos fall and continue any resulting cascade chain.
      const cleared = this.clearLines();
      if (cleared > 0) {
        this.applyScore(cleared, null);
        this.updateFrenzyMeter(cleared);
        if (cleared === 4) this.actionEvents.push(this.backToBack ? "TETRIS+" : "TETRIS");
        else this.actionEvents.push(["", "SINGLE", "DOUBLE", "TRIPLE"][cleared] || "LINE CLEAR");
      }
      const triggered = [...this.pendingTriggeredPowerups];
      this.pendingTriggeredPowerups = [];
      this.queueTriggeredPowerups(triggered);
      this.cascadeGravity({ initialCascadeClears: cleared, preserveExistingFrames: true });
    }
    else if (name === "Super Seven") this.dropOptimizedSeven(7 + level - 1);
  }

  scoreSuperSevenBoard(source) {
    // Estimate the eventual post-clear board without mutating the live game.
    const remaining = source.filter(row => !row.every(Boolean));
    const cleared = source.length - remaining.length;
    while (remaining.length < BOARD_HEIGHT) remaining.unshift(Array(BOARD_WIDTH).fill(null));

    const heights = Array(BOARD_WIDTH).fill(0);
    let holes = 0;
    let hiddenBlocks = 0;
    for (let x = 0; x < BOARD_WIDTH; x++) {
      let firstBlock = -1;
      for (let y = BUFFER_ROWS; y < BOARD_HEIGHT; y++) {
        if (remaining[y][x]) {
          if (firstBlock < 0) firstBlock = y;
        } else if (firstBlock >= 0) {
          holes++;
        }
      }
      if (firstBlock >= 0) heights[x] = BOARD_HEIGHT - firstBlock;
    }
    for (let y = 0; y < BUFFER_ROWS; y++) {
      for (let x = 0; x < BOARD_WIDTH; x++) if (remaining[y][x]) hiddenBlocks++;
    }
    const aggregateHeight = heights.reduce((sum, h) => sum + h, 0);
    const bumpiness = heights.slice(1).reduce((sum, h, i) => sum + Math.abs(h - heights[i]), 0);
    const maxHeight = Math.max(...heights);
    const clearScores = [0, 200, 600, 1000, 1600, 1750, 2520, 3430, 4480, 5670, 7000];
    const clearValue = clearScores[cleared] ?? (cleared > 10 ? cleared * cleared * 70 : 0);
    return clearValue - holes * 500 - hiddenBlocks * 1200
      - aggregateHeight * 10 - bumpiness * 5 - maxHeight * 20;
  }

  findBestSuperSevenSequence(pieceCount = 7) {
    // Bounded hard-drop lookahead. It checks every piece, unique rotation and
    // horizontal landing, but deliberately avoids the expensive movement BFS.
    const originalBoard = this.board;
    const beamWidth = 3;
    const maxCandidatesPerDepth = 900;
    let beam = [{
      board: originalBoard.map(row => [...row]),
      sequence: [],
      strikes: this.threeStrikes,
      score: this.scoreSuperSevenBoard(originalBoard)
    }];

    try {
      for (let depth = 0; depth < pieceCount; depth++) {
        const nextBeam = [];
        const seenBoards = new Set();
        let examined = 0;

        for (const node of beam) {
          this.board = node.board;
          const templates = node.strikes > 0
            ? PIECES.filter(piece => piece.name === "I")
            : PIECES;

          for (const template of templates) {
            let shape = copyShape(template.shape);
            const rotations = [];
            const rotationKeys = new Set();
            for (let rotation = 0; rotation < 4; rotation++) {
              const key = shape.map(row => row.join("")).join("/");
              if (!rotationKeys.has(key)) {
                rotationKeys.add(key);
                rotations.push({ shape: copyShape(shape), rotation });
              }
              shape = rotateMatrix(shape, 1);
            }

            for (const option of rotations) {
              const maxX = BOARD_WIDTH - option.shape.length;
              for (let x = 0; x <= maxX; x++) {
                if (examined >= maxCandidatesPerDepth) break;
                examined++;
                const candidate = {
                  name: template.name,
                  color: template.color,
                  shape: copyShape(option.shape),
                  rotation: option.rotation,
                  x,
                  y: template.name === "I" ? 18 : 19
                };
                if (this.collides(candidate)) continue;
                while (!this.collides(candidate, 0, 1)) candidate.y++;

                const nextBoard = node.board.map(row => [...row]);
                let valid = true;
                candidate.shape.forEach((row, py) => row.forEach((filled, px) => {
                  if (!filled) return;
                  const y = candidate.y + py;
                  const bx = candidate.x + px;
                  if (y < 0 || y >= BOARD_HEIGHT || bx < 0 || bx >= BOARD_WIDTH) valid = false;
                  else nextBoard[y][bx] = candidate.color;
                }));
                if (!valid) continue;

                const signature = nextBoard.map(row => row.map(cell => cell ? "1" : "0").join("")).join("");
                if (seenBoards.has(signature)) continue;
                seenBoards.add(signature);
                nextBeam.push({
                  board: nextBoard,
                  sequence: node.sequence.concat([{
                    name: candidate.name,
                    color: candidate.color,
                    shape: copyShape(candidate.shape),
                    x: candidate.x,
                    y: candidate.y,
                    rotation: candidate.rotation,
                    landingShape: copyShape(candidate.shape),
                    lastRotation: false,
                    lastKickIndex: -1
                  }]),
                  strikes: Math.max(0, node.strikes - 1),
                  score: this.scoreSuperSevenBoard(nextBoard)
                });
              }
              if (examined >= maxCandidatesPerDepth) break;
            }
            if (examined >= maxCandidatesPerDepth) break;
          }
          if (examined >= maxCandidatesPerDepth) break;
        }

        if (!nextBeam.length) break;
        nextBeam.sort((a, b) => b.score - a.score);
        beam = nextBeam.slice(0, beamWidth);
      }

      return beam.filter(node => node.sequence.length === 7)
        .sort((a, b) => b.score - a.score)[0]?.sequence || beam[0]?.sequence || [];
    } finally {
      this.board = originalBoard;
    }
  }

  dropOptimizedSeven(pieceCount = 7) {
    // Repeatedly choose the best-fitting tetromino for the live board.
    // These placements never draw from or modify the upcoming queue.
    const activePiece = this.currentPiece;
    const scoreBeforeSuperSeven = this.score;
    const scoreFirst30BeforeSuperSeven = this.scoreFirst30;
    const scoreEventStart = this.scoreEvents.length;
    const activeHoldUsed = this.holdUsed;
    this.cascadeFrames = [];
    this.superSevenSoundEvents = [];
    this.superSevenAnimation = true;
    const snapshot = () => {
      const frame = {
        board: this.board.map(row => [...row]),
        pieceIdBoard: this.pieceIdBoard.map(row => [...row]),
        coinBoard: this.coinBoard.map(row => [...row]),
        powerupBoard: this.powerupBoard.map(row => [...row]),
        repeaterBoard: this.repeaterBoard.map(row => [...row]),
            shinyBoard: this.shinyBoard.map(row => [...row]),
        frenzyRowIds: new Set(this.frenzyRowIds),
        clearedRows: this.clearedLineAnimations.splice(0),
        preClearPieceIdBoard: this.preClearPieceIdBoardForAnimation || null
      };
      this.preClearPieceIdBoardForAnimation = null;
      return frame;
    };
    const placedPieceIds = new Set();
    let piecesPlaced = 0;
    let lineClearPoints = 0;
    this.cascadeFrames.push(snapshot());

    const plannedSequence = this.findBestSuperSevenSequence(pieceCount);
    for (let i = 0; i < plannedSequence.length; i++) {
      const planned = plannedSequence[i];
      const piece = {
        name: planned.name, color: planned.color,
        shape: copyShape(planned.shape), rotation: planned.rotation,
        x: planned.x, y: planned.y, powerup: null, pieceId: 0
      };
      if (this.threeStrikes > 0) this.threeStrikes--;
      const availablePowerups = this.equippedPowerups || [];
      piece.powerup = availablePowerups.length && Math.random() < 0.16
        ? availablePowerups[Math.floor(Math.random() * availablePowerups.length)]
        : null;
      this.currentPiece = piece;
      const moving = {...piece, x:planned.x, y:0, rotation:planned.rotation, shape:planned.landingShape};
      const pieceId = this.nextPieceId++;
      this.currentPiece.pieceId = pieceId;
      placedPieceIds.add(pieceId);
      const startY = Math.min(BUFFER_ROWS, planned.y);
      for (let y = startY; y < planned.y; y++) {
        const frame = snapshot();
        planned.landingShape.forEach((row, py) => row.forEach((filled, px) => {
          const by = y + py, bx = planned.x + px;
          if (filled && by >= 0 && by < this.board.length && bx >= 0 && bx < BOARD_WIDTH && !this.board[by][bx]) {
            frame.board[by][bx] = moving.color;
            frame.pieceIdBoard[by][bx] = pieceId;
          }
        }));
        this.cascadeFrames.push(frame);
      }
      const spin = null;
      planned.landingShape.forEach((row, y) => row.forEach((filled, x) => {
        if (filled && planned.y + y >= 0) {
          this.board[planned.y + y][planned.x + x] = piece.color;
          this.pieceIdBoard[planned.y + y][planned.x + x] = pieceId;
        }
      }));
      piecesPlaced++;
      this.superSevenPendingClears = this.superSevenPendingClears || 0;
      this.superSevenPendingSpins = this.superSevenPendingSpins || [];
      this.superSevenPendingSpins.push(spin);
      this.cascadeFrames.push(snapshot());
      this.superSevenSoundEvents.push({ frame: this.cascadeFrames.length - 1, index: i + 1 });
    }

    // Resume gameplay line clearing only after all seven pieces have landed.
    const cleared = this.clearLines();
    const finalSpin = this.superSevenPendingSpins?.filter(Boolean).at(-1) || null;
    this.superSevenPendingSpins = [];
    this.superSevenPendingClears = 0;
    if (cleared > 0) {
      // Super Seven resolves its rows in a dedicated path, so explicitly
      // preserve the line-clear award and its Blitz callouts here.
      const scoreBeforeClear = this.score;
      this.applyScore(cleared, finalSpin);
      const clearAward = this.score - scoreBeforeClear;
      lineClearPoints = clearAward;
      if (clearAward > 0 && !this.scoreEvents.some(event => event.amount === clearAward)) {
        this.scoreEvents.push({ amount: clearAward, amplified: false });
      }
      if (cleared === 4) this.actionEvents.push(this.backToBack ? "TETRIS+" : "TETRIS");
      else this.actionEvents.push(["", "SINGLE", "DOUBLE", "TRIPLE"][cleared] || "LINE CLEAR");
      this.updateFrenzyMeter(cleared);
      // Show the completed clear after the seven placement animations.
      this.cascadeFrames.push(snapshot());
      const clearFrame = this.cascadeFrames.length - 1;
      this.superSevenSoundEvents.push({ frame: clearFrame, lineClear: cleared });
      this.cascadeGravity({
        independentPieceIds: this.frenzy ? placedPieceIds : null
      });
      const triggered = [...this.pendingTriggeredPowerups];
      this.pendingTriggeredPowerups = [];
      this.queueTriggeredPowerups(triggered);
    } else {
      this.updateFrenzyMeter(0);
    }
    // Award Super Seven's placement points once, after its entire sequence.
    // This keeps the bonus independent from nested cascade/power-up resolution.
    const placementAward = piecesPlaced * 80;
    if (placementAward > 0) {
      this.score += placementAward;
      if (this.timeLeft >= ROUND_LENGTH_SECONDS - 30) this.scoreFirst30 += placementAward;
      this.scoreEvents.push({ amount: placementAward, amplified: false });
    }

    // Hold every score change until the final Super Seven landing has played.
    this.pendingSuperSevenScore = this.score - scoreBeforeSuperSeven;
    this.pendingSuperSevenFirst30 = this.scoreFirst30 - scoreFirst30BeforeSuperSeven;
    this.pendingSuperSevenScoreEvents = this.scoreEvents.splice(scoreEventStart);
    this.score = scoreBeforeSuperSeven;
    this.scoreFirst30 = scoreFirst30BeforeSuperSeven;

    this.currentPiece = activePiece;
    this.holdUsed = activeHoldUsed;
  }

  completeSuperSevenScoring() {
    // Commit any deferred Super Seven award even if another animation state
    // has already cleared the visual flag. Clearing the pending values makes
    // this safe to call more than once.
    this.score += this.pendingSuperSevenScore || 0;
    this.scoreFirst30 += this.pendingSuperSevenFirst30 || 0;
    this.scoreEvents.push(...(this.pendingSuperSevenScoreEvents || []));
    this.pendingSuperSevenScore = 0;
    this.pendingSuperSevenFirst30 = 0;
    this.pendingSuperSevenScoreEvents = [];
  }

  cascadeGravity({ clearDuringFall = true, independentPieceIds = null, initialCascadeClears = 0, preserveExistingFrames = false } = {}) {
    // Capture each completed gravity step for the interface to replay.
    const rootCascade = !this.cascadeResolving;
    if (rootCascade) {
      this.cascadeResolving = true;
      // The line clear that triggered this gravity sequence is chain 1.
      this.cascadeCombos = initialCascadeClears > 0 ? 1 : 0;
      // Super Seven has already recorded its seven placement animations.
      // Keep those frames when the lock that triggered it also needs a
      // normal cascade, and append the cascade frames afterward.
      if (!this.superSevenAnimation && !preserveExistingFrames) {
        this.cascadeFrames = [];
        this.cascadeSoundEvents = [];
      }
    }
    const captureFrame = () => {
      const frame = {
        board: this.board.map(row => [...row]),
        pieceIdBoard: this.pieceIdBoard.map(row => [...row]),
        coinBoard: this.coinBoard.map(row => [...row]),
        powerupBoard: this.powerupBoard.map(row => [...row]),
        repeaterBoard: this.repeaterBoard.map(row => [...row]),
            shinyBoard: this.shinyBoard.map(row => [...row]),
        frenzyRowIds: new Set(this.frenzyRowIds),
        clearedRows: this.clearedLineAnimations.splice(0),
        preClearPieceIdBoard: this.preClearPieceIdBoardForAnimation || null
      };
      this.preClearPieceIdBoardForAnimation = null;
      this.cascadeFrames.push(frame);
    };
    if (rootCascade) {
      // Frenzy only breaks apart tetrominoes placed by the action that
      // triggered this cascade. Older board pieces remain connected.
      const frenzyPiecesToSplit = independentPieceIds || this.frenzyPlacedPieceIds;
      if (frenzyPiecesToSplit?.size) this.breakPiecesIntoMinos(frenzyPiecesToSplit);
      this.frenzyPlacedPieceIds.clear();
      captureFrame();
      if (initialCascadeClears > 0) {
        this.cascadeSoundEvents.push({
          frame: this.cascadeFrames.length - 1,
          chain: this.cascadeCombos
        });
      }
    }
    let safety = 0;
    while (safety++ < BOARD_HEIGHT * 2) {
      const ids = new Set();
      for (let y = 0; y < BOARD_HEIGHT; y++) {
        for (let x = 0; x < BOARD_WIDTH; x++) {
          if (this.board[y][x]) {
            if (this.pieceIdBoard[y][x] == null) this.pieceIdBoard[y][x] = this.nextPieceId++;
            ids.add(this.pieceIdBoard[y][x]);
          }
        }
      }

      const pieces = [...ids].map(id => {
        const cells = [];
        for (let y = 0; y < BOARD_HEIGHT; y++) for (let x = 0; x < BOARD_WIDTH; x++) {
          if (this.pieceIdBoard[y][x] === id && this.board[y][x]) cells.push([y, x]);
        }
        return { id, cells, bottom: Math.max(...cells.map(([y]) => y)) };
      }).sort((a, b) => b.bottom - a.bottom);

      let moved = false;
      for (const piece of pieces) {
        // Keep the tetromino connected and drop it all the way to its
        // resting position before checking the board for completed lines.
        while (true) {
          const canFall = piece.cells.every(([y, x]) => {
            const belowY = y + 1;
            if (belowY >= BOARD_HEIGHT) return false;
            return !this.board[belowY][x] || this.pieceIdBoard[belowY][x] === piece.id;
          });
          if (!canFall) break;

          const snapshot = piece.cells.map(([y, x]) => ({
            y, x, block: this.board[y][x], coin: this.coinBoard[y][x],
            powerup: this.powerupBoard[y][x], repeater: this.repeaterBoard[y][x], shiny: this.shinyBoard[y][x], id: this.pieceIdBoard[y][x]
          }));
          for (const cell of snapshot) {
            this.board[cell.y][cell.x] = null;
            this.pieceIdBoard[cell.y][cell.x] = null;
            this.coinBoard[cell.y][cell.x] = null;
            this.powerupBoard[cell.y][cell.x] = null;
            this.repeaterBoard[cell.y][cell.x] = false;
            this.shinyBoard[cell.y][cell.x] = false;
          this.shinyBoard[cell.y][cell.x] = false;
          }
          for (const cell of snapshot) {
            this.board[cell.y + 1][cell.x] = cell.block;
            this.pieceIdBoard[cell.y + 1][cell.x] = cell.id;
            this.coinBoard[cell.y + 1][cell.x] = cell.coin;
            this.powerupBoard[cell.y + 1][cell.x] = cell.powerup;
            this.repeaterBoard[cell.y + 1][cell.x] = cell.repeater;
            this.shinyBoard[cell.y + 1][cell.x] = cell.shiny;
          }
          piece.cells = piece.cells.map(([y, x]) => [y + 1, x]);
          piece.bottom++;
          moved = true;
        }
      }

      const cleared = clearDuringFall ? this.clearLines() : 0;
      if (cleared) {
        this.cascadeCombos++;
        // Every additional line-clear step in a cascade adds one Frenzy point.
        this.addFrenzyMeter(1);
        if (this.cascadeCombos === 7) this.actionEvents.push("CASCADE");
        else if (this.cascadeCombos === 14) this.actionEvents.push("MEGA CASCADE");
        else if (this.cascadeCombos === 21) this.actionEvents.push("ULTRA CASCADE");
        if (this.frenzy) {
          // Re-break only the newly placed pieces after each cascade clear.
          const frenzyPiecesToSplit = independentPieceIds || this.frenzyPlacedPieceIds;
          if (frenzyPiecesToSplit?.size) this.breakPiecesIntoMinos(frenzyPiecesToSplit);
          if (this.cascadeCombos % 7 === 0) this.multiplier++;
        }
        this.applyScore(cleared, null);
        this.queueTriggeredPowerups(this.pendingTriggeredPowerups.splice(0));
      }
      if (moved || cleared) captureFrame();
      if (cleared) this.cascadeSoundEvents.push({
        frame: this.cascadeFrames.length - 1,
        lineClear: cleared,
        chain: this.cascadeCombos
      });
      if (!moved && !cleared) break;
    }
    if (!clearDuringFall) {
      const finalClears = this.clearLines();
      if (finalClears) this.applyScore(finalClears, null);
      if (finalClears) {
        captureFrame();
        this.cascadeSoundEvents.push({ frame: this.cascadeFrames.length - 1, lineClear: finalClears });
      }
    }
    if (rootCascade) this.cascadeResolving = false;
  }

  collectLastHurrah() {
    this.inLastHurrah = true; this.disableFrenzy = true;
    if (this.frenzy) this.deactivateFrenzyRows();
    this.frenzy = false; this.frenzyMeter = 0;
    const powersByPiece = new Map();
    let coinMinos = 0;
    for (let x = 0; x < BOARD_WIDTH; x++) for (let y = BOARD_HEIGHT-1; y >= BUFFER_ROWS; y--) {
      const pieceId = this.pieceIdBoard[y][x];
      if (this.coinBoard[y][x]) { coinMinos++; this.coinBoard[y][x] = null; }
      if (this.powerupBoard[y][x]) {
        if (pieceId != null) powersByPiece.set(pieceId, this.powerupBoard[y][x]);
        else powersByPiece.set(Symbol(), this.powerupBoard[y][x]);
        this.powerupBoard[y][x] = null;
        this.repeaterBoard[y][x] = false;
        this.shinyBoard[y][x] = false;
      }
    }
    this.coins += coinMinos * 10;
    this.score += coinMinos * 50;
    this.queueTriggeredPowerups([...powersByPiece.values()]);
    this.lastHurrahCount++;
  }

  applyFinisher(name) {
    if (!name || name === "none" || this.finisherUsed) return;
    this.finisherUsed = true;
    const scoreBeforeFinisher = this.score;
    this.finisherScoreBaseline = scoreBeforeFinisher;
    const recordFinisherPoints = () => { this.finisherPoints = this.score - scoreBeforeFinisher; };
    if (name === "Lucky Spin") {
      const factor = 2 + Math.floor(Math.random() * 4);
      this.score += this.scoreFirst30 * (factor - 1);
      recordFinisherPoints();
      return;
    }
    if (name === "Inversion") {
      const colors = ["#35d7ed", "#ffd34e", "#b36bff", "#64df83", "#ff647c", "#568bff", "#ff9b45"];
      let created = 0;
      for (let y = BUFFER_ROWS; y < BOARD_HEIGHT; y++) {
        for (let x = 0; x < BOARD_WIDTH; x++) {
          if (this.board[y][x]) {
            this.board[y][x] = null;
            this.pieceIdBoard[y][x] = null;
            this.coinBoard[y][x] = null;
            this.powerupBoard[y][x] = null;
            this.repeaterBoard[y][x] = false;
        this.shinyBoard[y][x] = false;
          } else {
            this.board[y][x] = colors[Math.floor(Math.random() * colors.length)];
            // Every inverted mino is an independent piece, so the entire
            // newly-created field can tumble and resolve into chain clears.
            this.pieceIdBoard[y][x] = this.nextPieceId++;
            this.coinBoard[y][x] = null;
            this.powerupBoard[y][x] = null;
            this.repeaterBoard[y][x] = false;
        this.shinyBoard[y][x] = false;
            created++;
          }
        }
      }
      this.actionEvents.push("INVERSION!");
      this.score += created * 15;
      // Let the inverted minos fall into place before checking for clears.
      // cascadeGravity resolves the initial and subsequent chain clears.
      this.cascadeGravity();
      recordFinisherPoints();
      return;
    }
    if (name === "Gifting Tree" || name === "Birthday Cake" || name === "Starfall" || name === "Elevate") {
      // All authored map finishers share one loader. Birthday Cake and Gifting
      // Tree appear at the bottom of the visible board; Starfall begins at the
      // very top of the hidden 20-row buffer and falls into the same landing area.
      const isStarfall = name === "Starfall";
      const isElevate = name === "Elevate";
      // Cake and Tree replace the board. Starfall lands over the current stack;
      // Elevate writes only its colored/marker cells over the visible board.
      if (!isStarfall && !isElevate) {
        for (let y = 0; y < BOARD_HEIGHT; y++) {
          this.board[y].fill(null);
          this.pieceIdBoard[y].fill(null);
          this.coinBoard[y].fill(null);
          this.powerupBoard[y].fill(null);
          this.repeaterBoard[y].fill(false);
          this.shinyBoard[y].fill(false);
        }
      }
      const map = isElevate ? corollaMap : isStarfall ? starfallMap : name === "Gifting Tree" ? giftingTreeMap : birthdayCakeMap;
      const grid = map.grid;
      const landingY = BOARD_HEIGHT - grid.length;
      const startY = isStarfall ? 0 : landingY;
      const availablePowerups = this.equippedPowerups?.length
        ? this.equippedPowerups
        : ["Lasers", "Time Shift", "Magnet", "Multiplier", "Three Strikes", "Super Seven", "Amplifier", "Repeater", "Mini Popcorn", "Nuke", "Jubilee Flair"];
      const colors = isStarfall
        ? { C: "#35d7ed", Y: "#ffd34e", B: "#568bff", "#": "#ff647c" }
        : isElevate
          ? { R: "#ff647c", W: "#f5f5f5", "#": "#35d7ed" }
          : name === "Gifting Tree"
          ? { G: "#64df83", Y: "#ffd34e", O: "#ff9b45", "#": "#64df83" }
          : { O: "#ff9b45", W: "#f5f5f5", R: "#ff647c", "#": "#b36bff" };
      const powerupsByCell = new Map();
      let filledCells = 0;
      grid.forEach((row, mapY) => [...row].forEach((cell, x) => {
        if (cell === "." || !cell) return;
        filledCells++;
        if (cell === "#") {
          powerupsByCell.set(`${mapY},${x}`, availablePowerups[Math.floor(Math.random() * availablePowerups.length)]);
        }
      }));

      const placeMapAt = offsetY => {
        const board = emptyBoard();
        const ids = emptyBoard();
        const coins = emptyBoard();
        const powers = emptyBoard();
        grid.forEach((row, mapY) => [...row].forEach((cell, x) => {
          if (cell === "." || !cell) return;
          const y = offsetY + mapY;
          if (y < 0 || y >= BOARD_HEIGHT) return;
          board[y][x] = colors[cell] || null;
          if (cell === "#") {
            powers[y][x] = powerupsByCell.get(`${mapY},${x}`) || null;
            // Each marker is its own collectible so multiple powerups in a
            // single cleared row are all preserved by clearLines().
            ids[y][x] = this.nextPieceId++;
          } else {
            ids[y][x] = 0;
          }
        }));
        return { board, pieceIdBoard: ids, coinBoard: coins, powerupBoard: powers, repeaterBoard: emptyBoard(), shinyBoard: emptyBoard(),
        shinyBoard: emptyBoard(),
          frenzyRowIds: new Set(), clearedRows: [] };
      };

      if (isElevate) {
        // Elevate overlays its authored formation on the bottom 20 visible rows.
        // Air cells are transparent: existing minos beneath them stay untouched.
        grid.forEach((row, mapY) => [...row].forEach((cell, x) => {
          if (cell === "." || !cell) return;
          const y = startY + mapY;
          if (y < BUFFER_ROWS || y >= BOARD_HEIGHT) return;
          this.board[y][x] = colors[cell] || null;
          this.pieceIdBoard[y][x] = cell === "#" ? this.nextPieceId++ : 0;
          this.coinBoard[y][x] = null;
          this.powerupBoard[y][x] = cell === "#" ? (powerupsByCell.get(`${mapY},${x}`) || null) : null;
          this.repeaterBoard[y][x] = false;
        this.shinyBoard[y][x] = false;
        }));
      } else if (isStarfall) {
        // Insert Starfall at the highest collision-free position, then let
        // ordinary cascade gravity settle every independently identified mino.
        const canPlaceAt = offsetY => grid.every((row, mapY) =>
          [...row].every((cell, x) => {
            if (cell === "." || !cell) return true;
            const boardY = offsetY + mapY;
            return boardY >= BOARD_HEIGHT || !this.board[boardY][x];
          })
        );
        let startOffset = 0;
        while (startOffset <= BOARD_HEIGHT - grid.length && !canPlaceAt(startOffset)) startOffset++;
        if (startOffset > BOARD_HEIGHT - grid.length) {
          recordFinisherPoints();
          return;
        }
        grid.forEach((row, mapY) => [...row].forEach((cell, x) => {
          if (cell === "." || !cell) return;
          const y = startOffset + mapY;
          this.board[y][x] = colors[cell] || null;
          this.pieceIdBoard[y][x] = this.nextPieceId++;
          this.coinBoard[y][x] = null;
          this.powerupBoard[y][x] = cell === "#" ? (powerupsByCell.get(mapY + "," + x) || null) : null;
          this.repeaterBoard[y][x] = false;
        this.shinyBoard[y][x] = false;
        }));
        this.score += filledCells * 20;
        this.cascadeGravity();
      } else {
        const landed = placeMapAt(startY);
        this.board = landed.board;
        this.pieceIdBoard = landed.pieceIdBoard;
        this.coinBoard = landed.coinBoard;
        this.powerupBoard = landed.powerupBoard;
        this.repeaterBoard = landed.repeaterBoard;
        this.shinyBoard = landed.shinyBoard || emptyBoard();
      }
      recordFinisherPoints();
      return;
    }
    if (name === "Popcorn") {
      const popcornRows = 4;
      const popcornIds = new Set();
      const poppedIds = new Set();
      // Slide four completely filled popcorn rows into the bottom, just like
      // Frenzy rows, but give every popcorn mino its own identity.
      for (let row = 0; row < popcornRows; row++) {
        this.board.shift();
        this.pieceIdBoard.shift();
        this.coinBoard.shift();
        this.powerupBoard.shift();
        this.repeaterBoard.shift(); this.shinyBoard.shift();
        const newRow = Array(BOARD_WIDTH).fill("#popcorn-unpopped");
        const newIds = newRow.map(() => {
          const id = this.nextPieceId++;
          popcornIds.add(id);
          return id;
        });
        this.board.push(newRow);
        this.pieceIdBoard.push(newIds);
        this.coinBoard.push(Array(BOARD_WIDTH).fill(null));
        this.powerupBoard.push(Array(BOARD_WIDTH).fill(null));
        this.repeaterBoard.push(Array(BOARD_WIDTH).fill(false));
      this.shinyBoard.push(Array(BOARD_WIDTH).fill(false));
      }

      this.actionEvents.push("POPCORN!");
      const findPopcornCells = () => {
        const cells = [];
        for (let y = 0; y < BOARD_HEIGHT; y++) {
          for (let x = 0; x < BOARD_WIDTH; x++) {
            const id = this.pieceIdBoard[y][x];
            if (popcornIds.has(id) && this.board[y][x]) cells.push({ x, y, id });
          }
        }
        return cells;
      };

      // Each pop inserts one new mino immediately above or below its source.
      // The column segment above the insertion point moves up one cell, making
      // room while preserving the popcorn mino and the rest of the stack.
      let safety = 0;
      while (poppedIds.size < popcornIds.size && safety++ < popcornIds.size * 12) {
        const active = findPopcornCells();
        if (!active.length) break;
        const source = active[Math.floor(Math.random() * active.length)];
        const insertAbove = source.y > 0 && Math.random() < 0.5;
        const insertY = insertAbove ? source.y - 1 : source.y;
        if (insertY < 0 || insertY >= BOARD_HEIGHT) {
          poppedIds.add(source.id);
          continue;
        }

        for (let y = 0; y < insertY; y++) {
          this.board[y][source.x] = this.board[y + 1]?.[source.x] ?? null;
          this.pieceIdBoard[y][source.x] = this.pieceIdBoard[y + 1]?.[source.x] ?? null;
          this.coinBoard[y][source.x] = this.coinBoard[y + 1]?.[source.x] ?? null;
          this.powerupBoard[y][source.x] = this.powerupBoard[y + 1]?.[source.x] ?? null;
          this.repeaterBoard[y][source.x] = this.repeaterBoard[y + 1]?.[source.x] ?? false;
          this.shinyBoard[y][source.x] = this.shinyBoard[y + 1]?.[source.x] ?? false;
        }
        // Both the source and the mino it creates use the popped popcorn texture.
        const sourceCell = findPopcornCells().find(cell => cell.id === source.id);
        if (sourceCell) this.board[sourceCell.y][sourceCell.x] = "#popcorn-popped";
        const poppedColor = "#popcorn-popped";
        const poppedId = this.nextPieceId++;
        this.board[insertY][source.x] = poppedColor;
        this.pieceIdBoard[insertY][source.x] = poppedId;
        this.coinBoard[insertY][source.x] = null;
        this.powerupBoard[insertY][source.x] = null;
        this.repeaterBoard[insertY][source.x] = false;
        this.shinyBoard[insertY][source.x] = false;
        poppedIds.add(source.id);

        this.cascadeFrames.push({
          board: this.board.map(row => [...row]),
          pieceIdBoard: this.pieceIdBoard.map(row => [...row]),
          coinBoard: this.coinBoard.map(row => [...row]),
          powerupBoard: this.powerupBoard.map(row => [...row]),
          repeaterBoard: this.repeaterBoard.map(row => [...row]),
            shinyBoard: this.shinyBoard.map(row => [...row]),
          frenzyRowIds: new Set(this.frenzyRowIds),
          clearedRows: [],
          popcornPopCells: [{ x: source.x, y: insertY }],
          holdDuration: 0.16
        });
      }

      // Once every original popcorn mino has popped at least once, clear all
      // remaining popcorn and let the newly created minos cascade normally.
      for (let y = 0; y < BOARD_HEIGHT; y++) {
        for (let x = 0; x < BOARD_WIDTH; x++) {
          if (!popcornIds.has(this.pieceIdBoard[y][x])) continue;
          this.board[y][x] = null;
          this.pieceIdBoard[y][x] = null;
          this.coinBoard[y][x] = null;
          this.powerupBoard[y][x] = null;
          this.repeaterBoard[y][x] = false;
        this.shinyBoard[y][x] = false;
        }
      }
      this.score += poppedIds.size * 250;
      this.cascadeResolving = true;
      this.cascadeGravity();
      this.cascadeResolving = false;
      recordFinisherPoints();
      return;
    }
    if (name === "Mino Rain") {
      const rowCount = 12 + Math.floor(Math.random() * 7);
      const colors = ["#35d7ed", "#ffd34e", "#b36bff", "#64df83", "#ff647c", "#568bff", "#ff9b45"];
      let dropped = 0;
      for (let rowIndex = 0; rowIndex < rowCount; rowIndex++) {
        const gap = Math.floor(Math.random() * BOARD_WIDTH);
        const rowY = rowIndex;
        for (let x = 0; x < BOARD_WIDTH; x++) {
          if (x === gap) continue;
          this.board[rowY][x] = colors[Math.floor(Math.random() * colors.length)];
          // Each mino falls independently, allowing the rain to weave through
          // the existing stack and create genuine cascade clears.
          this.pieceIdBoard[rowY][x] = this.nextPieceId++;
          this.coinBoard[rowY][x] = null;
          this.powerupBoard[rowY][x] = null;
          this.repeaterBoard[rowY][x] = false;
          dropped++;
        }
      }
      this.actionEvents.push("MINO RAIN!");
      this.score += dropped * 35;
      this.cascadeGravity();
      recordFinisherPoints();
      return;
    }
    recordFinisherPoints();
  }

  resolveLastHurrahBoard() {
    // Last Hurrah breaks every remaining mino away from its original piece.
    for (let y = 0; y < BOARD_HEIGHT; y++) {
      for (let x = 0; x < BOARD_WIDTH; x++) {
        this.pieceIdBoard[y][x] = this.board[y][x] ? this.nextPieceId++ : null;
      }
    }
    this.cascadeGravity({ clearDuringFall: false });
  }

  updateTimer(deltaSeconds) {
    if (this.gameOver || this.paused || this.timeExpired) return;
    this.timeLeft = Math.max(0, this.timeLeft - deltaSeconds);
    if (this.timeLeft === 0) this.timeExpired = true;
  }

  update(deltaSeconds) {
    if (this.gameOver || this.paused || this.timeExpired || this.inLastHurrah || this.powerupBusy) return;
    this.updateTimer(deltaSeconds);
    if (this.timeExpired) return;

    // Automatic gravity is fixed game pacing, not a configurable setting.
    this.dropTimer += deltaSeconds;
    const automaticFallInterval = 2;
    while (this.dropTimer >= automaticFallInterval) {
      this.dropTimer -= automaticFallInterval;
      if (!this.stepDown()) {
        this.dropTimer = 0;
        break;
      }
    }

    if (this.isGrounded()) {
      this.lockTimer += deltaSeconds;
      if (this.lockTimer >= LOCK_DELAY_SECONDS) this.lockPiece();
    } else {
      this.lockTimer = 0;
    }
  }

  togglePause() {
    if (!this.gameOver) this.paused = !this.paused;
  }
}
