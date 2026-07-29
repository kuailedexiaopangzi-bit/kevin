# Palace Military Ledger Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a fully local “宫廷军功册” progression layer with one deterministic daily order, one mode-specific order per run, medals, seal milestones, collections, queued completion feedback, and mobile-safe UI without changing Tetris scoring or board rules.

**Architecture:** Keep challenge selection and event reduction in a pure `challenge-core.js` module, persistence and reward idempotency in a versioned `military-ledger-store.js` module, and DOM-only rendering in `military-ledger-ui.js`. `game.js` remains the integration boundary: it emits normalized events after existing game actions, commits returned outcomes, and asks the presenter to refresh. The feature is static and offline-first; it adds no server, account, or build dependency.

**Tech Stack:** Static HTML, CSS, browser JavaScript IIFEs, Canvas, Web Audio API, `localStorage`, the existing browser regression harness, Python static server for local verification, and GitHub Pages.

## Global Constraints

- Use the deployed `origin/main` gameplay state as the code baseline while preserving the local design and plan documents.
- Do not change the existing 10×20 board, seven-bag generation, rotation behavior, drop timing, score table, story goals, achievement clear-board setting, items, easter eggs, records, or Guinness target.
- Daily orders are selected by local date plus catalog version; a valid stored task ID for that date always wins.
- The same date and catalog version must produce the same daily task for every player. Daily difficulty must not depend on player history.
- Run orders use separate Endless and Story catalogs and may adapt only from sanitized local player history.
- A run order is selected once on start/restart and remains unchanged until that run ends.
- Daily progress persists across valid runs. A valid run has locked at least one piece.
- Completing a military order never clears the board, changes the score, grants an item, or pauses play.
- A run order, daily order, medal tier, seal date, and collection milestone may each be awarded only once.
- Use storage key `dual-mode-military-ledger:v1` with internal `version: 1`; never overwrite existing score, story, easter-egg, or settings keys.
- When storage is missing, blocked, corrupt, or over quota, continue in memory and keep gameplay functional.
- Completion feedback is non-modal and queued in this order: run order, daily order, medal tier, collection unlock.
- `prefers-reduced-motion: reduce` removes motion but keeps visible state changes.
- All new assets use relative URLs suitable for the `/kevin/` GitHub Pages subpath.
- Portrait widths 320px, 375px, and 390px must have no horizontal scroll.
- Portrait heights 480px, 500px, 628px, 667px, and 844px must keep the board, item drawer, side actions, order status, and touch controls usable without overlap.
- Endless mode keeps exactly five gameplay touch buttons. Story mode keeps its existing sixth short-screen item-drawer button.
- Add no runtime package, build step, backend, login, analytics, or network request.

---

### Task 1: Reconcile the Published Gameplay Baseline

**Files:**
- Preserve: `docs/superpowers/specs/2026-07-27-palace-military-ledger-design.md`
- Preserve: `docs/superpowers/plans/2026-07-27-palace-military-ledger.md`
- Merge from `origin/main`: `index.html`, `styles.css`, `src/game.js`, `tests/regressions.js`
- Preserve: `.gitignore`

**Interfaces:**
- Consumes: local `main` at design commit `bbaec01` and deployed gameplay at `origin/main` commit `1ae8989`.
- Produces: one branch containing the confirmed design documents and the published short-screen drawer implementation before feature work begins.

- [ ] **Step 1: Confirm both branch tips and a clean worktree**

Run:

```bash
git status --short
git rev-parse --short HEAD
git rev-parse --short origin/main
```

Expected:

- `git status --short` prints nothing.
- Local tip is at or descends from `bbaec01`.
- `origin/main` is at or descends from `1ae8989`.

- [ ] **Step 2: Merge the deployed gameplay baseline**

Run:

```bash
git merge --no-ff origin/main -m "merge: sync deployed mobile gameplay baseline"
```

If `.gitignore` needs manual resolution, keep both entries:

```text
.worktrees/
.superpowers/
```

Do not resolve by replacing either branch wholesale.

- [ ] **Step 3: Verify the expected drawer baseline is present**

Run:

```bash
rg -n "item-drawer-toggle|max-height:628px|testShortScreenDrawer" index.html styles.css src/game.js tests/regressions.js
git diff --check HEAD^ HEAD
```

Expected:

- The drawer trigger appears in `index.html` and `src/game.js`.
- The 628px media query appears in `styles.css`.
- `testShortScreenDrawer` appears in the regression harness.
- `git diff --check` prints nothing.

- [ ] **Step 4: Run the unchanged baseline regression suite**

Start the server:

```bash
python3 -m http.server 8768
```

Open:

```text
http://127.0.0.1:8768/tests/regressions.html?group=all
```

Expected:

- Summary is `PASS`.
- No existing assertion is removed or weakened.

---

### Task 2: Add Deterministic Challenge Selection

**Files:**
- Create: `src/challenge-core.js`
- Modify: `tests/regressions.html`
- Modify: `tests/regressions.js`

**Interfaces:**
- Consumes: `{ dateKey, catalogVersion, storedId }` for a daily task and `{ modeId, profile, random }` for a run task.
- Produces: global `TetrisChallengeCore` with `DAILY_CATALOG_VERSION`, `getLocalDateKey(date)`, `createDailyChallenge(options)`, `selectRunChallenge(options)`, `getChallengeById(id)`, and immutable task records.
- Task record shape:

```js
{
  id: 'daily-lines-20',
  scope: 'daily',
  mode: 'any',
  category: null,
  difficulty: 'simple',
  title: '整顿方阵',
  description: '任意模式累计消除 20 行',
  metric: 'lines',
  target: 20
}
```

- [ ] **Step 1: Load the new pure module in the regression page**

Add before `regressions.js` in `tests/regressions.html`:

```html
  <script src="../src/challenge-core.js"></script>
  <script defer src="regressions.js"></script>
```

- [ ] **Step 2: Add challenge-selection regressions**

