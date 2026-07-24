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
