# Endless Achievement Choice Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let players choose and persist Pure Endless or Military Endless, with Pure Endless as the safe first-time default and Story achievements always enabled.

**Architecture:** Add a small storage adapter dedicated to the Endless achievement preference. The existing rules modal owns the pending radio selection, while `game.js` copies the confirmed choice into per-run state and creates a challenge tracker only when that run permits achievements. Existing ledger and reward modules remain unchanged.

**Tech Stack:** Static HTML/CSS, browser JavaScript modules, local storage, the existing `tests/regressions.html` browser harness, Git.

## Global Constraints

- Pure Endless keeps score, level, cleared lines, Guinness target progress, local high scores, controls, hard-drop animation, pausing, and game-over behavior.
- Pure Endless produces no daily progress, run challenge, military medal, archive unlock, reward popup, achievement sound, or achievement-driven board mutation.
- Military Endless preserves the current Endless achievement behavior.
- Story mode always keeps achievements, items, easter eggs, rewards, dialogue, endings, and the Story-only achievement-clear toggle.
- The first-time, missing, malformed, unreadable, or unwritable preference defaults safely to Pure Endless.
- Persist only literal `true` or `false` under `dual-mode-endless-military-enabled:v1`.
- Add no dependency, network request, analytics, account, or server component.
- Preserve all existing military ledger data and completion-history semantics.
- Do not merge, push, or publish until the user chooses an integration option.

---

### Task 1: Isolate the Endless Achievement Preference

**Files:**
- Create: `src/endless-achievement-preference.js`
- Modify: `index.html`
- Modify: `tests/regressions.html`
- Modify: `tests/regressions.js`

**Interfaces:**
- Produces: `TetrisEndlessAchievementPreference.STORAGE_KEY`.
- Produces: `TetrisEndlessAchievementPreference.createStore(storage)` returning `{ get(): boolean, set(enabled: boolean): boolean, isPersistent(): boolean }`.
- Consumes: a Web Storage-compatible object with `getItem(key)` and `setItem(key, value)`.

- [ ] **Step 1: Write focused failing preference tests**

Add `testEndlessAchievementPreference()` to `tests/regressions.js`:

```js
function testEndlessAchievementPreference() {
  var Preference = window.TetrisEndlessAchievementPreference;
  assert('无尽成就偏好模块已载入', Boolean(Preference && Preference.createStore));

  var empty = Preference.createStore(createMemoryStorage());
  assert('首次默认纯净无尽', empty.get() === false);

  var enabledStorage = createMemoryStorage();
  var enabled = Preference.createStore(enabledStorage);
  enabled.set(true);
  assert('军功无尽偏好只保存字面 true',
    enabled.get() === true &&
    enabledStorage.dump()[Preference.STORAGE_KEY] === 'true');

  ['1', 'yes', 'TRUE', '{\"enabled\":true}'].forEach(function (value) {
    var malformed = {};
    malformed[Preference.STORAGE_KEY] = value;
    assert('非法无尽偏好回退纯净模式：' + value,
      Preference.createStore(createMemoryStorage(malformed)).get() === false);
  });

  var readFailure = Preference.createStore({
    getItem: function () { throw new Error('read blocked'); },
    setItem: function () {}
  });
  assert('偏好读取失败安全回退纯净无尽',
    readFailure.get() === false && readFailure.isPersistent() === false);

  var writeFailure = Preference.createStore({
    getItem: function () { return null; },
    setItem: function () { throw new Error('write blocked'); }
  });
  assert('偏好写入失败仍应用本局选择',
    writeFailure.set(true) === true &&
    writeFailure.get() === true &&
    writeFailure.isPersistent() === false);
}
```

Load `../src/endless-achievement-preference.js` before `regressions.js` and add:

```js
if (group === 'endless-achievements' || group === 'all') {
  testEndlessAchievementPreference();
}
```

- [ ] **Step 2: Run the focused group and verify RED**

Run:

```text
http://127.0.0.1:8810/tests/regressions.html?group=endless-achievements&phase=preference-red
```

Expected: `FAIL` because `TetrisEndlessAchievementPreference` does not exist.

- [ ] **Step 3: Implement the strict preference store**

Create `src/endless-achievement-preference.js`:

```js
(function (global) {
  'use strict';
  var STORAGE_KEY = 'dual-mode-endless-military-enabled:v1';

  function createStore(storage) {
    var enabled = false;
    var persistent = Boolean(storage);
    if (persistent) {
      try {
        enabled = storage.getItem(STORAGE_KEY) === 'true';
      } catch (error) {
        persistent = false;
        enabled = false;
      }
    }
    return {
      get: function () { return enabled; },
      set: function (value) {
        enabled = value === true;
        if (persistent) {
          try { storage.setItem(STORAGE_KEY, enabled ? 'true' : 'false'); }
          catch (error) { persistent = false; }
        }
        return enabled;
      },
      isPersistent: function () { return persistent; }
    };
  }

  global.TetrisEndlessAchievementPreference = {
    STORAGE_KEY: STORAGE_KEY,
    createStore: createStore
  };
}(typeof globalThis !== 'undefined' ? globalThis : this));
```