Add this test before `run()` in `tests/regressions.js`:

```js
  function testChallengeSelection() {
    var Core = window.TetrisChallengeCore;
    assert('挑战核心已载入', Boolean(Core));
    if (!Core) return;

    var first = Core.createDailyChallenge({ dateKey: '2026-07-27', catalogVersion: 1 });
    var repeated = Core.createDailyChallenge({ dateKey: '2026-07-27', catalogVersion: 1 });
    var tomorrow = Core.createDailyChallenge({ dateKey: '2026-07-28', catalogVersion: 1 });
    var stored = Core.createDailyChallenge({
      dateKey: '2026-07-27',
      catalogVersion: 1,
      storedId: 'daily-tetrises-2'
    });

    assert('同一天生成同一今日密令', first.id === repeated.id);
    assert('相邻日期生成下一项今日密令', first.id !== tomorrow.id);
    assert('当天合法存档任务优先', stored.id === 'daily-tetrises-2');
    assert('今日密令不依赖玩家纪录', !Object.prototype.hasOwnProperty.call(first, 'profile'));

    var beginner = { endlessBest: 0, storyBest: 0, highestChapter: 0, highestLevel: 1, tetrises: 0, bestCombo: 0, perfectClears: 0 };
    var expert = { endlessBest: 50000, storyBest: 30000, highestChapter: 5, highestLevel: 12, tetrises: 30, bestCombo: 8, perfectClears: 2 };
    var endless = Core.selectRunChallenge({ modeId: 'endless', profile: beginner, random: function () { return 0; } });
    var story = Core.selectRunChallenge({ modeId: 'story', profile: beginner, random: function () { return 0; } });
    var hard = Core.selectRunChallenge({ modeId: 'endless', profile: expert, random: function () { return 0.999; } });
    var fallback = Core.selectRunChallenge({ modeId: 'unknown', profile: {}, random: function () { return NaN; } });

    assert('无尽军令只来自无尽池', endless.mode === 'endless');
    assert('剧情军令只来自剧情池', story.mode === 'story');
    assert('新玩家只收到简单军令', endless.difficulty === 'simple' && story.difficulty === 'simple');
    assert('高手可以收到困难军令', hard.difficulty === 'hard');
    assert('无效模式回退为本局消除 5 行', fallback.id === 'run-fallback-lines-5');
  }
```

Route the group in `run()`:

```js
    if (group === 'challenge-core' || group === 'all') testChallengeSelection();
```

- [ ] **Step 3: Run the new group and verify RED**

Open:

```text
http://127.0.0.1:8768/tests/regressions.html?group=challenge-core
```

Expected:

- `FAIL · 挑战核心已载入`.
- The harness finishes without an uncaught exception.

- [ ] **Step 4: Define the catalogs and difficulty gates**

Create `src/challenge-core.js` as an IIFE. Use these IDs and core metadata so stored tasks remain stable:

```js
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
```

Use medal category IDs `formation`, `survivor`, `strategist`, and `guardian` everywhere in code and storage.

- [ ] **Step 5: Implement deterministic selection and safe fallback**

Use a stable integer date hash, catalog-version offset, sanitized player profile, and clamped random index:

```js
  function cloneTask(task) {
    var copy = {};
    Object.keys(task).forEach(function (key) { copy[key] = task[key]; });
    return copy;
  }

  function getChallengeById(id) {
    var all = DAILY.concat(RUN.endless, RUN.story);
    for (var index = 0; index < all.length; index += 1) {
      if (all[index].id === id) return cloneTask(all[index]);
    }
    return null;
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
    if (!catalog) return cloneTask({
      id: 'run-fallback-lines-5', scope: 'run', mode: settings.modeId || 'any',
      category: 'formation', difficulty: 'simple', title: '稳住阵线',
      description: '本局消除 5 行', metric: 'lines', target: 5
    });
    var allowed = allowedDifficulties(settings.profile);
    var pool = catalog.filter(function (task) { return allowed.indexOf(task.difficulty) !== -1; });
    if (!pool.length) return selectRunChallenge({ modeId: 'unknown' });
    var raw = typeof settings.random === 'function' ? Number(settings.random()) : Math.random();
    if (!Number.isFinite(raw)) raw = 0;
    var index = Math.min(pool.length - 1, Math.max(0, Math.floor(raw * pool.length)));
    return cloneTask(pool[index]);
  }
```

Implement `getLocalDateKey(date)` with local `getFullYear()`, `getMonth() + 1`, and `getDate()` rather than UTC accessors.

- [ ] **Step 6: Export the module and run GREEN**

Export:

```js
  global.TetrisChallengeCore = {
    DAILY_CATALOG_VERSION: DAILY_CATALOG_VERSION,
    getLocalDateKey: getLocalDateKey,
    createDailyChallenge: createDailyChallenge,
    selectRunChallenge: selectRunChallenge,
    getChallengeById: getChallengeById
  };
}(typeof globalThis !== 'undefined' ? globalThis : this));
```

Open:

```text
http://127.0.0.1:8768/tests/regressions.html?group=challenge-core
```

Expected: `PASS`.

- [ ] **Step 7: Commit deterministic challenge selection**

```bash
git add src/challenge-core.js tests/regressions.html tests/regressions.js
git commit -m "feat: add deterministic military orders"
```

---

### Task 3: Track Challenge Events and Technical Metrics

**Files:**
- Modify: `src/challenge-core.js`
- Modify: `tests/regressions.js`

**Interfaces:**
- Consumes: normalized events `piece-locked`, `item-used`, `chapter-advanced`, and `run-ended`.
- Produces: `createTracker(options)` and `applyEvent(tracker, event)`.
- `applyEvent` result shape:

```js
{
  tracker: nextTracker,
  completions: [
    { key: 'run:run-1:endless-lines-5', scope: 'run', taskId: 'endless-lines-5', category: 'formation' }
  ],
  statsDelta: {
    piecesLocked: 1,
    lines: 4,
    tetrises: 1,
    hardDropPoints: 36,
    perfectClears: 0,
    dangerClears: 1,
    validRuns: 0
  }
}
```

