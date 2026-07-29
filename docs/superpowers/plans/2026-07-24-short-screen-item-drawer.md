# Short-Screen Item Drawer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the inline story-item row with an accessible drawer on portrait viewports no taller than 620px so items and system controls are not covered by the fixed touch bar.

**Architecture:** Reuse the existing `#item-panel` and its three item buttons as the drawer; do not duplicate item state or handlers. Add one toggle button to the touch-control bar, manage a single `itemDrawerOpen` controller state, and use a short-screen CSS query to remove the item panel from document flow and position it above the touch controls.

**Tech Stack:** Static HTML, CSS media queries and dynamic viewport units, browser JavaScript, existing browser regression harness, GitHub Pages.

## Global Constraints

- Normal portrait viewports above 620px keep the existing inline three-item row.
- Portrait viewports at or below 620px use the item drawer.
- The drawer trigger appears only in story mode on short portrait viewports.
- Endless mode keeps exactly five gameplay touch buttons.
- The closed drawer must not occupy main-layout height or cover pause, restart, menu, and achievement controls.
- The open drawer must remain fully above the gameplay touch bar.
- Selecting an item, toggling again, pausing, restarting, returning to menu, changing mode, opening a modal, game over, or app destruction closes the drawer.
- Existing item usage, disabled state, reward art, game rules, hard-drop animation, score records, achievements, and easter eggs must not change.
- `prefers-reduced-motion: reduce` removes drawer motion.
- No runtime dependency or build step may be added.

---

### Task 1: Add the Short-Screen Drawer Regression

**Files:**
- Modify: `tests/regressions.js:72-125`

**Interfaces:**
- Consumes: existing `loadGame(width, height)`, `nextPaint(win)`, `window.TetrisGame.instance`, `#item-panel`, `.side-actions`, and `.touch-controls`.
- Produces: a `drawer` test group that detects the current 375×500 overlap and validates the drawer lifecycle after implementation.

- [ ] **Step 1: Add reusable rendered-state and overlap helpers**

After `noPageScroll(win)`, add:

```js
  function isRendered(win, element) {
    if (!element || element.hidden) return false;
    var style = win.getComputedStyle(element);
    var rect = element.getBoundingClientRect();
    return style.display !== 'none' && style.visibility !== 'hidden' &&
      rect.width > 0 && rect.height > 0;
  }

  function isAbove(element, lowerElement) {
    if (!element || !lowerElement) return false;
    return element.getBoundingClientRect().bottom <= lowerElement.getBoundingClientRect().top + 1;
  }
```

- [ ] **Step 2: Add the short-screen drawer test**

Before `run()`, add:

```js
  async function testShortScreenDrawer() {
    var win = await loadGame(375, 500);
    var doc = win.document;
    var app = win.TetrisGame.instance;
    app.startMode('story', { showRules: false });
    doc.getElementById('dialogue-confirm').click();
    await nextPaint(win);

    var toggle = doc.getElementById('item-drawer-toggle');
    var panel = doc.getElementById('item-panel');
    var actions = doc.querySelector('.side-actions');
    var controls = doc.querySelector('.touch-controls');
    assert('375×500 道具抽屉按钮存在', Boolean(toggle));
    assert('375×500 功能按钮不被触控栏覆盖', isAbove(actions, controls));
    if (!toggle) return;

    assert('375×500 道具抽屉按钮可见', isRendered(win, toggle));
    assert('375×500 道具抽屉默认关闭', toggle.getAttribute('aria-expanded') === 'false' && !panel.classList.contains('is-drawer-open'));
    toggle.click();
    await nextPaint(win);
    assert('375×500 道具抽屉打开', toggle.getAttribute('aria-expanded') === 'true' && panel.classList.contains('is-drawer-open'));
    assert('375×500 道具抽屉位于触控栏上方', isAbove(panel, controls));
    ['item-clearance', 'item-hourglass', 'item-swap'].forEach(function (id) {
      assert('375×500 ' + id + ' 可见', isRendered(win, doc.getElementById(id)));
    });

    doc.getElementById('item-hourglass').click();
    await nextPaint(win);
    assert('使用道具后抽屉自动关闭', toggle.getAttribute('aria-expanded') === 'false' && !panel.classList.contains('is-drawer-open'));
    assert('使用后的道具保持禁用', doc.getElementById('item-hourglass').disabled === true);

    toggle.click();
    doc.getElementById('pause-btn').click();
    await nextPaint(win);
    assert('暂停后抽屉自动关闭', toggle.getAttribute('aria-expanded') === 'false' && !panel.classList.contains('is-drawer-open'));

    win = await loadGame(375, 667);
    doc = win.document;
    win.TetrisGame.instance.startMode('story', { showRules: false });
    doc.getElementById('dialogue-confirm').click();
    await nextPaint(win);
    assert('375×667 保留内联道具区', isRendered(win, doc.getElementById('item-panel')));
    assert('375×667 不显示抽屉按钮', !isRendered(win, doc.getElementById('item-drawer-toggle')));

    win = await loadGame(375, 500);
    doc = win.document;
    win.TetrisGame.instance.startMode('endless', { showRules: false });
    await nextPaint(win);
    assert('矮屏无尽模式不显示抽屉按钮', !isRendered(win, doc.getElementById('item-drawer-toggle')));
    assert('矮屏无尽模式保留五个操作键', doc.querySelectorAll('.touch-controls [data-action]').length === 5);
  }
```

