(function (global) {
  'use strict';

  var STORAGE_KEY = 'dual-mode-military-ledger:v1';
  var MEDAL_KEYS = ['formation', 'survivor', 'strategist', 'guardian'];
  var TIERS = [{ count: 40, tier: 'gold' }, { count: 15, tier: 'silver' }, { count: 5, tier: 'bronze' }];
  var MILESTONES = [
    { count: 3, id: 'collection-aurora-tower', kind: 'collection' },
    { count: 7, id: 'title-white-night-watch', kind: 'title' },
    { count: 14, id: 'menu-palace-seal', kind: 'badge' },
    { count: 30, id: 'effect-imperial-glow', kind: 'effect' }
  ];
  var STAT_KEYS = ['piecesLocked', 'lines', 'tetrises', 'hardDropPoints', 'bestCombo', 'perfectClears', 'dangerClears', 'highestLevel', 'validRuns'];

  function createInitialLedger() {
    return {
      version: 1,
      daily: { dateKey: '', challengeId: '', progress: 0, completed: false },
      seals: { dates: [], total: 0 },
      medals: {
        formation: { count: 0, tier: 'none' },
        survivor: { count: 0, tier: 'none' },
        strategist: { count: 0, tier: 'none' },
        guardian: { count: 0, tier: 'none' }
      },
      unlocks: { collections: [], titles: [], badges: [], effects: [], activeEffect: '' },
      stats: {
        piecesLocked: 0, lines: 0, tetrises: 0, hardDropPoints: 0,
        bestCombo: 0, perfectClears: 0, dangerClears: 0,
        highestLevel: 1, validRuns: 0
      },
      completedKeys: []
    };
  }

  function isObject(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  function safeString(value) {
    return typeof value === 'string' ? value : '';
  }

  function safeCount(value) {
    var number = Number(value);
    return Number.isFinite(number) && number > 0 ? Math.floor(number) : 0;
  }

  function isValidDateKey(value) {
    if (typeof value !== 'string') return false;
    var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) return false;
    var year = Number(match[1]);
    var month = Number(match[2]);
    var day = Number(match[3]);
    if (year < 1 || month < 1 || month > 12 || day < 1) return false;
    var calendarDate = new Date(0);
    calendarDate.setUTCHours(0, 0, 0, 0);
    calendarDate.setUTCFullYear(year, month - 1, day);
    return calendarDate.getUTCFullYear() === year &&
      calendarDate.getUTCMonth() === month - 1 &&
      calendarDate.getUTCDate() === day;
  }

  function uniqueStrings(values, allowed) {
    var source = Array.isArray(values) ? values : [];
    var result = [];
    source.forEach(function (value) {
      if (typeof value !== 'string' || !value || result.indexOf(value) !== -1) return;
      if (typeof allowed === 'function' && !allowed(value)) return;
      result.push(value);
    });
    return result;
  }

  function tierForCount(count) {
    for (var index = 0; index < TIERS.length; index += 1) {
      if (count >= TIERS[index].count) return TIERS[index].tier;
    }
    return 'none';
  }

  function milestoneFor(kind) {
    return MILESTONES.filter(function (milestone) { return milestone.kind === kind; }).map(function (milestone) { return milestone.id; });
  }

  function sanitizeDaily(value) {
    var source = isObject(value) ? value : {};
    var dateKey = safeString(source.dateKey);
    var challengeId = safeString(source.challengeId);
    if (!isValidDateKey(dateKey) || !challengeId) {
      return { dateKey: '', challengeId: '', progress: 0, completed: false };
    }
    return {
      dateKey: dateKey,
      challengeId: challengeId,
      progress: safeCount(source.progress),
      completed: source.completed === true
    };
  }

  function sanitizeLedger(value) {
    var source = isObject(value) ? value : {};
    var next = createInitialLedger();
    var seals = Array.isArray(source.seals) ? { dates: source.seals } : (isObject(source.seals) ? source.seals : {});
    var medals = isObject(source.medals) ? source.medals : {};
    var unlocks = isObject(source.unlocks) ? source.unlocks : {};
    var stats = isObject(source.stats) ? source.stats : {};

    next.daily = sanitizeDaily(source.daily);
    next.seals.dates = uniqueStrings(seals.dates, isValidDateKey);
    next.seals.total = next.seals.dates.length;
    MEDAL_KEYS.forEach(function (key) {
      var count = safeCount(isObject(medals[key]) ? medals[key].count : 0);
      next.medals[key] = { count: count, tier: tierForCount(count) };
    });
    next.unlocks.collections = uniqueStrings(unlocks.collections, function (id) { return milestoneFor('collection').indexOf(id) !== -1; });
    next.unlocks.titles = uniqueStrings(unlocks.titles, function (id) { return milestoneFor('title').indexOf(id) !== -1; });
    next.unlocks.badges = uniqueStrings(unlocks.badges, function (id) { return milestoneFor('badge').indexOf(id) !== -1; });
    next.unlocks.effects = uniqueStrings(unlocks.effects, function (id) { return milestoneFor('effect').indexOf(id) !== -1; });
    next.unlocks.activeEffect = next.unlocks.effects.indexOf(unlocks.activeEffect) !== -1 ? unlocks.activeEffect : '';
    STAT_KEYS.forEach(function (key) {
      next.stats[key] = key === 'highestLevel' ? Math.max(1, safeCount(stats[key])) : safeCount(stats[key]);
    });
    next.completedKeys = uniqueStrings(source.completedKeys);
    return next;
  }

  function mergeStats(stats, delta) {
    var source = isObject(delta) ? delta : {};
    STAT_KEYS.forEach(function (key) {
      var value = safeCount(source[key]);
      if (key === 'bestCombo' || key === 'highestLevel') {
        stats[key] = Math.max(stats[key], value);
      } else {
        stats[key] += value;
      }
    });
  }

  function applyChallengeOutcome(state, input) {
    var next = sanitizeLedger(state);
    var source = isObject(input) ? input : {};
    var rewards = [];
    var daily = isObject(source.daily) ? source.daily : null;
    var sanitizedDaily = daily ? sanitizeDaily(daily) : null;
    var rawDateKey = safeString(source.dateKey);
    var dateKey = rawDateKey
      ? (isValidDateKey(rawDateKey) ? rawDateKey : '')
      : (sanitizedDaily ? sanitizedDaily.dateKey : '');
    var validDailyDate = Boolean(sanitizedDaily && dateKey && sanitizedDaily.dateKey === dateKey);
    var completions = Array.isArray(source.completions) ? source.completions : [];
    var rejectedDailyCompletion = false;
    var acceptedDailyCompletion = false;

    if (daily) next.daily = sanitizedDaily;
    mergeStats(next.stats, source.statsDelta);

    completions.forEach(function (completion) {
      if (!isObject(completion) || typeof completion.key !== 'string' || !completion.key) return;
      if (completion.scope === 'daily' && !validDailyDate) {
        rejectedDailyCompletion = true;
        return;
      }
      if (next.completedKeys.indexOf(completion.key) !== -1) return;
      if (completion.scope === 'daily') {
        acceptedDailyCompletion = true;
        next.completedKeys.push(completion.key);
        if (next.seals.dates.indexOf(dateKey) === -1) next.seals.dates.push(dateKey);
        next.seals.total = next.seals.dates.length;
        rewards.push({ type: 'daily', taskId: safeString(completion.taskId) });
      } else if (completion.scope === 'run' && MEDAL_KEYS.indexOf(completion.category) !== -1) {
        var medal = next.medals[completion.category];
        var previousTier = medal.tier;
        next.completedKeys.push(completion.key);
        medal.count += 1;
        medal.tier = tierForCount(medal.count);
        rewards.push({ type: 'run', taskId: safeString(completion.taskId), category: completion.category });
        if (medal.tier !== previousTier) rewards.push({ type: 'medal', category: completion.category, tier: medal.tier });
      }
    });

    if (!rejectedDailyCompletion || acceptedDailyCompletion) {
      MILESTONES.forEach(function (milestone) {
        var archive = milestone.kind + 's';
        if (next.seals.total >= milestone.count && next.unlocks[archive].indexOf(milestone.id) === -1) {
          next.unlocks[archive].push(milestone.id);
          rewards.push({ type: 'unlock', id: milestone.id, kind: milestone.kind });
        }
      });
    }

    return { state: sanitizeLedger(next), rewards: rewards };
  }

  function createLedgerStore(storage) {
    var persistent = Boolean(storage && typeof storage.getItem === 'function' && typeof storage.setItem === 'function');
    var current = createInitialLedger();

    if (persistent) {
      try {
        var raw = storage.getItem(STORAGE_KEY);
        if (raw !== null) {
          try {
            current = sanitizeLedger(JSON.parse(raw));
          } catch (error) {
            persistent = false;
          }
        }
      } catch (error) {
        persistent = false;
      }
    }

    function save(state) {
      current = sanitizeLedger(state);
      if (persistent) {
        try {
          storage.setItem(STORAGE_KEY, JSON.stringify(current));
        } catch (error) {
          persistent = false;
        }
      }
      return sanitizeLedger(current);
    }

    return {
      getState: function () { return sanitizeLedger(current); },
      save: save,
      commit: function (input) {
        var result = applyChallengeOutcome(current, input);
        var savedState = save(result.state);
        return { state: savedState, rewards: result.rewards };
      },
      setActiveEffect: function (effectId) {
        var next = sanitizeLedger(current);
        var requested = safeString(effectId);
        next.unlocks.activeEffect = next.unlocks.effects.indexOf(requested) !== -1 ? requested : '';
        return save(next);
      },
      isPersistent: function () { return persistent; }
    };
  }

  global.TetrisMilitaryLedgerStore = Object.freeze({
    STORAGE_KEY: STORAGE_KEY,
    createInitialLedger: createInitialLedger,
    sanitizeLedger: sanitizeLedger,
    applyChallengeOutcome: applyChallengeOutcome,
    createLedgerStore: createLedgerStore
  });
}(typeof globalThis !== 'undefined' ? globalThis : this));
