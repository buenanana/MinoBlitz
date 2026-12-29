// STACK BLITZ GAME ENGINE
// Game rules live here. Visual styling belongs in style.css and index.html.

export const BOARD_WIDTH = 10;
export const BOARD_VISIBLE_HEIGHT = 20;
export const BUFFER_ROWS = 20;
export const BOARD_HEIGHT = BOARD_VISIBLE_HEIGHT + BUFFER_ROWS;
export const ROUND_LENGTH_SECONDS = 120;

const LOCK_DELAY_SECONDS = 0.5;
const PLACEMENT_LIMIT = 6;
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

  isOccupiedCorner(x, y) {
    if (x < 0 || x >= BOARD_WIDTH || y < 0 || y >= BOARD_HEIGHT) return true;
    return Boolean(this.board[y][x]);
  }

  isSpin() {
    const piece = this.currentPiece;
    if (!this.lastMoveWasRotation) return null;

    const centerX = piece.x + 1;
    const centerY = piece.y + 1;
    const corners = [
      [-1, -1], [1, -1],
      [-1, 1], [1, 1]
    ];
    const occupiedCorners = corners.filter(([dx, dy]) =>
      this.isOccupiedCorner(centerX + dx, centerY + dy)
    );

    if (occupiedCorners.length < 3) return null;

    if (piece.name !== "T") {
      return piece.name === "O" ? null : "all-spin";
    }

    // The two corners in front of the T determine full vs. mini.
    const frontCorners = [
      [[-1, -1], [1, -1]],
      [[1, -1], [1, 1]],
      [[-1, 1], [1, 1]],
      [[-1, -1], [-1, 1]]
    ][piece.rotation];

    const frontCount = frontCorners.filter(([dx, dy]) =>
      this.isOccupiedCorner(centerX + dx, centerY + dy)
    ).length;

    if (frontCount === 2 || this.lastKickIndex === 4) return "t-spin";
    return "t-spin-mini";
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
      shape: copyShape(this.currentPiece.shape), path: []
    };
    const queue = [start];
    const seen = new Set([`${start.x},${start.y},${start.rotation}`]);
    const landings = new Map();
    const key = p => `${p.x},${p.rotation}`;

    // Explore every reachable position, including rotations and SRS kicks.
    while (queue.length) {
      const p = queue.shift();
      const probe = { ...this.currentPiece, x:p.x, y:p.y, rotation:p.rotation, shape:p.shape };

      if (this.collides(probe, 0, 1)) {
        const landingKey = key(p);
        if (!landings.has(landingKey)) {
          landings.set(landingKey, {
            x:p.x, y:p.y, rotation:p.rotation,
            shape:copyShape(p.shape), path:p.path
          });
        }
        continue;
      }

      const moves = [
        {a:"left",dx:-1,dy:0}, {a:"right",dx:1,dy:0},
        {a:"down",dx:0,dy:1}, {a:"cw",rot:1}, {a:"ccw",rot:-1}
      ];

      for (const move of moves) {
        const next = { ...probe, shape:copyShape(p.shape) };
        if (move.rot) {
          if (next.name === "O") continue;
          const from = next.rotation;
          const to = (from + (move.rot === 1 ? 1 : 3)) % 4;
          const rotated = rotateMatrix(next.shape, move.rot);
          const table = next.name === "I" ? I_KICKS : JLSTZ_KICKS;
          let valid = false;

          for (const [dx, up] of table[`${from}>${to}`]) {
            const dy = -up;
            if (!this.collides(next, dx, dy, rotated)) {
              next.x += dx; next.y += dy; next.shape = rotated;
              next.rotation = to; valid = true; break;
            }
          }
          if (!valid) continue;
        } else {
          if (this.collides(next, move.dx, move.dy)) continue;
          next.x += move.dx; next.y += move.dy;
        }

        const stateKey = `${next.x},${next.y},${next.rotation}`;
        if (seen.has(stateKey)) continue;
        seen.add(stateKey);
        queue.push({
          x:next.x, y:next.y, rotation:next.rotation,
          shape:next.shape, path:p.path.concat(move.a)
        });
      }
    }

    // Evaluate each landing by simulating its result on a copy of the board.
    // Higher scores favor line clears and a low, hole-free, even stack.
    const evaluate = option => {
      const board = this.board.map(row => [...row]);
      for (let row = 0; row < option.shape.length; row++) {
        for (let col = 0; col < option.shape[row].length; col++) {
          if (!option.shape[row][col]) continue;
          const y = option.y + row;
          const x = option.x + col;
          if (y >= 0 && y < BOARD_HEIGHT) board[y][x] = this.currentPiece.color;
        }
      }

      const remaining = board.filter(row => !row.every(Boolean));
      const cleared = BOARD_HEIGHT - remaining.length;
      while (remaining.length < BOARD_HEIGHT) remaining.unshift(Array(BOARD_WIDTH).fill(null));
      const resultBoard = remaining;
      const heights = Array(BOARD_WIDTH).fill(0);
      let holes = 0;
      let hiddenBlocks = 0;

      for (let x = 0; x < BOARD_WIDTH; x++) {
        let foundBlock = false;
        for (let y = 0; y < BOARD_HEIGHT; y++) {
          if (resultBoard[y][x]) {
            if (y < BUFFER_ROWS) hiddenBlocks++;
            else if (!foundBlock) {
              heights[x] = BOARD_VISIBLE_HEIGHT - (y - BUFFER_ROWS);
              foundBlock = true;
            }
          } else if (foundBlock && y >= BUFFER_ROWS) {
            holes++;
          }
        }
      }

      const aggregateHeight = heights.reduce((sum, height) => sum + height, 0);
      const bumpiness = heights.slice(1).reduce(
        (sum, height, index) => sum + Math.abs(height - heights[index]), 0
      );
      const maxHeight = Math.max(...heights);
      return cleared * 12
        - aggregateHeight * 0.45
        - holes * 3.5
        - bumpiness * 0.25
        - maxHeight * 0.4
        - hiddenBlocks * 8;
    };

    return [...landings.values()]
      .map(option => ({ ...option, score: evaluate(option) }))
      .sort((a, b) => b.score - a.score || a.x - b.x || a.rotation - b.rotation);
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