- [ ] **Step 3: Route the new test group**

Update `run()`:

```js
  async function run() {
    if (group === 'hard-drop' || group === 'all') await testHardDrop();
    if (group === 'layout' || group === 'all') {
      await testViewport(390, 844);
      await testViewport(375, 667);
    }
    if (group === 'drawer' || group === 'all') await testShortScreenDrawer();
    summary.textContent = failures ? 'FAIL · ' + failures : 'PASS';
    summary.dataset.status = failures ? 'fail' : 'pass';
  }
```

- [ ] **Step 4: Run the test and verify RED**

Open:

```text
http://127.0.0.1:8766/tests/regressions.html?group=drawer
```

Expected:

- `FAIL · 375×500 道具抽屉按钮存在`.
- `FAIL · 375×500 功能按钮不被触控栏覆盖`.
- The test harness completes without a script exception.

- [ ] **Step 5: Commit the failing regression**

```bash
git add tests/regressions.js
git commit -m "test: cover short-screen item drawer"
```

---

### Task 2: Add Drawer Markup and Controller State

**Files:**
- Modify: `index.html:73-79`
- Modify: `src/game.js:13-645`
- Test: `tests/regressions.js`

**Interfaces:**
- Consumes: existing `#item-panel`, `canUseStoryItem()`, item handlers, `setPauseReason(reason)`, and direct-listener registry.
- Produces: `#item-drawer-toggle`, `itemDrawerOpen: boolean`, `setItemDrawerOpen(value)`, `toggleItemDrawer()`, and `getSnapshot().itemDrawerOpen`.

- [ ] **Step 1: Add the drawer trigger to the touch controls**

After the hard-drop button in `index.html`, add:

```html
          <button id="item-drawer-toggle" class="item-drawer-toggle" type="button"
            aria-controls="item-panel" aria-expanded="false" aria-label="打开剧情道具" hidden>
            <span aria-hidden="true">道具</span>
          </button>
```

Do not give this button a `data-action` attribute; gameplay control binding must continue to see only five Tetris actions.

- [ ] **Step 2: Register the trigger in the UI map and state**

Add `itemDrawerToggle` beside `itemPanel` in the UI map:

```js
      storyPanel: byId('story-panel'), itemPanel: byId('item-panel'), itemDrawerToggle: byId('item-drawer-toggle'), itemClearance: byId('item-clearance'),
```

Add state beside the existing modal flags:

```js
    var itemDrawerOpen = false;
```

- [ ] **Step 3: Add one state synchronizer and toggle**

After `canUseStoryItem()`, add:

```js
    function setItemDrawerOpen(value) {
      itemDrawerOpen = Boolean(value && canUseStoryItem());
      if (ui.itemPanel) ui.itemPanel.classList.toggle('is-drawer-open', itemDrawerOpen);
      if (ui.itemDrawerToggle) {
        ui.itemDrawerToggle.setAttribute('aria-expanded', String(itemDrawerOpen));
        ui.itemDrawerToggle.setAttribute('aria-label', itemDrawerOpen ? '关闭剧情道具' : '打开剧情道具');
      }
    }
    function toggleItemDrawer() {
      if (itemDrawerOpen) setItemDrawerOpen(false);
      else setItemDrawerOpen(true);
    }
```

