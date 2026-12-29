  scoreSuperSevenBoard(source) {
    // Score the eventual post-clear board, but preserve full rows in the
    // search state so later pieces see the same board Super Seven uses.
    const remaining = source.filter(row => !row.every(Boolean));
    const cleared = source.length - remaining.length;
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
          deepHoles += y - firstBlock;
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
      wellPenalty += depth * depth;
    }
    const clearScores = [0, 200, 600, 1000, 1600, 1750, 2520, 3430, 4480, 5670, 7000];
    const clearValue = clearScores[cleared] ?? (cleared > 10 ? cleared * cleared * 70 : 0);
    return clearValue - holes * 500 - deepHoles * 45 - hiddenBlocks * 1200
      - aggregateHeight * 10 - bumpiness * 5 - wellPenalty * 12 - maxHeight * 20;
  }

  findBestSuperSevenSequence() {
    // Strictly bounded beam search: at most 3 retained plans, 2 landings per
    // shape, and 100 explored movement states for each candidate piece.
    const originalBoard = this.board;
    const originalPiece = this.currentPiece;
    const beamWidth = 3;
    const placementsPerPiece = 2;
    const statesPerCandidate = 100;
    let beam = [{
      board: originalBoard.map(row => [...row]),
      sequence: [],
      strikes: this.threeStrikes,
      score: this.scoreSuperSevenBoard(originalBoard)
    }];

    try {
      for (let depth = 0; depth < 7; depth++) {
        const nextBeam = [];
        const seenBoards = new Set();
        for (const node of beam) {
          this.board = node.board;
          const templates = node.strikes > 0
            ? PIECES.filter(piece => piece.name === "I")
            : PIECES;
          for (const template of templates) {
            const shape = copyShape(template.shape);
            const candidate = {
              name: template.name, color: template.color, shape,
              rotation: 0,
              x: Math.floor((BOARD_WIDTH - shape.length) / 2),
              y: template.name === "I" ? 18 : 19,
              powerup: null, pieceId: 0
            };
            this.currentPiece = candidate;
            const options = this.getPlacementOptions(placementsPerPiece, statesPerCandidate);
            for (const placement of options) {
              const nextBoard = node.board.map(row => [...row]);
              placement.shape.forEach((row, py) => row.forEach((filled, px) => {
                const y = placement.y + py, x = placement.x + px;
                if (filled && y >= 0 && y < BOARD_HEIGHT) nextBoard[y][x] = candidate.color;
              }));
              const signature = nextBoard.map(row => row.map(cell => cell ? "1" : "0").join("")).join("");
              if (seenBoards.has(signature)) continue;
              seenBoards.add(signature);
              nextBeam.push({
                board: nextBoard,
                sequence: node.sequence.concat([{
                  name: candidate.name, color: candidate.color,
                  shape: copyShape(candidate.shape),
                  x: placement.x, y: placement.y, rotation: placement.rotation,
                  landingShape: copyShape(placement.shape),
                  lastRotation: placement.lastRotation,
                  lastKickIndex: placement.lastKickIndex
                }]),
                strikes: Math.max(0, node.strikes - 1),
                score: this.scoreSuperSevenBoard(nextBoard)
              });
            }
          }
        }
        if (!nextBeam.length) break;
        nextBeam.sort((a, b) => b.score - a.score);
        beam = nextBeam.slice(0, beamWidth);
      }
      return beam.filter(node => node.sequence.length === 7)
        .sort((a, b) => b.score - a.score)[0]?.sequence || [];
    } finally {
      this.board = originalBoard;
      this.currentPiece = originalPiece;
    }
  }

  dropOptimizedSeven() {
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

    const plannedSequence = this.findBestSuperSevenSequence();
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
      const spin = this.detectSpin({
        ...this.currentPiece, x: planned.x, y: planned.y,
        rotation: planned.rotation, shape: planned.landingShape
      }, this.board, planned.lastRotation, planned.lastKickIndex);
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

  cascadeGravity({ clearDuringFall = true, independentPieceIds = null, initialCascadeClears = 0 } = {}) {
    // Capture each completed gravity step for the interface to replay.
    const rootCascade = !this.cascadeResolving;
    if (rootCascade) {
      this.cascadeResolving = true;
      // The line clear that triggered this gravity sequence is chain 1.
      this.cascadeCombos = initialCascadeClears > 0 ? 1 : 0;
      // Super Seven has already recorded its seven placement animations.
      // Keep those frames when the lock that triggered it also needs a
      // normal cascade, and append the cascade frames afterward.
      if (!this.superSevenAnimation) {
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
      if (this.frenzy) this.breakPiecesIntoMinos(independentPieceIds);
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
            powerup: this.powerupBoard[y][x], id: this.pieceIdBoard[y][x]
          }));
          for (const cell of snapshot) {
            this.board[cell.y][cell.x] = null;
            this.pieceIdBoard[cell.y][cell.x] = null;
            this.coinBoard[cell.y][cell.x] = null;
            this.powerupBoard[cell.y][cell.x] = null;
          }
          for (const cell of snapshot) {
            this.board[cell.y + 1][cell.x] = cell.block;
            this.pieceIdBoard[cell.y + 1][cell.x] = cell.id;
            this.coinBoard[cell.y + 1][cell.x] = cell.coin;
            this.powerupBoard[cell.y + 1][cell.x] = cell.powerup;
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
          this.breakPiecesIntoMinos(independentPieceIds);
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
      let changed = 0;
      for (let y = BUFFER_ROWS; y < BOARD_HEIGHT; y++) for (let x = 0; x < BOARD_WIDTH; x++) {
        if (this.board[y][x]) { this.board[y][x] = null; this.pieceIdBoard[y][x] = null; }
        else { this.board[y][x] = "#64df83"; this.pieceIdBoard[y][x] = this.nextPieceId++; changed++; }
      }
      this.score += changed * 15;
      this.applyScore(this.clearLines(), null);
      this.cascadeGravity();
      recordFinisherPoints();
      return;
    }
    if (name === "Gifting Tree" || name === "Starfall") {
      const tree = ["....#.....","...###....","..#####...","...###....",".#######..","..#####...","#########.","....#.....","....#....."];
      const star = ["....##....","...####...","..######..","##########",".#########","..#######.","...#####..","....###...",".....#...."];
      const pattern = name === "Gifting Tree" ? tree : star;
      for (let y = BUFFER_ROWS; y < BOARD_HEIGHT; y++) { this.board[y].fill(null); this.pieceIdBoard[y].fill(null); this.coinBoard[y].fill(null); this.powerupBoard[y].fill(null); }
      const start = BOARD_HEIGHT-pattern.length;
      pattern.forEach((row,py) => [...row].forEach((cell,x) => { if(cell==="#") { this.board[start+py][x] = name==="Gifting Tree" ? "#69df78" : "#ffe17a"; this.pieceIdBoard[start+py][x] = 0; } }));
      this.score += pattern.join("").replace(/\./g,"").length * 20;
      this.cascadeGravity();
      recordFinisherPoints();
      return;
    }
    if (name === "Birthday Cake") {
      // Use the authored JSON grid exactly, anchored to the bottom of the visible board.
      for (let y = 0; y < BOARD_HEIGHT; y++) {
        this.board[y].fill(null);
        this.pieceIdBoard[y].fill(null);
        this.coinBoard[y].fill(null);
        this.powerupBoard[y].fill(null);
      }
      const grid = birthdayCakeMap.grid;
      const startY = BOARD_HEIGHT - grid.length;
      const availablePowerups = this.equippedPowerups?.length
        ? this.equippedPowerups
        : ["Lasers", "Time Shift", "Magnet", "Multiplier", "Three Strikes", "Super Seven", "Amplifier"];
      grid.forEach((row, mapY) => [...row].forEach((cell, x) => {
        if (cell === "." || !cell) return;
        const y = startY + mapY;
        if (cell === "#") {
          this.board[y][x] = "#b36bff";
          this.powerupBoard[y][x] = availablePowerups[Math.floor(Math.random() * availablePowerups.length)];
        } else {
          this.board[y][x] = cell === "O" ? "#ff9b45" : cell === "W" ? "#f5f5f5" : "#ff647c";
        }
        this.pieceIdBoard[y][x] = 0;
      }));
      recordFinisherPoints();
      return;
    }
    if (name === "Popcorn") {
      for (let i=0;i<4;i++) {
        const row = Array.from({length:BOARD_WIDTH},()=>Math.random()<.72?"#ffb21d":null);
        this.board.shift(); this.pieceIdBoard.shift(); this.coinBoard.shift(); this.powerupBoard.shift();
        this.board.push(row);
        const rowPieceId = this.nextPieceId++;
        this.pieceIdBoard.push(row.map(cell => cell ? rowPieceId : null)); this.coinBoard.push(Array(BOARD_WIDTH).fill(null)); this.powerupBoard.push(Array(BOARD_WIDTH).fill(null));
      }
      this.score += 500; this.cascadeGravity(); recordFinisherPoints(); return;
    }
    if (name === "Mino Rain") {
      let dropped=0;
      for(let i=0;i<42;i++){const x=Math.floor(Math.random()*BOARD_WIDTH);for(let y=BUFFER_ROWS;y<BOARD_HEIGHT;y++)if(!this.board[y][x]){this.board[y][x]=["#35d7ed","#ffd34e","#b36bff","#64df83"][i%4];this.pieceIdBoard[y][x]=this.nextPieceId++;dropped++;break;}}
      this.score += dropped*35; this.cascadeGravity();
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