Load it in `index.html` after `score-records.js` and before `game.js`.

- [ ] **Step 4: Run focused GREEN**

Open:

```text
http://127.0.0.1:8810/tests/regressions.html?group=endless-achievements&phase=preference-green
```

Expected: all preference assertions pass.

- [ ] **Step 5: Commit Task 1**

```bash
git add src/endless-achievement-preference.js index.html tests/regressions.html tests/regressions.js
git commit -m "feat: store endless achievement preference"
```

---

### Task 2: Add the Rules Choice and Persist the Confirmed Selection

**Files:**
- Modify: `index.html`
- Modify: `styles.css`
- Modify: `src/game.js`
- Modify: `tests/regressions.js`

**Interfaces:**
- Consumes: `TetrisEndlessAchievementPreference.createStore(storage)`.
- Consumes: optional `createApp(..., { endlessPreferenceStorage })` for deterministic storage tests.
- Produces: `snapshot.military.achievementsEnabled: boolean`.
- Produces: `snapshot.military.endlessMilitaryPreference: boolean`.

- [ ] **Step 1: Write failing rules and persistence regressions**

Add an async `testEndlessAchievementChoice()` to the `endless-achievements` group. Use a fresh memory preference adapter through `endlessPreferenceStorage`.

```js
var preferenceStorage = createMemoryStorage();
var app = replaceApp(win, {
  autoLoop: false,
  random: function () { return 0; },
  endlessPreferenceStorage: preferenceStorage
});
app.chooseMode('endless');
var choice = doc.getElementById('rules-endless-achievement-choice');
var pure = doc.getElementById('endless-achievements-pure');
var military = doc.getElementById('endless-achievements-military');
assert('首次无尽规则默认纯净无尽',
  isRendered(win, choice) && pure.checked && !military.checked);
military.click();
doc.getElementById('rules-confirm').click();
assert('确认军功无尽后本局开启成就并保存偏好',
  app.getSnapshot().military.achievementsEnabled === true &&
  preferenceStorage.dump()[win.TetrisEndlessAchievementPreference.STORAGE_KEY] === 'true');

app.destroy();
app = replaceApp(win, {
  autoLoop: false,
  random: function () { return 0; },
  endlessPreferenceStorage: preferenceStorage
});
app.chooseMode('endless');
assert('重新进入无尽时恢复上次军功选择', military.checked === true);

app.returnToMenu();
app.chooseMode('story');
assert('剧情规则不显示无尽选择且仍显示成就重整',
  !isRendered(win, choice) &&
  isRendered(win, doc.getElementById('rules-clear-toggle')));
```

Also assert the two inputs share one radio-group name, have accessible labels, and the checked radio receives initial focus.

- [ ] **Step 2: Run focused RED**

Open:

```text
http://127.0.0.1:8810/tests/regressions.html?group=endless-achievements&phase=rules-red
```

Expected: the missing fieldset, radios, and snapshot flags fail.

- [ ] **Step 3: Add the Endless radio group**

Inside `#rules-modal`, between `#rules-endless-details` and the action buttons, add:

```html
<fieldset id="rules-endless-achievement-choice" class="rules-endless-achievement-choice" hidden>
  <legend>无尽模式成就</legend>
  <label>
    <input id="endless-achievements-pure" type="radio" name="endless-achievement-mode" value="pure">
    <span><strong>纯净无尽</strong><small>只记录分数与最高纪录，不累计成就</small></span>
  </label>
  <label>
    <input id="endless-achievements-military" type="radio" name="endless-achievement-mode" value="military">
    <span><strong>军功无尽</strong><small>保留今日密令、勋章与奖励提示</small></span>
  </label>
</fieldset>
```

Add compact desktop/mobile styles that preserve the existing rules modal scroll and maintain at least 44×44px label targets.

- [ ] **Step 4: Wire pending, confirmed, and persisted state**

In `createApp`:

```js
var Preference = global.TetrisEndlessAchievementPreference;
var endlessPreferenceStore = Preference.createStore(
  settings.endlessPreferenceStorage || storage
);
var endlessMilitaryPreference = endlessPreferenceStore.get();
var pendingEndlessMilitaryPreference = endlessMilitaryPreference;
var runAchievementsEnabled = false;
```

Add UI references for the fieldset and both radios. When Endless rules open, copy the stored preference to the pending value, synchronize the checked radio, show the fieldset, and focus the checked radio. When Story rules open, hide the fieldset.