- [ ] **Step 4: Close the drawer from pause/modal lifecycle state**

Update `setPauseReason(reason, preserveSecretBuffer)`:

```js
    function setPauseReason(reason, preserveSecretBuffer) {
      pauseReason = reason || null; paused = Boolean(pauseReason);
      if (pauseReason) setItemDrawerOpen(false);
      if (pauseReason !== 'manual' && !preserveSecretBuffer) clearSecretBuffer();
    }
```

This closes the drawer for manual pause, blur pause, rules, dialogue, game over, menu return, and new-mode setup without duplicating lifecycle calls.

- [ ] **Step 5: Close after successful item use**

In each successful item handler, call `setItemDrawerOpen(false)` after the item state changes and before `updateUI()`:

```js
      itemState = Modes.markItemUsed(itemState, 'clearance'); setItemDrawerOpen(false); playTone(392, 0.12);
```

```js
      itemState = Modes.startHourglass(itemState); setItemDrawerOpen(false); elapsedDrop = 0; playTone(293.66, 0.16);
```

```js
      itemState = Modes.markItemUsed(itemState, 'swap'); setItemDrawerOpen(false); elapsedDrop = 0; playTone(493.88, 0.14);
```

Do not close the drawer when clearance or swap fails; the player must be able to choose another item.

- [ ] **Step 6: Synchronize visibility and test state**

In `updateUI()`, after `itemPanel.hidden` is set, add:

```js
      if (ui.itemDrawerToggle) ui.itemDrawerToggle.hidden = !mode.story;
```

In the early menu branch of `updateUI()`, hide the trigger before returning:

```js
      if (!modeId) {
        if (ui.menu) ui.menu.hidden = false;
        if (ui.game) ui.game.hidden = true;
        if (ui.itemDrawerToggle) ui.itemDrawerToggle.hidden = true;
        return;
      }
```

Add to `getSnapshot()`:

```js
        itemDrawerOpen: itemDrawerOpen,
```

- [ ] **Step 7: Bind and clean up the trigger**

Add the direct listener beside the three item listeners:

```js
    listen(ui.itemDrawerToggle, 'click', toggleItemDrawer);
```

In `destroy()`, ensure state is cleared before returning to the menu:

```js
      destroyed = true; setItemDrawerOpen(false); cancelHardDropAnimation(); unbindControls(); unbindDirectListeners();
```

- [ ] **Step 8: Run the drawer test**

Open:

```text
http://127.0.0.1:8766/tests/regressions.html?group=drawer
```

Expected at this stage:

- The trigger-exists assertion passes.
- Lifecycle assertions may pass through controller state.
- Visibility and overlap assertions remain red until Task 3 CSS is added.

- [ ] **Step 9: Commit markup and state**

```bash
git add index.html src/game.js
git commit -m "feat: add short-screen item drawer state"
```

---

### Task 3: Style the Short-Screen Drawer

**Files:**
- Modify: `styles.css:1-141`
- Test: `tests/regressions.js`

**Interfaces:**
- Consumes: `body[data-mode="story"]`, `#item-panel.is-drawer-open`, `#item-drawer-toggle:not([hidden])`, fixed `.touch-controls`, and `env(safe-area-inset-bottom)`.
- Produces: a six-button story touch bar and a fixed, hidden-by-default item drawer above it only at portrait heights up to 620px.

- [ ] **Step 1: Hide the trigger by default**

Add near `.orientation-notice`:

```css
.item-drawer-toggle{display:none}
```

- [ ] **Step 2: Add the short-screen drawer media query**

Append after the existing `max-height:720px` portrait query:

```css
@media(max-width:820px) and (orientation:portrait) and (max-height:620px){
  body[data-mode="story"] .touch-controls{grid-template-columns:repeat(6,minmax(0,1fr))}
  body[data-mode="story"] .item-drawer-toggle:not([hidden]){display:grid;place-items:center;padding:0 3px;font-size:.66rem}
  body[data-mode="story"] .item-panel{
    position:fixed;z-index:14;left:6px;right:6px;bottom:calc(65px + env(safe-area-inset-bottom));
    width:auto;margin:0;padding:5px;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;
    border-color:var(--strong);background:rgba(3,7,22,.98);box-shadow:0 -12px 30px rgba(0,0,0,.48);
    visibility:hidden;opacity:0;transform:translateY(8px);pointer-events:none;
    transition:opacity .16s ease,transform .16s ease,visibility 0s linear .16s
  }
  body[data-mode="story"] .item-panel.is-drawer-open{
    visibility:visible;opacity:1;transform:none;pointer-events:auto;
    transition-delay:0s
  }
  body[data-mode="story"] .item-panel button{min-height:48px}
}
@media(max-width:820px) and (orientation:portrait) and (max-height:620px) and (prefers-reduced-motion:reduce){
  body[data-mode="story"] .item-panel{transition:none;transform:none}
}
```

