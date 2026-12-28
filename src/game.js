// STACK BLITZ GAME ENGINE
// Game rules live here. Visual styling belongs in style.css and index.html.

export const BOARD_WIDTH = 10;
export const BOARD_HEIGHT = 20;
export const ROUND_LENGTH_SECONDS = 120;

// The only rotation system: Super Rotation System (SRS).
const PIECES = [
  { name: "I", color: "#35d7ed", shape: [[1, 1, 1, 1]] },
  { name: "O", color: "#ffd34e", shape: [[1, 1], [1, 1]] },
  { name: "T", color: "#b36bff", shape: [[0, 1, 0], [1, 1, 1]] },
  { name: "S", color: "#64df83", shape: [[0, 1, 1], [1, 1, 0]] },
  { name: "Z", color: "#ff647c", shape: [[1, 1, 0], [0, 1, 1]] },
  { name: "J", color: "#568bff", shape: [[1, 0, 0], [1, 1, 1]] },
  { name: "L", color: "#ff9b45", shape: [[0, 0, 1], [1, 1, 1]] }
];

const JLSTZ_KICKS = {
  "0>1": [[0,0],[-1,0],[-1,-1],[0,2],[-1,2]],
  "1>0": [[0,0],[1,0],[1,1],[0,-2],[1,-2]],
  "1>2": [[0,0],[1,0],[1,1],[0,-2],[1,-2]],
  "2>1": [[0,0],[-1,0],[-1,-1],[0,2],[-1,2]],
  "2>3": [[0,0],[1,0],[1,-1],[0,2],[1,2]],
  "3>2": [[0,0],[-1,0],[-1,1],[0,-2],[-1,-2]],
  "3>0": [[0,0],[-1,0],[-1,1],[0,-2],[-1,-2]],
  "0>3": [[0,0],[1,0],[1,-1],[0,2],[1,2]]
};
const I_KICKS = {
  "0>1": [[0,0],[-2,0],[1,0],[-2,1],[1,-2]],
  "1>0": [[0,0],[2,0],[-1,0],[2,-1],[-1,2]],
  "1>2": [[0,0],[-1,0],[2,0],[-1,-2],[2,1]],
  "2>1": [[0,0],[1,0],[-2,0],[1,2],[-2,-1]],
  "2>3": [[0,0],[2,0],[-1,0],[2,-1],[-1,2]],
  "3>2": [[0,0],[-2,0],[1,0],[-2,1],[1,-2]],
  "3>0": [[0,0],[1,0],[-2,0],[1,2],[-2,-1]],
  "0>3": [[0,0],[-1,0],[2,0],[-1,-2],[2,1]]
};

const copyShape = shape => shape.map(row => [...row]);
const emptyBoard = () => Array.from({ length: BOARD_HEIGHT }, () => Array(BOARD_WIDTH).fill(null));

function rotateMatrix(shape, direction) {
  if (direction === 1) {
    return shape[0].map((_, col) => shape.map(row => row[col]).reverse());
  }
  return shape[0].map((_, col) => shape.map(row => row[row.length - 1 - col]));
}

