# Mobile Single-Screen and Hard-Drop Animation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the game non-scrolling on portrait phones and animate hard drops over about 120 milliseconds before locking.

**Architecture:** Keep collision, scoring, and locking in the existing engine. Add a short-lived animation state to the application controller, render the active piece at an interpolated visual row, and commit the existing engine hard drop only when the animation completes. Replace the current mobile document-flow sizing with a height-constrained single-screen layout and short-screen compaction rules.

**Tech Stack:** Static HTML, CSS media queries and dynamic viewport units, Canvas 2D, browser JavaScript, GitHub Pages.

## Global Constraints

- Test at 390×844 and 375×667 portrait viewports.
- Menu, endless mode, and story mode must not produce page-level vertical scrolling.
- Keep the board, score, story objective, story item buttons, pause/restart/menu buttons, and all five touch controls usable.
- Hard drop duration is 120 milliseconds.
- A hard-drop animation may lock exactly once and must ignore repeated gameplay input while active.
- `prefers-reduced-motion: reduce` must use immediate hard drop.
- Do not change engine collision, scoring, line-clear, story, item, achievement, easter-egg, or record rules.
- Do not add runtime dependencies or a build step.

---

### Task 1: Add Browser Regression Harness

**Files:**
- Create: `tests/regressions.html`
- Create: `tests/regressions.js`

**Interfaces:**
- Consumes: `window.TetrisGame.createApp(documentRef, windowRef, options)`, `app.startMode(id, options)`, `app.processAction(action)`, `app.advanceFrame(delta)`, `app.getSnapshot()`, and `app.engine.board`.
- Produces: `http://127.0.0.1:8766/tests/regressions.html?group=hard-drop` and `?group=layout`, each rendering a final `PASS` or `FAIL` status in `#summary`.

- [ ] **Step 1: Create the browser test page**

Create `tests/regressions.html`:

```html
<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>双界方阵回归检查</title>
  <style>
    body{margin:0;padding:16px;font:14px/1.5 system-ui;background:#eef2f7;color:#172033}
    #summary{font-size:20px;font-weight:800}#summary[data-status="pass"]{color:#08783e}#summary[data-status="fail"]{color:#b42318}
    #results{padding-left:22px}iframe{position:fixed;left:-10000px;top:0;border:0}
  </style>
  <script defer src="regressions.js"></script>
</head>
<body>
  <h1>双界方阵回归检查</h1>
  <p id="summary" data-status="running">RUNNING</p>
  <ol id="results"></ol>
  <iframe id="game-frame" title="测试游戏"></iframe>
</body>
</html>
```

- [ ] **Step 2: Add deterministic hard-drop and layout checks**

Create `tests/regressions.js`:

```js
(function () {
  'use strict';
  var summary = document.getElementById('summary');
  var results = document.getElementById('results');
  var frame = document.getElementById('game-frame');
  var group = new URLSearchParams(location.search).get('group') || 'all';
  var failures = 0;

  function report(name, passed, detail) {
    var item = document.createElement('li');
    item.textContent = (passed ? 'PASS · ' : 'FAIL · ') + name + (detail ? ' · ' + detail : '');
    results.appendChild(item);
    if (!passed) failures += 1;
  }

  function assert(name, condition, detail) {
    report(name, Boolean(condition), detail);
  }

  function nextPaint(win) {
    return new Promise(function (resolve) {
      win.requestAnimationFrame(function () { win.requestAnimationFrame(resolve); });
    });
  }

  function loadGame(width, height) {
    return new Promise(function (resolve, reject) {
      frame.style.width = width + 'px';
      frame.style.height = height + 'px';
      frame.onload = function () { nextPaint(frame.contentWindow).then(function () { resolve(frame.contentWindow); }); };
      frame.onerror = reject;
      frame.src = '../index.html?regression=' + Date.now();
    });
  }

  function replaceApp(win, options) {
    if (win.TetrisGame.instance) win.TetrisGame.instance.destroy();
    win.TetrisGame.instance = win.TetrisGame.createApp(win.document, win, options);
    return win.TetrisGame.instance;
  }

  function lockedCellCount(app) {
    return app.engine.board.reduce(function (total, row) {
      return total + row.filter(Boolean).length;
    }, 0);
  }

  async function testHardDrop() {
    var win = await loadGame(390, 844);
    var app = replaceApp(win, { autoLoop: false, random: function () { return 0; }, reducedMotion: false, hardDropDuration: 120 });
    app.startMode('endless', { showRules: false });
    var before = app.getSnapshot();
    app.processAction('hardDrop');
    var started = app.getSnapshot();
    assert('硬降先进入动画', started.hardDropAnimating === true);
    assert('动画开始时尚未锁定', app.engine.score === before.score && lockedCellCount(app) === 0);
    app.processAction('hardDrop');
    app.advanceFrame(119);
    assert('重复硬降不会提前结算', app.getSnapshot().hardDropAnimating === true && lockedCellCount(app) === 0);
    app.advanceFrame(1);
    assert('120ms 后动画结束', app.getSnapshot().hardDropAnimating === false);
    assert('动画只锁定一个方块', lockedCellCount(app) === 4);
    assert('硬降分数已结算', app.engine.score > before.score);

    app.destroy();
    app = replaceApp(win, { autoLoop: false, random: function () { return 0; }, reducedMotion: true, hardDropDuration: 120 });
    app.startMode('endless', { showRules: false });
    app.processAction('hardDrop');
    assert('减少动态效果时立即锁定', app.getSnapshot().hardDropAnimating === false && lockedCellCount(app) === 4);
  }

  function noPageScroll(win) {
    return win.document.documentElement.scrollHeight <= win.innerHeight &&
      win.document.body.scrollHeight <= win.innerHeight;
  }

  function controlsVisible(win) {
    var controls = win.document.querySelector('.touch-controls');
    var board = win.document.querySelector('.board-frame');
    if (!controls || !board) return false;
    var controlsRect = controls.getBoundingClientRect();
    var boardRect = board.getBoundingClientRect();
    return controlsRect.top >= 0 && controlsRect.bottom <= win.innerHeight + 1 &&
      boardRect.top >= 0 && boardRect.bottom <= controlsRect.top + 1;
  }

  async function testViewport(width, height) {
    var label = width + '×' + height;
    var win = await loadGame(width, height);
    assert(label + ' 菜单无页面滚动', noPageScroll(win), win.document.documentElement.scrollHeight + '/' + win.innerHeight);

    win.TetrisGame.instance.startMode('endless', { showRules: false });
    await nextPaint(win);
    assert(label + ' 无尽模式无页面滚动', noPageScroll(win), win.document.documentElement.scrollHeight + '/' + win.innerHeight);
    assert(label + ' 无尽棋盘与触控区可见', controlsVisible(win));

    win.TetrisGame.instance.startMode('story', { showRules: false });
    win.document.getElementById('dialogue-confirm').click();
    await nextPaint(win);
    assert(label + ' 剧情模式无页面滚动', noPageScroll(win), win.document.documentElement.scrollHeight + '/' + win.innerHeight);
    assert(label + ' 剧情棋盘与触控区可见', controlsVisible(win));
    ['story-panel', 'item-panel', 'pause-btn', 'restart-btn', 'menu-btn'].forEach(function (id) {
      var element = win.document.getElementById(id);
      var rect = element.getBoundingClientRect();
      assert(label + ' ' + id + ' 可见', !element.hidden && rect.top >= 0 && rect.bottom <= win.innerHeight);
    });
  }

  async function run() {
    if (group === 'hard-drop' || group === 'all') await testHardDrop();
    if (group === 'layout' || group === 'all') {
      await testViewport(390, 844);
      await testViewport(375, 667);
    }
    summary.textContent = failures ? 'FAIL · ' + failures : 'PASS';
    summary.dataset.status = failures ? 'fail' : 'pass';
  }

  run().catch(function (error) {
    failures += 1;
    report('测试脚本异常', false, error && error.stack ? error.stack : String(error));
    summary.textContent = 'FAIL · ' + failures;
    summary.dataset.status = 'fail';
  });
}());
```

- [ ] **Step 3: Run both groups and verify the baseline fails for the intended reasons**

Run:

```bash
python3 -m http.server 8766 --bind 127.0.0.1
```

Open with the Browser plugin:

```text
http://127.0.0.1:8766/tests/regressions.html?group=hard-drop
http://127.0.0.1:8766/tests/regressions.html?group=layout
```

Expected:

- Hard-drop group reports `FAIL` because `hardDropAnimating` is absent and the engine locks immediately.
- Layout group reports `FAIL` because scroll height exceeds viewport height; before the fix, 390×844 measures about 901px on the menu and 932px in endless mode.
- The harness itself loads without an exception.