On radio `change`, update only `pendingEndlessMilitaryPreference`. In `startMode()` after incrementing `runSerial`, initialize the new run exactly once:

```js
pendingEndlessMilitaryPreference = endlessMilitaryPreference;
if (mode.story) {
  runAchievementsEnabled = true;
  configureChallengeTracker();
} else if (startOptions.showRules === false) {
  runAchievementsEnabled = endlessMilitaryPreference;
  configureChallengeTracker();
} else {
  runAchievementsEnabled = false;
  challengeTracker = null;
}
```

In `confirmRules()` for Endless:

```js
endlessMilitaryPreference = endlessPreferenceStore.set(
  pendingEndlessMilitaryPreference
);
runAchievementsEnabled = endlessMilitaryPreference;
configureChallengeTracker();
```

Update the modal focus loop so Endless cycles through the two radios and the confirm button, while Story retains the achievement-clear toggle and confirm button.

Expose both booleans in `getSnapshot().military`.

- [ ] **Step 5: Run focused GREEN**

Open:

```text
http://127.0.0.1:8810/tests/regressions.html?group=endless-achievements&phase=rules-green
```

Expected: first-time default, persistence, Story visibility, focus, and accessibility assertions pass.

- [ ] **Step 6: Commit Task 2**

```bash
git add index.html styles.css src/game.js tests/regressions.js
git commit -m "feat: choose endless achievement mode"
```

---

### Task 3: Enforce the Per-Run Achievement Boundary

**Files:**
- Modify: `src/game.js`
- Modify: `tests/regressions.js`

**Interfaces:**
- Produces: `configureChallengeTracker()`; creates a tracker only when `runAchievementsEnabled === true`.
- Preserves: `emitChallengeEvent(event)` and `endMilitaryRun(reason)` as no-ops when `challengeTracker === null`.
- Preserves: all existing ledger, reward-order, and Story achievement interfaces.

- [ ] **Step 1: Write failing Pure Endless behavior tests**

Extend `testEndlessAchievementChoice()`:

```js
var pureStorage = createMemoryStorage();
app = replaceApp(win, {
  autoLoop: false,
  random: function () { return 0; },
  reducedMotion: true,
  dateProvider: function () { return new Date(2026, 6, 27, 12, 0, 0); },
  challengeRandom: function () { return 0; },
  ledgerStorage: militaryLedgerSeed({
    daily: {
      dateKey: '2026-07-27',
      challengeId: 'daily-hard-drop-100',
      progress: 0,
      completed: false
    }
  }),
  endlessPreferenceStorage: pureStorage
});
app.startMode('endless', { showRules: false });
var pureBefore = app.getSnapshot();
app.processAction('hardDrop');
app.handleGameOver();
var pureAfter = app.getSnapshot();
assert('纯净无尽没有临场军令或今日进度',
  pureAfter.military.runTaskId == null &&
  pureAfter.military.dailyProgress === pureBefore.military.dailyProgress);
assert('纯净无尽没有奖励、音效或军功结算',
  pureAfter.military.rewardQueue.presentedTypes.length === 0 &&
  pureAfter.military.rewardQueue.pendingTypes.length === 0 &&
  pureAfter.military.soundEvents.length === 0 &&
  pureAfter.military.stats.runEndedEvents === 0);
assert('纯净无尽仍结算分数与最高纪录',
  pureAfter.score > 0 &&
  pureAfter.modeBest >= pureAfter.score);
```

Then use a preference store seeded with the literal `true`, start an Endless run with `challengeRandom: function () { return 0; }`, and call `completeFiveLineOrder(win, app)`. Assert:

```js
var militaryAfter = app.getSnapshot().military;
assert('军功无尽保留临场军令、奖励与音效',
  /^endless-/.test(militaryAfter.runTaskId || '') &&
  militaryAfter.runCompleted === true &&
  militaryAfter.rewardQueue.presentedTypes.indexOf('run') !== -1 &&
  militaryAfter.soundEvents.indexOf('run') !== -1);
```

Finally seed `false`, start Story, close its opening dialogue, call `completeFiveLineOrder(win, app)`, and assert:

```js
var storyAfter = app.getSnapshot().military;
assert('剧情模式不受无尽纯净偏好影响',
  /^story-/.test(storyAfter.runTaskId || '') &&
  storyAfter.achievementsEnabled === true &&
  storyAfter.runCompleted === true);
```

- [ ] **Step 2: Run focused RED**

Open:

```text
http://127.0.0.1:8810/tests/regressions.html?group=endless-achievements&phase=boundary-red
```

Expected: Pure Endless still creates a tracker and changes the ledger.

- [ ] **Step 3: Extract tracker configuration and gate it by run state**

