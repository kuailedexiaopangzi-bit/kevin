(function (global) {
  'use strict';

  var SECRET = '1762';
  var SECRET_BONUS = 1762;
  var WHITE_NIGHT_BONUS = 5000;
  var TOP_DANGER_ROWS = 4;

  function digitFromEvent(event) {
    var key = String(event && event.key || '');
    var code = String(event && event.code || '');
    var match;

    if (/^[0-9]$/.test(key)) return key;
    match = code.match(/^(?:Digit|Numpad)([0-9])$/);
    return match ? match[1] : null;
  }

  function advanceSecretSequence(buffer, event) {
    var current = String(buffer || '');
    var digit = digitFromEvent(event);
    var next;

    if (digit === null) return { accepted: false, matched: false, buffer: current };
    next = digit === SECRET.charAt(current.length) ? current + digit : digit === '1' ? '1' : '';
    if (next === SECRET) return { accepted: true, matched: true, buffer: '' };
    return { accepted: true, matched: false, buffer: next };
  }

  function hasLockedCells(board) {
    return Array.isArray(board) && board.some(function (row) {
      return Array.isArray(row) && row.some(Boolean);
    });
  }

  function isWhiteNightEligible(options) {
    var value = options || {};
    return !value.used && !value.achievementClearEnabled && value.linesCleared === 4 && value.topDangerBeforeClear === true;
  }

  function createRunState() {
    return { secretBuffer: '', secretUsed: false, whiteNightUsed: false };
  }

  global.TetrisEasterEggs = {
    SECRET_BONUS: SECRET_BONUS,
    WHITE_NIGHT_BONUS: WHITE_NIGHT_BONUS,
    TOP_DANGER_ROWS: TOP_DANGER_ROWS,
    advanceSecretSequence: advanceSecretSequence,
    hasLockedCells: hasLockedCells,
    isWhiteNightEligible: isWhiteNightEligible,
    createRunState: createRunState
  };
}(typeof globalThis !== 'undefined' ? globalThis : this));