- [ ] **Step 1: Add reducer regressions for all agreed metrics**

Add `testChallengeEvents()` in `tests/regressions.js`. Build trackers with fixed daily/run tasks and assert:

```js
    var tracker = Core.createTracker({
      runId: 'run-1',
      dailyChallenge: Core.getChallengeById('daily-lines-20'),
      dailyProgress: 18,
      dailyCompleted: false,
      runChallenge: Core.getChallengeById('endless-combo-3'),
      runStartLines: 10
    });
    var first = Core.applyEvent(tracker, {
      type: 'piece-locked', linesCleared: 1, hardDropPoints: 20, score: 900,
      level: 2, totalLines: 11, tetris: false, topDangerBeforeClear: false,
      perfectClear: false
    });
    var second = Core.applyEvent(first.tracker, {
      type: 'piece-locked', linesCleared: 1, hardDropPoints: 16, score: 1100,
      level: 2, totalLines: 12, tetris: false, topDangerBeforeClear: false,
      perfectClear: false
    });
    var third = Core.applyEvent(second.tracker, {
      type: 'piece-locked', linesCleared: 1, hardDropPoints: 10, score: 1300,
      level: 2, totalLines: 13, tetris: false, topDangerBeforeClear: false,
      perfectClear: false
    });
    assert('连续消行按锁定方块累计', third.tracker.metrics.bestCombo === 3);
    assert('今日消行可跨局累计', third.tracker.dailyProgress === 21);
    assert('临场军令首次完成一次', third.completions.filter(function (item) { return item.scope === 'run'; }).length === 1);
    var duplicate = Core.applyEvent(third.tracker, {
      type: 'piece-locked', linesCleared: 1, hardDropPoints: 0, score: 1400,
      level: 2, totalLines: 14, tetris: false, topDangerBeforeClear: false,
      perfectClear: false
    });
    assert('已完成临场军令不重复结算', duplicate.completions.length === 0);
```

Also add isolated assertions for:

- A zero-line lock resets current combo.
- Two tetrises with no intervening non-tetris line clear produce one `backToBackTetris`.
- A one-, two-, or three-line clear between tetrises breaks back-to-back.
- `perfectClear: true` increments perfect clears.
- `topDangerBeforeClear: true` plus `linesCleared > 0` increments danger clears.
- A successful `item-used` arms `clearAfterItem`; the next line clear consumes it.
- `chapter-advanced` checks item retention, no-item completion, tetris-before-chapter, and the run-start line limit.
- `run-ended` increments valid runs only when `piecesLocked > 0`.
- Reapplying the event that completes either task yields no second completion.

- [ ] **Step 2: Run reducer tests and verify RED**

Open:

```text
http://127.0.0.1:8768/tests/regressions.html?group=challenge-core
```

Expected: failure because `createTracker` and `applyEvent` do not yet exist.

- [ ] **Step 3: Add serializable tracker state**

Add:

```js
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
      dailyChallenge: settings.dailyChallenge ? cloneTask(settings.dailyChallenge) : null,
      dailyProgress: Math.max(0, Number(settings.dailyProgress) || 0),
      dailyCompleted: Boolean(settings.dailyCompleted),
      runChallenge: settings.runChallenge ? cloneTask(settings.runChallenge) : null,
      runCompleted: false,
      runStartLines: Math.max(0, Number(settings.runStartLines) || 0),
      metrics: createMetrics()
    };
  }
```

- [ ] **Step 4: Implement immutable event reduction**

Add helpers that clone the tracker and update only from normalized events. For `piece-locked`, use:

```js
    metrics.piecesLocked += 1;
    metrics.lines += lines;
    metrics.score = Math.max(metrics.score, safeCount(event.score));
    metrics.level = Math.max(metrics.level, Math.max(1, safeCount(event.level)));
    metrics.hardDropPoints += safeCount(event.hardDropPoints);
    if (lines > 0) {
      metrics.currentCombo += 1;
      metrics.bestCombo = Math.max(metrics.bestCombo, metrics.currentCombo);
      if (event.tetris) {
        metrics.tetrises += 1;
        metrics.tetrisSeen = true;
        if (metrics.previousLineClearWasTetris) metrics.backToBackTetris += 1;
        metrics.previousLineClearWasTetris = true;
      } else {
        metrics.previousLineClearWasTetris = false;
      }
      if (event.perfectClear) metrics.perfectClears += 1;
      if (event.topDangerBeforeClear) metrics.dangerClears += 1;
      if (metrics.itemUsed) metrics.clearAfterItem = 1;
    } else {
      metrics.currentCombo = 0;
    }
```

For `item-used`, set `metrics.itemUsed = true`. For `chapter-advanced`, increment:

```js
    if (event.itemsRemaining > 0) metrics.chapterWithItemKept += 1;
    if (safeCount(event.totalLines) - next.runStartLines <= safeCount(next.runChallenge && next.runChallenge.limit)) {
      metrics.chapterWithinLines += 1;
    }
    if (!metrics.itemUsed) metrics.chapterWithoutItem += 1;
    if (metrics.tetrisSeen) metrics.chapterAfterTetris += 1;
```

For `run-ended`, set `validRuns` to `1` only if `piecesLocked > 0`.

Map task metrics to current values with one `metricValue(task, tracker)` function. Clamp progress to the task target for display, but retain technical totals in `metrics`.

- [ ] **Step 5: Emit completion records exactly once**

`applyEvent` must compare pre-event and post-event completion state and return:

```js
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
```

Add `dailyDateKey` to `createTracker(options)` and set `runCompleted`/`dailyCompleted` before returning so later events are idempotent.

- [ ] **Step 6: Export the reducer and run GREEN**

Export `createTracker` and `applyEvent`, reopen:

```text
http://127.0.0.1:8768/tests/regressions.html?group=challenge-core
```

