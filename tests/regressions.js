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

  function wait(win, duration) {
    return new Promise(function (resolve) {
      win.setTimeout(resolve, duration);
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

  function noHorizontalScroll(win) {
    return win.document.documentElement.scrollWidth <= win.innerWidth &&
      win.document.body.scrollWidth <= win.innerWidth;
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

  function elementsOverlap(first, second) {
    if (!first || !second) return false;
    var firstRect = first.getBoundingClientRect();
    var secondRect = second.getBoundingClientRect();
    return firstRect.left < secondRect.right && firstRect.right > secondRect.left &&
      firstRect.top < secondRect.bottom && firstRect.bottom > secondRect.top;
  }

  function renderedButtons(win, selector) {
    return Array.prototype.filter.call(win.document.querySelectorAll(selector), function (button) {
      return isRendered(win, button);
    });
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

  async function testResponsiveMatrix() {
    var portraitSizes = [
      [320, 500],
      [375, 480],
      [375, 500],
      [375, 628],
      [375, 667],
      [390, 844]
    ];

    for (var index = 0; index < portraitSizes.length; index += 1) {
      var width = portraitSizes[index][0];
      var height = portraitSizes[index][1];
      var label = width + '×' + height;
      var win = await loadGame(width, height);
      var doc = win.document;
      var app = win.TetrisGame.instance;
      var daily = doc.getElementById('daily-order-card');
      var ledgerOpen = doc.getElementById('ledger-open');
      var primaryMenuActions = [
        doc.getElementById('endless-mode'),
        doc.getElementById('story-mode'),
        ledgerOpen
      ];

      assert(label + ' 菜单无横向滚动', noHorizontalScroll(win),
        doc.documentElement.scrollWidth + '/' + doc.body.scrollWidth + '/' + win.innerWidth);
      assert(label + ' 菜单文档无纵向滚动', noPageScroll(win),
        doc.documentElement.scrollHeight + '/' + doc.body.scrollHeight + '/' + win.innerHeight);
      assert(label + ' 今日密令与军功册入口可见',
        isRendered(win, daily) && isRendered(win, ledgerOpen));
      assert(label + ' 三个主菜单操作均至少 44×44px',
        allTargetsAtLeast(primaryMenuActions, 44),
        primaryMenuActions.map(function (element) {
          var rect = element.getBoundingClientRect();
          return rect.width.toFixed(1) + '×' + rect.height.toFixed(1);
        }).join('/'));

      ledgerOpen.click();
      await nextPaint(win);
      var ledger = doc.getElementById('ledger-screen');
      var ledgerShell = doc.querySelector('.ledger-shell');
      var tabIds = ['overview', 'medals', 'archive'];
      var tabs = tabIds.map(function (id) {
        return doc.getElementById('ledger-tab-' + id);
      });
      var panels = tabIds.map(function (id) {
        return doc.getElementById('ledger-panel-' + id);
      });
      for (var tabIndex = 0; tabIndex < tabs.length; tabIndex += 1) {
        tabs[tabIndex].click();
        await nextPaint(win);
        assert(label + ' ' + tabIds[tabIndex] + ' 页签同步语义选择与键盘顺序',
          tabs.every(function (tab, selectedIndex) {
            return selectedIndex === tabIndex
              ? tab.getAttribute('aria-selected') === 'true' && tab.getAttribute('tabindex') === '0'
              : tab.getAttribute('aria-selected') === 'false' && tab.getAttribute('tabindex') === '-1';
          }),
          tabs.map(function (tab) {
            return tab.getAttribute('aria-selected') + '/' + tab.getAttribute('tabindex');
          }).join(' · '));
        assert(label + ' ' + tabIds[tabIndex] + ' 页签仅对应面板活动且可内部滚动',
          noPageScroll(win) &&
          win.getComputedStyle(ledger).overflowY === 'hidden' &&
          win.getComputedStyle(ledgerShell).overflowY === 'hidden' &&
          panels.every(function (panel, panelIndex) {
            return panelIndex === tabIndex
              ? !panel.hidden && win.getComputedStyle(panel).overflowY === 'auto'
              : panel.hidden;
          }),
          doc.documentElement.scrollHeight + '/' + doc.body.scrollHeight + '/' + win.innerHeight);
      }
      var archive = doc.getElementById('ledger-panel-archive');
      var archiveGrid = doc.getElementById('ledger-archive-grid');
      assert(label + ' 军功册无横向滚动', noHorizontalScroll(win),
        doc.documentElement.scrollWidth + '/' + doc.body.scrollWidth + '/' + win.innerWidth);
      assert(label + ' 三个军功册页签均至少 44×44px', allTargetsAtLeast(tabs, 44),
        tabs.map(function (tab) {
          var rect = tab.getBoundingClientRect();
          return rect.width.toFixed(1) + '×' + rect.height.toFixed(1);
        }).join('/'));
      assert(label + ' 秘密档案以网格换行且无横向滚动',
        win.getComputedStyle(archiveGrid).display === 'grid' &&
        archiveGrid.scrollWidth <= archiveGrid.clientWidth + 1 &&
        archive.scrollWidth <= archive.clientWidth + 1,
        archiveGrid.scrollWidth + '/' + archiveGrid.clientWidth + ' · ' +
        archive.scrollWidth + '/' + archive.clientWidth);
      doc.getElementById('ledger-back').click();
      await nextPaint(win);

      app.startMode('endless', { showRules: false });
      await nextPaint(win);
      var endlessControls = renderedButtons(win, '.touch-controls button');
      var runCard = doc.getElementById('run-order-card');
      var board = doc.querySelector('.board-frame');
      var itemPanel = doc.getElementById('item-panel');
      var sideActions = doc.querySelector('.side-actions');
      var touchControls = doc.querySelector('.touch-controls');
      assert(label + ' 无尽模式恰有五个可见操作键', endlessControls.length === 5,
        String(endlessControls.length));
      assert(label + ' 纯净无尽不显示临场军令', !isRendered(win, runCard));

      app.startMode('story', { showRules: false });
      doc.getElementById('dialogue-confirm').click();
      await nextPaint(win);
      var storyControls = renderedButtons(win, '.touch-controls button');
      var shortScreen = height <= 628;
      assert(label + (shortScreen ? ' 矮屏剧情恰有六个可见操作键' : ' 剧情保留五个可见操作键与内联道具区'),
        shortScreen
          ? storyControls.length === 6 && isRendered(win, doc.getElementById('item-drawer-toggle'))
          : storyControls.length === 5 && isRendered(win, itemPanel),
        String(storyControls.length));
      assert(label + ' 剧情临场军令不重叠棋盘、道具区、功能区或触控栏',
        isRendered(win, runCard) &&
        !elementsOverlap(runCard, board) &&
        !elementsOverlap(runCard, itemPanel) &&
        !elementsOverlap(runCard, sideActions) &&
        !elementsOverlap(runCard, touchControls));
      if (shortScreen) {
        doc.getElementById('item-drawer-toggle').click();
        await nextPaint(win);
        assert(label + ' 打开道具抽屉至少高于固定触控栏 4px',
          verticalGap(itemPanel, touchControls) >= 4,
          verticalGap(itemPanel, touchControls).toFixed(1) + 'px');
        assert(label + ' 打开道具抽屉不与临场军令重叠',
          !elementsOverlap(runCard, itemPanel));
        doc.documentElement.style.setProperty('--safe-area-bottom', '20px');
        await nextPaint(win);
        assert(label + ' 20px 安全区仍保留抽屉与触控栏间距',
          verticalGap(itemPanel, touchControls) >= 4,
          verticalGap(itemPanel, touchControls).toFixed(1) + 'px');
      }
    }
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

  function dispatchKey(win, target, key) {
    target.dispatchEvent(new win.KeyboardEvent('keydown', {
      key: key,
      bubbles: true,
      cancelable: true
    }));
  }

  async function testLedgerUI() {
    var win = await loadGame(390, 844);
    replaceApp(win, { autoLoop: false, bindLedgerNavigation: false });
    var doc = win.document;
    var requiredIds = [
      'daily-order-card', 'daily-order-title', 'daily-order-description', 'daily-order-progress', 'daily-order-bar',
      'ledger-open', 'ledger-screen', 'ledger-back',
      'ledger-tab-overview', 'ledger-tab-medals', 'ledger-tab-archive',
      'ledger-panel-overview', 'ledger-panel-medals', 'ledger-panel-archive',
      'run-order-card', 'run-order-title', 'run-order-description', 'run-order-progress',
      'military-feedback', 'military-feedback-title', 'military-feedback-detail'
    ];
    requiredIds.forEach(function (id) {
      assert('军功册界面提供 #' + id, Boolean(doc.getElementById(id)));
    });

    var UI = win.TetrisMilitaryLedgerUI;
    assert('军功册展示器已载入', Boolean(UI && UI.createPresenter));
    if (!UI || !UI.createPresenter) return;

    var presenter = UI.createPresenter(doc);
    var opens = 0;
    var closes = 0;
    var effects = 0;
    var unbind = presenter.bindNavigation({
      onOpen: function () { opens += 1; },
      onClose: function () { closes += 1; },
      onEffectToggle: function () { effects += 1; }
    });
    presenter.renderMenu({
      title: '整顿方阵',
      description: '任意模式累计消除 20 行',
      progress: 4,
      target: 20,
      completed: false,
      seals: 2
    });
    presenter.renderRun({
      title: '稳住阵线',
      description: '本局消除 5 行',
      progress: 1,
      target: 5,
      completed: false,
      mode: 'endless'
    });
    presenter.renderLedger({
      dateKey: '2026-07-27',
      daily: {
        title: '整顿方阵',
        description: '任意模式累计消除 20 行',
        progress: 4,
        target: 20,
        completed: false
      },
      seals: { total: 7, dates: ['2026-07-21', '2026-07-27'] },
      medals: {
        formation: { count: 16, tier: 'silver' },
        survivor: { count: 6, tier: 'bronze' },
        strategist: { count: 2, tier: 'none' },
        guardian: { count: 40, tier: 'gold' }
      },
      unlocks: {
        collections: ['collection-aurora-tower'],
        titles: ['title-white-night-watch'],
        badges: [],
        effects: ['effect-imperial-glow'],
        activeEffect: 'effect-imperial-glow'
      },
      chapters: [
        { id: 'chapter-1', title: '琥珀齿轮', description: '序章奖励', unlocked: true },
        { id: 'chapter-2', title: '冬宫密钥', description: '第二章奖励', unlocked: false }
      ],
      recentReward: '银阶方阵大师',
      selectedTab: 'overview'
    });

    var daily = doc.getElementById('daily-order-card');
    var records = doc.querySelector('.menu-records');
    var worlds = doc.querySelector('.world-grid');
    assert('今日密令横幅位于纪录与模式入口之间',
      Boolean(records.compareDocumentPosition(daily) & win.Node.DOCUMENT_POSITION_FOLLOWING) &&
      Boolean(daily.compareDocumentPosition(worlds) & win.Node.DOCUMENT_POSITION_FOLLOWING));
    assert('今日密令展示独立数值进度与比例',
      doc.getElementById('daily-order-progress').textContent === '4 / 20' &&
      doc.getElementById('daily-order-bar').style.getPropertyValue('--progress') === '0.2');

    var ledgerOpen = doc.getElementById('ledger-open');
    var ledger = doc.getElementById('ledger-screen');
    var menu = doc.getElementById('menu-screen');
    var game = doc.getElementById('game-screen');
    assert('军功册入口是键盘可达的原生按钮',
      ledgerOpen.tagName === 'BUTTON' && ledgerOpen.tabIndex >= 0);
    ledgerOpen.focus();
    ledgerOpen.click();
    await nextPaint(win);
    assert('打开军功册隐藏菜单且不启动游戏',
      !isRendered(win, menu) && isRendered(win, ledger) && !isRendered(win, game) && opens === 1,
      [isRendered(win, menu), isRendered(win, ledger), isRendered(win, game), opens].join('/'));
    assert('打开军功册后焦点进入返回按钮', doc.activeElement === doc.getElementById('ledger-back'));

    var tabIds = ['overview', 'medals', 'archive'];
    var tabs = tabIds.map(function (id) { return doc.getElementById('ledger-tab-' + id); });
    assert('军功册提供三个完整语义页签',
      tabs.every(function (tab) {
        return tab.tagName === 'BUTTON' && tab.getAttribute('role') === 'tab' &&
          tab.hasAttribute('aria-selected') && tab.hasAttribute('aria-controls');
      }));
    assert('初始页签被选中且仅对应面板可见',
      tabs[0].getAttribute('aria-selected') === 'true' &&
      !doc.getElementById('ledger-panel-overview').hidden &&
      doc.getElementById('ledger-panel-medals').hidden &&
      doc.getElementById('ledger-panel-archive').hidden);

    tabs[0].focus();
    dispatchKey(win, tabs[0], 'ArrowRight');
    assert('ArrowRight 移动页签选择和焦点',
      presenter.getActiveTab() === 'medals' && doc.activeElement === tabs[1] && !ledger.hidden);
    dispatchKey(win, tabs[1], 'ArrowLeft');
    assert('ArrowLeft 移动页签选择和焦点',
      presenter.getActiveTab() === 'overview' && doc.activeElement === tabs[0] && !ledger.hidden);
    dispatchKey(win, tabs[0], 'End');
    assert('End 移动到最后页签',
      presenter.getActiveTab() === 'archive' && doc.activeElement === tabs[2] && !ledger.hidden);
    dispatchKey(win, tabs[2], 'Home');
    assert('Home 移动到首个页签',
      presenter.getActiveTab() === 'overview' && doc.activeElement === tabs[0] && !ledger.hidden);
    tabs[2].click();
    assert('点击页签切换对应面板',
      presenter.getActiveTab() === 'archive' &&
      !doc.getElementById('ledger-panel-archive').hidden &&
      doc.getElementById('ledger-panel-overview').hidden);

    dispatchKey(win, tabs[2], 'Escape');
    await nextPaint(win);
    assert('Escape 返回菜单并恢复入口焦点',
      ledger.hidden && !menu.hidden && doc.activeElement === ledgerOpen && closes === 1);
    ledgerOpen.click();
    doc.getElementById('ledger-back').click();
    await nextPaint(win);
    assert('返回按钮关闭军功册并恢复入口焦点',
      ledger.hidden && !menu.hidden && doc.activeElement === ledgerOpen && closes === 2);

    frame.style.width = '320px';
    frame.style.height = '500px';
    await nextPaint(win);
    ledgerOpen.click();
    presenter.setActiveTab('archive');
    await nextPaint(win);
    var archive = doc.getElementById('ledger-panel-archive');
    var archiveGrid = archive.querySelector('.ledger-archive-grid');
    assert('320px 秘密档案使用网格而非横向滚动',
      archiveGrid && win.getComputedStyle(archiveGrid).display === 'grid' &&
      doc.documentElement.scrollWidth <= win.innerWidth &&
      doc.body.scrollWidth <= win.innerWidth,
      (archiveGrid ? win.getComputedStyle(archiveGrid).display : 'missing') + ' · ' +
      doc.documentElement.scrollWidth + '/' + doc.body.scrollWidth + '/' + win.innerWidth);
    assert('移动页签触控目标至少 44px', allTargetsAtLeast(tabs, 44),
      tabs.map(function (tab) {
        var rect = tab.getBoundingClientRect();
        return rect.width.toFixed(1) + '×' + rect.height.toFixed(1);
      }).join('/'));
    assert('矮屏军功册仅活动面板可纵向滚动',
      win.getComputedStyle(ledger).overflowY === 'hidden' &&
      win.getComputedStyle(archive).overflowY === 'auto' &&
      noPageScroll(win),
      win.getComputedStyle(ledger).overflowY + '/' + win.getComputedStyle(archive).overflowY + ' · ' +
      doc.documentElement.scrollHeight + '/' + doc.body.scrollHeight + '/' + win.innerHeight);
    doc.getElementById('ledger-back').click();

    var runCard = doc.getElementById('run-order-card');
    var stats = doc.querySelector('.stats-grid');
    assert('临场军令紧随统计区且不嵌入棋盘道具或触控区',
      stats.nextElementSibling === runCard &&
      !doc.querySelector('.board-frame').contains(runCard) &&
      !doc.getElementById('item-panel').contains(runCard) &&
      !doc.querySelector('.touch-controls').contains(runCard));

    win.TetrisGame.instance.startMode('endless', { showRules: false });
    await nextPaint(win);
    assert('开始纯净无尽隐藏临场军令', !isRendered(win, runCard));
    win.TetrisGame.instance.returnToMenu();
    win.TetrisGame.instance.startMode('story', { showRules: false });
    win.document.getElementById('dialogue-confirm').click();
    await nextPaint(win);
    assert('开始剧情模式显示临场军令', isRendered(win, runCard));
    assert('矮屏临场军令保持单行且位于触控栏上方',
      runCard.getBoundingClientRect().height <= 44 &&
      isAbove(runCard, doc.querySelector('.touch-controls')),
      runCard.getBoundingClientRect().height.toFixed(1) + 'px · ' +
      runCard.getBoundingClientRect().bottom.toFixed(1) + '/' +
      doc.querySelector('.touch-controls').getBoundingClientRect().top.toFixed(1));
    var drawerToggle = doc.getElementById('item-drawer-toggle');
    drawerToggle.click();
    await nextPaint(win);
    assert('临场军令不使剧情道具抽屉触碰触控栏',
      verticalGap(doc.getElementById('item-panel'), doc.querySelector('.touch-controls')) >= 4);
    assert('矮屏剧情仍为五个操作键加一个抽屉键',
      doc.querySelectorAll('.touch-controls [data-action]').length === 5 &&
      doc.querySelectorAll('.touch-controls button:not([hidden])').length === 6);

    win.TetrisGame.instance.returnToMenu();
    presenter.setActiveTab('overview');
    ledgerOpen.click();
    await nextPaint(win);
    var callbacksBeforeDestroy = [opens, closes, effects].join('/');
    presenter.destroy();
    unbind();
    presenter.destroy();
    await nextPaint(win);
    assert('销毁展示器会恢复菜单并清除军功册导航状态',
      isRendered(win, menu) && !isRendered(win, ledger) && !doc.body.hasAttribute('data-surface'),
      [isRendered(win, menu), isRendered(win, ledger), doc.body.getAttribute('data-surface')].join('/'));

    ledgerOpen.click();
    doc.getElementById('ledger-back').click();
    tabs[1].click();
    doc.getElementById('ledger-effect-toggle').click();
    dispatchKey(win, doc, 'Escape');
    await nextPaint(win);
    assert('销毁后入口返回页签和装饰控件均不再响应',
      isRendered(win, menu) && !isRendered(win, ledger) &&
      presenter.getActiveTab() === 'overview' &&
      [opens, closes, effects].join('/') === callbacksBeforeDestroy &&
      !doc.body.hasAttribute('data-surface'),
      [presenter.getActiveTab(), opens, closes, effects, doc.body.getAttribute('data-surface')].join('/'));
  }

  function canvasAtGhost(win, app) {
    var canvas = win.document.getElementById('game-canvas');
    var context = canvas.getContext('2d');
    var piece = app.engine.current;
    var distance = win.TetrisEngine.hardDropDistance(app.engine.board, piece);
    var size = canvas.width / win.TetrisEngine.BOARD_WIDTH;
    var pixel = null;
    piece.matrix.some(function (row, rowIndex) {
      return row.some(function (filled, columnIndex) {
        var boardY = piece.y + rowIndex + distance;
        if (!filled || boardY < 0) return false;
        pixel = context.getImageData(
          Math.floor((piece.x + columnIndex + 0.5) * size),
          Math.floor((boardY + 0.5) * size),
          1,
          1
        ).data;
        return true;
      });
    });
    return pixel;
  }

  function primeWhiteNightTetris(win, app) {
    app.engine.board = win.TetrisEngine.createEmptyBoard();
    app.engine.board[0][0] = { type: 'T' };
    for (var row = 16; row < 20; row += 1) {
      app.engine.board[row] = app.engine.board[row].map(function (_, column) {
        return column === 4 ? null : { type: 'J' };
      });
    }
    app.engine.current = win.TetrisEngine.createPiece('I');
    app.engine.current.matrix = win.TetrisEngine.rotateMatrix(app.engine.current.matrix);
    app.engine.current.x = 4;
    app.engine.current.y = 0;
  }

  async function testWhiteNightModeBoundary() {
    var win = await loadGame(390, 844);
    var doc = win.document;
    var app = replaceApp(win, {
      autoLoop: false,
      random: function () { return 0; },
      reducedMotion: true
    });
    app.startMode('story', { showRules: false });
    doc.getElementById('dialogue-confirm').click();
    app.setAchievementClearEnabled(false);
    primeWhiteNightTetris(win, app);
    app.processAction('hardDrop');
    await nextPaint(win);
    var storySnapshot = app.getSnapshot();
    var banner = doc.getElementById('easter-egg-banner');
    assert('剧情合格四行消除通过真实锁定路径触发白夜',
      storySnapshot.whiteNightUsed === true &&
      storySnapshot.score >= 5800 &&
      lockedCellCount(app) === 0);
    assert('剧情白夜记录可见横幅与奖励',
      isRendered(win, banner) &&
      banner.classList.contains('is-white-night') &&
      doc.getElementById('easter-egg-detail').textContent === '+5000');

    app.destroy();
    app = replaceApp(win, {
      autoLoop: false,
      random: function () { return 0; },
      reducedMotion: true
    });
    app.startMode('endless', { showRules: false });
    app.setAchievementClearEnabled(false);
    primeWhiteNightTetris(win, app);
    app.processAction('hardDrop');
    await nextPaint(win);
    var endlessSnapshot = app.getSnapshot();
    assert('无尽合格四行消除不记录白夜或奖励',
      endlessSnapshot.whiteNightUsed === false &&
      endlessSnapshot.score < 5800 &&
      !banner.classList.contains('is-white-night') &&
      !isRendered(win, banner));
  }

  async function testLegacyFeatureSmoke() {
    var win = await loadGame(390, 844);
    var doc = win.document;
    var Modes = win.TetrisModeCore;
    var Story = win.TetrisStory;
    var Records = win.TetrisScoreRecords;
    var endlessMode = Modes.getMode('endless');
    var storyMode = Modes.getMode('story');

    assert('无尽模式仍不提供剧情、道具、成就和彩蛋',
      endlessMode.story === false && endlessMode.items === false &&
      endlessMode.achievements === false && endlessMode.easterEggs === false);
    assert('剧情模式仍独占剧情、道具、成就、1762 与白夜状态',
      storyMode.story === true && storyMode.items === true &&
      storyMode.achievements === true && storyMode.easterEggs === true);
    assert('剧情仍从第 0 章开始且保留六章',
      Story.createCampaignState().chapter === 0 && Story.CAMPAIGN.chapters.length === 6);
    assert('剧情仍提供三个未使用道具',
      JSON.stringify(Modes.createItemState()) === JSON.stringify({
        clearanceUsed: false,
        hourglassUsed: false,
        hourglassRemaining: 0,
        swapUsed: false
      }));
    assert('章节奖励图仍保留五个既有 ID',
      JSON.stringify(Story.CAMPAIGN.chapters.map(function (chapter) {
        return chapter.reward && chapter.reward.artId;
      }).filter(Boolean)) === JSON.stringify([
        'normal-amber-gear',
        'normal-corridor-key',
        'normal-tower-order',
        'normal-crown-shards',
        'normal-dawn'
      ]));

    var scoreStorage = createMemoryStorage({
      'dual-mode-best-score:endless': '1234',
      'dual-mode-best-score:story': '5678',
      'dual-mode-records:migrated-v1': '1'
    });
    var scoreRecords = Records.createModeScoreRecords(scoreStorage);
    assert('本地模式最高分与全局最高分仍独立汇总',
      scoreRecords.getModeBest('endless') === 1234 &&
      scoreRecords.getModeBest('story') === 5678 &&
      scoreRecords.getGlobalBest() === 5678);
    assert('吉尼斯挑战目标仍为 8,952,432',
      Records.GUINNESS.target === 8952432 &&
      Records.formatScore(Records.GUINNESS.target) === '8,952,432');

    var app = replaceApp(win, {
      autoLoop: false,
      random: function () { return 0; },
      reducedMotion: false,
      hardDropDuration: 120
    });
    doc.getElementById('endless-mode').click();
    doc.getElementById('rules-confirm').click();
    await nextPaint(win);
    var endlessSnapshot = app.getSnapshot();
    assert('无尽游戏界面隐藏剧情、道具和成就控件',
      endlessSnapshot.storyActive === false &&
      !isRendered(win, doc.getElementById('story-panel')) &&
      !isRendered(win, doc.getElementById('item-panel')) &&
      !isRendered(win, doc.getElementById('achievement-reset-btn')));
    doc.getElementById('pause-btn').click();
    ['1', '7', '6', '2'].forEach(function (key) { dispatchKey(win, doc, key); });
    assert('无尽模式不接收 1762 密令',
      app.getSnapshot().secretUsed === false && app.getSnapshot().secretBuffer === '');

    app.returnToMenu();
    doc.getElementById('story-mode').click();
    assert('新选择剧情模式时成就清盘默认开启',
      app.getSnapshot().achievementClearEnabled === true &&
      doc.getElementById('rules-clear-toggle').getAttribute('aria-pressed') === 'true');
    doc.getElementById('rules-clear-toggle').click();
    assert('成就清盘仍可选关闭', app.getSnapshot().achievementClearEnabled === false);
    app.returnToMenu();
    doc.getElementById('story-mode').click();
    assert('重新选择剧情模式会恢复成就清盘默认开启',
      app.getSnapshot().achievementClearEnabled === true);
    doc.getElementById('rules-confirm').click();
    doc.getElementById('dialogue-confirm').click();
    await nextPaint(win);
    assert('剧情开局仍显示三个可用道具',
      ['item-clearance', 'item-hourglass', 'item-swap'].every(function (id) {
        var item = doc.getElementById(id);
        return isRendered(win, item) && !item.disabled;
      }));

    var ghostPixel = canvasAtGhost(win, app);
    assert('幽灵方块仍绘制在落点',
      ghostPixel && !(ghostPixel[0] === 5 && ghostPixel[1] === 10 && ghostPixel[2] === 27),
      ghostPixel ? [ghostPixel[0], ghostPixel[1], ghostPixel[2]].join('/') : 'missing');
    var canvas = doc.getElementById('game-canvas');
    var beforeAnimation = canvas.toDataURL();
    app.processAction('hardDrop');
    app.advanceFrame(60);
    assert('硬降中间帧仍实际重绘',
      app.getSnapshot().hardDropAnimating === true &&
      app.getSnapshot().hardDropProgress > 0 &&
      app.getSnapshot().hardDropProgress < 1 &&
      canvas.toDataURL() !== beforeAnimation);

    app.advanceFrame(60);
    doc.getElementById('pause-btn').click();
    app.engine.board[19][0] = { type: 'T' };
    ['1', '7', '6', '2'].forEach(function (key) { dispatchKey(win, doc, key); });
    assert('1762 密令在剧情手动暂停时仍可触发',
      app.getSnapshot().secretUsed === true && app.getSnapshot().score >= 1762);

    app.destroy();
    app = replaceApp(win, {
      autoLoop: false,
      random: function () { return 0; },
      reducedMotion: true,
      hardDropDuration: 120
    });
    app.startMode('endless', { showRules: false });
    app.processAction('hardDrop');
    assert('减少动态效果时硬降仍立即完成',
      app.getSnapshot().hardDropAnimating === false && lockedCellCount(app) === 4);
  }

  function militaryLedgerSeed(fields) {
    var Ledger = window.TetrisMilitaryLedgerStore;
    var state = Ledger.createInitialLedger();
    var values = fields || {};
    state.daily = values.daily || state.daily;
    state.seals = values.seals || state.seals;
    state.medals = values.medals || state.medals;
    state.unlocks = values.unlocks || state.unlocks;
    state.stats = Object.assign(state.stats, values.stats || {});
    state.completedKeys = values.completedKeys || state.completedKeys;
    return createMemoryStorage((function () {
      var stored = {};
      stored[Ledger.STORAGE_KEY] = JSON.stringify(state);
      return stored;
    }()));
  }

  function boardSignature(app) {
    return app.engine.board.map(function (row) {
      return row.map(function (cell) { return cell ? cell.type : ''; });
    });
  }

  function gameplaySignature(win, app) {
    var snapshot = app.getSnapshot();
    return {
      score: app.engine.score,
      board: boardSignature(app),
      lines: app.engine.lines,
      level: app.engine.level,
      current: JSON.parse(JSON.stringify(app.engine.current)),
      nextType: app.engine.nextType,
      dropInterval: win.TetrisEngine.dropInterval(app.engine.level),
      dropElapsed: snapshot.dropElapsed
    };
  }

  function sealDates(count) {
    return Array.from({ length: count }, function (_, index) {
      return '2026-06-' + String(index + 1).padStart(2, '0');
    });
  }

  function inspectImage(win, source) {
    return new Promise(function (resolve) {
      var image = new win.Image();
      image.onload = function () {
        resolve({ loaded: true, width: image.naturalWidth, height: image.naturalHeight });
      };
      image.onerror = function () {
        resolve({ loaded: false, width: 0, height: 0 });
      };
      image.src = source + '?asset-check=' + Date.now();
    });
  }

  function createRewardBoundaryStorage() {
    return militaryLedgerSeed({
      daily: { dateKey: '2026-07-27', challengeId: 'daily-lines-20', progress: 15, completed: false },
      seals: { dates: ['2026-07-25', '2026-07-26'], total: 2 },
      medals: {
        formation: { count: 4, tier: 'none' },
        survivor: { count: 0, tier: 'none' },
        strategist: { count: 0, tier: 'none' },
        guardian: { count: 0, tier: 'none' }
      }
    });
  }

  function installFakeAudioContext(win, behavior) {
    var settings = behavior || {};
    var originalDescriptor = Object.getOwnPropertyDescriptor(win, 'AudioContext');
    var records = {
      frequencies: [],
      startTimes: [],
      baseTime: 20
    };

    function FakeAudioContext() {
      if (settings.constructorThrows) throw new Error('fake audio constructor failure');
      this.state = settings.suspended ? 'suspended' : 'running';
      this.currentTime = records.baseTime;
      this.destination = {};
    }

    FakeAudioContext.prototype.resume = function () {
      if (settings.resumeRejects) return win.Promise.reject(new Error('fake audio resume failure'));
      this.state = 'running';
      return win.Promise.resolve();
    };
    FakeAudioContext.prototype.createOscillator = function () {
      if (settings.oscillatorFailure === 'create') throw new Error('fake oscillator create failure');
      var oscillator = {
        frequency: { value: 0 },
        type: '',
        connect: function () {},
        disconnect: function () {},
        start: function (time) {
          if (settings.oscillatorFailure === 'start') throw new Error('fake oscillator start failure');
          records.frequencies.push(this.frequency.value);
          records.startTimes.push(time);
        },
        stop: function () {}
      };
      return oscillator;
    };
    FakeAudioContext.prototype.createGain = function () {
      return {
        gain: {
          setValueAtTime: function () {},
          exponentialRampToValueAtTime: function () {}
        },
        connect: function () {},
        disconnect: function () {}
      };
    };

    Object.defineProperty(win, 'AudioContext', {
      configurable: true,
      writable: true,
      value: FakeAudioContext
    });

    return {
      records: records,
      restore: function () {
        if (originalDescriptor) Object.defineProperty(win, 'AudioContext', originalDescriptor);
        else delete win.AudioContext;
      }
    };
  }

  function militarySnapshot(app) {
    var military = app.getSnapshot().military || {};
    if (!military.stats) military.stats = {};
    return military;
  }

  function completeFiveLineOrder(win, app) {
    for (var lockIndex = 0; lockIndex < 5; lockIndex += 1) {
      app.engine.current = win.TetrisEngine.createPiece('I');
      app.engine.board[19] = app.engine.board[19].map(function (_, column) {
        return column >= 3 && column <= 6 ? null : { type: 'T' };
      });
      app.processAction('hardDrop');
    }
  }

  async function testMilitaryIntegration() {
    var fixedDate = new Date(2026, 6, 27, 12, 0, 0);
    var win = await loadGame(390, 844);
    var militaryEndlessPreferenceStorage = createMemoryStorage({
      'dual-mode-endless-military-enabled:v1': 'true'
    });
    function replaceApp(targetWindow, options) {
      if (targetWindow.TetrisGame.instance) targetWindow.TetrisGame.instance.destroy();
      targetWindow.TetrisGame.instance = targetWindow.TetrisGame.createApp(targetWindow.document, targetWindow,
        Object.assign({}, options, { endlessPreferenceStorage: militaryEndlessPreferenceStorage }));
      return targetWindow.TetrisGame.instance;
    }
    var savedStorage = militaryLedgerSeed({
      daily: { dateKey: '2026-07-27', challengeId: 'daily-hard-drop-100', progress: 40, completed: false },
      seals: { dates: ['2026-07-20'], total: 1 },
      stats: { highestLevel: 1 }
    });
    var app = replaceApp(win, {
      autoLoop: false,
      random: function () { return 0; },
      reducedMotion: true,
      dateProvider: function () { return fixedDate; },
      challengeRandom: function () { return 0; },
      ledgerStorage: savedStorage
    });
    var menuMilitary = militarySnapshot(app);
    assert('菜单恢复当天密令与已保存进度',
      menuMilitary.dateKey === '2026-07-27' &&
      menuMilitary.dailyTaskId === 'daily-hard-drop-100' &&
      menuMilitary.dailyProgress === 40 &&
      win.document.getElementById('daily-order-progress').textContent.indexOf('40 / 100') !== -1);

    function storedLedgerValue(fields) {
      var seeded = militaryLedgerSeed(fields);
      return seeded.dump()[win.TetrisMilitaryLedgerStore.STORAGE_KEY];
    }
    function replaceWithLedgerAdapter(adapter) {
      app.destroy();
      app = replaceApp(win, {
        autoLoop: false, random: function () { return 0; }, reducedMotion: true,
        dateProvider: function () { return fixedDate; }, challengeRandom: function () { return 0; },
        ledgerStorage: adapter
      });
      return win.document.getElementById('storage-warning');
    }
    var readWarning = replaceWithLedgerAdapter({
      getItem: function () { throw new Error('read blocked'); },
      setItem: function () {}
    });
    assert('军功存档读取失败会显示存档警告且应用保持可用',
      !readWarning.hidden && militarySnapshot(app).dailyTaskId);
    var parseWarning = replaceWithLedgerAdapter({
      getItem: function () { return '{bad json'; },
      setItem: function () {}
    });
    assert('军功存档解析失败会显示存档警告且回退安全状态',
      !parseWarning.hidden && militarySnapshot(app).seals === 0);
    var initialSaveWarning = replaceWithLedgerAdapter({
      getItem: function () { return null; },
      setItem: function () { throw new Error('write blocked'); }
    });
    assert('初始化今日密令写入失败后同步显示存档警告',
      !initialSaveWarning.hidden && militarySnapshot(app).dailyProgress === 0);
    var commitRaw = storedLedgerValue({
      daily: { dateKey: '2026-07-27', challengeId: 'daily-lines-20', progress: 15, completed: false }
    });
    var commitWarning = replaceWithLedgerAdapter({
      getItem: function () { return commitRaw; },
      setItem: function () {
        var quota = new Error('quota exceeded');
        quota.name = 'QuotaExceededError';
        throw quota;
      }
    });
    assert('持久军功存档开始时不误报', commitWarning.hidden);
    app.startMode('endless', { showRules: false });
    completeFiveLineOrder(win, app);
    var quotaSnapshot = militarySnapshot(app);
    assert('军功提交配额失败后显示警告且奖励队列继续安全运行',
      !commitWarning.hidden &&
      quotaSnapshot.runCompleted === true &&
      quotaSnapshot.rewardQueue.presentedTypes[0] === 'run');
    var effectRaw = storedLedgerValue({
      daily: { dateKey: '2026-07-27', challengeId: 'daily-lines-20', progress: 0, completed: false },
      seals: { dates: sealDates(30), total: 30 },
      unlocks: {
        collections: ['collection-aurora-tower'],
        titles: ['title-white-night-watch'],
        badges: ['menu-palace-seal'],
        effects: ['effect-imperial-glow'],
        activeEffect: ''
      }
    });
    var effectWriteWarning = replaceWithLedgerAdapter({
      getItem: function () { return effectRaw; },
      setItem: function () { throw new Error('effect write blocked'); }
    });
    win.document.getElementById('ledger-open').click();
    win.document.getElementById('ledger-tab-archive').click();
    win.document.getElementById('ledger-effect-toggle').click();
    assert('军功效果写入降级后显示警告并保留会话内效果',
      !effectWriteWarning.hidden &&
      militarySnapshot(app).unlocks.activeEffect === 'effect-imperial-glow');

    function inspectMilestonePresentation(storage) {
      app.destroy();
      app = replaceApp(win, {
        autoLoop: false, random: function () { return 0; }, reducedMotion: true,
        dateProvider: function () { return fixedDate; }, challengeRandom: function () { return 0; },
        ledgerStorage: storage
      });
      var badge = win.document.getElementById('menu-palace-badge');
      var openButton = win.document.getElementById('ledger-open');
      var menuState = {
        badgeVisible: Boolean(badge && !badge.hidden),
        badgeText: badge && badge.textContent,
        decorated: openButton.classList.contains('has-palace-badge')
      };
      openButton.click();
      return {
        menu: menuState,
        title: win.document.getElementById('ledger-active-title'),
        next: win.document.getElementById('ledger-next-seal-target'),
        effect: win.document.getElementById('ledger-effect-toggle')
      };
    }
    var lockedMilestones = inspectMilestonePresentation(militaryLedgerSeed());
    assert('未解锁状态显示未授称号、下一枚三印门槛且无菜单徽记',
      lockedMilestones.title &&
      lockedMilestones.title.textContent === '尚未授予' &&
      lockedMilestones.next &&
      lockedMilestones.next.textContent.indexOf('3 枚') !== -1 &&
      !lockedMilestones.menu.badgeVisible &&
      !lockedMilestones.menu.decorated);
    var sevenMilestones = inspectMilestonePresentation(militaryLedgerSeed({
      seals: { dates: sealDates(7), total: 7 },
      unlocks: {
        collections: ['collection-aurora-tower'],
        titles: ['title-white-night-watch'],
        badges: [], effects: [], activeEffect: ''
      }
    }));
    assert('七枚印章显示白夜守望者称号与下一枚十四印门槛',
      sevenMilestones.title &&
      sevenMilestones.title.textContent === '白夜守望者' &&
      sevenMilestones.next &&
      sevenMilestones.next.textContent.indexOf('14 枚') !== -1 &&
      !sevenMilestones.menu.badgeVisible);
    var fourteenMilestones = inspectMilestonePresentation(militaryLedgerSeed({
      seals: { dates: sealDates(14), total: 14 },
      unlocks: {
        collections: ['collection-aurora-tower'],
        titles: ['title-white-night-watch'],
        badges: ['menu-palace-seal'], effects: [], activeEffect: ''
      }
    }));
    assert('十四枚印章在主菜单显示琥珀军功印装饰与下一枚三十印门槛',
      fourteenMilestones.menu.badgeVisible &&
      fourteenMilestones.menu.decorated &&
      fourteenMilestones.menu.badgeText.indexOf('琥珀军功印') !== -1 &&
      fourteenMilestones.next &&
      fourteenMilestones.next.textContent.indexOf('30 枚') !== -1);
    var thirtyStorage = militaryLedgerSeed({
      seals: { dates: sealDates(30), total: 30 },
      unlocks: {
        collections: ['collection-aurora-tower'],
        titles: ['title-white-night-watch'],
        badges: ['menu-palace-seal'],
        effects: ['effect-imperial-glow'],
        activeEffect: 'effect-imperial-glow'
      }
    });
    var thirtyMilestones = inspectMilestonePresentation(thirtyStorage);
    assert('三十枚印章显示全部解锁且恢复帝国晨辉状态',
      thirtyMilestones.menu.badgeVisible &&
      thirtyMilestones.title.textContent === '白夜守望者' &&
      thirtyMilestones.next.textContent.indexOf('全部里程碑已解锁') !== -1 &&
      !thirtyMilestones.effect.hidden &&
      thirtyMilestones.effect.getAttribute('aria-pressed') === 'true');
    var reloadedMilestones = inspectMilestonePresentation(thirtyStorage);
    assert('里程碑称号、菜单徽记和光效在应用重建后恢复',
      reloadedMilestones.menu.badgeVisible &&
      reloadedMilestones.title.textContent === '白夜守望者' &&
      reloadedMilestones.effect.getAttribute('aria-pressed') === 'true');

    var renderStorage = militaryLedgerSeed({
      daily: { dateKey: '2026-07-27', challengeId: 'daily-hard-drop-100', progress: 40, completed: false },
      seals: { dates: sealDates(30), total: 30 },
      unlocks: {
        collections: ['collection-aurora-tower'],
        titles: ['title-white-night-watch'],
        badges: ['menu-palace-seal'],
        effects: ['effect-imperial-glow'],
        activeEffect: ''
      }
    });
    app.destroy();
    app = replaceApp(win, {
      autoLoop: true, random: function () { return 0; }, reducedMotion: true,
      dateProvider: function () { return fixedDate; }, challengeRandom: function () { return 0; },
      ledgerStorage: renderStorage
    });
    win.document.getElementById('ledger-open').click();
    await nextPaint(win);
    var overviewRoot = win.document.getElementById('ledger-overview-content');
    var medalsRoot = win.document.getElementById('ledger-medals-list');
    var archiveRoot = win.document.getElementById('ledger-archive-grid');
    var idleRenderNodes = [
      overviewRoot.firstElementChild,
      medalsRoot.firstElementChild,
      archiveRoot.firstElementChild
    ];
    await nextPaint(win);
    await nextPaint(win);
    assert('空闲 RAF 不重建军功册总览、勋章或档案集合',
      overviewRoot.firstElementChild === idleRenderNodes[0] &&
      medalsRoot.firstElementChild === idleRenderNodes[1] &&
      archiveRoot.firstElementChild === idleRenderNodes[2]);
    win.document.getElementById('ledger-back').click();
    var beforeReopenOverview = overviewRoot.firstElementChild;
    win.document.getElementById('ledger-open').click();
    var reopenedOverview = overviewRoot.firstElementChild;
    assert('重新打开军功册时恰好刷新集合',
      reopenedOverview && reopenedOverview !== beforeReopenOverview);
    await nextPaint(win);
    assert('打开后的空闲 RAF 保持已渲染集合节点稳定',
      overviewRoot.firstElementChild === reopenedOverview);
    var beforeEffectOverview = overviewRoot.firstElementChild;
    win.document.getElementById('ledger-effect-toggle').click();
    var effectOverview = overviewRoot.firstElementChild;
    assert('军功效果状态变化时立即刷新打开的军功册',
      effectOverview && effectOverview !== beforeEffectOverview);
    await nextPaint(win);
    assert('相关状态刷新后后续 RAF 不再次重建集合',
      overviewRoot.firstElementChild === effectOverview);

    app.destroy();
    app = replaceApp(win, {
      autoLoop: false,
      random: function () { return 0; },
      reducedMotion: true,
      dateProvider: function () { return fixedDate; },
      challengeRandom: function () { return 0; },
      ledgerStorage: savedStorage
    });
    app.setAchievementClearEnabled(false);
    app.startMode('endless', { showRules: false });
    var endlessStart = militarySnapshot(app);
    assert('无尽模式只选择无尽临场军令',
      /^endless-/.test(endlessStart.runTaskId || '') && endlessStart.runId && endlessStart.runProgress === 0);
    var firstRunId = endlessStart.runId;
    app.restart();
    var restarted = militarySnapshot(app);
    assert('重开创建新 runId 且恰有一个临场军令',
      restarted.runId && restarted.runId !== firstRunId && /^endless-/.test(restarted.runTaskId || ''));

    var beforeLock = app.getSnapshot();
    app.engine.board[19] = app.engine.board[19].map(function (_, column) {
      return column >= 3 && column <= 6 ? null : { type: 'T' };
    });
    app.processAction('hardDrop');
    var afterLock = app.getSnapshot();
    assert('真实锁定更新方块、今日与临场进度',
      afterLock.military && afterLock.military.stats &&
      afterLock.military.stats.piecesLocked === 1 &&
      afterLock.military.dailyProgress > beforeLock.military.dailyProgress &&
      afterLock.military.runProgress > beforeLock.military.runProgress);
    var stableMilitary = JSON.stringify(afterLock.military || null);
    app.advanceFrame(0);
    app.advanceFrame(0);
    app.processAction('pause');
    app.processAction('pause');
    app.showRules();
    app.closeRules();
    assert('界面更新、暂停、弹窗和动画帧不重复军令事件',
      Boolean(afterLock.military) && JSON.stringify(app.getSnapshot().military || null) === stableMilitary);

    var storyStorage = militaryLedgerSeed({
      daily: { dateKey: '2026-07-27', challengeId: 'daily-hard-drop-100', progress: 0, completed: false }
    });
    app.destroy();
    app = replaceApp(win, {
      autoLoop: false,
      random: function () { return 0; },
      reducedMotion: true,
      dateProvider: function () { return fixedDate; },
      challengeRandom: function () { return 0.75; },
      ledgerStorage: storyStorage
    });
    app.startMode('story', { showRules: false });
    var storyStart = militarySnapshot(app);
    assert('剧情模式只选择剧情临场军令', /^story-/.test(storyStart.runTaskId || ''));
    win.document.getElementById('dialogue-confirm').click();
    win.document.getElementById('item-clearance').click();
    var afterFailedItem = militarySnapshot(app);
    win.document.getElementById('item-hourglass').click();
    win.document.getElementById('item-hourglass').click();
    var afterSuccessfulItem = militarySnapshot(app);
    assert('失败道具尝试不发事件且成功道具只发一次',
      afterFailedItem.stats && afterFailedItem.stats.itemEvents === 0 &&
      afterSuccessfulItem.stats && afterSuccessfulItem.stats.itemEvents === 1);
    var chapterResult = app.applyProgress({ lines: 5, level: 1, tetrises: 0 });
    var afterChapter = militarySnapshot(app);
    assert('章节推进只发一个章节事件',
      chapterResult.advanced === true && afterChapter.stats && afterChapter.stats.chapterEvents === 1);

    var controlStorage = militaryLedgerSeed({
      daily: { dateKey: '2026-07-27', challengeId: 'daily-hard-drop-100', progress: 100, completed: true },
      seals: { dates: ['2026-07-27'], total: 1 },
      completedKeys: ['daily:2026-07-27:daily-hard-drop-100']
    });
    app.destroy();
    app = replaceApp(win, {
      autoLoop: false, random: function () { return 0; }, reducedMotion: true,
      dateProvider: function () { return fixedDate; }, challengeRandom: function () { return 0.75; },
      ledgerStorage: controlStorage
    });
    app.setAchievementClearEnabled(false);
    app.startMode('endless', { showRules: false });
    app.processAction('hardDrop');
    var controlResult = {
      score: app.engine.score, lines: app.engine.lines, board: boardSignature(app),
      achievementClearEnabled: app.getSnapshot().achievementClearEnabled
    };
    var completingStorage = militaryLedgerSeed({
      daily: { dateKey: '2026-07-27', challengeId: 'daily-hard-drop-100', progress: 99, completed: false }
    });
    app.destroy();
    app = replaceApp(win, {
      autoLoop: false, random: function () { return 0; }, reducedMotion: true,
      dateProvider: function () { return fixedDate; }, challengeRandom: function () { return 0.75; },
      ledgerStorage: completingStorage
    });
    app.setAchievementClearEnabled(false);
    app.startMode('endless', { showRules: false });
    app.processAction('hardDrop');
    var completingSnapshot = app.getSnapshot();
    assert('完成军令不改变引擎分数、行数、棋盘或成就重整设置',
      Boolean(completingSnapshot.military) && completingSnapshot.military.dailyCompleted === true &&
      app.engine.score === controlResult.score &&
      app.engine.lines === controlResult.lines &&
      JSON.stringify(boardSignature(app)) === JSON.stringify(controlResult.board) &&
      completingSnapshot.achievementClearEnabled === controlResult.achievementClearEnabled);

    var lifecycleStorage = militaryLedgerSeed({
      daily: { dateKey: '2026-07-27', challengeId: 'daily-valid-runs-3', progress: 0, completed: false }
    });
    app.destroy();
    app = replaceApp(win, {
      autoLoop: false, random: function () { return 0; }, reducedMotion: true,
      dateProvider: function () { return fixedDate; }, challengeRandom: function () { return 0; },
      ledgerStorage: lifecycleStorage
    });
    app.startMode('endless', { showRules: false });
    app.handleGameOver();
    app.handleGameOver();
    var emptyEnded = militarySnapshot(app);
    app.restart();
    assert('空局游戏结束只结算一次且不计有效出征',
      emptyEnded.stats && emptyEnded.stats.runEndedEvents === 1 &&
      militarySnapshot(app).stats.validRuns === 0);

    app.processAction('hardDrop');
    var preRestartRunId = militarySnapshot(app).runId;
    app.restart();
    var restartEnded = militarySnapshot(app);
    assert('重开先结算有锁定方块的旧局再重置追踪器',
      restartEnded.runId !== preRestartRunId &&
      restartEnded.stats.validRuns === 1 &&
      restartEnded.dailyProgress === 1);
    app.returnToMenu();
    assert('返回菜单只结束当前空局且不增加有效出征',
      militarySnapshot(app).stats.validRuns === 1);

    function dispatchPageHide(targetWindow, persisted) {
      var pageHideEvent;
      try {
        pageHideEvent = new targetWindow.PageTransitionEvent('pagehide', { persisted: persisted });
      } catch (error) {
        pageHideEvent = new targetWindow.Event('pagehide');
        Object.defineProperty(pageHideEvent, 'persisted', { value: persisted });
      }
      targetWindow.dispatchEvent(pageHideEvent);
    }
    var pageHideStorage = militaryLedgerSeed({
      daily: { dateKey: '2026-07-27', challengeId: 'daily-valid-runs-3', progress: 0, completed: false }
    });
    app.destroy();
    app = replaceApp(win, {
      autoLoop: false, random: function () { return 0; }, reducedMotion: true,
      dateProvider: function () { return fixedDate; }, challengeRandom: function () { return 0; },
      ledgerStorage: pageHideStorage
    });
    app.startMode('endless', { showRules: false });
    app.processAction('hardDrop');
    dispatchPageHide(win, true);
    var bfcachePageHide = militarySnapshot(app);
    assert('BFCache pagehide 不结算有效本局',
      bfcachePageHide.stats.validRuns === 0 &&
      bfcachePageHide.stats.runEndedEvents === 0);
    dispatchPageHide(win, false);
    var terminalPageHide = militarySnapshot(app);
    assert('非 BFCache pagehide 通过真实事件同步结算有效本局',
      terminalPageHide.stats.validRuns === 1 &&
      terminalPageHide.stats.runEndedEvents === 1 &&
      terminalPageHide.dailyProgress === 1);
    app.handleGameOver();
    app.returnToMenu();
    app.destroy();
    var afterPageHideCleanup = militarySnapshot(app);
    assert('pagehide 后的结束、菜单与销毁不会重复结算',
      afterPageHideCleanup.stats.validRuns === 1 &&
      afterPageHideCleanup.stats.runEndedEvents === 1);

    app = replaceApp(win, {
      autoLoop: false, random: function () { return 0; }, reducedMotion: true,
      dateProvider: function () { return fixedDate; }, challengeRandom: function () { return 0; },
      ledgerStorage: lifecycleStorage
    });
    app.startMode('endless', { showRules: false });
    app.processAction('hardDrop');
    app.handleGameOver();
    app.restart();
    assert('游戏结束后重开不会重复结算 run-ended',
      militarySnapshot(app).stats.validRuns === 2 &&
      militarySnapshot(app).dailyProgress === 2);

    app.returnToMenu();
    app.startMode('story', { showRules: false });
    win.document.getElementById('dialogue-confirm').click();
    app.processAction('hardDrop');
    [
      { lines: 5, level: 1, tetrises: 0 },
      { lines: 15, level: 1, tetrises: 0 },
      { lines: 15, level: 3, tetrises: 0 },
      { lines: 30, level: 3, tetrises: 0 }
    ].forEach(function (metrics) {
      app.applyProgress(metrics);
      win.document.getElementById('dialogue-confirm').click();
    });
    app.applyProgress({ lines: 30, level: 5, tetrises: 1 });
    app.settleEnding();
    var settled = militarySnapshot(app);
    assert('剧情结算结束本局且完成第三次有效出征',
      app.getSnapshot().mode === null && settled.stats.validRuns === 3 &&
      settled.dailyProgress === 3 && settled.dailyCompleted === true);

    app.startMode('endless', { showRules: false });
    app.processAction('hardDrop');
    var runEndsBeforeDestroy = militarySnapshot(app).stats.runEndedEvents;
    app.destroy();
    var afterDestroy = militarySnapshot(app);
    assert('销毁前结束活动本局且只发一个 run-ended',
      afterDestroy.stats.validRuns === 4 &&
      afterDestroy.stats.runEndedEvents === runEndsBeforeDestroy + 1);

    var recreationStorage = militaryLedgerSeed({
      daily: { dateKey: '2026-07-27', challengeId: 'daily-hard-drop-100', progress: 0, completed: false }
    });
    app = replaceApp(win, {
      autoLoop: false, random: function () { return 0; }, reducedMotion: true,
      dateProvider: function () { return fixedDate; }, challengeRandom: function () { return 0; },
      runIdNonce: 'app-one', ledgerStorage: recreationStorage
    });
    app.startMode('endless', { showRules: false });
    var firstAppRunId = militarySnapshot(app).runId;
    completeFiveLineOrder(win, app);
    var firstAppCompleted = militarySnapshot(app);
    app.destroy();
    app = replaceApp(win, {
      autoLoop: false, random: function () { return 0; }, reducedMotion: true,
      dateProvider: function () { return fixedDate; }, challengeRandom: function () { return 0; },
      runIdNonce: 'app-two', ledgerStorage: recreationStorage
    });
    app.startMode('endless', { showRules: false });
    var secondAppRunId = militarySnapshot(app).runId;
    completeFiveLineOrder(win, app);
    var secondAppCompleted = militarySnapshot(app);
    assert('应用重建后的同日同模式军令使用新 ID 并分别授勋',
      firstAppCompleted.runCompleted === true &&
      firstAppCompleted.medals.formation.count === 1 &&
      secondAppCompleted.runCompleted === true &&
      secondAppRunId !== firstAppRunId &&
      secondAppCompleted.medals.formation.count === 2,
      firstAppRunId + ' / ' + secondAppRunId + ' / ' +
      firstAppCompleted.medals.formation.count + ' / ' +
      secondAppCompleted.medals.formation.count);

    function createGameplayRandom() {
      var calls = 0;
      var values = [0.12, 0.81, 0.34, 0.67, 0.23, 0.95, 0.48, 0.06, 0.74, 0.29, 0.58];
      return {
        next: function () {
          var value = values[calls % values.length];
          calls += 1;
          return value;
        },
        calls: function () { return calls; }
      };
    }
    function collectPieceSequence(app, count) {
      var sequence = [app.engine.current.type, app.engine.nextType];
      for (var pieceIndex = 0; pieceIndex < count; pieceIndex += 1) {
        app.spawnNextPiece();
        sequence.push(app.engine.nextType);
      }
      return sequence;
    }
    var controlGameplayRandom = createGameplayRandom();
    var defaultGameplayRandom = createGameplayRandom();
    app.destroy();
    app = replaceApp(win, {
      autoLoop: false, random: controlGameplayRandom.next, reducedMotion: true,
      dateProvider: function () { return fixedDate; }, challengeRandom: function () { return 0.5; },
      ledgerStorage: militaryLedgerSeed()
    });
    app.startMode('endless', { showRules: false });
    var controlPieceSequence = collectPieceSequence(app, 20);
    var controlGameplayCalls = controlGameplayRandom.calls();
    app.destroy();
    app = replaceApp(win, {
      autoLoop: false, random: defaultGameplayRandom.next, reducedMotion: true,
      dateProvider: function () { return fixedDate; },
      ledgerStorage: militaryLedgerSeed()
    });
    app.startMode('endless', { showRules: false });
    var defaultPieceSequence = collectPieceSequence(app, 20);
    var defaultGameplayCalls = defaultGameplayRandom.calls();
    assert('生产默认选令不消费游戏随机数且多袋方块序列保持不变',
      defaultGameplayCalls === controlGameplayCalls &&
      JSON.stringify(defaultPieceSequence) === JSON.stringify(controlPieceSequence),
      defaultGameplayCalls + ' / ' + controlGameplayCalls + ' · ' +
      defaultPieceSequence.join('') + ' / ' + controlPieceSequence.join(''));

    var fallbackStorage = militaryLedgerSeed({
      daily: { dateKey: '2026-07-27', challengeId: 'daily-hard-drop-100', progress: 0, completed: false }
    });
    var cryptoDescriptor = Object.getOwnPropertyDescriptor(win, 'crypto');
    var originalWindowRandom = win.Math.random;
    var forbiddenRandomCalls = 0;
    var fallbackRunIds = [];
    var fallbackError = null;
    try {
      Object.defineProperty(win, 'crypto', { configurable: true, value: null });
      win.Math.random = function () {
        forbiddenRandomCalls += 1;
        throw new Error('window.Math.random fallback must not run');
      };
      for (var fallbackIndex = 0; fallbackIndex < 2; fallbackIndex += 1) {
        var fallbackGameplayCalls = 0;
        app = replaceApp(win, {
          autoLoop: false, random: function () { fallbackGameplayCalls += 1; return 0; }, reducedMotion: true,
          dateProvider: function () { return fixedDate; },
          ledgerStorage: fallbackStorage
        });
        app.startMode('endless', { showRules: false });
        fallbackRunIds.push(militarySnapshot(app).runId);
        if (fallbackGameplayCalls !== 12) throw new Error('challenge fallback consumed gameplay RNG: ' + fallbackGameplayCalls);
      }
    } catch (error) {
      fallbackError = error;
    } finally {
      win.Math.random = originalWindowRandom;
      if (cryptoDescriptor) Object.defineProperty(win, 'crypto', cryptoDescriptor);
      else delete win.crypto;
    }
    assert('crypto 不可用时运行 ID 回退不消费全局随机数且应用实例保持唯一',
      !fallbackError &&
      forbiddenRandomCalls === 0 &&
      fallbackRunIds.length === 2 &&
      fallbackRunIds[0] !== fallbackRunIds[1],
      (fallbackError ? fallbackError.message : 'no error') + ' / ' +
      forbiddenRandomCalls + ' / ' + fallbackRunIds.join(' / '));

    var mutableDate = new Date(2026, 6, 27, 12, 0, 0);
    var rolloverStorage = militaryLedgerSeed({
      daily: { dateKey: '2026-07-27', challengeId: 'daily-lines-20', progress: 7, completed: false },
      seals: { dates: ['2026-07-20'], total: 1 },
      medals: {
        formation: { count: 5, tier: 'bronze' },
        survivor: { count: 0, tier: 'none' },
        strategist: { count: 0, tier: 'none' },
        guardian: { count: 0, tier: 'none' }
      },
      unlocks: {
        collections: ['collection-aurora-tower'],
        titles: [], badges: [], effects: [], activeEffect: ''
      },
      stats: { piecesLocked: 9, highestLevel: 4 }
    });
    app = replaceApp(win, {
      autoLoop: false, random: function () { return 0; }, reducedMotion: true,
      dateProvider: function () { return mutableDate; }, challengeRandom: function () { return 0; },
      ledgerStorage: rolloverStorage
    });
    mutableDate = new Date(2026, 6, 28, 12, 0, 0);
    app.startMode('endless', { showRules: false });
    var rolloverRun = militarySnapshot(app);
    mutableDate = new Date(2026, 6, 29, 12, 0, 0);
    app.returnToMenu();
    var rolloverMenu = militarySnapshot(app);
    assert('开局与返回菜单刷新本地日期且保留永久军功',
      rolloverRun.dateKey === '2026-07-28' && rolloverRun.dailyProgress === 0 &&
      rolloverMenu.dateKey === '2026-07-29' && rolloverMenu.dailyProgress === 0 &&
      rolloverMenu.seals === 1 && rolloverMenu.stats.piecesLocked === 9 &&
      rolloverMenu.medals.formation.count === 5 &&
      rolloverMenu.unlocks.collections[0] === 'collection-aurora-tower');

    app.destroy();
    mutableDate = new Date(2026, 6, 27, 23, 59, 0);
    app = replaceApp(win, {
      autoLoop: false, random: function () { return 0; }, reducedMotion: true,
      dateProvider: function () { return mutableDate; }, challengeRandom: function () { return 0; },
      ledgerStorage: rolloverStorage
    });
    mutableDate = new Date(2026, 6, 28, 0, 1, 0);
    win.dispatchEvent(new win.Event('focus'));
    var focusRollover = militarySnapshot(app);
    assert('菜单跨本地午夜后在窗口 focus 刷新今日密令',
      focusRollover.dateKey === '2026-07-28' && focusRollover.dailyProgress === 0);
    mutableDate = new Date(2026, 6, 29, 0, 1, 0);
    win.document.dispatchEvent(new win.Event('visibilitychange'));
    var visibleRollover = militarySnapshot(app);
    assert('菜单在文档恢复可见时刷新本地日期',
      visibleRollover.dateKey === '2026-07-29' && visibleRollover.dailyProgress === 0);
    mutableDate = new Date(2026, 6, 30, 0, 1, 0);
    win.document.getElementById('ledger-open').click();
    var ledgerRollover = militarySnapshot(app);
    assert('打开军功册会刷新午夜后的今日密令与日期标签',
      ledgerRollover.dateKey === '2026-07-30' &&
      win.document.getElementById('ledger-date').textContent.indexOf('2026-07-30') !== -1);
    win.document.getElementById('ledger-back').click();
    app.startMode('endless', { showRules: false });
    var activeRunDateKey = militarySnapshot(app).dateKey;
    var activeRunTaskId = militarySnapshot(app).dailyTaskId;
    mutableDate = new Date(2026, 6, 31, 0, 1, 0);
    win.dispatchEvent(new win.Event('focus'));
    win.document.dispatchEvent(new win.Event('visibilitychange'));
    assert('活动本局的 focus 与可见事件不会静默更换追踪中的今日密令',
      militarySnapshot(app).dateKey === activeRunDateKey &&
      militarySnapshot(app).dailyTaskId === activeRunTaskId);
    app.returnToMenu();
    assert('活动本局结束回到菜单后才采用新的本地日期',
      militarySnapshot(app).dateKey === '2026-07-31');

    var rewardStorage = militaryLedgerSeed({
      daily: { dateKey: '2026-07-27', challengeId: 'daily-lines-20', progress: 15, completed: false },
      seals: { dates: ['2026-07-25', '2026-07-26'], total: 2 },
      medals: {
        formation: { count: 4, tier: 'none' },
        survivor: { count: 0, tier: 'none' },
        strategist: { count: 0, tier: 'none' },
        guardian: { count: 0, tier: 'none' }
      }
    });
    app.destroy();
    app = replaceApp(win, {
      autoLoop: false, random: function () { return 0; }, reducedMotion: true,
      dateProvider: function () { return fixedDate; }, challengeRandom: function () { return 0; },
      runIdNonce: 'reward-queue', ledgerStorage: rewardStorage,
      militaryFeedbackDurations: { run: 60, daily: 60, medal: 60, unlock: 60 }
    });
    app.startMode('endless', { showRules: false });
    completeFiveLineOrder(win, app);
    var firstRewardBatch = militarySnapshot(app);
    var feedback = win.document.getElementById('military-feedback');
    assert('同次锁定按临场、今日、勋章、收藏顺序排队',
      firstRewardBatch.rewardQueue &&
      firstRewardBatch.rewardQueue.activeType === 'run' &&
      JSON.stringify(firstRewardBatch.rewardQueue.pendingTypes) === JSON.stringify(['daily', 'medal', 'unlock']));
    assert('跨越勋章和印章门槛时勋章先于收藏解锁',
      firstRewardBatch.medals.formation.tier === 'bronze' &&
      firstRewardBatch.unlocks.collections.indexOf('collection-aurora-tower') !== -1 &&
      firstRewardBatch.rewardQueue &&
      firstRewardBatch.rewardQueue.pendingTypes[1] === 'medal' &&
      firstRewardBatch.rewardQueue.pendingTypes[2] === 'unlock');
    assert('军功反馈非模态且不会停用游戏控件',
      isRendered(win, feedback) &&
      win.getComputedStyle(feedback).pointerEvents === 'none' &&
      !Boolean(win.document.querySelector('.touch-controls').inert) &&
      !Boolean(win.document.querySelector('.side-actions').inert) &&
      !Boolean(win.document.getElementById('item-panel').inert));
    assert('减少动态效果保留静态军功反馈且没有位移动画',
      feedback.classList.contains('is-reduced-motion') &&
      win.getComputedStyle(feedback).animationName === 'none' &&
      win.getComputedStyle(feedback).transform === 'none');

    app.restart();
    completeFiveLineOrder(win, app);
    var queuedSecondBatch = militarySnapshot(app);
    assert('已排队批次保持顺序且新临场奖励追加到队尾',
      queuedSecondBatch.rewardQueue &&
      queuedSecondBatch.rewardQueue.activeType === 'run' &&
      JSON.stringify(queuedSecondBatch.rewardQueue.pendingTypes) === JSON.stringify(['daily', 'medal', 'unlock', 'run']));
    await wait(win, 75);
    var secondFeedback = militarySnapshot(app);
    assert('反馈一次只推进一项',
      secondFeedback.rewardQueue &&
      secondFeedback.rewardQueue.activeType === 'daily' &&
      JSON.stringify(secondFeedback.rewardQueue.pendingTypes) === JSON.stringify(['medal', 'unlock', 'run']) &&
      JSON.stringify(secondFeedback.rewardQueue.presentedTypes) === JSON.stringify(['run', 'daily']));
    await wait(win, 300);
    var settledRewards = militarySnapshot(app);
    assert('反馈队列逐项完成且声音事件顺序匹配',
      settledRewards.rewardQueue && Array.isArray(settledRewards.soundEvents) &&
      settledRewards.rewardQueue.activeType === null &&
      settledRewards.rewardQueue.pendingTypes.length === 0 &&
      JSON.stringify(settledRewards.rewardQueue.presentedTypes) === JSON.stringify(['run', 'daily', 'medal', 'unlock', 'run']) &&
      JSON.stringify(settledRewards.soundEvents) === JSON.stringify(['run', 'daily', 'medal', 'unlock', 'run']));
    var settledPresentation = JSON.stringify({
      queue: settledRewards.rewardQueue,
      soundEvents: settledRewards.soundEvents
    });
    app.processAction('hardDrop');
    await wait(win, 10);
    assert('已完成的同一军令键不会重放反馈或声音',
      JSON.stringify({
        queue: militarySnapshot(app).rewardQueue,
        soundEvents: militarySnapshot(app).soundEvents
      }) === settledPresentation);

    var sprite = await inspectImage(win, '../assets/military-collection.svg');
    assert('军功收藏雪碧图可由浏览器渲染为 800×600',
      sprite.loaded && sprite.width === 800 && sprite.height === 600,
      sprite.loaded + ' · ' + sprite.width + '×' + sprite.height);

    var lockedStorage = militaryLedgerSeed({
      seals: { dates: ['2026-07-25', '2026-07-26'], total: 2 }
    });
    app.destroy();
    app = replaceApp(win, {
      autoLoop: false, reducedMotion: true,
      dateProvider: function () { return fixedDate; }, ledgerStorage: lockedStorage
    });
    win.document.getElementById('ledger-open').click();
    win.document.getElementById('ledger-tab-archive').click();
    await nextPaint(win);
    var lockedMilestone = win.document.querySelector('.ledger-archive-card[data-threshold="3"]');
    var lockedEffectToggle = win.document.getElementById('ledger-effect-toggle');
    assert('未解锁收藏只显示剪影和门槛而不泄露档案内容',
      lockedMilestone &&
      lockedMilestone.classList.contains('is-locked') &&
      lockedMilestone.textContent.indexOf('3') !== -1 &&
      lockedMilestone.textContent.indexOf('极光钟楼') === -1 &&
      lockedMilestone.textContent.indexOf('三枚军功印章纪念小画') === -1);
    assert('帝国晨辉控件仅在效果解锁后可用',
      lockedEffectToggle.hidden && lockedEffectToggle.disabled);

    var effectStorage = militaryLedgerSeed({
      seals: { dates: sealDates(30), total: 30 },
      unlocks: {
        collections: ['collection-aurora-tower'],
        titles: ['title-white-night-watch'],
        badges: ['menu-palace-seal'],
        effects: ['effect-imperial-glow'],
        activeEffect: ''
      }
    });
    var previousStoryProgress = win.localStorage.getItem('dual-mode-story-highest-chapter');
    var previousStoryMigration = win.localStorage.getItem('dual-mode-story-progress:migrated-v1');
    win.localStorage.setItem('dual-mode-story-highest-chapter', '5');
    win.localStorage.setItem('dual-mode-story-progress:migrated-v1', '1');
    app.destroy();
    app = replaceApp(win, {
      autoLoop: false, random: function () { return 0; }, reducedMotion: true,
      dateProvider: function () { return fixedDate; }, challengeRandom: function () { return 0; },
      ledgerStorage: effectStorage
    });
    win.document.getElementById('ledger-open').click();
    win.document.getElementById('ledger-tab-archive').click();
    await nextPaint(win);
    var unlockedCollection = win.document.querySelector('[data-archive-id="collection-aurora-tower"]');
    var collectionArt = unlockedCollection && unlockedCollection.querySelector('.ledger-collection-art');
    assert('已解锁收藏使用精确名称说明和雪碧图单元',
      unlockedCollection &&
      unlockedCollection.textContent.indexOf('极光钟楼') !== -1 &&
      unlockedCollection.textContent.indexOf('三枚军功印章纪念小画') !== -1 &&
      collectionArt && collectionArt.dataset.artId === 'collection-aurora-tower');
    assert('五个原有章节奖励小画仍保留在秘密档案',
      win.document.querySelectorAll('.archive-chapter').length === 5 &&
      Boolean(win.document.querySelector('.archive-chapter.is-unlocked .reward-art[data-art-id="normal-amber-gear"]')));
    if (collectionArt) collectionArt.style.backgroundImage = 'url("../assets/missing-military-collection.svg")';
    await nextPaint(win);
    assert('收藏图片缺失时仍显示中性底图和已解锁文案',
      collectionArt &&
      win.getComputedStyle(collectionArt).backgroundColor === 'rgb(12, 17, 31)' &&
      unlockedCollection.textContent.indexOf('极光钟楼') !== -1 &&
      unlockedCollection.textContent.indexOf('三枚军功印章纪念小画') !== -1);
    if (collectionArt) collectionArt.style.removeProperty('background-image');

    var effectToggle = win.document.getElementById('ledger-effect-toggle');
    assert('已解锁帝国晨辉提供可读开关状态',
      !effectToggle.hidden && !effectToggle.disabled &&
      effectToggle.getAttribute('aria-pressed') === 'false' &&
      effectToggle.textContent === '帝国晨辉：关闭');
    win.document.getElementById('ledger-back').click();
    app.startMode('endless', { showRules: false });
    app.advanceFrame(137);
    var beforeCosmetic = gameplaySignature(win, app);
    var canvasBefore = win.document.getElementById('game-canvas').toDataURL();
    effectToggle.click();
    var afterCosmetic = gameplaySignature(win, app);
    var canvasAfter = win.document.getElementById('game-canvas').toDataURL();
    var persistedEffect = JSON.parse(effectStorage.dump()[win.TetrisMilitaryLedgerStore.STORAGE_KEY]).unlocks.activeEffect;
    assert('帝国晨辉开关持久化 activeEffect 并更新状态',
      militarySnapshot(app).unlocks.activeEffect === 'effect-imperial-glow' &&
      persistedEffect === 'effect-imperial-glow' &&
      effectToggle.getAttribute('aria-pressed') === 'true' &&
      effectToggle.textContent === '帝国晨辉：开启');
    assert('帝国晨辉只改变画布外观',
      typeof beforeCosmetic.dropElapsed === 'number' &&
      JSON.stringify(beforeCosmetic) === JSON.stringify(afterCosmetic) &&
      canvasBefore !== canvasAfter);
    app.destroy();
    app = replaceApp(win, {
      autoLoop: false, reducedMotion: true,
      dateProvider: function () { return fixedDate; }, ledgerStorage: effectStorage
    });
    assert('帝国晨辉活动状态在应用重建后恢复',
      militarySnapshot(app).unlocks.activeEffect === 'effect-imperial-glow');
    win.document.getElementById('ledger-open').click();
    win.document.getElementById('ledger-tab-archive').click();
    await nextPaint(win);
    var chapterMiniaturesBeforeEndless = win.document.querySelectorAll('.archive-chapter.is-unlocked .reward-art').length;
    win.document.getElementById('ledger-back').click();
    app.startMode('endless', { showRules: false });
    app.returnToMenu();
    win.document.getElementById('ledger-open').click();
    win.document.getElementById('ledger-tab-archive').click();
    await nextPaint(win);
    var chapterMiniaturesAfterEndless = win.document.querySelectorAll('.archive-chapter.is-unlocked .reward-art').length;
    assert('无尽模式往返不会锁回已持久化的五个剧情奖励小画',
      chapterMiniaturesBeforeEndless === 5 && chapterMiniaturesAfterEndless === 5,
      chapterMiniaturesBeforeEndless + ' / ' + chapterMiniaturesAfterEndless);
    if (previousStoryProgress === null) win.localStorage.removeItem('dual-mode-story-highest-chapter');
    else win.localStorage.setItem('dual-mode-story-highest-chapter', previousStoryProgress);
    if (previousStoryMigration === null) win.localStorage.removeItem('dual-mode-story-progress:migrated-v1');
    else win.localStorage.setItem('dual-mode-story-progress:migrated-v1', previousStoryMigration);

    app.destroy();
    var exactAudio = installFakeAudioContext(win);
    var exactAudioStorage = createRewardBoundaryStorage();
    app = replaceApp(win, {
      autoLoop: false, random: function () { return 0; }, reducedMotion: true,
      dateProvider: function () { return fixedDate; }, challengeRandom: function () { return 0; },
      runIdNonce: 'exact-audio-patterns', ledgerStorage: exactAudioStorage,
      militaryFeedbackDurations: { run: 10, daily: 10, medal: 10, unlock: 10 }
    });
    app.startMode('endless', { showRules: false });
    completeFiveLineOrder(win, app);
    await wait(win, 80);
    var exactAudioMilitary = militarySnapshot(app);
    var rewardToneIndexes = [];
    exactAudio.records.frequencies.forEach(function (frequency, index) {
      if (frequency !== 440) rewardToneIndexes.push(index);
    });
    var exactFrequencies = rewardToneIndexes.map(function (index) {
      return exactAudio.records.frequencies[index];
    });
    var exactOffsets = rewardToneIndexes.map(function (index) {
      return (exactAudio.records.startTimes[index] - exactAudio.records.baseTime).toFixed(2);
    });
    var observedFrequencyPatterns = [
      exactFrequencies.slice(0, 3),
      exactFrequencies.slice(3, 7),
      exactFrequencies.slice(7, 11),
      exactFrequencies.slice(11, 16)
    ];
    var observedStartPatterns = [
      exactOffsets.slice(0, 3),
      exactOffsets.slice(3, 7),
      exactOffsets.slice(7, 11),
      exactOffsets.slice(11, 16)
    ];
    assert('真实音频调度按队列播放临场、今日、勋章和收藏音型',
      JSON.stringify(observedFrequencyPatterns) === JSON.stringify([
        [523.25, 659.25, 783.99],
        [659.25, 783.99, 987.77, 1318.51],
        [523.25, 659.25, 783.99, 1046.5],
        [659.25, 783.99, 987.77, 1318.51, 1567.98]
      ]) &&
      JSON.stringify(observedStartPatterns) === JSON.stringify([
        ['0.00', '0.11', '0.22'],
        ['0.00', '0.12', '0.24', '0.39'],
        ['0.00', '0.13', '0.26', '0.42'],
        ['0.00', '0.12', '0.24', '0.39', '0.58']
      ]) &&
      JSON.stringify(exactAudioMilitary.rewardQueue.presentedTypes) === JSON.stringify(['run', 'daily', 'medal', 'unlock']));
    app.destroy();
    exactAudio.restore();

    async function verifyAudioFailureCase(label, behavior, nonce) {
      var failureAudio = installFakeAudioContext(win, behavior);
      var failureStorage = createRewardBoundaryStorage();
      var uncaught = [];
      var thrown = null;
      function captureError(event) {
        uncaught.push(event.error || event.message);
        event.preventDefault();
      }
      function captureRejection(event) {
        uncaught.push(event.reason);
        event.preventDefault();
      }
      win.addEventListener('error', captureError);
      win.addEventListener('unhandledrejection', captureRejection);
      try {
        app = replaceApp(win, {
          autoLoop: false, random: function () { return 0; }, reducedMotion: true,
          dateProvider: function () { return fixedDate; }, challengeRandom: function () { return 0; },
          runIdNonce: nonce, ledgerStorage: failureStorage,
          militaryFeedbackDurations: { run: 5, daily: 5, medal: 5, unlock: 5 }
        });
        app.startMode('endless', { showRules: false });
        completeFiveLineOrder(win, app);
        await wait(win, 80);
      } catch (error) {
        thrown = error;
      }
      var failureMilitary = militarySnapshot(app);
      var persistedFailure = JSON.parse(failureStorage.dump()[win.TetrisMilitaryLedgerStore.STORAGE_KEY]);
      var feedbackSettled = win.document.getElementById('military-feedback').hidden;
      app.destroy();
      win.removeEventListener('error', captureError);
      win.removeEventListener('unhandledrejection', captureRejection);
      failureAudio.restore();
      assert(label,
        !thrown && uncaught.length === 0 &&
        persistedFailure.seals.total === 3 &&
        persistedFailure.medals.formation.count === 5 &&
        persistedFailure.unlocks.collections.indexOf('collection-aurora-tower') !== -1 &&
        failureMilitary.rewardQueue.activeType === null &&
        failureMilitary.rewardQueue.pendingTypes.length === 0 &&
        JSON.stringify(failureMilitary.rewardQueue.presentedTypes) === JSON.stringify(['run', 'daily', 'medal', 'unlock']) &&
        feedbackSettled,
        (thrown ? thrown.message : 'no throw') + ' / uncaught ' + uncaught.length + ' / ' +
        persistedFailure.seals.total + ' seals / ' + failureMilitary.rewardQueue.pendingTypes.length + ' pending');
    }

    await verifyAudioFailureCase('音频构造失败不阻塞持久化和反馈队列', {
      constructorThrows: true
    }, 'audio-constructor-failure');
    await verifyAudioFailureCase('音频恢复拒绝不阻塞持久化和反馈队列', {
      suspended: true,
      resumeRejects: true
    }, 'audio-resume-failure');
    await verifyAudioFailureCase('振荡器创建失败不阻塞持久化和反馈队列', {
      oscillatorFailure: 'create'
    }, 'audio-create-failure');
    await verifyAudioFailureCase('振荡器启动失败不阻塞持久化和反馈队列', {
      oscillatorFailure: 'start'
    }, 'audio-start-failure');
  }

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
    var inheritedConstructor;
    var inheritedProto;
    try {
      inheritedConstructor = Core.selectRunChallenge({ modeId: 'constructor' });
    } catch (error) {
      inheritedConstructor = null;
    }
    try {
      inheritedProto = Core.selectRunChallenge({ modeId: '__proto__' });
    } catch (error) {
      inheritedProto = null;
    }

    assert('无尽军令只来自无尽池', endless.mode === 'endless');
    assert('剧情军令只来自剧情池', story.mode === 'story');
    assert('新玩家只收到简单军令', endless.difficulty === 'simple' && story.difficulty === 'simple');
    assert('高手可以收到困难军令', hard.difficulty === 'hard');
    assert('无效模式回退为本局消除 5 行', fallback.id === 'run-fallback-lines-5');
    assert('继承的 constructor 模式回退为本局消除 5 行', inheritedConstructor && inheritedConstructor.id === 'run-fallback-lines-5');
    assert('继承的 __proto__ 模式回退为本局消除 5 行', inheritedProto && inheritedProto.id === 'run-fallback-lines-5');
  }

  function testChallengeEvents() {
    var Core = window.TetrisChallengeCore;
    assert('挑战事件归约器已载入', Boolean(Core && Core.createTracker && Core.applyEvent));
    if (!Core || !Core.createTracker || !Core.applyEvent) return;

    function locked(fields) {
      return Object.assign({
        type: 'piece-locked', linesCleared: 0, hardDropPoints: 0, score: 0,
        level: 1, totalLines: 0, tetris: false, topDangerBeforeClear: false,
        perfectClear: false
      }, fields || {});
    }

    function runTracker(runId, challenge, runStartLines) {
      return Core.createTracker({
        runId: runId,
        dailyDateKey: '2026-07-27',
        runChallenge: challenge || null,
        runStartLines: runStartLines || 0
      });
    }

    var tracker = Core.createTracker({
      runId: 'run-1',
      dailyDateKey: '2026-07-27',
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
    assert('归约不会改写前一状态', tracker.metrics.piecesLocked === 0 && tracker.dailyProgress === 18);
    assert('统计增量只包含当前锁定事件', first.statsDelta.piecesLocked === 1 && first.statsDelta.lines === 1 && first.statsDelta.hardDropPoints === 20 && first.statsDelta.tetrises === 0);
    var duplicate = Core.applyEvent(third.tracker, {
      type: 'piece-locked', linesCleared: 1, hardDropPoints: 0, score: 1400,
      level: 2, totalLines: 14, tetris: false, topDangerBeforeClear: false,
      perfectClear: false
    });
    assert('已完成临场军令不重复结算', duplicate.completions.length === 0);

    var comboStart = Core.applyEvent(runTracker('combo-reset'), locked({ linesCleared: 1 }));
    var comboReset = Core.applyEvent(comboStart.tracker, locked({ linesCleared: 0 }));
    assert('未消行的锁定方块重置当前连击', comboReset.tracker.metrics.currentCombo === 0 && comboReset.tracker.metrics.bestCombo === 1);

    var b2bFirst = Core.applyEvent(runTracker('b2b'), locked({ linesCleared: 4, tetris: true }));
    var b2bSecond = Core.applyEvent(b2bFirst.tracker, locked({ linesCleared: 4, tetris: true }));
    assert('相邻两次四行消除记录背靠背', b2bSecond.tracker.metrics.backToBackTetris === 1);
    [1, 2, 3].forEach(function (interveningLines) {
      var start = Core.applyEvent(runTracker('b2b-break-' + interveningLines), locked({ linesCleared: 4, tetris: true }));
      var broken = Core.applyEvent(start.tracker, locked({ linesCleared: interveningLines, tetris: false }));
      var result = Core.applyEvent(broken.tracker, locked({ linesCleared: 4, tetris: true }));
      assert(interveningLines + ' 行消除会打断背靠背', result.tracker.metrics.backToBackTetris === 0);
    });

    var technical = Core.applyEvent(runTracker('technical'), locked({
      linesCleared: 4, tetris: true, hardDropPoints: 36, score: 2500, level: 4,
      perfectClear: true, topDangerBeforeClear: true
    }));
    assert('完美清空和危险区消行分别累计', technical.tracker.metrics.perfectClears === 1 && technical.tracker.metrics.dangerClears === 1);
    assert('技术统计增量可直接持久化', technical.statsDelta.tetrises === 1 && technical.statsDelta.perfectClears === 1 && technical.statsDelta.dangerClears === 1 && technical.statsDelta.hardDropPoints === 36 && technical.statsDelta.highestLevel === 4);

    var itemArmed = Core.applyEvent(runTracker('item', Core.getChallengeById('story-use-then-clear')), { type: 'item-used' });
    var itemClear = Core.applyEvent(itemArmed.tracker, locked({ linesCleared: 1 }));
    assert('道具成功使用后的下一次消行完成协同', itemClear.tracker.metrics.itemUsed && itemClear.tracker.metrics.clearAfterItem === 1 && itemClear.completions.length === 1);

    var chapterStart = runTracker('chapter', Core.getChallengeById('story-chapter-within-12'), 10);
    var chapterTetris = Core.applyEvent(chapterStart, locked({ linesCleared: 4, tetris: true, totalLines: 14 }));
    var chapter = Core.applyEvent(chapterTetris.tracker, { type: 'chapter-advanced', itemsRemaining: 1, totalLines: 22 });
    assert('章节推进保留道具、未用道具、四线后推进和限行均记录', chapter.tracker.metrics.chapterWithItemKept === 1 && chapter.tracker.metrics.chapterWithoutItem === 1 && chapter.tracker.metrics.chapterAfterTetris === 1 && chapter.tracker.metrics.chapterWithinLines === 1);
    var lateChapter = Core.applyEvent(runTracker('chapter-late', Core.getChallengeById('story-chapter-within-12'), 10), { type: 'chapter-advanced', itemsRemaining: 0, totalLines: 23 });
    assert('章节限行以开局行数为基准', lateChapter.tracker.metrics.chapterWithinLines === 0);

    var emptyEnd = Core.applyEvent(runTracker('empty-end'), { type: 'run-ended' });
    var active = Core.applyEvent(runTracker('active-end'), locked({ linesCleared: 0 }));
    var activeEnd = Core.applyEvent(active.tracker, { type: 'run-ended' });
    var repeatedEnd = Core.applyEvent(activeEnd.tracker, { type: 'run-ended' });
    assert('仅锁定过方块的对局计为有效', emptyEnd.tracker.metrics.validRuns === 0 && activeEnd.tracker.metrics.validRuns === 1 && activeEnd.statsDelta.validRuns === 1);
    assert('重复结束事件不会重复累计有效对局', repeatedEnd.tracker.metrics.validRuns === 1 && repeatedEnd.statsDelta.validRuns === 0);

    var dailyStart = Core.createTracker({
      runId: 'daily-idempotent', dailyDateKey: '2026-07-27',
      dailyChallenge: Core.getChallengeById('daily-lines-20'), dailyProgress: 19
    });
    var dailyDone = Core.applyEvent(dailyStart, locked({ linesCleared: 1 }));
    var dailyDuplicate = Core.applyEvent(dailyDone.tracker, locked({ linesCleared: 1 }));
    assert('已完成今日密令不重复结算', dailyDone.completions.length === 1 && dailyDuplicate.completions.length === 0);
  }

  function createMemoryStorage(initial) {
    var values = Object.assign({}, initial || {});
    return {
      getItem: function (key) { return Object.prototype.hasOwnProperty.call(values, key) ? values[key] : null; },
      setItem: function (key, value) { values[key] = String(value); },
      dump: function () { return Object.assign({}, values); }
    };
  }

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

    var staleTrueWriteFailure = Preference.createStore({
      getItem: function () { return 'true'; },
      setItem: function () { throw new Error('write blocked'); }
    });
    assert('不可写的遗留军功偏好立即回退纯净无尽',
      staleTrueWriteFailure.get() === false &&
      staleTrueWriteFailure.isPersistent() === false);
  }

  async function testEndlessAchievementChoice() {
    var win = await loadGame(390, 844);
    var doc = win.document;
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
    assert('无尽成就选项共享单选组且有可访问标签',
      pure.name === 'endless-achievement-mode' && military.name === pure.name &&
      pure.labels && pure.labels.length === 1 && military.labels && military.labels.length === 1 &&
      pure.labels[0].textContent.indexOf('纯净无尽') !== -1 &&
      military.labels[0].textContent.indexOf('军功无尽') !== -1);
    assert('无尽规则初始聚焦已选成就选项', doc.activeElement === pure);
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

    var staleTruePreferenceStorage = {
      getItem: function () { return 'true'; },
      setItem: function () { throw new Error('write blocked'); }
    };
    app.destroy();
    app = replaceApp(win, {
      autoLoop: false,
      random: function () { return 0; },
      endlessPreferenceStorage: staleTruePreferenceStorage
    });
    app.chooseMode('endless');
    assert('不可写的遗留军功偏好在规则中默认纯净无尽', pure.checked && !military.checked);
    military.click();
    doc.getElementById('rules-confirm').click();
    assert('不可写偏好仍可应用本局军功选择', app.getSnapshot().military.achievementsEnabled === true);

    app.destroy();
    app = replaceApp(win, {
      autoLoop: false,
      random: function () { return 0; },
      endlessPreferenceStorage: staleTruePreferenceStorage
    });
    app.chooseMode('endless');
    assert('重建应用后不可写遗留军功偏好仍默认纯净无尽', pure.checked && !military.checked);

    app.returnToMenu();
    app.chooseMode('story');
    assert('剧情规则不显示无尽选择且仍显示成就重整',
      !isRendered(win, choice) &&
      isRendered(win, doc.getElementById('rules-clear-toggle')));

    var switchStorage = createRewardBoundaryStorage();
    var switchPreferenceStorage = createMemoryStorage({
      'dual-mode-endless-military-enabled:v1': 'true'
    });
    app.destroy();
    app = replaceApp(win, {
      autoLoop: false,
      random: function () { return 0; },
      reducedMotion: true,
      dateProvider: function () { return new Date(2026, 6, 27, 12, 0, 0); },
      challengeRandom: function () { return 0; },
      ledgerStorage: switchStorage,
      endlessPreferenceStorage: switchPreferenceStorage,
      militaryFeedbackDurations: { run: 10000, daily: 10000, medal: 10000, unlock: 10000 }
    });
    app.startMode('endless', { showRules: false });
    completeFiveLineOrder(win, app);
    app.returnToMenu();
    app.chooseMode('endless');
    var switchBefore = app.getSnapshot().military;
    var switchLedgerBefore = switchStorage.dump()[win.TetrisMilitaryLedgerStore.STORAGE_KEY];
    var switchFeedback = doc.getElementById('military-feedback');
    assert('切换纯净无尽前军功反馈仍在显示或排队',
      switchBefore.rewardQueue.activeType != null &&
      switchBefore.rewardQueue.pendingTypes.length > 0 &&
      !switchFeedback.hidden);
    pure.click();
    var switchAfter = app.getSnapshot().military;
    var switchLedgerAfter = switchStorage.dump()[win.TetrisMilitaryLedgerStore.STORAGE_KEY];
    assert('切换纯净无尽会在确认前清理军功反馈且不改写军功册',
      switchAfter.rewardQueue.activeType === null &&
      switchAfter.rewardQueue.pendingTypes.length === 0 &&
      switchFeedback.hidden &&
      switchLedgerAfter === switchLedgerBefore);

    var pureStorage = createMemoryStorage();
    app.destroy();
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

    var militaryStorage = createMemoryStorage({
      'dual-mode-endless-military-enabled:v1': 'true'
    });
    app.destroy();
    app = replaceApp(win, {
      autoLoop: false,
      random: function () { return 0; },
      reducedMotion: true,
      dateProvider: function () { return new Date(2026, 6, 27, 12, 0, 0); },
      challengeRandom: function () { return 0; },
      ledgerStorage: militaryLedgerSeed({
        daily: {
          dateKey: '2026-07-27',
          challengeId: 'daily-lines-20',
          progress: 0,
          completed: false
        }
      }),
      endlessPreferenceStorage: militaryStorage
    });
    app.startMode('endless', { showRules: false });
    completeFiveLineOrder(win, app);
    var militaryAfter = app.getSnapshot().military;
    assert('军功无尽保留临场军令、奖励与音效',
      /^endless-/.test(militaryAfter.runTaskId || '') &&
      militaryAfter.runCompleted === true &&
      militaryAfter.rewardQueue.presentedTypes.indexOf('run') !== -1 &&
      militaryAfter.soundEvents.indexOf('run') !== -1);

    var storyPreferenceStorage = createMemoryStorage({
      'dual-mode-endless-military-enabled:v1': 'false'
    });
    app.destroy();
    app = replaceApp(win, {
      autoLoop: false,
      random: function () { return 0; },
      reducedMotion: true,
      dateProvider: function () { return new Date(2026, 6, 27, 12, 0, 0); },
      challengeRandom: function () { return 0; },
      endlessPreferenceStorage: storyPreferenceStorage
    });
    app.startMode('story', { showRules: false });
    doc.getElementById('dialogue-confirm').click();
    completeFiveLineOrder(win, app);
    var storyAfter = app.getSnapshot().military;
    assert('剧情模式不受无尽纯净偏好影响',
      /^story-/.test(storyAfter.runTaskId || '') &&
      storyAfter.achievementsEnabled === true &&
      storyAfter.runCompleted === true);
  }

  function testLedgerStore() {
    var Ledger = window.TetrisMilitaryLedgerStore;
    assert('军功存档模块已载入', Boolean(Ledger && Ledger.createLedgerStore && Ledger.applyChallengeOutcome));
    if (!Ledger) return;

    var initial = Ledger.createInitialLedger();
    assert('初始军功册包含版本、空印记、四枚未授勋章和零统计',
      initial.version === 1 && initial.seals.dates.length === 0 && initial.seals.total === 0 &&
      initial.medals.formation.count === 0 && initial.medals.formation.tier === 'none' &&
      initial.medals.survivor.count === 0 && initial.medals.survivor.tier === 'none' &&
      initial.medals.strategist.count === 0 && initial.medals.strategist.tier === 'none' &&
      initial.medals.guardian.count === 0 && initial.medals.guardian.tier === 'none' &&
      initial.unlocks.collections.length === 0 && initial.unlocks.titles.length === 0 &&
      initial.unlocks.badges.length === 0 && initial.unlocks.effects.length === 0 &&
      initial.stats.piecesLocked === 0 && initial.stats.lines === 0 && initial.stats.tetrises === 0 &&
      initial.stats.hardDropPoints === 0 && initial.stats.bestCombo === 0 &&
      initial.stats.perfectClears === 0 && initial.stats.dangerClears === 0 &&
      initial.stats.highestLevel === 1 && initial.stats.validRuns === 0);

    var legal = Ledger.createInitialLedger();
    legal.daily = { dateKey: '2026-07-27', challengeId: 'daily-lines-20', progress: 19, completed: false };
    legal.seals = { dates: ['2026-07-26'], total: 1 };
    legal.medals.formation = { count: 5, tier: 'bronze' };
    legal.unlocks.collections = ['collection-aurora-tower'];
    legal.stats = { piecesLocked: 4, lines: 8, tetrises: 1, hardDropPoints: 16, bestCombo: 3, perfectClears: 1, dangerClears: 0, highestLevel: 2, validRuns: 1 };
    legal.completedKeys = ['run:round-trip:endless-lines-5'];
    var roundTripStorage = createMemoryStorage();
    Ledger.createLedgerStore(roundTripStorage).save(legal);
    var restored = Ledger.createLedgerStore(roundTripStorage).getState();
    assert('合法军功册保存后可完整读取', JSON.stringify(restored) === JSON.stringify(legal));

    var malformed = Ledger.sanitizeLedger({
      daily: { dateKey: 7, challengeId: null, progress: -3, completed: 'yes' },
      seals: { dates: ['2026-07-27', '2026-07-27', 7], total: -10 },
      medals: { formation: { count: -1, tier: 'gold' }, survivor: { count: NaN, tier: 'bronze' }, unknown: { count: 99, tier: 'gold' } },
      unlocks: { collections: ['collection-aurora-tower', 'collection-aurora-tower', 'unknown'], titles: ['unknown'], badges: ['menu-palace-seal', 'unknown'], effects: ['effect-imperial-glow', 'unknown'], activeEffect: 'unknown' },
      stats: { piecesLocked: -1, lines: NaN, tetrises: 2, hardDropPoints: -2, bestCombo: -3, perfectClears: 1, dangerClears: -4, highestLevel: -5, validRuns: -6 },
      completedKeys: ['daily:2026-07-27:daily-lines-20', 'daily:2026-07-27:daily-lines-20', 9]
    });
    assert('缺失和非法字段会被收敛到版本一合法值',
      malformed.version === 1 && malformed.daily.dateKey === '' && malformed.daily.challengeId === '' && malformed.daily.progress === 0 && malformed.daily.completed === false &&
      JSON.stringify(malformed.seals.dates) === JSON.stringify(['2026-07-27']) && malformed.seals.total === 1 &&
      malformed.medals.formation.count === 0 && malformed.medals.formation.tier === 'none' && malformed.medals.survivor.count === 0 &&
      JSON.stringify(malformed.unlocks.collections) === JSON.stringify(['collection-aurora-tower']) && malformed.unlocks.titles.length === 0 &&
      JSON.stringify(malformed.unlocks.badges) === JSON.stringify(['menu-palace-seal']) && JSON.stringify(malformed.unlocks.effects) === JSON.stringify(['effect-imperial-glow']) && malformed.unlocks.activeEffect === '' &&
      malformed.stats.piecesLocked === 0 && malformed.stats.lines === 0 && malformed.stats.tetrises === 2 && malformed.stats.hardDropPoints === 0 && malformed.stats.bestCombo === 0 && malformed.stats.perfectClears === 1 && malformed.stats.dangerClears === 0 && malformed.stats.highestLevel === 1 && malformed.stats.validRuns === 0 &&
      JSON.stringify(malformed.completedKeys) === JSON.stringify(['daily:2026-07-27:daily-lines-20']));
    var corruptDates = Ledger.sanitizeLedger({
      daily: { dateKey: '2026-02-29', challengeId: 'daily-lines-20', progress: 19, completed: true },
      seals: {
        dates: [
          '2024-02-29', '2026-02-29', '2026-04-31', '2026-13-01',
          '2026-00-10', 'not-a-date', '2026-7-27', 20260727, new String('2026-07-27')
        ]
      }
    });
    assert('日期字段只接受真实且格式严格的本地日历日期',
      corruptDates.daily.dateKey === '' &&
      corruptDates.daily.challengeId === '' &&
      corruptDates.daily.progress === 0 &&
      corruptDates.daily.completed === false &&
      JSON.stringify(corruptDates.seals.dates) === JSON.stringify(['2024-02-29']) &&
      corruptDates.seals.total === 1);
    [
      { dateKey: '2026-07-27', challengeId: '', progress: 9, completed: true },
      { dateKey: '', challengeId: 'daily-lines-20', progress: 9, completed: true }
    ].forEach(function (dailyValue, index) {
      var inconsistent = Ledger.sanitizeLedger({ daily: dailyValue }).daily;
      assert('不一致今日密令状态 ' + (index + 1) + ' 会完整归零',
        inconsistent.dateKey === '' &&
        inconsistent.challengeId === '' &&
        inconsistent.progress === 0 &&
        inconsistent.completed === false);
    });
    [1, 'true', 'yes', {}, []].forEach(function (completedValue) {
      var strictCompleted = Ledger.sanitizeLedger({
        daily: {
          dateKey: '2026-07-27',
          challengeId: 'daily-lines-20',
          progress: 20,
          completed: completedValue
        }
      }).daily;
      assert('今日完成只接受布尔 true：' + String(completedValue),
        strictCompleted.completed === false);
    });
    var malformedStorage = createMemoryStorage();
    malformedStorage.setItem(Ledger.STORAGE_KEY, '{bad json');
    var malformedStore = Ledger.createLedgerStore(malformedStorage);
    assert('损坏的 JSON 不会泄漏异常且回退初始册', malformedStore.getState().version === 1 && malformedStore.getState().seals.total === 0 && malformedStore.isPersistent() === false);

    var legacy = Ledger.sanitizeLedger({ version: 0, seals: ['2026-07-27'] });
    assert('旧版印记数组迁移到版本一', legacy.version === 1 && JSON.stringify(legacy.seals.dates) === JSON.stringify(['2026-07-27']) && legacy.seals.total === 1);

    var readFailure = Ledger.createLedgerStore({ getItem: function () { throw new Error('read blocked'); }, setItem: function () {} });
    assert('读取存储失败后使用会话内存', readFailure.isPersistent() === false && readFailure.getState().version === 1);
    var writeFailure = Ledger.createLedgerStore({ getItem: function () { return null; }, setItem: function () { throw new Error('write blocked'); } });
    writeFailure.save(legal);
    assert('写入存储失败后保留会话内存', writeFailure.isPersistent() === false && writeFailure.getState().stats.lines === 8);

    function fullDelta(fields) {
      return Object.assign({ piecesLocked: 0, lines: 0, tetrises: 0, hardDropPoints: 0, bestCombo: 0, perfectClears: 0, dangerClears: 0, highestLevel: 1, validRuns: 0 }, fields || {});
    }
    function dailyInput(key, dateKey) {
      return {
        dateKey: dateKey || '2026-07-27',
        daily: { dateKey: dateKey || '2026-07-27', challengeId: 'daily-lines-20', progress: 20, completed: true },
        completions: [{ key: key, scope: 'daily', taskId: 'daily-lines-20', category: null }],
        statsDelta: fullDelta({ lines: 2, bestCombo: 3, highestLevel: 2 })
      };
    }
    function runInput(key) {
      return {
        dateKey: '2026-07-27', daily: { dateKey: '2026-07-27', challengeId: 'daily-lines-20', progress: 0, completed: false },
        completions: [{ key: key, scope: 'run', taskId: 'endless-lines-5', category: 'formation' }],
        statsDelta: fullDelta()
      };
    }
    var invalidDateState = Ledger.createInitialLedger();
    invalidDateState.seals.dates = ['2026-02-27', '2026-02-28'];
    invalidDateState.seals.total = 2;
    var invalidDateStore = Ledger.createLedgerStore(createMemoryStorage());
    invalidDateStore.save(invalidDateState);
    var invalidDateKey = 'daily:invalid-date:daily-lines-20';
    var invalidDateResult = invalidDateStore.commit(dailyInput(invalidDateKey, '2026-02-29'));
    var invalidDateAfter = invalidDateStore.getState();
    assert('非法日期完成不会写入印章、完成键、奖励或里程碑',
      invalidDateAfter.seals.total === 2 &&
      invalidDateAfter.completedKeys.indexOf(invalidDateKey) === -1 &&
      invalidDateAfter.unlocks.collections.indexOf('collection-aurora-tower') === -1 &&
      invalidDateResult.rewards.length === 0);
    var correctedDateResult = invalidDateStore.commit(dailyInput(invalidDateKey, '2026-03-01'));
    var correctedDateAfter = invalidDateStore.getState();
    assert('非法日期未占用完成键且修正日期可准确结算一次',
      correctedDateAfter.seals.total === 3 &&
      correctedDateAfter.seals.dates.indexOf('2026-03-01') !== -1 &&
      correctedDateAfter.completedKeys.filter(function (key) { return key === invalidDateKey; }).length === 1 &&
      correctedDateAfter.unlocks.collections.indexOf('collection-aurora-tower') !== -1 &&
      JSON.stringify(correctedDateResult.rewards.map(function (reward) { return reward.type; })) === JSON.stringify(['daily', 'unlock']));
    var unreconciledMilestoneState = Ledger.createInitialLedger();
    unreconciledMilestoneState.seals.dates = ['2026-02-26', '2026-02-27', '2026-02-28'];
    unreconciledMilestoneState.seals.total = 3;
    var unreconciledMilestoneStore = Ledger.createLedgerStore(createMemoryStorage());
    unreconciledMilestoneStore.save(unreconciledMilestoneState);
    var rejectedMilestoneKey = 'daily:rejected-milestone:daily-lines-20';
    var rejectedMilestoneResult = unreconciledMilestoneStore.commit(
      dailyInput(rejectedMilestoneKey, '2026-02-29')
    );
    var rejectedMilestoneAfter = unreconciledMilestoneStore.getState();
    assert('非法日期完成不会顺带补发既有门槛的里程碑',
      rejectedMilestoneAfter.completedKeys.indexOf(rejectedMilestoneKey) === -1 &&
      rejectedMilestoneAfter.unlocks.collections.indexOf('collection-aurora-tower') === -1 &&
      rejectedMilestoneResult.rewards.length === 0);
    var aliasStore = Ledger.createLedgerStore(createMemoryStorage());
    var savedCopy = aliasStore.save(legal);
    savedCopy.daily.progress = 999;
    savedCopy.stats.lines = 999;
    savedCopy.completedKeys.push('external:save');
    var stateAfterSaveMutation = aliasStore.getState();
    assert('save 返回值与内部军功状态完全隔离',
      stateAfterSaveMutation.daily.progress === 19 &&
      stateAfterSaveMutation.stats.lines === 8 &&
      stateAfterSaveMutation.completedKeys.indexOf('external:save') === -1);
    var committedCopy = aliasStore.commit(runInput('run:alias:commit'));
    committedCopy.state.medals.formation.count = 999;
    committedCopy.state.unlocks.collections.push('external-commit');
    var stateAfterCommitMutation = aliasStore.getState();
    assert('commit 返回状态与内部军功状态完全隔离',
      stateAfterCommitMutation.medals.formation.count === 6 &&
      stateAfterCommitMutation.unlocks.collections.indexOf('external-commit') === -1);
    var effectAliasState = Ledger.createInitialLedger();
    effectAliasState.unlocks.effects = ['effect-imperial-glow'];
    aliasStore.save(effectAliasState);
    var effectCopy = aliasStore.setActiveEffect('effect-imperial-glow');
    effectCopy.unlocks.activeEffect = '';
    effectCopy.unlocks.effects.length = 0;
    var stateAfterEffectMutation = aliasStore.getState();
    assert('setActiveEffect 返回值与内部军功状态完全隔离',
      stateAfterEffectMutation.unlocks.activeEffect === 'effect-imperial-glow' &&
      JSON.stringify(stateAfterEffectMutation.unlocks.effects) === JSON.stringify(['effect-imperial-glow']));

    var idempotent = Ledger.createLedgerStore(createMemoryStorage());
    idempotent.commit(dailyInput('daily:2026-07-27:daily-lines-20'));
    idempotent.commit(dailyInput('daily:2026-07-27:daily-lines-20'));
    assert('重复今日完成只增加一枚印记且统计按事件合并', idempotent.getState().seals.total === 1 && idempotent.getState().stats.lines === 4 && idempotent.getState().stats.bestCombo === 3 && idempotent.getState().stats.highestLevel === 2);
    idempotent.commit(runInput('run:one:endless-lines-5'));
    idempotent.commit(runInput('run:one:endless-lines-5'));
    assert('重复本局完成只增加一次勋章', idempotent.getState().medals.formation.count === 1);

    var lifetimeReplay = Ledger.createLedgerStore(createMemoryStorage());
    var earliestDaily = dailyInput('daily:earliest:daily-lines-20', '2026-01-01');
    var earliestRun = runInput('run:earliest:endless-lines-5');
    lifetimeReplay.commit(earliestDaily);
    lifetimeReplay.commit(earliestRun);
    for (var replayIndex = 0; replayIndex < 513; replayIndex += 1) {
      var replayDate = new Date(Date.UTC(2024, 0, 1 + replayIndex)).toISOString().slice(0, 10);
      lifetimeReplay.commit(dailyInput('daily:later:' + replayIndex, replayDate));
      lifetimeReplay.commit(runInput('run:later:' + replayIndex));
    }
    var beforeReplay = lifetimeReplay.getState();
    var dailyReplay = lifetimeReplay.commit(earliestDaily);
    var runReplay = lifetimeReplay.commit(earliestRun);
    var afterReplay = lifetimeReplay.getState();
    assert('超过 512 条完成记录后仍拒绝最早的今日重放',
      beforeReplay.seals.total === 514 && afterReplay.seals.total === 514 && dailyReplay.rewards.length === 0);
    assert('超过 512 条完成记录后仍拒绝最早的本局重放',
      beforeReplay.medals.formation.count === 514 && afterReplay.medals.formation.count === 514 && runReplay.rewards.length === 0 && afterReplay.completedKeys.length === 1028);
    var scanBudgetStore = Ledger.createLedgerStore(createMemoryStorage());
    scanBudgetStore.save(beforeReplay);
    var originalArrayForEach = Array.prototype.forEach;
    var permanentHistoryScans = 0;
    var scanBudgetResult;
    try {
      Array.prototype.forEach = function (callback, thisArg) {
        if (this.length >= 1028 && typeof this[0] === 'string' && this[0].indexOf('daily:') === 0) {
          permanentHistoryScans += 1;
        }
        return originalArrayForEach.call(this, callback, thisArg);
      };
      scanBudgetResult = scanBudgetStore.commit(runInput('run:scan-budget:endless-lines-5'));
    } finally {
      Array.prototype.forEach = originalArrayForEach;
    }
    assert('提交不会丢弃 save 已生成的永久历史安全副本后再次复制',
      permanentHistoryScans === 4 &&
      scanBudgetResult.state.completedKeys.length === 1029 &&
      scanBudgetStore.getState().completedKeys.length === 1029);

    [
      { count: 4, tier: 'bronze', key: 'run:tier:5' },
      { count: 14, tier: 'silver', key: 'run:tier:15' },
      { count: 39, tier: 'gold', key: 'run:tier:40' }
    ].forEach(function (boundary) {
      var boundaryState = Ledger.createInitialLedger();
      boundaryState.medals.formation.count = boundary.count;
      boundaryState.medals.formation.tier = boundary.count === 4 ? 'none' : boundary.count === 14 ? 'bronze' : 'silver';
      var rewarded = Ledger.applyChallengeOutcome(boundaryState, runInput(boundary.key));
      var medals = rewarded.rewards.filter(function (reward) { return reward.type === 'medal'; });
      assert('第 ' + (boundary.count + 1) + ' 枚方阵勋章授予一次 ' + boundary.tier + ' 阶',
        rewarded.state.medals.formation.count === boundary.count + 1 && rewarded.state.medals.formation.tier === boundary.tier && medals.length === 1 && medals[0].tier === boundary.tier);
    });

    [
      { dates: ['2026-07-01', '2026-07-02'], dateKey: '2026-07-03', id: 'collection-aurora-tower', kind: 'collection' },
      { dates: ['2026-07-01', '2026-07-02', '2026-07-03', '2026-07-04', '2026-07-05', '2026-07-06'], dateKey: '2026-07-07', id: 'title-white-night-watch', kind: 'title' },
      { dates: ['2026-07-01', '2026-07-02', '2026-07-03', '2026-07-04', '2026-07-05', '2026-07-06', '2026-07-07', '2026-07-08', '2026-07-09', '2026-07-10', '2026-07-11', '2026-07-12', '2026-07-13'], dateKey: '2026-07-14', id: 'menu-palace-seal', kind: 'badge' },
      { dates: ['2026-07-01', '2026-07-02', '2026-07-03', '2026-07-04', '2026-07-05', '2026-07-06', '2026-07-07', '2026-07-08', '2026-07-09', '2026-07-10', '2026-07-11', '2026-07-12', '2026-07-13', '2026-07-14', '2026-07-15', '2026-07-16', '2026-07-17', '2026-07-18', '2026-07-19', '2026-07-20', '2026-07-21', '2026-07-22', '2026-07-23', '2026-07-24', '2026-07-25', '2026-07-26', '2026-07-27', '2026-07-28', '2026-07-29'], dateKey: '2026-07-30', id: 'effect-imperial-glow', kind: 'effect' }
    ].forEach(function (milestone, index) {
      var milestoneState = Ledger.createInitialLedger();
      milestoneState.seals.dates = milestone.dates;
      milestoneState.seals.total = milestone.dates.length;
      if (index > 0) milestoneState.unlocks.collections = ['collection-aurora-tower'];
      if (index > 1) milestoneState.unlocks.titles = ['title-white-night-watch'];
      if (index > 2) milestoneState.unlocks.badges = ['menu-palace-seal'];
      var unlocked = Ledger.applyChallengeOutcome(milestoneState, dailyInput('daily:milestone:' + index, milestone.dateKey));
      var rewards = unlocked.rewards.filter(function (reward) { return reward.type === 'unlock'; });
      assert('第 ' + (milestone.dates.length + 1) + ' 枚印记只解锁 ' + milestone.id,
        rewards.length === 1 && rewards[0].id === milestone.id && rewards[0].kind === milestone.kind && unlocked.state.unlocks[milestone.kind + 's'].indexOf(milestone.id) !== -1);
    });
  }

  async function run() {
    if (group === 'hard-drop' || group === 'all') await testHardDrop();
    if (group === 'layout' || group === 'all') {
      await testViewport(390, 844);
      await testViewport(375, 667);
      await testResponsiveMatrix();
    }
    if (group === 'drawer' || group === 'all') await testShortScreenDrawer();
    if (group === 'ledger-ui' || group === 'all') await testLedgerUI();
    if (group === 'military' || group === 'all') await testMilitaryIntegration();
    if (group === 'challenge-core' || group === 'all') {
      testChallengeSelection();
      testChallengeEvents();
    }
    if (group === 'ledger-store' || group === 'all') testLedgerStore();
    if (group === 'endless-achievements' || group === 'all') {
      testEndlessAchievementPreference();
      await testEndlessAchievementChoice();
    }
    if (group === 'legacy' || group === 'all') {
      await testWhiteNightModeBoundary();
      await testLegacyFeatureSmoke();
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