Move the existing `Challenges.createTracker({...})` block into:

```js
function configureChallengeTracker() {
  if (!runAchievementsEnabled) {
    challengeTracker = null;
    return null;
  }
  challengeTracker = Challenges.createTracker({
    runId: todayKey + ':' + runIdNonce + ':' + runSerial + ':' + modeId,
    dailyDateKey: todayKey,
    dailyChallenge: dailyChallenge,
    dailyProgress: ledgerState.daily.progress,
    dailyCompleted: ledgerState.daily.completed,
    runChallenge: Challenges.selectRunChallenge({
      modeId: modeId,
      profile: buildChallengeProfile(),
      random: challengeRandom
    }),
    runStartLines: engine.lines
  });
  return challengeTracker;
}
```

Call it only after the run's achievement choice is known. Keep `emitChallengeEvent` and `endMilitaryRun` guarded by `challengeTracker`.

Render the in-run military card only when a tracker exists. On a switch to Pure Endless before rules confirmation, clear any pending reward UI and leave historical ledger state untouched.

- [ ] **Step 4: Update existing regressions to state their intended Endless variant**

Existing generic layout, controls, hard-drop, score, and legacy tests should use the new production default and expect the in-run military card to be hidden in Pure Endless.

Every test that intentionally verifies Endless military challenges, lifecycle settlement, reward ordering, persistence warnings after commits, RNG challenge selection, or military audio must inject:

```js
endlessPreferenceStorage: createMemoryStorage({
  'dual-mode-endless-military-enabled:v1': 'true'
})
```

Do not globally enable Military Endless in the generic `replaceApp()` helper; the default behavior must remain exercised.

- [ ] **Step 5: Run focused military and mode GREEN**

Open:

```text
http://127.0.0.1:8810/tests/regressions.html?group=endless-achievements&phase=boundary-green
http://127.0.0.1:8810/tests/regressions.html?group=military&phase=endless-choice-green
http://127.0.0.1:8810/tests/regressions.html?group=layout&phase=endless-choice-green
http://127.0.0.1:8810/tests/regressions.html?group=legacy&phase=endless-choice-green
```

Expected: all four groups pass with no test script exception.

- [ ] **Step 6: Commit Task 3**

```bash
git add src/game.js tests/regressions.js
git commit -m "fix: isolate pure endless from achievements"
```

---

### Task 4: Cache Bust, Full Regression, and Visible QA

**Files:**
- Modify: `index.html`
- Modify: `tests/regressions.html`

**Interfaces:**
- Consumes: the production script and stylesheet load order.
- Produces: fresh URLs for the new preference module, modified `game.js`, modified `styles.css`, and regression harness.

- [ ] **Step 1: Refresh changed resource URLs**

Use these exact production URLs:

```html
<link rel="stylesheet" href="styles.css?v=endless-achievement-choice-1">
<script defer src="src/endless-achievement-preference.js?v=endless-achievement-choice-1"></script>
<script defer src="src/game.js?v=endless-achievement-choice-1"></script>
```

Use this harness URL:

```html
<script defer src="regressions.js?v=endless-achievement-choice-1"></script>
```

- [ ] **Step 2: Run every focused browser group**

Require `PASS` for:

```text
endless-achievements
challenge-core
ledger-store
ledger-ui
military
hard-drop
layout
drawer
legacy
```

- [ ] **Step 3: Run the complete browser suite**

Open:

```text
http://127.0.0.1:8810/tests/regressions.html?group=all&phase=endless-achievement-choice-final
```

Expected: summary `PASS`, zero failing assertions, no test-script exception, and no relevant warning or error.

- [ ] **Step 4: Perform visible desktop and mobile QA**

Verify at desktop and `390×844`:

1. Main menu loads with meaningful content and no framework overlay.
2. First-time Endless rules show Pure Endless selected and focus its radio.
3. Pure Endless starts with no in-run military card; hard drop changes score; five controls remain visible.
4. Re-enter Endless, choose Military Endless, confirm, and verify the military card appears.
5. Recreate/reload the app and verify Military Endless remains selected.
6. Story rules hide the Endless choice and show the Story achievement-clear control.
7. No document scroll, clipping, overlap, or relevant console warning/error.

- [ ] **Step 5: Run repository checks**

```bash
git diff --check
git status --short
rg -n "TODO|TBD|FIXME|<<<<<<<|=======|>>>>>>>" src index.html styles.css tests
```

- [ ] **Step 6: Commit Task 4**

```bash
git add index.html tests/regressions.html
git commit -m "fix: refresh endless achievement assets"
```

- [ ] **Step 7: Stop before integration**

Request an independent review of all commits after this plan, report the green test count and visible QA evidence, and do not merge, push, or publish until the user chooses an integration option.