Expected: `PASS`.

- [ ] **Step 7: Commit event tracking**

```bash
git add src/challenge-core.js tests/regressions.js
git commit -m "feat: track military order progress"
```

---

### Task 4: Add the Versioned Ledger Store

**Files:**
- Create: `src/military-ledger-store.js`
- Modify: `tests/regressions.html`
- Modify: `tests/regressions.js`

**Interfaces:**
- Consumes: storage-like `{ getItem, setItem }`, daily state, tracker results, and player profile statistics.
- Produces: global `TetrisMilitaryLedgerStore` with `STORAGE_KEY`, `createInitialLedger()`, `sanitizeLedger(value)`, `applyChallengeOutcome(state, input)`, and `createLedgerStore(storage)`.
- Exact storage key: `dual-mode-military-ledger:v1`.

- [ ] **Step 1: Load the store module and add a store test group**

Add after `challenge-core.js`:

```html
  <script src="../src/military-ledger-store.js"></script>
```

Route:

```js
    if (group === 'ledger-store' || group === 'all') testLedgerStore();
```

- [ ] **Step 2: Add pure store regressions**

Use an in-memory storage double:

```js
  function createMemoryStorage(initial) {
    var values = Object.assign({}, initial || {});
    return {
      getItem: function (key) { return Object.prototype.hasOwnProperty.call(values, key) ? values[key] : null; },
      setItem: function (key, value) { values[key] = String(value); },
      dump: function () { return Object.assign({}, values); }
    };
  }
```

`testLedgerStore()` must assert:

- Initial state has `version: 1`, empty seal dates, all four medals at count 0/tier `none`, empty unlock arrays, and zero stats.
- A legal state can save, load, and deep-round-trip.
- Missing fields, negative/NaN counts, duplicate seal dates, unknown medal keys, unknown unlock IDs, and malformed JSON are sanitized.
- A legacy internal version such as `{version: 0, seals: ['2026-07-27']}` migrates to version 1.
- Read failure and write failure return an in-memory store with `isPersistent() === false`.
- Reapplying `daily:2026-07-27:daily-lines-20` adds only one seal.
- Reapplying one run completion adds only one medal count.
- Medal tiers change at counts 5, 15, and 40 and return exactly one tier reward at each boundary.
- Seal counts 3, 7, 14, and 30 unlock exactly one new milestone each.

- [ ] **Step 3: Run store tests and verify RED**

Open:

```text
http://127.0.0.1:8768/tests/regressions.html?group=ledger-store
```

Expected: `FAIL · 军功存档模块已载入`.

- [ ] **Step 4: Define the version-1 schema and allowlists**

Create:

```js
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
```

Use allowlists from `MEDAL_KEYS` and `MILESTONES` during sanitization. Deduplicate arrays with a local helper and retain every completion key for lifetime replay idempotency. This supersedes the previous 512-key cap by human decision; the accepted trade-off is unbounded ledger storage growth.

- [ ] **Step 5: Implement idempotent outcome application**

`applyChallengeOutcome(state, input)` returns `{ state, rewards }`. Process completion records only when their keys are absent:

```js
    if (completion.scope === 'daily') {
      if (next.seals.dates.indexOf(input.dateKey) === -1) next.seals.dates.push(input.dateKey);
      next.seals.total = next.seals.dates.length;
      rewards.push({ type: 'daily', taskId: completion.taskId });
    }
    if (completion.scope === 'run' && MEDAL_KEYS.indexOf(completion.category) !== -1) {
      var medal = next.medals[completion.category];
      var previousTier = medal.tier;
      medal.count += 1;
      medal.tier = tierForCount(medal.count);
      rewards.push({ type: 'run', taskId: completion.taskId, category: completion.category });
      if (medal.tier !== previousTier) {
        rewards.push({ type: 'medal', category: completion.category, tier: medal.tier });
      }
    }
```

After seal changes, compare milestone IDs to the appropriate unlock array and append `{ type: 'unlock', id, kind }` once.

Merge `statsDelta` by addition for counters and by maximum for `bestCombo` and `highestLevel`. Replace the saved daily progress from the current tracker even when there is no completion.

- [ ] **Step 6: Implement persistent and memory-backed adapters**

`createLedgerStore(storage)` must:

- Catch `getItem`, `JSON.parse`, and `setItem` independently.
- Start from sanitized persisted state when possible.
- Keep its latest state in memory.
- Permanently set `persistent = false` after a storage read or write exception.
- Expose `getState()`, `save(state)`, `commit(input)`, and `isPersistent()`.

Do not throw storage errors to `game.js`.

- [ ] **Step 7: Run GREEN and commit**

Open:

```text
http://127.0.0.1:8768/tests/regressions.html?group=ledger-store
```

Expected: `PASS`.

Commit:

```bash
git add src/military-ledger-store.js tests/regressions.html tests/regressions.js
git commit -m "feat: persist military ledger rewards"
```

---

### Task 5: Build the Banner, Ledger Tabs, and Run Status Card

**Files:**
- Create: `src/military-ledger-ui.js`
- Modify: `index.html`
- Modify: `styles.css`
- Modify: `tests/regressions.html`
- Modify: `tests/regressions.js`

**Interfaces:**
- Consumes: daily task view model, current run task view model, ledger state, current date, and a selected tab ID.
- Produces: `TetrisMilitaryLedgerUI.createPresenter(documentRef)` with `bindNavigation(actions)`, `renderMenu(model)`, `renderRun(model)`, `renderLedger(model)`, `showLedger()`, `hideLedger()`, `setActiveTab(id)`, `showFeedback(reward)`, `hideFeedback()`, and `destroy()`.
- Produces these stable DOM IDs:
  - `daily-order-card`, `daily-order-title`, `daily-order-description`, `daily-order-progress`, `daily-order-bar`
  - `ledger-open`, `ledger-screen`, `ledger-back`
  - `ledger-tab-overview`, `ledger-tab-medals`, `ledger-tab-archive`
  - `ledger-panel-overview`, `ledger-panel-medals`, `ledger-panel-archive`
  - `run-order-card`, `run-order-title`, `run-order-description`, `run-order-progress`
  - `military-feedback`, `military-feedback-title`, `military-feedback-detail`

