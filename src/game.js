// STACK BLITZ GAME ENGINE
// This file contains the rules of the game, not the visual design.
// You can redesign the HTML and CSS without needing to rewrite this file.

export const BOARD_WIDTH = 10;
export const BOARD_HEIGHT = 20;
export const ROUND_LENGTH_SECONDS = 120;

// Each number represents a different block color.
// The shapes are stored as small grids of 1s and 0s.
const PIECES = [
  { name: "I", color: "#35d7ed", shape: [[1, 1, 1, 1]] },
  { name: "O", color: "#ffd34e", shape: [[1, 1], [1, 1]] },
  { name: "T", color: "#b36bff", shape: [[0, 1, 0], [1, 1, 1]] },
  { name: "S", color: "#64df83", shape: [[0, 1, 1], [1, 1, 0]] },
  { name: "Z", color: "#ff647c", shape: [[1, 1, 0], [0, 1, 1]] },
  { name: "J", color: "#568bff", shape: [[1, 0, 0], [1, 1, 1]] },
  { name: "L", color: "#ff9b45", shape: [[0, 0, 1], [1, 1, 1]] }
];

// Make a fresh empty board. Each cell is either null or a block color.
function createEmptyBoard() {
  return Array.from({ length: BOARD_HEIGHT }, () =>
    Array(BOARD_WIDTH).fill(null)
  );
}

// Copy a shape so rotating a piece never changes the original template.
function copyShape(shape) {
  return shape.map(row => [...row]);
}

export class GameEngine {
  constructor() {
    this.reset();
  }

  // Start a completely fresh round.
  reset() {
    this.board = createEmptyBoard();
    this.score = 0;
    this.lines = 0;
    this.level = 1;
    this.timeLeft = ROUND_LENGTH_SECONDS;
    this.gameOver = false;
    this.paused = false;
    this.dropTimer = 0;
    this.bag = [];
    this.nextPiece = this.createPiece();
    this.currentPiece = this.createPiece();
  }

  // A shuffled bag makes sure all seven block types appear before repeats.
  createPiece() {
    if (this.bag.length === 0) {
      this.bag = [...PIECES].sort(() => Math.random() - 0.5);
    }

    const template = this.bag.pop();
    const shape = copyShape(template.shape);

    return {
      name: template.name,
      color: template.color,
      shape,
      x: Math.floor((BOARD_WIDTH - shape[0].length) / 2),
      y: 0
    };
  }

  // Check whether a piece would overlap the wall, floor or settled blocks.
  collides(piece, offsetX = 0, offsetY = 0, shape = piece.shape) {
    for (let row = 0; row < shape.length; row++) {
      for (let col = 0; col < shape[row].length; col++) {
        if (!shape[row][col]) continue;

        const boardX = piece.x + col + offsetX;
        const boardY = piece.y + row + offsetY;

        if (boardX < 0 || boardX >= BOARD_WIDTH || boardY >= BOARD_HEIGHT) {
          return true;
        }

        if (boardY >= 0 && this.board[boardY][boardX]) {
          return true;
        }
      }
    }

    return false;
  }

  move(direction) {
    if (this.gameOver || this.paused) return false;

    if (!this.collides(this.currentPiece, direction, 0)) {
      this.currentPiece.x += direction;
      return true;
    }

    return false;
  }

  rotate() {
    if (this.gameOver || this.paused) return false;

    const oldShape = this.currentPiece.shape;
    const rotated = oldShape[0].map((_, col) =>
      oldShape.map(row => row[col]).reverse()
    );

    // Basic wall adjustment: try a few nearby positions before giving up.
    for (const shift of [0, -1, 1, -2, 2]) {
      if (!this.collides(this.currentPiece, shift, 0, rotated)) {
        this.currentPiece.x += shift;
        this.currentPiece.shape = rotated;
        return true;
      }
    }

    return false;
  }

  // Move down one cell. If blocked, lock the piece into the board.
  stepDown() {
    if (this.gameOver || this.paused) return false;

    if (!this.collides(this.currentPiece, 0, 1)) {
      this.currentPiece.y++;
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

  // Instantly move the current block to the lowest available row.
  hardDrop() {
    if (this.gameOver || this.paused) return;

    let distance = 0;
    while (!this.collides(this.currentPiece, 0, 1)) {
      this.currentPiece.y++;
      distance++;
    }

    this.score += distance * 2;
    this.lockPiece();
  }

  lockPiece() {
    const piece = this.currentPiece;

    for (let row = 0; row < piece.shape.length; row++) {
      for (let col = 0; col < piece.shape[row].length; col++) {
        if (!piece.shape[row][col]) continue;

        const boardY = piece.y + row;
        const boardX = piece.x + col;

        // A block locked above the visible board means the player has topped out.
        if (boardY < 0) {
          this.gameOver = true;
          return;
        }

        this.board[boardY][boardX] = piece.color;
      }
    }

    this.clearLines();
    this.currentPiece = this.nextPiece;
    this.nextPiece = this.createPiece();

    if (this.collides(this.currentPiece)) {
      this.gameOver = true;
    }
  }

  clearLines() {
    let cleared = 0;

    // Full rows are removed; new empty rows are added at the top.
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

    if (cleared > 0) {
      const points = [0, 100, 300, 500, 800];
      this.score += points[cleared] || cleared * 250;
      this.lines += cleared;
      this.level = Math.floor(this.lines / 10) + 1;
    }
  }

  // Called by the animation loop. The falling speed increases with level.
  update(deltaSeconds) {
    if (this.gameOver || this.paused) return;

    this.timeLeft = Math.max(0, this.timeLeft - deltaSeconds);
    if (this.timeLeft === 0) {
      this.gameOver = true;
      return;
    }

    this.dropTimer += deltaSeconds;
    const dropInterval = Math.max(0.12, 0.8 - (this.level - 1) * 0.06);

    if (this.dropTimer >= dropInterval) {
      this.dropTimer = 0;
      this.stepDown();
    }
  }

  togglePause() {
    if (!this.gameOver) this.paused = !this.paused;
  }
}