function shuffledBag() {
  const bag = [...PIECES];
  // Fisher-Yates shuffle: every one of the seven pieces appears exactly once.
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
    this.gameOver = false;
    this.paused = false;
    this.dropTimer = 0;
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
      this.queue.push({ name: template.name, color: template.color, shape: copyShape(template.shape) });
    }
  }

  makePiece(template) {
    const shape = copyShape(template.shape);
    return {
      name: template.name,
      color: template.color,
      shape,
      rotation: 0,
      x: Math.floor((BOARD_WIDTH - shape[0].length) / 2),
      y: 0
    };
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

  move(direction) {
    if (this.gameOver || this.paused) return false;
    if (this.collides(this.currentPiece, direction, 0)) return false;
    this.currentPiece.x += direction;
    this.lastMoveWasRotation = false;
    return true;
  }

  rotate(direction = 1) {
    if (this.gameOver || this.paused) return false;
    const piece = this.currentPiece;
    if (piece.name === "O") {
      this.lastMoveWasRotation = true;
      this.lastKickIndex = 0;
      return true;
    }

    const from = piece.rotation;
    const to = (from + (direction === 1 ? 1 : 3)) % 4;
    const rotated = rotateMatrix(piece.shape, direction);
    const table = piece.name === "I" ? I_KICKS : JLSTZ_KICKS;
    const tests = table[`${from}>${to}`];

    for (let i = 0; i < tests.length; i++) {
      const [dx, up] = tests[i];
      const dy = -up; // SRS tables use positive-up; the canvas uses positive-down.
      if (!this.collides(piece, dx, dy, rotated)) {
        piece.x += dx;
        piece.y += dy;
        piece.shape = rotated;
        piece.rotation = to;
        this.lastMoveWasRotation = true;
        this.lastKickIndex = i;
        return true;
      }
    }
    return false;
  }

  hold() {
    if (this.gameOver || this.paused || this.holdUsed) return false;
    const outgoing = { name: this.currentPiece.name, color: this.currentPiece.color,
      shape: copyShape(PIECES.find(p => p.name === this.currentPiece.name).shape) };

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
    if (this.collides(this.currentPiece)) this.gameOver = true;
    return true;
  }

  stepDown() {
    if (this.gameOver || this.paused) return false;
    if (!this.collides(this.currentPiece, 0, 1)) {
      this.currentPiece.y++;
      this.lastMoveWasRotation = false;
      return true;
    }
    this.lockPiece();
    return false;
  }

  softDrop() {
    if (this.stepDown()) {
      this.score += 1;
      return true;
    }
    return false;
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

  isSpin() {
    if (!this.lastMoveWasRotation) return null;
    const p = this.currentPiece;
    const centerX = p.x + 1;
    const centerY = p.y + 1;
    const corners = [[-1,-1],[1,-1],[-1,1],[1,1]];
    const occupied = corners.filter(([dx,dy]) => {
      const x = centerX + dx;
      const y = centerY + dy;
      return x < 0 || x >= BOARD_WIDTH || y >= BOARD_HEIGHT || (y >= 0 && this.board[y][x]);
    }).length;

    if (p.name === "T" && occupied >= 3) {
      return this.lastKickIndex === 4 ? "t-spin" : "t-spin";
    }
    // All-spin: a rotation-only placement with three or more blocked corners.
    if (p.name !== "T" && occupied >= 3) return "all-spin";
    return null;
  }

  lockPiece() {
    const piece = this.currentPiece;
    const spin = this.isSpin();
    for (let row = 0; row < piece.shape.length; row++) {
      for (let col = 0; col < piece.shape[row].length; col++) {
        if (!piece.shape[row][col]) continue;
        const y = piece.y + row;
        const x = piece.x + col;
        if (y < 0) {
          this.gameOver = true;
          return;
        }
        this.board[y][x] = piece.color;
      }
    }

    const cleared = this.clearLines();
    this.applyScore(cleared, spin);
    this.currentPiece = this.takeNextPiece();
    this.holdUsed = false;
    this.lastMoveWasRotation = false;
    this.lastKickIndex = -1;
    if (this.collides(this.currentPiece)) this.gameOver = true;
  }

  applyScore(cleared, spin) {
    const normal = [0, 100, 300, 500, 800];
    let points = normal[cleared] || cleared * 250;
    let difficult = cleared === 4 || (spin && cleared > 0);

    if (spin) {
      const spinBase = spin === "t-spin" ? [400, 800, 1200, 1600] : [200, 400, 600, 800];
      points = spinBase[cleared] ?? spinBase[3];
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
    while (this.board.length < BOARD_HEIGHT) this.board.unshift(Array(BOARD_WIDTH).fill(null));
    return cleared;
  }

  update(deltaSeconds, softDropFactor = 20, softDropActive = false) {
    if (this.gameOver || this.paused) return;
    this.timeLeft = Math.max(0, this.timeLeft - deltaSeconds);
    if (this.timeLeft === 0) {
      this.gameOver = true;
      return;
    }

    this.dropTimer += deltaSeconds;
    const automaticFallInterval = 0.8; // Internal game pacing, not a player setting.
    const interval = softDropActive ? automaticFallInterval / Math.max(1, softDropFactor) : automaticFallInterval;
    if (this.dropTimer >= interval) {
      this.dropTimer = 0;
      this.stepDown();
    }
  }

  togglePause() {
    if (!this.gameOver) this.paused = !this.paused;
  }
}