The fixed item panel leaves normal flow, so `.side-actions` moves upward by the panel height and remains above the touch controls.

- [ ] **Step 3: Run drawer regression and verify GREEN**

Open:

```text
http://127.0.0.1:8766/tests/regressions.html?group=drawer
```

Expected: `PASS` for 375×500 closed layout, open drawer position, three visible items, item-use auto-close, pause auto-close, 375×667 inline behavior, and endless-mode five-key behavior.

- [ ] **Step 4: Run every regression**

Open:

```text
http://127.0.0.1:8766/tests/regressions.html
```

Expected: `PASS` with all existing hard-drop and layout checks plus the new drawer checks.

- [ ] **Step 5: Commit styles**

```bash
git add styles.css
git commit -m "fix: keep story items accessible on short screens"
```

---

### Task 4: Visual QA and Public Deployment

**Files:**
- Modify only if a scoped regression is found: `index.html`, `src/game.js`, `styles.css`, `tests/regressions.js`
- Verify: `.github/workflows/deploy-pages.yml`

**Interfaces:**
- Consumes: complete browser regression suite and existing GitHub Pages workflow.
- Produces: the fixed public game at `https://kuailedexiaopangzi-bit.github.io/kevin/`.

- [ ] **Step 1: Verify rendered behavior at three phone heights**

Use the Browser plugin at:

- 375×500: story mode uses the drawer; closed state exposes side actions; open state exposes all three items above the touch bar.
- 375×547: no overlap in closed or open state.
- 375×667: inline story items remain visible and no drawer trigger appears.

For each, confirm `documentElement.scrollHeight === innerHeight`.

- [ ] **Step 2: Exercise the item interaction**

At 375×500:

1. Start story mode.
2. Close rules and opening dialogue.
3. Open the item drawer.
4. Use the hourglass.
5. Confirm the hourglass becomes disabled, the drawer closes, and the touch controls remain usable.

Expected: no overlap, accidental gameplay action, duplicate item use, or runtime error.

- [ ] **Step 3: Check page identity, content, console, and screenshots**

Confirm:

- Page title is `双界方阵 · 俄罗斯方块`.
- DOM snapshot contains story objective, item drawer trigger, three item buttons, and five gameplay actions.
- No framework error overlay is present.
- No relevant game console warning or error is present.
- Screenshots show closed and open drawer states at 375×500 and inline state at 375×667.

- [ ] **Step 4: Run repository checks**

```bash
git diff --check
git status --short
```

Expected: no whitespace errors and no uncommitted implementation files.

- [ ] **Step 5: Publish the verified tree**

Attempt normal push first:

```bash
git push origin main
```

If direct Git transport is unavailable, use the already authorized GitHub Git Data API:

1. Create blobs for every changed file.
2. Create a tree using the current public tree as `base_tree`.
3. Create one commit whose parent is the current public `main`.
4. Fast-forward `refs/heads/main` to that commit.

Do not force-update the public branch.

- [ ] **Step 6: Verify GitHub Pages and public assets**

Confirm:

```bash
gh run list --repo kuailedexiaopangzi-bit/kevin --workflow "Deploy GitHub Pages" --limit 1
curl -fsSI https://kuailedexiaopangzi-bit.github.io/kevin/
curl -fsSL https://kuailedexiaopangzi-bit.github.io/kevin/src/game.js
curl -fsSL https://kuailedexiaopangzi-bit.github.io/kevin/styles.css
```

Expected:

- Latest Pages workflow conclusion is `success`.
- Public page returns HTTP 200.
- Public `game.js` contains `itemDrawerOpen`.
- Public `styles.css` contains `max-height:620px` and `.is-drawer-open`.