- [ ] **Step 1: Add UI contract regressions and verify RED**

Load `src/military-ledger-ui.js` before `game.js` in `index.html`. Add `testLedgerUI()` and route it for `ledger-ui`. After loading 390×844, create a presenter, bind no-op callbacks, and call `renderMenu`, `renderLedger`, and `renderRun` with fixed models before asserting:

- The horizontal daily banner is between `.menu-records` and `.world-grid`.
- `ledger-open` is reachable by keyboard and opens `ledger-screen`.
- Opening the ledger hides the menu, focuses `ledger-back`, and does not start a game.
- Three tabs have `role="tab"`, the active tab has `aria-selected="true"`, and its panel is visible.
- ArrowRight, ArrowLeft, Home, and End move selection and focus without leaving the ledger.
- Escape or `ledger-back` returns to the menu and restores focus to `ledger-open`.
- The archive uses a grid and does not create horizontal scrolling at 320px.
- Starting Endless or Story reveals `run-order-card`.
- The status card is outside `.board-frame`, `.item-panel`, and `.touch-controls`.

Use:

```js
    var presenter = win.TetrisMilitaryLedgerUI.createPresenter(win.document);
    var unbind = presenter.bindNavigation({
      onOpen: function () {},
      onClose: function () {},
      onEffectToggle: function () {}
    });
    presenter.renderMenu({ title: '整顿方阵', description: '任意模式累计消除 20 行', progress: 4, target: 20, completed: false, seals: 2 });
    presenter.renderRun({ title: '稳住阵线', description: '本局消除 5 行', progress: 1, target: 5, completed: false, mode: 'endless' });
```

Call `unbind()` and `presenter.destroy()` at the end of the test.

Open:

```text
http://127.0.0.1:8768/tests/regressions.html?group=ledger-ui
```

Expected: failures for missing military ledger elements.

- [ ] **Step 2: Add semantic markup**

In `index.html`, place the daily banner after `.menu-records`, the ledger button after `.world-grid`, and a sibling `main#ledger-screen` after `main#menu-screen`.

Use native `button` elements and this tab skeleton:

```html
      <div class="ledger-tabs" role="tablist" aria-label="宫廷军功册分类">
        <button id="ledger-tab-overview" role="tab" aria-selected="true" aria-controls="ledger-panel-overview" tabindex="0">总览</button>
        <button id="ledger-tab-medals" role="tab" aria-selected="false" aria-controls="ledger-panel-medals" tabindex="-1">勋章</button>
        <button id="ledger-tab-archive" role="tab" aria-selected="false" aria-controls="ledger-panel-archive" tabindex="-1">秘密档案</button>
      </div>
```

Place `#run-order-card` in `.right-panel` immediately after `.stats-grid`. Place `#military-feedback` after the three `main` elements as a global fixed status region so a daily-valid-runs reward remains visible after returning to the menu. Make it `pointer-events:none` and short-lived; the persistent run status remains outside the board.

- [ ] **Step 3: Create the DOM-only presenter**

`military-ledger-ui.js` must not import game, engine, storage, or audio state. Build a `nodes` map once, use `textContent`, set progress bars through `style.setProperty('--progress', ratio)`, and render repeated entries through element creation rather than `innerHTML`.

`bindNavigation(actions)` owns only DOM navigation listeners: ledger open/back, Escape, tab click, ArrowLeft, ArrowRight, Home, End, and the cosmetic toggle. It returns one cleanup function. It may call `actions.onOpen`, `actions.onClose`, and `actions.onEffectToggle`, but it must not calculate progress or mutate stored state.

Use these four visible medal labels:

```js
  var MEDAL_LABELS = {
    formation: '方阵大师',
    survivor: '极地幸存者',
    strategist: '宫廷谋士',
    guardian: '冬宫守护者'
  };
```

Use tier labels `未授勋`, `铜`, `银`, and `金`, and thresholds 5/15/40 for the “下一等级” copy.

- [ ] **Step 4: Implement accessible tab behavior**

`setActiveTab(id)` must:

- Accept only `overview`, `medals`, or `archive`.
- Set one tab to `aria-selected="true"` and `tabindex="0"`.
- Hide the other two tab panels.
- Never alter game or ledger data.

Expose the active ID through `getActiveTab()` for regression snapshots.

- [ ] **Step 5: Style the confirmed layouts**

Implement:

- Main menu: one full-width horizontal “今日密令” banner with title, description, numeric progress, and progress bar.
- Ledger: three-tab page matching the existing dark palace palette.
- Game: a bordered status card under the stats.
- Mobile: stacked menu banner, 44px minimum tab targets, archive grid with `minmax(0,1fr)`.
- Short screen ≤628px: one-line run status with truncated description and visible progress; it must stay above the touch bar and must not push the item drawer into overlap.
- Short menu ≤628px: compress the existing Guinness card to its title, target, and source link and reduce nonessential spacing so the page itself does not scroll.
- Ledger on short screens: keep the ledger shell at `100dvh` and let only the selected tab panel scroll vertically; the document itself must not scroll.

Add:

```css
@media(prefers-reduced-motion:reduce){
  .military-feedback,.daily-order-fill,.run-order-fill{animation:none!important;transition:none!important}
}
```

- [ ] **Step 6: Run UI GREEN and commit**

Open:

```text
http://127.0.0.1:8768/tests/regressions.html?group=ledger-ui
```

Expected: `PASS`.

Commit:

```bash
git add index.html styles.css src/military-ledger-ui.js tests/regressions.html tests/regressions.js
git commit -m "feat: add palace military ledger interface"
```

---

### Task 6: Integrate Orders with Live Gameplay