- [ ] **Step 4: Commit the failing regression harness**

```bash
git add tests/regressions.html tests/regressions.js
git commit -m "test: add mobile layout and hard drop regressions"
```

---

### Task 2: Implement the 120ms Hard-Drop Animation

**Files:**
- Modify: `src/game.js:1-626`

**Interfaces:**
- Consumes: `Engine.hardDropDistance(board, current)`, `engine.hardDrop(true)`, the existing `advanceFrame(delta)` loop, and the existing Canvas draw path.
- Produces: `getSnapshot().hardDropAnimating: boolean`, a 120ms visual interpolation, a single deferred engine lock, and immediate behavior when `settings.reducedMotion === true` or the media query requests reduced motion.

- [ ] **Step 1: Run the hard-drop group and capture the RED result**

Open:

```text
http://127.0.0.1:8766/tests/regressions.html?group=hard-drop
```

Expected: `FAIL`, specifically “硬降先进入动画” and “动画开始时尚未锁定”.

- [ ] **Step 2: Add animation settings and state**

Near the existing `settings`, timing, and state declarations in `createApp`, add:

```js
    var hardDropDuration = typeof settings.hardDropDuration === 'number' ? Math.max(0, settings.hardDropDuration) : 120;
    var reducedMotionOverride = typeof settings.reducedMotion === 'boolean' ? settings.reducedMotion : null;
```

and:

```js
    var hardDropAnimation = null;
```

Add these helpers after `resetPageScroll`:

```js
    function prefersReducedMotion() {
      if (reducedMotionOverride !== null) return reducedMotionOverride;
      return Boolean(windowRef.matchMedia && windowRef.matchMedia('(prefers-reduced-motion: reduce)').matches);
    }
    function cancelHardDropAnimation() { hardDropAnimation = null; }
    function hardDropProgress() {
      if (!hardDropAnimation || hardDropAnimation.duration <= 0) return 1;
      return Math.min(1, hardDropAnimation.elapsed / hardDropAnimation.duration);
    }
    function hardDropVisualY() {
      if (!hardDropAnimation) return engine.current.y;
      var progress = hardDropProgress();
      var eased = progress * progress;
      return hardDropAnimation.startY + hardDropAnimation.distance * eased;
    }
```

- [ ] **Step 3: Render the active piece at its visual animation row**

In `drawBoard`, preserve the ghost at the real landing row and replace the active-piece `boardY` calculation with:

```js
        var visualY = hardDropAnimation ? hardDropVisualY() : engine.current.y;
        engine.current.matrix.forEach(function (row, rowIndex) { row.forEach(function (filled, columnIndex) {
          if (!filled) return; var boardY = visualY + rowIndex;
          if (boardY >= 0) drawBlock(context, (engine.current.x + columnIndex) * size, boardY * size, size, engine.current);
        }); });
```

- [ ] **Step 4: Defer locking until animation completion**

Add:

```js
    function completeHardDrop() {
      if (!modeId || paused || gameOver || !engine.current) { cancelHardDropAnimation(); return false; }
      cancelHardDropAnimation();
      var result = engine.hardDrop(true);
      if (result) handleLockResult(result);
      return Boolean(result);
    }
    function startHardDrop() {
      if (hardDropAnimation || !engine.current) return false;
      var distance = Engine.hardDropDistance(engine.board, engine.current);
      if (distance <= 0 || hardDropDuration === 0 || prefersReducedMotion()) return completeHardDrop();
      hardDropAnimation = { startY: engine.current.y, distance: distance, elapsed: 0, duration: hardDropDuration };
      elapsedDrop = 0;
      updateUI();
      return true;
    }
```

Update `processAction` so gameplay input is ignored while the animation is active and hard drop starts the animation:

```js
    function processAction(action) {
      if (action === 'pause') { togglePause(); return; }
      if (!modeId || paused || rulesOpen || dialogueOpen || gameOver || hardDropAnimation) return;
      var changed = false;
      if (action === 'left') changed = engine.move(-1, 0);
      else if (action === 'right') changed = engine.move(1, 0);
      else if (action === 'rotate') changed = engine.rotate();
      else if (action === 'softDrop') changed = engine.softDrop();
      else if (action === 'hardDrop') changed = startHardDrop();
      if (changed && !hardDropAnimation) updateUI();
    }
```

At the start of `advanceFrame`, advance or complete the animation before gravity:

```js
      if (hardDropAnimation) {
        hardDropAnimation.elapsed += Math.max(0, delta || 0);
        if (hardDropAnimation.elapsed >= hardDropAnimation.duration) completeHardDrop();
        else updateUI();
        return;
      }
```

- [ ] **Step 5: Cancel animation at every lifecycle boundary and expose test state**

Call `cancelHardDropAnimation()` in:

- `togglePause()` before changing pause state.
- `startMode()` before replacing the engine.
- `returnToMenu()` before clearing mode state.
- `onBlur()` before setting the blur pause.
- `handleGameOver()` before opening the game-over modal.
- `destroy()` before returning to the menu.

Add to `getSnapshot()`:

```js
        hardDropAnimating: Boolean(hardDropAnimation),
        hardDropProgress: hardDropAnimation ? hardDropProgress() : 0,
```

- [ ] **Step 6: Run the hard-drop group and verify GREEN**

Open:

```text
http://127.0.0.1:8766/tests/regressions.html?group=hard-drop
```

Expected: `PASS`, with checks showing no immediate lock, no duplicate lock, completion at 120ms, four locked cells, score settlement, and immediate reduced-motion behavior.

- [ ] **Step 7: Commit the animation**

```bash
git add src/game.js
git commit -m "feat: animate hard drops before locking"
```

---

### Task 3: Implement the Portrait Single-Screen Layout

**Files:**
- Modify: `styles.css:1-100`

**Interfaces:**
- Consumes: existing `body[data-mode="endless"]` and `body[data-mode="story"]` mode markers, current panel order, fixed `.touch-controls`, and `env(safe-area-inset-*)`.
- Produces: page scroll height no greater than viewport height at 390×844 and 375×667 for the menu, endless mode, and story mode.

- [ ] **Step 1: Run the layout group and capture the RED result**

Open:

```text
http://127.0.0.1:8766/tests/regressions.html?group=layout
```

Expected: `FAIL` with menu and game scroll-height assertions exceeding the viewport.

- [ ] **Step 2: Constrain the phone page and calculate board size from remaining height**

Append this portrait-phone override after the existing portrait media query:

```css
@media(max-width:820px) and (orientation:portrait){
  html,body{width:100%;height:100%;min-height:0;overflow:hidden}
  body{position:fixed;inset:0;overscroll-behavior:none}
  .menu-screen,.game-screen{width:100%;height:100dvh;min-height:0;overflow:hidden}
  .game-screen{padding:5px 8px calc(82px + env(safe-area-inset-bottom))}
  .game-layout{height:calc(100dvh - 92px - env(safe-area-inset-bottom));min-height:0;overflow:hidden;padding-bottom:0}
  body[data-mode="endless"]{--board:max(150px,min(calc(100vw - 28px),calc((100dvh - 330px - env(safe-area-inset-bottom))/2),280px))}
  body[data-mode="story"]{--board:max(140px,min(calc(100vw - 28px),calc((100dvh - 474px - env(safe-area-inset-bottom))/2),220px))}
}
```

- [ ] **Step 3: Compact the menu without removing its primary information**

In the same media query add:

```css
  .menu-screen{display:grid;place-items:stretch;padding:max(8px,env(safe-area-inset-top)) 12px max(8px,env(safe-area-inset-bottom))}
  .menu-panel{height:100%;display:grid;grid-template-rows:auto auto auto minmax(0,1fr) auto auto;align-content:stretch;gap:7px}
  .brand-lockup{gap:10px}.brand-mark{width:42px}.brand-lockup h1{font-size:1.8rem}
  .menu-lead{margin:0;font-size:.78rem;line-height:1.35}
  .menu-records{margin:0;min-height:34px;padding:6px 10px}
  .world-grid{min-height:0;gap:7px}
  .mode-card{min-height:0;height:100%}
  .world-copy{padding:10px 40px 5px 12px}
  .world-copy .system-label,.world-description{display:none}
  .world-copy h2{font-size:1rem;margin:0}
  .world-best{margin:4px 0 0;font-size:.68rem}
  .world-button{min-height:42px;margin:0 8px 8px;padding:0 10px}
  .guinness-card{margin:0;padding:8px 10px;gap:4px 8px}
  .guinness-card .system-label,.guinness-card p,.guinness-card a{display:none}
  .guinness-card h2{font-size:.78rem}.guinness-target{font-size:.9rem}
  .disclaimer{margin:0;font-size:.62rem;line-height:1.2}
```

