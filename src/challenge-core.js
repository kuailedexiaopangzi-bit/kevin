(function (global) {
  'use strict';

  var DAILY_CATALOG_VERSION = 1;
  var DAILY = [
    { id: 'daily-lines-20', scope: 'daily', mode: 'any', category: null, difficulty: 'simple', title: '整顿方阵', description: '任意模式累计消除 20 行', metric: 'lines', target: 20 },
    { id: 'daily-tetrises-2', scope: 'daily', mode: 'any', category: null, difficulty: 'normal', title: '四线军报', description: '任意模式累计完成 2 次四行消除', metric: 'tetrises', target: 2 },
    { id: 'daily-hard-drop-100', scope: 'daily', mode: 'any', category: null, difficulty: 'simple', title: '雷霆落阵', description: '累计通过硬降获得 100 分', metric: 'hardDropPoints', target: 100 },
    { id: 'daily-valid-runs-3', scope: 'daily', mode: 'any', category: null, difficulty: 'simple', title: '三次出征', description: '完成 3 局至少锁定一个方块的游戏', metric: 'validRuns', target: 3 }
  ];

  var RUN = {
    endless: [
      { id: 'endless-lines-5', scope: 'run', mode: 'endless', category: 'formation', difficulty: 'simple', title: '稳住阵线', description: '本局消除 5 行', metric: 'lines', target: 5 },
      { id: 'endless-score-1500', scope: 'run', mode: 'endless', category: 'survivor', difficulty: 'simple', title: '积蓄战果', description: '本局达到 1500 分', metric: 'score', target: 1500 },
      { id: 'endless-combo-3', scope: 'run', mode: 'endless', category: 'formation', difficulty: 'normal', title: '连续推进', description: '达成 3 次连续消行', metric: 'bestCombo', target: 3 },
      { id: 'endless-b2b-tetris', scope: 'run', mode: 'endless', category: 'formation', difficulty: 'hard', title: '双重四线', description: '完成一次背靠背四行消除', metric: 'backToBackTetris', target: 1 },
      { id: 'endless-perfect-clear', scope: 'run', mode: 'endless', category: 'formation', difficulty: 'hard', title: '净空方阵', description: '完成一次完美清空', metric: 'perfectClears', target: 1 },
      { id: 'endless-danger-clear', scope: 'run', mode: 'endless', category: 'survivor', difficulty: 'normal', title: '极地脱险', description: '在顶部危险区已有方块时完成消行', metric: 'dangerClears', target: 1 }
    ],
    story: [
      { id: 'story-lines-5', scope: 'run', mode: 'story', category: 'guardian', difficulty: 'simple', title: '稳固冬宫', description: '本局消除 5 行', metric: 'lines', target: 5 },
      { id: 'story-use-then-clear', scope: 'run', mode: 'story', category: 'strategist', difficulty: 'simple', title: '道具协同', description: '使用任一道具后完成一次消行', metric: 'clearAfterItem', target: 1 },
      { id: 'story-keep-item', scope: 'run', mode: 'story', category: 'strategist', difficulty: 'normal', title: '留有后手', description: '推进章节时至少保留一种道具', metric: 'chapterWithItemKept', target: 1 },
      { id: 'story-chapter-within-12', scope: 'run', mode: 'story', category: 'guardian', difficulty: 'normal', title: '限时筑防', description: '新增不超过 12 行时推进一个章节', metric: 'chapterWithinLines', target: 1, limit: 12 },
      { id: 'story-no-item-chapter', scope: 'run', mode: 'story', category: 'strategist', difficulty: 'hard', title: '赤手守宫', description: '不使用道具推进一个章节', metric: 'chapterWithoutItem', target: 1 },
      { id: 'story-tetris-then-chapter', scope: 'run', mode: 'story', category: 'guardian', difficulty: 'hard', title: '四线破局', description: '完成四行消除后推进章节', metric: 'chapterAfterTetris', target: 1 }
    ]
  };

  function cloneTask(task) {
    var copy = {};
    Object.keys(task).forEach(function (key) { copy[key] = task[key]; });
    return Object.freeze(copy);
  }

  function getChallengeById(id) {
    var all = DAILY.concat(RUN.endless, RUN.story);
    for (var index = 0; index < all.length; index += 1) {
      if (all[index].id === id) return cloneTask(all[index]);
    }
    return null;
  }

  function getLocalDateKey(date) {
    var suppliedTime = date && typeof date.getTime === 'function' ? Number(date.getTime()) : NaN;
    var value = Number.isNaN(suppliedTime) ? new Date() : date;
    var month = String(value.getMonth() + 1).padStart(2, '0');
    var day = String(value.getDate()).padStart(2, '0');
    return value.getFullYear() + '-' + month + '-' + day;
  }

  function dateOrdinal(dateKey) {
    var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateKey || ''));
    if (!match) return 0;
    return Math.floor(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) / 86400000);
  }

  function createDailyChallenge(options) {
    var settings = options || {};
    var stored = getChallengeById(settings.storedId);
    if (stored && stored.scope === 'daily') return stored;
    var version = Math.max(1, Math.floor(Number(settings.catalogVersion) || DAILY_CATALOG_VERSION));
    var index = Math.abs(dateOrdinal(settings.dateKey) + version * 17) % DAILY.length;
    return cloneTask(DAILY[index]);
  }

  function allowedDifficulties(profile) {
    var safe = profile || {};
    var expert = Number(safe.highestLevel) >= 8 || Number(safe.tetrises) >= 12 || Number(safe.highestChapter) >= 5;
    var established = expert || Number(safe.highestLevel) >= 3 || Number(safe.endlessBest) >= 3000 || Number(safe.highestChapter) >= 2;
    return expert ? ['simple', 'normal', 'hard'] : established ? ['simple', 'normal'] : ['simple'];
  }

  function selectRunChallenge(options) {
    var settings = options || {};
    var catalog = RUN[settings.modeId];
    if (!Object.prototype.hasOwnProperty.call(RUN, settings.modeId) || !Array.isArray(catalog)) return cloneTask({
      id: 'run-fallback-lines-5', scope: 'run', mode: settings.modeId || 'any',
      category: 'formation', difficulty: 'simple', title: '稳住阵线',
      description: '本局消除 5 行', metric: 'lines', target: 5
    });
    var allowed = allowedDifficulties(settings.profile);
    var pool = catalog.filter(function (task) { return allowed.indexOf(task.difficulty) !== -1; });
    if (!pool.length) return selectRunChallenge({ modeId: 'unknown' });
    var difficultyOrder = { simple: 0, normal: 1, hard: 2 };
    pool.sort(function (left, right) {
      return difficultyOrder[left.difficulty] - difficultyOrder[right.difficulty];
    });
    var raw = typeof settings.random === 'function' ? Number(settings.random()) : Math.random();
    if (!Number.isFinite(raw)) raw = 0;
    var index = Math.min(pool.length - 1, Math.max(0, Math.floor(raw * pool.length)));
    return cloneTask(pool[index]);
  }

  function safeCount(value) {
    var number = Number(value);
    return Number.isFinite(number) && number > 0 ? number : 0;
  }

  function createMetrics() {
    return {
      piecesLocked: 0, lines: 0, score: 0, level: 1, tetrises: 0,
      currentCombo: 0, bestCombo: 0, backToBackTetris: 0,
      previousLineClearWasTetris: false, perfectClears: 0, dangerClears: 0,
      hardDropPoints: 0, validRuns: 0, itemUsed: false,
      clearAfterItem: 0, chapterWithItemKept: 0, chapterWithinLines: 0,
      chapterWithoutItem: 0, chapterAfterTetris: 0, tetrisSeen: false
    };
  }

  function createTracker(options) {
    var settings = options || {};
    return {
      runId: String(settings.runId || 'run'),
      dailyDateKey: String(settings.dailyDateKey || getLocalDateKey()),
      dailyChallenge: settings.dailyChallenge ? cloneTask(settings.dailyChallenge) : null,
      dailyProgress: Math.max(0, Number(settings.dailyProgress) || 0),
      dailyCompleted: Boolean(settings.dailyCompleted),
      runChallenge: settings.runChallenge ? cloneTask(settings.runChallenge) : null,
      runCompleted: false,
      runStartLines: Math.max(0, Number(settings.runStartLines) || 0),
      metrics: createMetrics()
    };
  }

  function cloneMetrics(metrics) {
    return Object.assign(createMetrics(), metrics || {});
  }

  function cloneTracker(tracker) {
    var source = tracker || createTracker();
    return {
      runId: String(source.runId || 'run'),
      dailyDateKey: String(source.dailyDateKey || getLocalDateKey()),
      dailyChallenge: source.dailyChallenge ? cloneTask(source.dailyChallenge) : null,
      dailyProgress: Math.max(0, Number(source.dailyProgress) || 0),
      dailyCompleted: Boolean(source.dailyCompleted),
      runChallenge: source.runChallenge ? cloneTask(source.runChallenge) : null,
      runCompleted: Boolean(source.runCompleted),
      runStartLines: Math.max(0, Number(source.runStartLines) || 0),
      metrics: cloneMetrics(source.metrics)
    };
  }

  function metricValue(task, tracker) {
    var value;
    if (!task || !tracker) return 0;
    value = task.scope === 'daily'
      ? Math.max(0, Number(tracker.dailyProgress) || 0)
      : safeCount(tracker.metrics && tracker.metrics[task.metric]);
    return Math.min(safeCount(task.target), value);
  }

  function getProgress(task, tracker) {
    return metricValue(task, tracker);
  }

  function metricDelta(metric, previous, next) {
    return Math.max(0, safeCount(next[metric]) - safeCount(previous[metric]));
  }

  function completionFor(scope, tracker, task) {
    return {
      key: scope === 'daily'
        ? 'daily:' + tracker.dailyDateKey + ':' + task.id
        : 'run:' + tracker.runId + ':' + task.id,
      scope: scope,
      taskId: task.id,
      category: task.category
    };
  }

  function statsDelta(previous, next) {
    return {
      piecesLocked: metricDelta('piecesLocked', previous, next),
      lines: metricDelta('lines', previous, next),
      tetrises: metricDelta('tetrises', previous, next),
      hardDropPoints: metricDelta('hardDropPoints', previous, next),
      bestCombo: safeCount(next.bestCombo),
      perfectClears: metricDelta('perfectClears', previous, next),
      dangerClears: metricDelta('dangerClears', previous, next),
      highestLevel: Math.max(1, safeCount(next.level)),
      validRuns: metricDelta('validRuns', previous, next)
    };
  }

  function applyEvent(tracker, event) {
    var previous = cloneTracker(tracker);
    var next = cloneTracker(tracker);
    var metrics = next.metrics;
    var beforeMetrics = previous.metrics;
    var input = event || {};
    var lines = safeCount(input.linesCleared);
    var completions = [];

    if (input.type === 'piece-locked') {
      metrics.piecesLocked += 1;
      metrics.lines += lines;
      metrics.score = Math.max(metrics.score, safeCount(input.score));
      metrics.level = Math.max(metrics.level, Math.max(1, safeCount(input.level)));
      metrics.hardDropPoints += safeCount(input.hardDropPoints);
      if (lines > 0) {
        metrics.currentCombo += 1;
        metrics.bestCombo = Math.max(metrics.bestCombo, metrics.currentCombo);
        if (input.tetris) {
          metrics.tetrises += 1;
          metrics.tetrisSeen = true;
          if (metrics.previousLineClearWasTetris) metrics.backToBackTetris += 1;
          metrics.previousLineClearWasTetris = true;
        } else {
          metrics.previousLineClearWasTetris = false;
        }
        if (input.perfectClear) metrics.perfectClears += 1;
        if (input.topDangerBeforeClear) metrics.dangerClears += 1;
        if (metrics.itemUsed) metrics.clearAfterItem = 1;
      } else {
        metrics.currentCombo = 0;
      }
    } else if (input.type === 'item-used') {
      metrics.itemUsed = true;
    } else if (input.type === 'chapter-advanced') {
      if (input.itemsRemaining > 0) metrics.chapterWithItemKept += 1;
      if (safeCount(input.totalLines) - next.runStartLines <= safeCount(next.runChallenge && next.runChallenge.limit)) {
        metrics.chapterWithinLines += 1;
      }
      if (!metrics.itemUsed) metrics.chapterWithoutItem += 1;
      if (metrics.tetrisSeen) metrics.chapterAfterTetris += 1;
    } else if (input.type === 'run-ended' && metrics.piecesLocked > 0) {
      metrics.validRuns = 1;
    }

    if (next.dailyChallenge) {
      next.dailyProgress += metricDelta(next.dailyChallenge.metric, beforeMetrics, metrics);
      if (!next.dailyCompleted && metricValue(next.dailyChallenge, next) >= safeCount(next.dailyChallenge.target)) {
        next.dailyCompleted = true;
        completions.push(completionFor('daily', next, next.dailyChallenge));
      }
    }
    if (next.runChallenge && !next.runCompleted && metricValue(next.runChallenge, next) >= safeCount(next.runChallenge.target)) {
      next.runCompleted = true;
      completions.push(completionFor('run', next, next.runChallenge));
    }

    return {
      tracker: next,
      completions: completions,
      statsDelta: statsDelta(beforeMetrics, metrics)
    };
  }

  global.TetrisChallengeCore = Object.freeze({
    DAILY_CATALOG_VERSION: DAILY_CATALOG_VERSION,
    getLocalDateKey: getLocalDateKey,
    createDailyChallenge: createDailyChallenge,
    selectRunChallenge: selectRunChallenge,
    getChallengeById: getChallengeById,
    createTracker: createTracker,
    getProgress: getProgress,
    applyEvent: applyEvent
  });
}(typeof globalThis !== 'undefined' ? globalThis : this));
