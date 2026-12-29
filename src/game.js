// STACK BLITZ GAME ENGINE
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
    this.score = 0;
    this.lines = 0;
    this.combo = -1;
    this.backToBack = false;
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
    const shape = copyShape(template.shape);
    const piece = {
      name: template.name,
      color: template.color,
      shape,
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
    if (this.gameOver || this.paused) return false;
    const wasGrounded = this.isGrounded();

    if (this.collides(this.currentPiece, direction, 0)) return false;
    this.currentPiece.x += direction;
    this.lastMoveWasRotation = false;
    this.lastKickIndex = -1;
    this.resetLockAfterPlayerMove(wasGrounded);
    return true;
  }

  rotate(direction = 1) {
    if (this.gameOver || this.paused) return false;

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
    if (this.gameOver || this.paused || this.holdUsed) return false;

    const outgoing = {
      name: this.currentPiece.name,
      color: this.currentPiece.color,
      shape: copyShape(PIECES.find(p => p.name === this.currentPiece.name).shape)
    };

    if (this.holdPiece) {
      const incoming = this.holdPiece;
      this.holdPiece = outgoing;
      this.currentPiece = this.makePiece(incoming);
    } else {
      this.holdPiece = outgoing;
      this.currentPiece = this.takeNextPiece();
    }

    this.holdUsed = true;
    this.lastMoveWasRotation = false;
    this.lastKickIndex = -1;
    if (this.collides(this.currentPiece)) this.clearTopFiveVisibleRows();
    return true;
  }

  stepDown() {
    if (this.gameOver || this.paused) return false;
    if (this.collides(this.currentPiece, 0, 1)) return false;

    this.currentPiece.y++;
    this.lastMoveWasRotation = false;
    this.lastKickIndex = -1;
    this.lockTimer = 0;
    return true;
  }

  hardDrop() {
    if (this.gameOver || this.paused) return 0;
    let distance = 0;

    while (!this.collides(this.currentPiece, 0, 1)) {
      this.currentPiece.y++;
      distance++;
    }

    this.score += distance * 2;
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
        minY = Math.min(minY, y);
      }
    }

    // Clear the five visible top rows AND the hidden buffer above them.
    // This keeps the board dimensions fixed while ensuring the next spawn
    // cannot remain blocked by leftover overflow cells.
    if (toppedOut || minY < BUFFER_ROWS) this.clearTopFiveVisibleRows();

    const cleared = this.clearLines();
    this.applyScore(cleared, spin);
    this.lastLockEvent = {
      spin, cleared, toppedOut,
      allClear: this.board.every(row => row.every(cell => !cell))
    };

    // The clock may expire while a piece is traveling or falling. Let that
    // piece finish and score, then end the round before spawning another.
    if (this.timeExpired) {
      this.gameOver = true;
      return;
    }

    this.currentPiece = this.takeNextPiece();
    this.holdUsed = false;
    this.lastMoveWasRotation = false;
    this.lastKickIndex = -1;

    // The recovery area is now empty, so a normal spawn should be valid.
    // Keep a final guard in case a future spawn position changes.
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
    for (let y = 0; y < recoveryEnd; y++) this.board[y].fill(null);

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

      const heights = Array(BOARD_WIDTH).fill(0);
      let holes = 0, deepHoles = 0, hiddenBlocks = 0;
      for (let x = 0; x < BOARD_WIDTH; x++) {
        let firstBlock = -1;
        for (let y = BUFFER_ROWS; y < BOARD_HEIGHT; y++) {
          if (remaining[y][x]) {
            if (firstBlock < 0) firstBlock = y;
          } else if (firstBlock >= 0) {
            holes++;
            deepHoles += Math.max(1, BOARD_HEIGHT - y);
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
      let wellPenalty = 0;
      for (let x = 0; x < BOARD_WIDTH; x++) {
        const left = x === 0 ? BOARD_VISIBLE_HEIGHT : heights[x - 1];
        const right = x === BOARD_WIDTH - 1 ? BOARD_VISIBLE_HEIGHT : heights[x + 1];
        const depth = Math.max(0, Math.min(left, right) - heights[x]);
        wellPenalty += depth * depth * 0.22;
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
        - holes * 500
        - aggregateHeight * 10
        - bumpiness * 5
        - rowsAboveBottom * 20;

      return {
        score, cleared, spin, heights, holes, wellPenalty,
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
    const normal = [0, 100, 300, 500, 800];
    let points = normal[cleared] || cleared * 250;
    const difficult = cleared === 4 || (spin && cleared > 0);

    if (spin === "t-spin") {
      points = [400, 800, 1200, 1600][cleared] ?? 1600;
    } else if (spin === "t-spin-mini") {
      points = [100, 200, 400][cleared] ?? 400;
    } else if (spin === "all-spin") {
      points = [200, 400, 600, 800][cleared] ?? 800;
    } else if (spin === "all-spin-mini") {
      points = [100, 200, 400, 600][cleared] ?? 600;
    }

    if (cleared > 0) {
      this.combo++;
      points += Math.max(0, this.combo) * 50;
      if (difficult && this.backToBack) points = Math.floor(points * 1.5);
      this.backToBack = difficult ? true : false;
      this.lines += cleared;
    } else {
      this.combo = -1;
    }

    this.score += points;
  }

  clearLines() {
    let cleared = 0;
    this.board = this.board.filter(row => {
      if (row.every(cell => cell !== null)) {
        cleared++;
        return false;
      }
      return true;
    });

    while (this.board.length < BOARD_HEIGHT) {
      this.board.unshift(Array(BOARD_WIDTH).fill(null));
    }
    return cleared;
  }

  updateTimer(deltaSeconds) {
    if (this.gameOver || this.paused || this.timeExpired) return;
    this.timeLeft = Math.max(0, this.timeLeft - deltaSeconds);
    if (this.timeLeft === 0) this.timeExpired = true;
  }

  update(deltaSeconds) {
    if (this.gameOver || this.paused) return;
    this.updateTimer(deltaSeconds);
    if (this.timeExpired) {
      this.gameOver = true;
      return;
    }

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
