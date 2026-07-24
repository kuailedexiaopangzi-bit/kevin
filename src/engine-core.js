(function (global) {
  'use strict';
  var BOARD_WIDTH = 10;
  var BOARD_HEIGHT = 20;
  var TYPES = ['I', 'J', 'L', 'O', 'S', 'T', 'Z'];
  var SHAPES = {
    I: [[1, 1, 1, 1]], J: [[1, 0, 0], [1, 1, 1]], L: [[0, 0, 1], [1, 1, 1]],
    O: [[1, 1], [1, 1]], S: [[0, 1, 1], [1, 1, 0]], T: [[0, 1, 0], [1, 1, 1]], Z: [[1, 1, 0], [0, 1, 1]]
  };
  function cloneMatrix(matrix) { return matrix.map(function (row) { return row.slice(); }); }
  function createEmptyRow() { return Array(BOARD_WIDTH).fill(null); }
  function createEmptyBoard() { return Array.from({ length: BOARD_HEIGHT }, createEmptyRow); }
  function createBag(random) {
    var rng = random || Math.random;
    var bag = TYPES.slice();
    for (var index = bag.length - 1; index > 0; index -= 1) {
      var target = Math.floor(rng() * (index + 1));
      var value = bag[index]; bag[index] = bag[target]; bag[target] = value;
    }
    return bag;
  }
  function createPiece(type) {
    var matrix = cloneMatrix(SHAPES[type]);
    return { type: type, matrix: matrix, x: Math.floor((BOARD_WIDTH - matrix[0].length) / 2), y: 0 };
  }
  function isValidPosition(board, piece, offsetX, offsetY, matrix) {
    var shape = matrix || piece.matrix; var moveX = offsetX || 0; var moveY = offsetY || 0;
    for (var row = 0; row < shape.length; row += 1) {
      for (var column = 0; column < shape[row].length; column += 1) {
        if (!shape[row][column]) continue;
        var boardX = piece.x + column + moveX; var boardY = piece.y + row + moveY;
        if (boardX < 0 || boardX >= BOARD_WIDTH || boardY >= BOARD_HEIGHT) return false;
        if (boardY >= 0 && board[boardY][boardX]) return false;
      }
    }
    return true;
  }
  function rotateMatrix(matrix) {
    var height = matrix.length; var width = matrix[0].length;
    return Array.from({ length: width }, function (_, row) {
      return Array.from({ length: height }, function (_, column) { return matrix[height - 1 - column][row]; });
    });
  }
  function tryRotate(board, piece) {
    var matrix = rotateMatrix(piece.matrix);
    var kicks = [[0, 0], [-1, 0], [1, 0], [-2, 0], [2, 0], [-3, 0], [3, 0], [0, -1], [-1, -1], [1, -1], [0, -2], [-1, -2], [1, -2], [0, -3]];
    for (var index = 0; index < kicks.length; index += 1) {
      if (isValidPosition(board, piece, kicks[index][0], kicks[index][1], matrix)) {
        return { rotated: true, piece: { type: piece.type, matrix: matrix, x: piece.x + kicks[index][0], y: piece.y + kicks[index][1] } };
      }
    }
    return { rotated: false, piece: piece };
  }
  function cloneCell(value) { return value ? { type: value.type } : null; }
  function cloneBoard(board) { return board.map(function (row) { return row.map(cloneCell); }); }
  function mergePiece(board, piece) {
    var merged = cloneBoard(board);
    piece.matrix.forEach(function (row, rowIndex) {
      row.forEach(function (filled, columnIndex) {
        if (!filled) return;
        var y = piece.y + rowIndex; var x = piece.x + columnIndex;
        if (y >= 0 && y < BOARD_HEIGHT && x >= 0 && x < BOARD_WIDTH) merged[y][x] = { type: piece.type };
      });
    });
    return merged;
  }
  function clearCompletedLines(board) {
    var kept = []; var count = 0;
    board.forEach(function (row) {
      if (row.every(Boolean)) count += 1;
      else kept.push(row.map(cloneCell));
    });
    while (kept.length < BOARD_HEIGHT) kept.unshift(createEmptyRow());
    return { board: kept, count: count };
  }
  function scoreForLines(count, level) {
    var table = [0, 100, 300, 500, 800]; return (table[count] || 0) * level;
  }
  function dropInterval(level) { return Math.max(90, 800 - (level - 1) * 70); }
  function hardDropDistance(board, piece) { var distance = 0; while (isValidPosition(board, piece, 0, distance + 1)) distance += 1; return distance; }
  function GameEngine(options) { var settings = options || {}; this.random = settings.random || Math.random; this.reset(); }
  GameEngine.prototype.takeType = function () { if (!this.bag.length) this.bag = createBag(this.random); return this.bag.pop(); };
  GameEngine.prototype.reset = function () {
    this.board = createEmptyBoard(); this.bag = []; this.score = 0; this.lines = 0; this.level = 1; this.tetrises = 0; this.gameOver = false;
    this.lockDelay = 500; this.groundedFor = 0;
    this.current = createPiece(this.takeType()); this.nextType = this.takeType(); return this;
  };
  GameEngine.prototype.spawnNext = function () {
    this.current = createPiece(this.nextType); this.nextType = this.takeType();
    this.groundedFor = 0;
    if (!isValidPosition(this.board, this.current, 0, 0)) this.gameOver = true; return !this.gameOver;
  };
  GameEngine.prototype.swapCurrentWithNext = function () {
    if (this.gameOver) return { swapped: false, reason: 'game-over' };
    var candidate = createPiece(this.nextType);
    if (!isValidPosition(this.board, candidate, 0, 0)) return { swapped: false, reason: 'blocked' };
    var oldType = this.current.type;
    this.current = candidate; this.nextType = oldType; this.groundedFor = 0;
    return { swapped: true, reason: '' };
  };
  GameEngine.prototype.move = function (x, y) {
    if (this.gameOver || !isValidPosition(this.board, this.current, x, y)) return false;
    this.current.x += x; this.current.y += y; this.groundedFor = 0; return true;
  };
  GameEngine.prototype.rotate = function () {
    if (this.gameOver) return false; var result = tryRotate(this.board, this.current);
    if (result.rotated) { this.current = result.piece; this.groundedFor = 0; } return result.rotated;
  };
  GameEngine.prototype.softDrop = function () { if (!this.move(0, 1)) return false; this.score += 1; return true; };
  GameEngine.prototype.isGrounded = function () { return !isValidPosition(this.board, this.current, 0, 1); };
  GameEngine.prototype.advanceLock = function (elapsed) {
    if (this.gameOver || !this.isGrounded()) { this.groundedFor = 0; return false; }
    this.groundedFor += Math.max(0, elapsed || 0); return this.groundedFor >= this.lockDelay;
  };
  GameEngine.prototype.lock = function (deferSpawn) {
    this.board = mergePiece(this.board, this.current);
    var topDangerBeforeClear = this.board.slice(0, 4).some(function (row) { return row.some(Boolean); });
    var cleared = clearCompletedLines(this.board); this.board = cleared.board;
    var gained = scoreForLines(cleared.count, this.level); this.score += gained; this.lines += cleared.count;
    if (cleared.count === 4) this.tetrises += 1; this.level = Math.floor(this.lines / 10) + 1;
    if (!deferSpawn) this.spawnNext();
    return { locked: true, linesCleared: cleared.count, scoreGained: gained, tetris: cleared.count === 4, topDangerBeforeClear: topDangerBeforeClear, gameOver: this.gameOver };
  };
  GameEngine.prototype.step = function (elapsed) {
    if (this.gameOver) return { locked: false, gameOver: true };
    if (this.move(0, 1)) return { locked: false, gameOver: false };
    if (this.advanceLock(elapsed)) return this.lock(false);
    return { locked: false, grounded: true, gameOver: false };
  };
  GameEngine.prototype.hardDrop = function (deferSpawn) {
    if (this.gameOver) return { locked: false, gameOver: true, distance: 0 };
    var distance = hardDropDistance(this.board, this.current); this.current.y += distance; this.score += distance * 2;
    var result = this.lock(deferSpawn); result.distance = distance; return result;
  };
  GameEngine.prototype.clearLockedBoard = function () {
    this.board = createEmptyBoard();
    this.groundedFor = 0;
    return this.board;
  };
  GameEngine.prototype.removeLowestOccupiedRow = function () {
    for (var rowIndex = this.board.length - 1; rowIndex >= 0; rowIndex -= 1) {
      if (!this.board[rowIndex].some(Boolean)) continue;
      var candidate = cloneBoard(this.board);
      candidate.splice(rowIndex, 1);
      candidate.unshift(createEmptyRow());
      if (!isValidPosition(candidate, this.current, 0, 0)) return { removed: false, rowIndex: rowIndex, reason: 'blocked' };
      this.board = candidate;
      this.groundedFor = 0;
      return { removed: true, rowIndex: rowIndex };
    }
    return { removed: false, rowIndex: -1 };
  };
  global.TetrisEngine = {
    BOARD_WIDTH: BOARD_WIDTH, BOARD_HEIGHT: BOARD_HEIGHT, TYPES: TYPES.slice(), SHAPES: SHAPES,
    createEmptyBoard: createEmptyBoard, createBag: createBag, createPiece: createPiece, isValidPosition: isValidPosition,
    rotateMatrix: rotateMatrix, tryRotate: tryRotate, mergePiece: mergePiece, clearCompletedLines: clearCompletedLines,
    scoreForLines: scoreForLines, dropInterval: dropInterval, hardDropDistance: hardDropDistance, GameEngine: GameEngine
  };
}(typeof globalThis !== 'undefined' ? globalThis : this));
