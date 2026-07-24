(function (global) {
  'use strict';

  var MODE_STORAGE_KEYS = {
    endless: 'dual-mode-best-score:endless',
    story: 'dual-mode-best-score:story'
  };
  var LEGACY_NORMAL_KEY = 'dual-realm-best-score:normal';
  var MODE_MIGRATION_KEY = 'dual-mode-records:migrated-v1';
  var GUINNESS = {
    category: 'Highest score on NES Tetris (NTSC)',
    target: 8952432,
    holder: 'Andrew “P1xelAndy” Artiaga',
    recordDate: '2024-01-11',
    verifiedDate: '2026-07-23',
    source: 'https://www.guinnessworldrecords.com/world-records/607869-highest-score-on-nes-tetris-ntsc'
  };

  function sanitizeScore(value) {
    var score = Number(value);
    if (!Number.isFinite(score) || score < 0) return 0;
    return Math.floor(score);
  }

  function formatScore(value) {
    return String(sanitizeScore(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function getGuinnessProgress(value) {
    var score = sanitizeScore(value);
    var ratio = Math.min(1, score / GUINNESS.target);
    return {
      score: score,
      target: GUINNESS.target,
      ratio: ratio,
      percent: Math.min(100, ratio * 100),
      reached: score >= GUINNESS.target
    };
  }

  function createModeScoreRecords(storage) {
    var scores = { endless: 0, story: 0 };

    function readItem(key) {
      if (!storage) return { ok: false, value: null };
      try {
        return { ok: true, value: storage.getItem(key) };
      } catch (error) {
        return { ok: false, value: null };
      }
    }

    function readScore(key) {
      var result = readItem(key);
      return { ok: result.ok, value: result.ok ? sanitizeScore(result.value) : 0 };
    }

    function writeKey(key, value) {
      if (!storage) return false;
      try {
        storage.setItem(key, String(value));
        return true;
      } catch (error) {
        return false;
      }
    }

    var initialReads = {
      endless: readScore(MODE_STORAGE_KEYS.endless),
      story: readScore(MODE_STORAGE_KEYS.story)
    };
    scores.endless = initialReads.endless.value;
    scores.story = initialReads.story.value;

    var migration = readItem(MODE_MIGRATION_KEY);
    if (migration.ok && migration.value !== '1') {
      var legacy = readScore(LEGACY_NORMAL_KEY);
      if (legacy.ok) scores.story = Math.max(scores.story, legacy.value);
      if (initialReads.story.ok && legacy.ok && writeKey(MODE_STORAGE_KEYS.story, scores.story)) {
        writeKey(MODE_MIGRATION_KEY, 1);
      }
    }

    function getModeBest(modeId) {
      return MODE_STORAGE_KEYS[modeId] ? scores[modeId] : 0;
    }

    function getGlobalBest() {
      return Math.max(scores.endless, scores.story);
    }

    function update(modeId, value) {
      if (!MODE_STORAGE_KEYS[modeId]) return { changed: false, score: 0 };

      var score = sanitizeScore(value);
      if (score <= scores[modeId]) return { changed: false, score: scores[modeId] };

      scores[modeId] = score;
      var persisted = readScore(MODE_STORAGE_KEYS[modeId]);
      if (persisted.ok) {
        scores[modeId] = Math.max(scores[modeId], persisted.value);
        if (scores[modeId] > persisted.value) writeKey(MODE_STORAGE_KEYS[modeId], scores[modeId]);
      }
      return { changed: true, score: scores[modeId] };
    }

    return {
      getModeBest: getModeBest,
      getGlobalBest: getGlobalBest,
      update: update
    };
  }

  global.TetrisScoreRecords = {
    MODE_STORAGE_KEYS: MODE_STORAGE_KEYS,
    MODE_MIGRATION_KEY: MODE_MIGRATION_KEY,
    GUINNESS: GUINNESS,
    sanitizeScore: sanitizeScore,
    formatScore: formatScore,
    getGuinnessProgress: getGuinnessProgress,
    createModeScoreRecords: createModeScoreRecords
  };
}(typeof globalThis !== 'undefined' ? globalThis : this));