**Files:**
- Modify: `index.html`
- Modify: `src/game.js`
- Modify: `tests/regressions.js`

**Interfaces:**
- Consumes: `TetrisChallengeCore`, `TetrisMilitaryLedgerStore`, `TetrisMilitaryLedgerUI`, existing engine lock results, story progress, item handlers, and run lifecycle.
- Produces: one normalized challenge event stream, persisted daily progress, a run order per start/restart, and ledger data in `getSnapshot()`.
- New deterministic test options:

```js
{
  dateProvider: function () { return new Date(2026, 6, 27, 12, 0, 0); },
  challengeRandom: function () { return 0; },
  ledgerStorage: memoryStorage
}
```

- [ ] **Step 1: Load modules before `game.js`**

Use this order in `index.html`:

```html
  <script defer src="src/challenge-core.js"></script>
  <script defer src="src/military-ledger-store.js"></script>
  <script defer src="src/military-ledger-ui.js"></script>
  <script defer src="src/game.js"></script>
```

Keep all existing core scripts before these lines.

- [ ] **Step 2: Add integration regressions and verify RED**

Add `testMilitaryIntegration()` under group `military`. With `autoLoop:false`, fixed `date`, fixed `challengeRandom`, and memory storage, assert:

- Menu snapshot exposes a daily challenge and its saved progress.
- `startMode('endless')` and `startMode('story')` select tasks from the correct mode.
- `restart()` creates a new run ID and selects one new run task.
- Locking pieces updates `piecesLocked`, daily progress, and run progress.
- Successful item use emits one item event; failed item use emits none.
- Advancing a story chapter emits one chapter event.
- Game over, restart, or menu return emits one `run-ended`; only a run with at least one locked piece advances `daily-valid-runs-3`.
- Repeated `updateUI()`, pause, modal open/close, and animation frames do not duplicate progress.
- Completing an order does not alter engine score, lines, board cells, or `achievementClearEnabled`.

- [ ] **Step 3: Initialize the three feature modules**

After the existing storage and score-record initialization in `createApp`:

```js
    var Challenges = global.TetrisChallengeCore;
    var Ledger = global.TetrisMilitaryLedgerStore;
    var LedgerUI = global.TetrisMilitaryLedgerUI;
    var challengeRandom = settings.challengeRandom || random;
    var dateProvider = typeof settings.dateProvider === 'function'
      ? settings.dateProvider
      : function () { return new Date(); };
    var ledgerStore = Ledger.createLedgerStore(settings.ledgerStorage || storage);
    var ledgerPresenter = LedgerUI.createPresenter(documentRef);
    var ledgerState = ledgerStore.getState();
```

If an injected `ledgerStorage` is present, use it only for the military ledger; existing score/story storage keeps its current adapter.

- [ ] **Step 4: Restore or create today’s task**

Implement `refreshDailyOrder()` and call it at app creation, before every new run, and whenever the menu is shown. Use:

```js
    var todayKey = Challenges.getLocalDateKey(dateProvider());
    var storedDailyId = ledgerState.daily.dateKey === todayKey ? ledgerState.daily.challengeId : '';
    var dailyChallenge = Challenges.createDailyChallenge({
      dateKey: todayKey,
      catalogVersion: Challenges.DAILY_CATALOG_VERSION,
      storedId: storedDailyId
    });
```

If the saved date differs, reset only `ledgerState.daily` to the new task with progress 0; never remove seals, medals, unlocks, or stats.

This refresh makes a page left open across local midnight show the next task without requiring a full reload.

- [ ] **Step 5: Create one tracker per run**

Add `runSerial`, `challengeTracker`, and `runEnded`. In `startMode` after engine/story reset:

```js
    runSerial += 1;
    runEnded = false;
    var runId = todayKey + ':' + runSerial + ':' + modeId;
    var runChallenge = Challenges.selectRunChallenge({
      modeId: modeId,
      profile: buildChallengeProfile(),
      random: challengeRandom
    });
    challengeTracker = Challenges.createTracker({
      runId: runId,
      dailyDateKey: todayKey,
      dailyChallenge: dailyChallenge,
      dailyProgress: ledgerState.daily.progress,
      dailyCompleted: ledgerState.daily.completed,
      runChallenge: runChallenge,
      runStartLines: engine.lines
    });
```

`buildChallengeProfile()` reads only sanitized score records, highest chapter, and ledger stats.

- [ ] **Step 6: Add one event commit boundary**

Implement:

```js
    function emitChallengeEvent(event) {
      if (!challengeTracker) return [];
      var reduced = Challenges.applyEvent(challengeTracker, event);
      challengeTracker = reduced.tracker;
      var committed = ledgerStore.commit({
        dateKey: todayKey,
        daily: {
          dateKey: todayKey,
          challengeId: dailyChallenge.id,
          progress: challengeTracker.dailyProgress,
          completed: challengeTracker.dailyCompleted
        },
        completions: reduced.completions,
        statsDelta: reduced.statsDelta
      });
      ledgerState = committed.state;
      enqueueMilitaryRewards(committed.rewards);
      renderMilitaryUI();
      return committed.rewards;
    }
```

The store must receive daily state even when `completions` is empty.

- [ ] **Step 7: Emit normalized events from existing actions**

Immediately after every successful lock and before story achievement board clearing, emit:

```js
    emitChallengeEvent({
      type: 'piece-locked',
      linesCleared: result.linesCleared,
      hardDropPoints: result.distance ? result.distance * 2 : 0,
      score: engine.score,
      level: engine.level,
      totalLines: engine.lines,
      tetris: Boolean(result.tetris),
      topDangerBeforeClear: Boolean(result.topDangerBeforeClear),
      perfectClear: engine.board.every(function (row) { return row.every(function (cell) { return !cell; }); })
    });
```

Emit `{ type:'item-used', itemId }` only after a successful clearance, hourglass, or swap. After `applyProgress` returns `advanced:true`, emit:

```js
    emitChallengeEvent({
      type: 'chapter-advanced',
      chapter: storyState.chapter,
      totalLines: engine.lines,
      itemsRemaining: ['clearanceUsed', 'hourglassUsed', 'swapUsed'].filter(function (key) { return !itemState[key]; }).length
    });
```

Before restart, menu return, game over, story settlement, or destroy resets run state, call one guarded `endMilitaryRun(reason)`:

```js
    function endMilitaryRun(reason) {
      if (!challengeTracker || runEnded) return;
      runEnded = true;
      emitChallengeEvent({ type: 'run-ended', reason: reason });
    }
```

- [ ] **Step 8: Render and expose test state**

`renderMilitaryUI()` supplies:

- Menu daily title, description, progress, target, completion, seal total, and ledger completion counts.
- Run order title, description, progress, target, completion, and mode.
- Ledger overview, all medal counts/tiers, chapter reward archive, milestone unlocks, active title/badge/effect, recent reward.

Bind presenter navigation once:

```js
    var unbindLedgerNavigation = ledgerPresenter.bindNavigation({
      onOpen: function () { announce('宫廷军功册已打开'); },
      onClose: function () { refreshDailyOrder(); renderMilitaryUI(); announce('已返回模式选择'); },
      onEffectToggle: toggleImperialGlow
    });
```

Call `unbindLedgerNavigation()` and `ledgerPresenter.destroy()` from `destroy()`.

Extend `getSnapshot()` with:

```js
        military: {
          dateKey: todayKey,
          dailyTaskId: dailyChallenge && dailyChallenge.id,
          dailyProgress: challengeTracker ? challengeTracker.dailyProgress : ledgerState.daily.progress,
          dailyCompleted: ledgerState.daily.completed,
          runTaskId: challengeTracker && challengeTracker.runChallenge && challengeTracker.runChallenge.id,
          runProgress: challengeTracker ? Challenges.getProgress(challengeTracker.runChallenge, challengeTracker) : 0,
          runCompleted: Boolean(challengeTracker && challengeTracker.runCompleted),
          runId: challengeTracker && challengeTracker.runId,
          seals: ledgerState.seals.total,
          medals: ledgerState.medals,
          unlocks: ledgerState.unlocks
        }
```

Export `getProgress` from challenge core as the public wrapper around `metricValue`.

- [ ] **Step 9: Run integration GREEN and commit**

Open:

```text
http://127.0.0.1:8768/tests/regressions.html?group=military
```

Expected: `PASS`.

Commit:

```bash
git add index.html src/game.js tests/regressions.js
git commit -m "feat: connect military orders to gameplay"
```

---

### Task 7: Add Reward Queue, Audio, Collections, and Cosmetic Toggle

**Files:**
- Create: `assets/military-collection.svg`
- Modify: `src/military-ledger-store.js`
- Modify: `src/military-ledger-ui.js`
- Modify: `src/game.js`
- Modify: `styles.css`
- Modify: `tests/regressions.js`

**Interfaces:**
- Consumes: store reward records in priority order and the existing unlocked Web Audio context.
- Produces: sequential non-modal feedback, four milestone presentation states, archive art, medal tier announcements, and an optional score-neutral block glow.
- Collection asset IDs:
  - `collection-aurora-tower`
  - `collection-white-night-watch`
  - `collection-amber-seal`
  - `collection-palace-dawn-emblem`

- [ ] **Step 1: Add reward and cosmetic regressions**

Extend the `military` group to assert:

- One lock that completes both tasks queues run feedback before daily feedback.
- Crossing medal and seal thresholds queues medal before collection unlock.
- Calling the commit path again with the same keys does not replay sound or feedback.
- Feedback advances one entry at a time and never makes `.touch-controls`, `.side-actions`, or `.item-panel` inert.
- Reduced motion uses a static `.is-reduced-motion` state with no transform animation.
- Missing `assets/military-collection.svg` art still displays the item name and a neutral fallback tile.
- The 30-seal effect toggle has `aria-pressed`, persists `activeEffect`, and only changes drawing appearance.
- Toggling the effect leaves score, board matrix, lines, level, current piece, next piece, and drop timing unchanged.

- [ ] **Step 2: Run reward tests and verify RED**

Open:

```text
http://127.0.0.1:8768/tests/regressions.html?group=military
```

Expected: failures for queue order, collection art, or cosmetic toggle.

- [ ] **Step 3: Create one four-cell SVG sprite**

Create `assets/military-collection.svg` as a 2×2, 800×600 sprite:

- Top-left: Aurora Tower.
- Top-right: White Night Watch.
- Bottom-left: Amber Seal.
- Bottom-right: Palace Dawn Emblem.

Use original geometric/vector art only. Include a dark fallback background in every cell; do not embed external images, fonts, scripts, or network URLs.

- [ ] **Step 4: Map all four seal milestones to archive presentation**

Keep reward mechanics at 3/7/14/30 seals, and map the unlocked entries for display:

```js
  var MILESTONE_PRESENTATION = {
    'collection-aurora-tower': { artId: 'collection-aurora-tower', title: '极光钟楼', description: '三枚军功印章纪念小画' },
    'title-white-night-watch': { artId: 'collection-white-night-watch', title: '白夜守望者', description: '七枚军功印章称号' },
    'menu-palace-seal': { artId: 'collection-amber-seal', title: '琥珀军功印', description: '十四枚军功印章菜单徽记' },
    'effect-imperial-glow': { artId: 'collection-palace-dawn-emblem', title: '帝国晨辉', description: '三十枚军功印章方块光效' }
  };
```

Locked entries display a silhouette and the seal threshold, not hidden story contents.

- [ ] **Step 5: Implement a deterministic reward queue**

In `game.js`, add:

```js
    var militaryRewardQueue = [];
    var militaryFeedbackTimer = null;
    var militaryFeedbackActive = false;
    var REWARD_PRIORITY = { run: 0, daily: 1, medal: 2, unlock: 3 };
```

