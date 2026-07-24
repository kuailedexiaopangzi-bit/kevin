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

  function verticalGap(upperElement, lowerElement) {
    if (!upperElement || !lowerElement) return -Infinity;
    return lowerElement.getBoundingClientRect().top - upperElement.getBoundingClientRect().bottom;
  }

  function allTargetsAtLeast(elements, minimum) {
    return Array.prototype.every.call(elements, function (element) {
      var rect = element.getBoundingClientRect();
      return rect.width >= minimum && rect.height >= minimum;
    });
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

  async function loadStoryScreen(width, height, safeAreaBottom) {
    var win = await loadGame(width, height);
    if (safeAreaBottom) {
      win.document.documentElement.style.setProperty('--safe-area-bottom', safeAreaBottom + 'px');
    }
    win.TetrisGame.instance.startMode('story', { showRules: false });
    win.document.getElementById('dialogue-confirm').click();
    await nextPaint(win);
    return win;
  }

  async function testShortScreenDrawer() {
    var drawerHeights = [480, 499, 500, 620, 621, 628];
    var win;
    for (var index = 0; index < drawerHeights.length; index += 1) {
      var height = drawerHeights[index];
      var label = '375×' + height;
      win = await loadStoryScreen(375, height);
      var boundaryDoc = win.document;
      var boundaryToggle = boundaryDoc.getElementById('item-drawer-toggle');
      var boundaryPanel = boundaryDoc.getElementById('item-panel');
      var boundaryActions = boundaryDoc.querySelector('.side-actions');
      var boundaryControls = boundaryDoc.querySelector('.touch-controls');
      assert(label + ' 剧情模式无页面滚动', noPageScroll(win), boundaryDoc.documentElement.scrollHeight + '/' + win.innerHeight);
      assert(label + ' 使用道具抽屉', isRendered(win, boundaryToggle) && !isRendered(win, boundaryPanel));
      assert(label + ' 功能按钮与触控栏保留间距', verticalGap(boundaryActions, boundaryControls) >= 4,
        verticalGap(boundaryActions, boundaryControls).toFixed(1) + 'px');
      boundaryToggle.click();
      await nextPaint(win);
      assert(label + ' 道具抽屉与触控栏保留间距', verticalGap(boundaryPanel, boundaryControls) >= 4,
        verticalGap(boundaryPanel, boundaryControls).toFixed(1) + 'px');
    }

    win = await loadStoryScreen(375, 500);
    var doc = win.document;

    var toggle = doc.getElementById('item-drawer-toggle');
    var panel = doc.getElementById('item-panel');
    var actions = doc.querySelector('.side-actions');
    var controls = doc.querySelector('.touch-controls');
    assert('375×500 道具抽屉按钮存在', Boolean(toggle));
    assert('375×500 功能按钮不被触控栏覆盖', isAbove(actions, controls));
    if (!toggle) return;

    assert('375×500 道具抽屉按钮可见', isRendered(win, toggle));
    assert('375×500 道具抽屉默认关闭且名称正确',
      toggle.getAttribute('aria-expanded') === 'false' &&
      toggle.getAttribute('aria-label') === '打开剧情道具' &&
      !panel.classList.contains('is-drawer-open'));
    toggle.click();
    await nextPaint(win);
    assert('375×500 道具抽屉打开且名称更新',
      toggle.getAttribute('aria-expanded') === 'true' &&
      toggle.getAttribute('aria-label') === '关闭剧情道具' &&
      panel.classList.contains('is-drawer-open'));
    assert('375×500 道具抽屉位于触控栏上方', isAbove(panel, controls));
    ['item-clearance', 'item-hourglass', 'item-swap'].forEach(function (id) {
      assert('375×500 ' + id + ' 可见', isRendered(win, doc.getElementById(id)));
    });

    toggle.click();
    await nextPaint(win);
    assert('再次点击触发按钮关闭抽屉',
      toggle.getAttribute('aria-expanded') === 'false' &&
      toggle.getAttribute('aria-label') === '打开剧情道具' &&
      !panel.classList.contains('is-drawer-open'));

    toggle.click();
    doc.getElementById('item-hourglass').focus();
    doc.getElementById('item-hourglass').click();
    await nextPaint(win);
    assert('使用道具后抽屉自动关闭', toggle.getAttribute('aria-expanded') === 'false' && !panel.classList.contains('is-drawer-open'));
    assert('使用后的道具保持禁用', doc.getElementById('item-hourglass').disabled === true);
    assert('键盘使用道具后焦点返回抽屉按钮', doc.activeElement === toggle);

    toggle.click();
    doc.getElementById('pause-btn').focus();
    doc.getElementById('pause-btn').click();
    await nextPaint(win);
    assert('暂停后抽屉自动关闭', toggle.getAttribute('aria-expanded') === 'false' && !panel.classList.contains('is-drawer-open'));
    assert('非道具关闭不会抢走焦点', doc.activeElement === doc.getElementById('pause-btn'));

    win = await loadStoryScreen(320, 500);
    doc = win.document;
    var narrowControls = doc.querySelectorAll('.touch-controls button:not([hidden])');
    assert('320×500 剧情模式显示六个触控目标', narrowControls.length === 6);
    assert('320×500 六个触控目标均至少 44px', allTargetsAtLeast(narrowControls, 44),
      Array.prototype.map.call(narrowControls, function (element) { return element.getBoundingClientRect().width.toFixed(1); }).join('/'));
    assert('320×500 功能按钮与触控栏不重叠',
      verticalGap(doc.querySelector('.side-actions'), doc.querySelector('.touch-controls')) >= 4);

    win = await loadStoryScreen(375, 500);
    var baselineControlsHeight = win.document.querySelector('.touch-controls').getBoundingClientRect().height;
    win = await loadStoryScreen(375, 500, 20);
    doc = win.document;
    toggle = doc.getElementById('item-drawer-toggle');
    panel = doc.getElementById('item-panel');
    actions = doc.querySelector('.side-actions');
    controls = doc.querySelector('.touch-controls');
    assert('20px 安全区增加触控栏底部空间',
      controls.getBoundingClientRect().height >= baselineControlsHeight + 18,
      baselineControlsHeight.toFixed(1) + '/' + controls.getBoundingClientRect().height.toFixed(1));
    assert('20px 安全区下功能按钮不与触控栏重叠', verticalGap(actions, controls) >= 4,
      verticalGap(actions, controls).toFixed(1) + 'px');
    toggle.click();
    await nextPaint(win);
    assert('20px 安全区下抽屉不与触控栏重叠', verticalGap(panel, controls) >= 4,
      verticalGap(panel, controls).toFixed(1) + 'px');

    win = await loadStoryScreen(375, 667);
    doc = win.document;
    assert('375×667 保留内联道具区', isRendered(win, doc.getElementById('item-panel')));
    assert('375×667 不显示抽屉按钮', !isRendered(win, doc.getElementById('item-drawer-toggle')));

    win = await loadGame(375, 500);
    doc = win.document;
    win.TetrisGame.instance.startMode('endless', { showRules: false });
    await nextPaint(win);
    assert('矮屏无尽模式不显示抽屉按钮', !isRendered(win, doc.getElementById('item-drawer-toggle')));
    assert('矮屏无尽模式保留五个操作键', doc.querySelectorAll('.touch-controls [data-action]').length === 5);
  }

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

  run().catch(function (error) {
    failures += 1;
    report('测试脚本异常', false, error && error.stack ? error.stack : String(error));
    summary.textContent = 'FAIL · ' + failures;
    summary.dataset.status = 'fail';
  });
}());
