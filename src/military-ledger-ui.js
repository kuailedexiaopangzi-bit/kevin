(function (global) {
  'use strict';

  var TAB_IDS = ['overview', 'medals', 'archive'];
  var MEDAL_KEYS = ['formation', 'survivor', 'strategist', 'guardian'];
  var MEDAL_LABELS = {
    formation: '方阵大师',
    survivor: '极地幸存者',
    strategist: '宫廷谋士',
    guardian: '冬宫守护者'
  };
  var TIER_LABELS = { none: '未授勋', bronze: '铜', silver: '银', gold: '金' };
  var MILESTONE_PRESENTATION = {
    'collection-aurora-tower': { artId: 'collection-aurora-tower', title: '极光钟楼', description: '三枚军功印章纪念小画' },
    'title-white-night-watch': { artId: 'collection-white-night-watch', title: '白夜守望者', description: '七枚军功印章称号' },
    'menu-palace-seal': { artId: 'collection-amber-seal', title: '琥珀军功印', description: '十四枚军功印章菜单徽记' },
    'effect-imperial-glow': { artId: 'collection-palace-dawn-emblem', title: '帝国晨辉', description: '三十枚军功印章方块光效' }
  };
  var ARCHIVE_ITEMS = [
    { key: 'collections', id: 'collection-aurora-tower', threshold: 3 },
    { key: 'titles', id: 'title-white-night-watch', threshold: 7 },
    { key: 'badges', id: 'menu-palace-seal', threshold: 14 },
    { key: 'effects', id: 'effect-imperial-glow', threshold: 30 }
  ];

  function createPresenter(documentRef) {
    function byId(id) { return documentRef.getElementById(id); }
    var nodes = {
      menu: byId('menu-screen'),
      game: byId('game-screen'),
      dailyCard: byId('daily-order-card'),
      dailyTitle: byId('daily-order-title'),
      dailyDescription: byId('daily-order-description'),
      dailyProgress: byId('daily-order-progress'),
      dailyBar: byId('daily-order-bar'),
      ledgerOpen: byId('ledger-open'),
      ledgerOpenSummary: byId('ledger-open-summary'),
      menuBadge: byId('menu-palace-badge'),
      ledger: byId('ledger-screen'),
      ledgerBack: byId('ledger-back'),
      ledgerDate: byId('ledger-date'),
      activeTitle: byId('ledger-active-title'),
      nextSealTarget: byId('ledger-next-seal-target'),
      overviewContent: byId('ledger-overview-content'),
      medalsList: byId('ledger-medals-list'),
      archiveGrid: byId('ledger-archive-grid'),
      effectToggle: byId('ledger-effect-toggle'),
      runCard: byId('run-order-card'),
      runTitle: byId('run-order-title'),
      runDescription: byId('run-order-description'),
      runProgress: byId('run-order-progress'),
      runBar: byId('run-order-bar'),
      feedback: byId('military-feedback'),
      feedbackTitle: byId('military-feedback-title'),
      feedbackDetail: byId('military-feedback-detail'),
      tabs: {},
      panels: {}
    };
    TAB_IDS.forEach(function (id) {
      nodes.tabs[id] = byId('ledger-tab-' + id);
      nodes.panels[id] = byId('ledger-panel-' + id);
    });

    var activeTab = 'overview';
    var destroyed = false;
    var unbindNavigation = function () {};

    function safeNumber(value) {
      var number = Number(value);
      return Number.isFinite(number) && number > 0 ? number : 0;
    }

    function progressRatio(model) {
      var target = safeNumber(model && model.target);
      if (!target) return 0;
      return Math.max(0, Math.min(1, safeNumber(model.progress) / target));
    }

    function setProgress(bar, progress, target, ratio) {
      if (!bar) return;
      bar.style.setProperty('--progress', String(ratio));
      bar.setAttribute('aria-valuemin', '0');
      bar.setAttribute('aria-valuemax', String(target));
      bar.setAttribute('aria-valuenow', String(Math.min(progress, target)));
    }

    function setText(node, value) {
      if (node) node.textContent = value == null ? '' : String(value);
    }

    function clearChildren(node) {
      if (!node) return;
      while (node.firstChild) node.removeChild(node.firstChild);
    }

    function appendTextElement(parent, tagName, className, text) {
      var element = documentRef.createElement(tagName);
      if (className) element.className = className;
      element.textContent = text;
      parent.appendChild(element);
      return element;
    }

    function renderMenu(model) {
      if (destroyed) return;
      var view = model || {};
      var progress = safeNumber(view.progress);
      var target = safeNumber(view.target);
      setText(nodes.dailyTitle, view.title || '等待密令');
      setText(nodes.dailyDescription, view.description || '今日军令正在校准。');
      setText(nodes.dailyProgress, (view.completed ? '完成 · ' : '') + progress + ' / ' + target);
      setProgress(nodes.dailyBar, progress, target, progressRatio(view));
      if (nodes.dailyCard) nodes.dailyCard.classList.toggle('is-complete', Boolean(view.completed));
      setText(nodes.ledgerOpenSummary, safeNumber(view.seals) + ' 枚军功印记');
      var badgeActive = view.activeBadge === 'menu-palace-seal';
      if (nodes.menuBadge) nodes.menuBadge.hidden = !badgeActive;
      if (nodes.ledgerOpen) nodes.ledgerOpen.classList.toggle('has-palace-badge', badgeActive);
    }

    function renderRun(model) {
      if (destroyed || !nodes.runCard) return;
      if (!model) {
        nodes.runCard.hidden = true;
        return;
      }
      var progress = safeNumber(model.progress);
      var target = safeNumber(model.target);
      setText(nodes.runTitle, model.title || '临场军令');
      setText(nodes.runDescription, model.description || '');
      setText(nodes.runProgress, (model.completed ? '已完成 · ' : '') + progress + ' / ' + target);
      setProgress(nodes.runBar, progress, target, progressRatio(model));
      nodes.runCard.dataset.mode = model.mode || '';
      nodes.runCard.classList.toggle('is-complete', Boolean(model.completed));
      nodes.runCard.hidden = false;
    }

    function nextMedalCopy(tier, count) {
      if (tier === 'gold') return '已达最高等级';
      if (tier === 'silver') return '下一等级：金 · ' + count + ' / 40';
      if (tier === 'bronze') return '下一等级：银 · ' + count + ' / 15';
      return '下一等级：铜 · ' + count + ' / 5';
    }

    function renderOverview(model) {
      clearChildren(nodes.overviewContent);
      if (!nodes.overviewContent) return;
      var daily = model.daily || {};
      var seals = model.seals || {};
      var unlocks = model.unlocks || {};
      var unlockedCount = ['collections', 'titles', 'badges', 'effects'].reduce(function (total, key) {
        return total + (Array.isArray(unlocks[key]) ? unlocks[key].length : 0);
      }, 0);
      var cards = [
        {
          label: '今日密令',
          title: daily.title || '等待密令',
          detail: (daily.completed ? '已完成 · ' : '') + safeNumber(daily.progress) + ' / ' + safeNumber(daily.target)
        },
        { label: '军功印记', title: safeNumber(seals.total) + ' 枚', detail: '无需连续完成，永久累计' },
        { label: '收藏进度', title: unlockedCount + ' / ' + ARCHIVE_ITEMS.length, detail: '称号、徽记与视觉收藏' },
        { label: '最近军功', title: model.recentReward || '尚无新授勋', detail: '完成军令后会在此记录' }
      ];
      cards.forEach(function (card) {
        var article = documentRef.createElement('article');
        article.className = 'ledger-summary-card';
        appendTextElement(article, 'span', 'ledger-card-label', card.label);
        appendTextElement(article, 'strong', '', card.title);
        appendTextElement(article, 'p', '', card.detail);
        nodes.overviewContent.appendChild(article);
      });
    }

    function renderMedals(model) {
      clearChildren(nodes.medalsList);
      if (!nodes.medalsList) return;
      var medals = model.medals || {};
      MEDAL_KEYS.forEach(function (key) {
        var medal = medals[key] || {};
        var count = safeNumber(medal.count);
        var tier = Object.prototype.hasOwnProperty.call(TIER_LABELS, medal.tier) ? medal.tier : 'none';
        var article = documentRef.createElement('article');
        article.className = 'ledger-medal-card tier-' + tier;
        appendTextElement(article, 'span', 'ledger-medal-mark', TIER_LABELS[tier]);
        appendTextElement(article, 'h2', '', MEDAL_LABELS[key]);
        appendTextElement(article, 'strong', '', count + ' 项军令');
        appendTextElement(article, 'p', '', nextMedalCopy(tier, count));
        nodes.medalsList.appendChild(article);
      });
    }

    function renderArchive(model) {
      clearChildren(nodes.archiveGrid);
      if (!nodes.archiveGrid) return;
      var unlocks = model.unlocks || {};
      var chapters = Array.isArray(model.chapters) ? model.chapters : [];
      chapters.forEach(function (chapter) {
        var unlocked = Boolean(chapter.unlocked);
        var article = documentRef.createElement('article');
        var art = documentRef.createElement('div');
        article.className = 'ledger-archive-card archive-chapter' + (unlocked ? ' is-unlocked' : ' is-locked');
        if (unlocked) article.dataset.archiveId = chapter.id || '';
        else article.dataset.chapterThreshold = String(chapter.threshold || '');
        art.className = 'ledger-archive-art' + (unlocked ? ' reward-art' : ' is-silhouette');
        art.setAttribute('role', 'img');
        if (unlocked) {
          art.dataset.artId = chapter.artId || '';
          art.setAttribute('aria-label', (chapter.title || '剧情收藏') + '小画');
        } else {
          art.setAttribute('aria-label', '未解锁剧情收藏剪影');
        }
        article.appendChild(art);
        appendTextElement(article, 'span', 'ledger-card-label', unlocked ? '剧情收藏' : '剧情档案封印');
        appendTextElement(article, 'strong', '', unlocked ? (chapter.title || '未命名收藏') : '尚未揭晓');
        appendTextElement(article, 'p', '', unlocked
          ? (chapter.description || '')
          : '推进至第 ' + safeNumber(chapter.threshold) + ' 章解锁');
        nodes.archiveGrid.appendChild(article);
      });
      ARCHIVE_ITEMS.forEach(function (item) {
        var list = Array.isArray(unlocks[item.key]) ? unlocks[item.key] : [];
        var unlocked = list.indexOf(item.id) !== -1;
        var presentation = MILESTONE_PRESENTATION[item.id];
        var article = documentRef.createElement('article');
        var art = documentRef.createElement('div');
        article.className = 'ledger-archive-card' + (unlocked ? ' is-unlocked' : ' is-locked');
        if (unlocked) article.dataset.archiveId = item.id;
        else article.dataset.threshold = String(item.threshold);
        art.className = 'ledger-archive-art ledger-collection-art' + (unlocked ? '' : ' is-silhouette');
        art.setAttribute('role', 'img');
        if (unlocked) {
          art.dataset.artId = presentation.artId;
          art.setAttribute('aria-label', presentation.title + '收藏小画');
        } else {
          art.setAttribute('aria-label', item.threshold + ' 枚军功印章收藏剪影');
        }
        article.appendChild(art);
        appendTextElement(article, 'span', 'ledger-card-label', unlocked ? '已解锁' : '秘密档案封印');
        appendTextElement(article, 'strong', '', unlocked ? presentation.title : '尚未揭晓');
        appendTextElement(article, 'p', '', unlocked
          ? presentation.description
          : item.threshold + ' 枚军功印章解锁');
        nodes.archiveGrid.appendChild(article);
      });
      renderEffectToggle(unlocks);
    }

    function renderEffectToggle(unlocks) {
      if (nodes.effectToggle) {
        var effectUnlocked = Array.isArray(unlocks.effects) && unlocks.effects.indexOf('effect-imperial-glow') !== -1;
        var effectActive = effectUnlocked && unlocks.activeEffect === 'effect-imperial-glow';
        nodes.effectToggle.hidden = !effectUnlocked;
        nodes.effectToggle.disabled = !effectUnlocked;
        nodes.effectToggle.setAttribute('aria-pressed', String(effectActive));
        nodes.effectToggle.textContent = '帝国晨辉：' + (effectActive ? '开启' : '关闭');
      }
    }

    function renderLedger(model) {
      if (destroyed) return;
      var view = model || {};
      setText(nodes.ledgerDate, view.dateKey ? '本地日期 · ' + view.dateKey : '本地军功档案');
      var activeTitle = MILESTONE_PRESENTATION[view.activeTitle];
      setText(nodes.activeTitle, activeTitle ? activeTitle.title : '尚未授予');
      var sealTotal = safeNumber(view.seals && view.seals.total);
      var nextMilestone = null;
      for (var index = 0; index < ARCHIVE_ITEMS.length; index += 1) {
        if (sealTotal < ARCHIVE_ITEMS[index].threshold) {
          nextMilestone = ARCHIVE_ITEMS[index];
          break;
        }
      }
      setText(nodes.nextSealTarget, nextMilestone
        ? nextMilestone.threshold + ' 枚军功印章'
        : '全部里程碑已解锁');
      renderOverview(view);
      renderMedals(view);
      renderArchive(view);
      setActiveTab(TAB_IDS.indexOf(view.selectedTab) !== -1 ? view.selectedTab : activeTab);
    }

    function setActiveTab(id) {
      if (destroyed || TAB_IDS.indexOf(id) === -1) return activeTab;
      activeTab = id;
      TAB_IDS.forEach(function (tabId) {
        var selected = tabId === activeTab;
        var tab = nodes.tabs[tabId];
        var panel = nodes.panels[tabId];
        if (tab) {
          tab.setAttribute('aria-selected', String(selected));
          tab.setAttribute('tabindex', selected ? '0' : '-1');
        }
        if (panel) panel.hidden = !selected;
      });
      return activeTab;
    }

    function getActiveTab() { return activeTab; }

    function isLedgerOpen() {
      return Boolean(nodes.ledger && !nodes.ledger.hidden);
    }

    function showLedger() {
      if (destroyed || !nodes.ledger) return;
      if (nodes.menu) nodes.menu.hidden = true;
      nodes.ledger.hidden = false;
      if (documentRef.body) documentRef.body.dataset.surface = 'ledger';
      setActiveTab(activeTab);
      if (nodes.ledgerBack && nodes.ledgerBack.focus) nodes.ledgerBack.focus();
    }

    function hideLedger() {
      if (destroyed || !nodes.ledger) return;
      nodes.ledger.hidden = true;
      if (nodes.menu) nodes.menu.hidden = false;
      if (documentRef.body) delete documentRef.body.dataset.surface;
      if (nodes.ledgerOpen && nodes.ledgerOpen.focus) nodes.ledgerOpen.focus();
    }

    function bindNavigation(actions) {
      if (destroyed) return function () {};
      unbindNavigation();
      var callbacks = actions || {};
      var listeners = [];
      var cleaned = false;
      function listen(target, type, handler) {
        if (!target) return;
        target.addEventListener(type, handler);
        listeners.push({ target: target, type: type, handler: handler });
      }
      function closeLedger() {
        hideLedger();
        if (typeof callbacks.onClose === 'function') callbacks.onClose();
      }
      listen(nodes.ledgerOpen, 'click', function () {
        showLedger();
        if (typeof callbacks.onOpen === 'function') callbacks.onOpen();
      });
      listen(nodes.ledgerBack, 'click', closeLedger);
      listen(nodes.effectToggle, 'click', function () {
        if (typeof callbacks.onEffectToggle === 'function') callbacks.onEffectToggle();
      });
      TAB_IDS.forEach(function (id) {
        listen(nodes.tabs[id], 'click', function () { setActiveTab(id); });
        listen(nodes.tabs[id], 'keydown', function (event) {
          var index = TAB_IDS.indexOf(id);
          var next = null;
          if (event.key === 'ArrowRight') next = TAB_IDS[(index + 1) % TAB_IDS.length];
          if (event.key === 'ArrowLeft') next = TAB_IDS[(index + TAB_IDS.length - 1) % TAB_IDS.length];
          if (event.key === 'Home') next = TAB_IDS[0];
          if (event.key === 'End') next = TAB_IDS[TAB_IDS.length - 1];
          if (!next) return;
          event.preventDefault();
          setActiveTab(next);
          if (nodes.tabs[next] && nodes.tabs[next].focus) nodes.tabs[next].focus();
        });
      });
      listen(documentRef, 'keydown', function (event) {
        if ((event.key === 'Escape' || event.code === 'Escape') && nodes.ledger && !nodes.ledger.hidden) {
          event.preventDefault();
          closeLedger();
        }
      });
      unbindNavigation = function () {
        if (cleaned) return;
        cleaned = true;
        listeners.forEach(function (entry) {
          entry.target.removeEventListener(entry.type, entry.handler);
        });
        listeners = [];
      };
      return unbindNavigation;
    }

    function hideFeedback() {
      if (nodes.feedback) nodes.feedback.hidden = true;
    }

    function showFeedback(reward) {
      if (destroyed || !nodes.feedback) return;
      hideFeedback();
      var item = reward || {};
      var title = item.title;
      var detail = item.detail;
      if (!title && item.type === 'run') title = '临场军令完成';
      if (!title && item.type === 'daily') title = '今日密令完成';
      if (!title && item.type === 'medal') title = (MEDAL_LABELS[item.category] || '宫廷勋章') + ' · ' + (TIER_LABELS[item.tier] || '');
      if (!title && item.type === 'unlock') {
        var presentation = MILESTONE_PRESENTATION[item.id];
        title = presentation ? presentation.title + '已解锁' : '秘密档案已解锁';
        if (!detail && presentation) detail = presentation.description;
      }
      setText(nodes.feedbackTitle, title || '军功已记录');
      setText(nodes.feedbackDetail, detail || item.description || '');
      nodes.feedback.className = 'military-feedback reward-' + (item.type || 'notice');
      nodes.feedback.classList.toggle('is-reduced-motion', Boolean(item.reducedMotion));
      nodes.feedback.hidden = false;
    }

    function destroy() {
      if (destroyed) return;
      unbindNavigation();
      hideFeedback();
      if ((nodes.ledger && !nodes.ledger.hidden) ||
          (documentRef.body && documentRef.body.dataset.surface === 'ledger')) {
        hideLedger();
      }
      destroyed = true;
    }

    setActiveTab(activeTab);
    return {
      bindNavigation: bindNavigation,
      renderMenu: renderMenu,
      renderRun: renderRun,
      renderLedger: renderLedger,
      renderEffectToggle: renderEffectToggle,
      showLedger: showLedger,
      hideLedger: hideLedger,
      setActiveTab: setActiveTab,
      getActiveTab: getActiveTab,
      isLedgerOpen: isLedgerOpen,
      showFeedback: showFeedback,
      hideFeedback: hideFeedback,
      destroy: destroy
    };
  }

  global.TetrisMilitaryLedgerUI = { createPresenter: createPresenter };
}(typeof globalThis !== 'undefined' ? globalThis : this));