Sort only a single commit batch by `REWARD_PRIORITY`, append to the queue, and process one entry at a time. Use 1200ms for run feedback, 1500ms for daily, and 1700ms for medal/unlock. Clear timers during `destroy()`.

For sound:

- Run order: three short ascending tones.
- Daily order: four-tone gold seal chime.
- Medal tier: reuse the existing victory fanfare.
- Unlock: daily chime followed by a high finishing tone.

Use the existing `scheduleTone`/`ensureAudioContext` path. Audio failure must not block queue advancement or persistence.

- [ ] **Step 6: Implement the score-neutral glow**

Add `activeEffect` toggle only when `effect-imperial-glow` is unlocked. Persist through the ledger store.

In `drawBlock`, read one boolean computed from ledger state and change only Canvas styling:

```js
      if (imperialGlowEnabled) {
        context.shadowColor = '#ffd66b';
        context.shadowBlur = size * 0.42;
      }
```

Do not touch engine state or scoring. Add an archive button:

```html
<button id="ledger-effect-toggle" type="button" aria-pressed="false">帝国晨辉：关闭</button>
```

The presenter updates its label, disabled state, and `aria-pressed`.

- [ ] **Step 7: Run reward GREEN and commit**

Open:

```text
http://127.0.0.1:8768/tests/regressions.html?group=military
```

Expected: `PASS`.

Commit:

```bash
git add assets/military-collection.svg src/military-ledger-store.js src/military-ledger-ui.js src/game.js styles.css tests/regressions.js
git commit -m "feat: add military rewards and collections"
```

---

### Task 8: Harden Responsive Layout and Run Full Regression

**Files:**
- Modify: `styles.css`
- Modify: `tests/regressions.js`
- Modify if a discovered defect requires it: `index.html`, `src/game.js`, `src/military-ledger-ui.js`

**Interfaces:**
- Consumes: final menu banner, ledger page, run status card, item drawer, side actions, touch controls, safe-area variable, reduced-motion media query, and all legacy gameplay features.
- Produces: a final `all` regression suite covering desktop and the supported portrait sizes with no scroll or overlap.

- [ ] **Step 1: Expand the viewport matrix**

Add tests for:

```js
  var portraitSizes = [
    [320, 500],
    [375, 480],
    [375, 500],
    [375, 628],
    [375, 667],
    [390, 844]
  ];
```

At every size assert:

- Menu and ledger have no horizontal scroll.
- The menu document has no vertical page scroll. The ledger document has no vertical page scroll; only the selected ledger tab panel may scroll internally.
- The daily banner and ledger button are rendered.
- All three tabs are at least 44×44px.
- Archive entries wrap into a grid without horizontal scrolling.
- Endless has exactly five visible gameplay controls.
- Story short screens expose six controls including the item drawer.
- The run order card does not overlap the board, item drawer, side actions, or touch controls.
- An open item drawer remains at least 4px above the fixed touch bar.
- A 20px simulated safe area preserves that gap.

- [ ] **Step 2: Add legacy feature assertions**

Keep existing hard-drop, layout, and drawer groups unchanged, then add smoke assertions that:

- Endless remains story-, item-, achievement-, and easter-egg-free.
- Story starts at chapter 0 and still has six chapters and three usable items.
- Achievement clear-board toggle remains optional and defaults on for a new mode choice.
- Chapter reward art still exposes the five existing reward IDs.
- `1762` and White Night state remain available only in Story.
- Local mode best, global best, and Guinness target `8,952,432` remain unchanged.
- Ghost piece and hard-drop animation still render and reduced motion still completes hard drop immediately.

- [ ] **Step 3: Run the new layout tests and fix only demonstrated defects**

Open:

```text
http://127.0.0.1:8768/tests/regressions.html?group=layout
http://127.0.0.1:8768/tests/regressions.html?group=drawer
http://127.0.0.1:8768/tests/regressions.html?group=ledger-ui
```

Adjust layout with existing breakpoints at 820px, 720px height, and 628px height. Do not hide the run task entirely; collapse it to a one-line status on the shortest screens.

- [ ] **Step 4: Run every focused suite**

Open each URL and require `PASS`:

```text
http://127.0.0.1:8768/tests/regressions.html?group=challenge-core
http://127.0.0.1:8768/tests/regressions.html?group=ledger-store
http://127.0.0.1:8768/tests/regressions.html?group=ledger-ui
http://127.0.0.1:8768/tests/regressions.html?group=military
http://127.0.0.1:8768/tests/regressions.html?group=hard-drop
http://127.0.0.1:8768/tests/regressions.html?group=layout
http://127.0.0.1:8768/tests/regressions.html?group=drawer
```

- [ ] **Step 5: Run the complete suite and manual keyboard pass**

Open:

```text
http://127.0.0.1:8768/tests/regressions.html?group=all
http://127.0.0.1:8768/
```

Expected:

- Automated summary is `PASS`.
- Mouse, keyboard, and touch simulation can open/close the ledger, switch tabs, start both modes, use Story items, pause, restart, return to menu, and dismiss existing modals.
- Completing a task plays one short reward sequence after the first user interaction.
- No feedback blocks gameplay or clears the board.

- [ ] **Step 6: Run final repository checks**

Run:

```bash
git diff --check
git status --short
rg -n "TODO|TBD|FIXME" src index.html styles.css tests assets
```

Expected:

- `git diff --check` prints nothing.
- Only intended feature files are modified.
- The unfinished-marker scan finds no incomplete implementation notes.

- [ ] **Step 7: Commit the responsive and regression hardening**

```bash
git add index.html styles.css src/game.js src/military-ledger-ui.js tests/regressions.js
git commit -m "test: harden military ledger across devices"
```

- [ ] **Step 8: Stop before publishing**

Report the passing commit and changed files. Publishing to `origin/main` and GitHub Pages is a separate external-state action and must happen only when the user explicitly asks to publish.