- [ ] **Step 4: Add a short-screen layout that preserves gameplay controls**

Append:

```css
@media(max-width:820px) and (orientation:portrait) and (max-height:720px){
  body[data-mode="endless"]{--board:max(150px,min(calc(100vw - 28px),calc((100dvh - 282px - env(safe-area-inset-bottom))/2),230px))}
  body[data-mode="story"]{--board:max(150px,min(calc(100vw - 28px),calc((100dvh - 336px - env(safe-area-inset-bottom))/2),190px))}
  .left-panel{flex-basis:30px;height:30px}.mini-brand svg{width:22px}.mini-brand strong{font-size:.78rem}
  .stat{min-height:34px;padding:3px 8px}.stat span{font-size:.58rem}.stat strong{font-size:.8rem}
  .record-panel{display:none!important}
  .side-actions button{height:44px;min-height:44px}
  body[data-mode="story"] .story-panel{min-height:52px;padding:5px 8px}
  body[data-mode="story"] .story-dialogue-preview{display:none}
  body[data-mode="story"] .item-panel{padding:4px;gap:4px}
  body[data-mode="story"] .item-panel .panel-heading{display:none}
  body[data-mode="story"] .item-panel button{min-height:48px}
  .touch-controls{padding-top:6px}
  .touch-controls button{min-height:48px}
}
```

- [ ] **Step 5: Run the layout group, inspect failures, and adjust only the height budgets if required**

Open:

```text
http://127.0.0.1:8766/tests/regressions.html?group=layout
```

Expected: `PASS` for menu, endless, story, control visibility, and required panel visibility at both viewports.

If an assertion fails, change only the relevant `--board` height budget or compact-panel height in the media query, then rerun the same assertion. Do not hide required controls.

- [ ] **Step 6: Run all regressions and commit the layout**

Open:

```text
http://127.0.0.1:8766/tests/regressions.html
```

Expected: `PASS`.

```bash
git add styles.css
git commit -m "fix: keep portrait gameplay within one screen"
```

---

### Task 4: Visual QA and Public Deployment

**Files:**
- Modify only if QA finds a scoped defect: `styles.css`, `src/game.js`, `tests/regressions.js`
- Verify: `.github/workflows/deploy-pages.yml`

**Interfaces:**
- Consumes: the complete regression suite and existing GitHub Pages workflow.
- Produces: a published GitHub Pages version at `https://kuailedexiaopangzi-bit.github.io/kevin/`.

- [ ] **Step 1: Run all automated browser regressions**

Open:

```text
http://127.0.0.1:8766/tests/regressions.html
```

Expected: `PASS` with zero failed checks.

- [ ] **Step 2: Perform rendered mobile interaction QA**

At 390×844 and 375×667:

1. Open the menu and confirm there is no vertical page movement.
2. Start endless mode, close rules, trigger hard drop, and visually confirm the piece moves before the next piece appears.
3. Start story mode, close rules and the opening dialogue, and confirm story objective, three item buttons, side actions, board, and touch controls are visible.
4. Inspect page title, meaningful DOM content, framework-overlay absence, console warnings/errors, and a viewport screenshot.

Expected: no clipping, overlap, scroll trap, runtime error, or duplicate hard drop.

- [ ] **Step 3: Run source and repository checks**

```bash
git diff --check
git status --short
```

Expected: no whitespace errors and only intended changes before the final commit.

- [ ] **Step 4: Push and watch GitHub Pages deployment**

```bash
git push origin main
gh run list --repo kuailedexiaopangzi-bit/kevin --workflow "Deploy GitHub Pages" --limit 1
gh run watch <run-id> --repo kuailedexiaopangzi-bit/kevin --exit-status
```

Expected: workflow conclusion `success`.

- [ ] **Step 5: Verify the public page and assets**

```bash
curl -fsSI https://kuailedexiaopangzi-bit.github.io/kevin/
curl -fsSI https://kuailedexiaopangzi-bit.github.io/kevin/styles.css
curl -fsSI https://kuailedexiaopangzi-bit.github.io/kevin/src/game.js
```

Expected: HTTP 200 for all three resources.

- [ ] **Step 6: Final repository state check**

```bash
git status -sb
git rev-parse HEAD
git ls-remote origin refs/heads/main
```

Expected: local `main` is clean, tracks `origin/main`, and both hashes match.
