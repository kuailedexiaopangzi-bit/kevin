(function (global) {
  'use strict';
  var Engine = global.TetrisEngine; var Story = global.TetrisStory; var Controller = global.TetrisController;
  var Modes = global.TetrisModeCore; var Records = global.TetrisScoreRecords; var EasterEggs = global.TetrisEasterEggs;
  var appNonceCounter = 0;
  var challengeEntropyCounter = 0;
  function createChallengeRandom(windowRef) {
    var lastFallbackTick = 0;
    return function () {
      var cryptoRef = windowRef && windowRef.crypto;
      try {
        if (cryptoRef && typeof cryptoRef.getRandomValues === 'function') {
          var values = new Uint32Array(1);
          cryptoRef.getRandomValues(values);
          return values[0] / 4294967296;
        }
      } catch (cryptoError) { /* fall through to clock entropy */ }
      var timeOrigin = windowRef && windowRef.performance && Number(windowRef.performance.timeOrigin);
      var highResolutionNow = windowRef && windowRef.performance && typeof windowRef.performance.now === 'function'
        ? Number(windowRef.performance.now())
        : NaN;
      var clock = Number.isFinite(timeOrigin) && Number.isFinite(highResolutionNow)
        ? timeOrigin + highResolutionNow
        : Date.now();
      var tick = Number.isFinite(clock) ? Math.floor(clock * 1000) : Date.now();
      lastFallbackTick = Math.max(lastFallbackTick + 1, tick);
      challengeEntropyCounter += 1;
      var mixed = (lastFallbackTick ^ Math.floor(lastFallbackTick / 4294967296) ^
        Math.imul(challengeEntropyCounter, 2654435761)) >>> 0;
      return mixed / 4294967296;
    };
  }
  function createRunIdNonce(windowRef, supplied) {
    if (typeof supplied === 'string' && supplied) return supplied;
    var cryptoRef = windowRef && windowRef.crypto;
    try {
      if (cryptoRef && typeof cryptoRef.randomUUID === 'function') return cryptoRef.randomUUID();
      if (cryptoRef && typeof cryptoRef.getRandomValues === 'function') {
        var bytes = new Uint32Array(4);
        cryptoRef.getRandomValues(bytes);
        return Array.prototype.map.call(bytes, function (value) {
          return value.toString(16).padStart(8, '0');
        }).join('');
      }
    } catch (cryptoError) { /* fall through to a non-game RNG */ }
    var timeOrigin = windowRef && windowRef.performance && Number(windowRef.performance.timeOrigin);
    var highResolutionNow = windowRef && windowRef.performance && typeof windowRef.performance.now === 'function'
      ? Number(windowRef.performance.now())
      : Date.now();
    appNonceCounter += 1;
    return String(Number.isFinite(timeOrigin) ? timeOrigin : Date.now()) + '-' +
      String(Number.isFinite(highResolutionNow) ? highResolutionNow : Date.now()) + '-' +
      String(Date.now()) + '-' + String(appNonceCounter);
  }
  function createApp(documentRef, windowRef, options) {
    var settings = options || {}; var random = settings.random || Math.random;
    var now = settings.now || function () { return windowRef.performance && windowRef.performance.now ? windowRef.performance.now() : Date.now(); };
    var autoLoop = settings.autoLoop !== false;
    var hardDropDuration = typeof settings.hardDropDuration === 'number' ? Math.max(0, settings.hardDropDuration) : 120;
    var reducedMotionOverride = typeof settings.reducedMotion === 'boolean' ? settings.reducedMotion : null;
    var storage = null; var storageAvailable = true;
    try { storage = windowRef.localStorage || null; storageAvailable = Boolean(storage); } catch (storageError) { storage = null; storageAvailable = false; }
    var scoreRecords = Records.createModeScoreRecords(storage);
    var Challenges = global.TetrisChallengeCore;
    var Ledger = global.TetrisMilitaryLedgerStore;
    var LedgerUI = global.TetrisMilitaryLedgerUI;
    var Preference = global.TetrisEndlessAchievementPreference;
    var endlessPreferenceStore = Preference.createStore(settings.endlessPreferenceStorage || storage);
    var endlessMilitaryPreference = endlessPreferenceStore.get();
    var pendingEndlessMilitaryPreference = endlessMilitaryPreference;
    var runAchievementsEnabled = false;
    var challengeRandom = typeof settings.challengeRandom === 'function'
      ? settings.challengeRandom
      : createChallengeRandom(windowRef);
    var runIdNonce = createRunIdNonce(windowRef, settings.runIdNonce);
    var dateProvider = typeof settings.dateProvider === 'function'
      ? settings.dateProvider
      : function () { return new Date(); };
    var ledgerStore = Ledger.createLedgerStore(settings.ledgerStorage || storage);
    var ledgerPresenter = LedgerUI.createPresenter(documentRef);
    var ledgerState = ledgerStore.getState();
    var imperialGlowEnabled = ledgerState.unlocks.activeEffect === 'effect-imperial-glow';
    var todayKey = '';
    var dailyChallenge = null;
    var runSerial = 0;
    var challengeTracker = null;
    var runEnded = true;
    var recentMilitaryReward = '';
    var militaryRewardQueue = [];
    var militaryFeedbackTimer = null;
    var militaryFeedbackActive = false;
    var militaryFeedbackReward = null;
    var militaryPresentedRewards = [];
    var militarySoundEvents = [];
    var ledgerCollectionsDirty = true;
    var REWARD_PRIORITY = { run: 0, daily: 1, medal: 2, unlock: 3 };
    var DEFAULT_MILITARY_FEEDBACK_DURATIONS = { run: 1200, daily: 1500, medal: 1700, unlock: 1700 };
    var suppliedFeedbackDurations = settings.militaryFeedbackDurations || {};
    var militaryEventStats = { itemEvents: 0, chapterEvents: 0, runEndedEvents: 0 };
    var unbindLedgerNavigation = function () {};
    function byId(id) { return documentRef.getElementById(id); }
    var ui = {
      menu: byId('menu-screen'), game: byId('game-screen'), endlessMode: byId('endless-mode'), storyMode: byId('story-mode'),
      worldName: byId('world-name'), chapterName: byId('chapter-name'), storyGoal: byId('story-goal'), storyDialoguePreview: byId('story-dialogue-preview'), goalProgress: byId('goal-progress'),
      storyPanel: byId('story-panel'), itemPanel: byId('item-panel'), itemDrawerToggle: byId('item-drawer-toggle'), itemClearance: byId('item-clearance'),
      itemHourglass: byId('item-hourglass'), itemSwap: byId('item-swap'), clearanceStatus: byId('clearance-status'),
      hourglassStatus: byId('hourglass-status'), swapStatus: byId('swap-status'), itemFeedback: byId('item-feedback'),
      itemFeedbackTitle: byId('item-feedback-title'), itemFeedbackDetail: byId('item-feedback-detail'), endingActions: byId('ending-actions'),
      endingContinue: byId('ending-continue'), endingSettle: byId('ending-settle'),
      score: byId('score'), level: byId('level'), lines: byId('lines'), nextCanvas: byId('next-canvas'), gameCanvas: byId('game-canvas'),
      pauseOverlay: byId('pause-overlay'), pause: byId('pause-btn'), restart: byId('restart-btn'), menuButton: byId('menu-btn'),
      rules: byId('rules-modal'), rulesWorldName: byId('rules-world-name'), rulesWorldObjective: byId('rules-world-objective'),
      rulesWorldSpecial: byId('rules-world-special'), rulesStoryAchievements: byId('rules-story-achievements'),
      rulesEndlessDetails: byId('rules-endless-details'), rulesEndlessDescription: byId('rules-endless-description'),
      rulesEndlessAchievementChoice: byId('rules-endless-achievement-choice'), endlessAchievementsPure: byId('endless-achievements-pure'),
      endlessAchievementsMilitary: byId('endless-achievements-military'),
      rulesClearToggle: byId('rules-clear-toggle'), rulesConfirm: byId('rules-confirm'),
      achievementReset: byId('achievement-reset-btn'), dialogue: byId('dialogue'),
      dialogueTitle: byId('dialogue-title'), dialogueText: byId('dialogue-text'), dialogueConfirm: byId('dialogue-confirm'),
      rewardSingle: byId('reward-single'), rewardArt: byId('reward-art'), rewardName: byId('reward-name'),
      rewardDescription: byId('reward-description'),
      gameOver: byId('game-over'), finalScore: byId('final-score'), gameOverRestart: byId('game-over-restart'),
      gameOverMenu: byId('game-over-menu'), live: byId('live-region'), storageWarning: byId('storage-warning'), bestChapter: byId('best-chapter'),
      globalBest: byId('global-best-score'), endlessBest: byId('endless-best-score'), storyBest: byId('story-best-score'),
      modeBest: byId('mode-best-score'), guinnessProgress: byId('guinness-game-progress'), guinnessStatus: byId('guinness-game-status'),
      easterEggBanner: byId('easter-egg-banner'), easterEggTitle: byId('easter-egg-title'), easterEggDetail: byId('easter-egg-detail')
    };
    var engine = new Engine.GameEngine({ random: random }); var storyState = null; var modeId = null; var mode = null;
    var itemState = Modes.createItemState();
    var paused = true; var pauseReason = 'menu'; var rulesOpen = false; var dialogueOpen = false; var endingOpen = false; var gameOver = false; var achievementClearEnabled = true;
    var itemDrawerOpen = false;
    var runState = EasterEggs.createRunState(); var easterEggTimer = null; var itemFeedbackTimer = null; var destroyed = false;
    var elapsedDrop = 0; var lastFrame = now(); var frameId = null; var audioContext = null; var hardDropAnimation = null;
    var highestChapter = Story.loadCampaignProgress(storage); var modalRestoreFocus = null;
    function syncStorageWarning() {
      if (ui.storageWarning) {
        ui.storageWarning.hidden = Boolean(storageAvailable && ledgerStore.isPersistent());
      }
    }
    syncStorageWarning();
    function guardAfterDestroy(handler) {
      return function () { if (destroyed) return; return handler.apply(this, arguments); };
    }
    function announce(message) { if (ui.live) ui.live.textContent = message; }
    function refreshDailyOrder() {
      var nextDateKey = Challenges.getLocalDateKey(dateProvider());
      var sameDate = ledgerState.daily.dateKey === nextDateKey;
      var storedDailyId = sameDate ? ledgerState.daily.challengeId : '';
      var nextDailyChallenge = Challenges.createDailyChallenge({
        dateKey: nextDateKey,
        catalogVersion: Challenges.DAILY_CATALOG_VERSION,
        storedId: storedDailyId
      });
      var sameTask = sameDate && ledgerState.daily.challengeId === nextDailyChallenge.id;
      todayKey = nextDateKey;
      dailyChallenge = nextDailyChallenge;
      if (!sameTask) {
        ledgerState.daily = {
          dateKey: todayKey,
          challengeId: dailyChallenge.id,
          progress: 0,
          completed: false
        };
        ledgerState = ledgerStore.save(ledgerState);
        syncStorageWarning();
        ledgerCollectionsDirty = true;
      }
      return dailyChallenge;
    }
    function buildChallengeProfile() {
      var stats = ledgerState.stats || {};
      return {
        endlessBest: scoreRecords.getModeBest('endless'),
        storyBest: scoreRecords.getModeBest('story'),
        highestChapter: Math.max(highestChapter, Story.loadCampaignProgress(storage)),
        highestLevel: stats.highestLevel,
        tetrises: stats.tetrises,
        bestCombo: stats.bestCombo,
        perfectClears: stats.perfectClears
      };
    }
    function rewardLabel(reward) {
      if (!reward) return '';
      if (reward.type === 'daily') return '今日密令完成';
      if (reward.type === 'run') return '临场军令完成';
      if (reward.type === 'medal') return reward.tier + ' · ' + reward.category;
      if (reward.type === 'unlock') return '秘密档案已解锁';
      return '军功已记录';
    }
    function militaryFeedbackDuration(type) {
      var supplied = Number(suppliedFeedbackDurations[type]);
      return Number.isFinite(supplied) && supplied >= 0
        ? supplied
        : DEFAULT_MILITARY_FEEDBACK_DURATIONS[type] || 1700;
    }
    function processMilitaryRewardQueue() {
      if (destroyed || militaryFeedbackActive || !militaryRewardQueue.length) return;
      var reward = militaryRewardQueue.shift();
      militaryFeedbackActive = true;
      militaryFeedbackReward = reward;
      militaryPresentedRewards.push(reward.type);
      recentMilitaryReward = rewardLabel(reward);
      ledgerCollectionsDirty = true;
      ledgerPresenter.showFeedback(Object.assign({}, reward, { reducedMotion: prefersReducedMotion() }));
      try { playMilitaryRewardSound(reward); } catch (audioError) { /* feedback always advances */ }
      var schedule = windowRef.setTimeout || global.setTimeout;
      if (!schedule) {
        ledgerPresenter.hideFeedback();
        militaryFeedbackActive = false;
        militaryFeedbackReward = null;
        processMilitaryRewardQueue();
        return;
      }
      militaryFeedbackTimer = schedule(guardAfterDestroy(function () {
        militaryFeedbackTimer = null;
        ledgerPresenter.hideFeedback();
        militaryFeedbackActive = false;
        militaryFeedbackReward = null;
        processMilitaryRewardQueue();
      }), militaryFeedbackDuration(reward.type));
    }
    function enqueueMilitaryRewards(rewards) {
      if (!Array.isArray(rewards) || !rewards.length) return;
      var batch = rewards.map(function (reward, index) {
        return { reward: Object.assign({}, reward), index: index };
      });
      batch.sort(function (left, right) {
        var leftPriority = Object.prototype.hasOwnProperty.call(REWARD_PRIORITY, left.reward.type) ? REWARD_PRIORITY[left.reward.type] : 99;
        var rightPriority = Object.prototype.hasOwnProperty.call(REWARD_PRIORITY, right.reward.type) ? REWARD_PRIORITY[right.reward.type] : 99;
        return leftPriority - rightPriority || left.index - right.index;
      });
      batch.forEach(function (entry) { militaryRewardQueue.push(entry.reward); });
      processMilitaryRewardQueue();
    }
    function clearPendingMilitaryFeedback() {
      if (militaryFeedbackTimer !== null) {
        var cancelFeedback = windowRef.clearTimeout || global.clearTimeout;
        if (cancelFeedback) cancelFeedback(militaryFeedbackTimer);
        militaryFeedbackTimer = null;
      }
      militaryRewardQueue = [];
      militaryFeedbackActive = false;
      militaryFeedbackReward = null;
      ledgerPresenter.hideFeedback();
    }
    function dailyDisplayProgress() {
      if (!dailyChallenge) return 0;
      var tracker = challengeTracker && challengeTracker.dailyDateKey === todayKey
        ? challengeTracker
        : { dailyProgress: ledgerState.daily.progress };
      return Challenges.getProgress(dailyChallenge, tracker);
    }
    function chapterArchive() {
      return Story.CAMPAIGN.chapters.map(function (chapter, index) {
        var reward = Story.getCampaignReward(index);
        if (!reward) return null;
        return {
          id: 'chapter-' + index,
          artId: reward.artId,
          title: reward.label,
          description: reward.description,
          unlocked: highestChapter >= index,
          threshold: index + 1
        };
      }).filter(Boolean);
    }
    function renderMilitaryUI(forceLedgerCollections) {
      if (!dailyChallenge) return;
      var dailyProgress = dailyDisplayProgress();
      var runChallenge = challengeTracker && challengeTracker.runChallenge;
      var unlocks = ledgerState.unlocks || {};
      ledgerPresenter.renderMenu({
        title: dailyChallenge.title,
        description: dailyChallenge.description,
        progress: dailyProgress,
        target: dailyChallenge.target,
        completed: ledgerState.daily.completed,
        seals: ledgerState.seals.total,
        activeBadge: unlocks.badges && unlocks.badges.length ? unlocks.badges[unlocks.badges.length - 1] : ''
      });
      ledgerPresenter.renderRun(modeId && runChallenge ? {
        title: runChallenge.title,
        description: runChallenge.description,
        progress: Challenges.getProgress(runChallenge, challengeTracker),
        target: runChallenge.target,
        completed: challengeTracker.runCompleted,
        mode: runChallenge.mode
      } : null);
      if (!forceLedgerCollections &&
          (!ledgerCollectionsDirty || !ledgerPresenter.isLedgerOpen())) return;
      ledgerPresenter.renderLedger({
        dateKey: todayKey,
        daily: {
          title: dailyChallenge.title,
          description: dailyChallenge.description,
          progress: dailyProgress,
          target: dailyChallenge.target,
          completed: ledgerState.daily.completed
        },
        seals: ledgerState.seals,
        medals: ledgerState.medals,
        unlocks: unlocks,
        chapters: chapterArchive(),
        activeTitle: unlocks.titles && unlocks.titles.length ? unlocks.titles[unlocks.titles.length - 1] : '',
        activeBadge: unlocks.badges && unlocks.badges.length ? unlocks.badges[unlocks.badges.length - 1] : '',
        activeEffect: unlocks.activeEffect || '',
        recentReward: recentMilitaryReward
      });
      ledgerCollectionsDirty = false;
    }
    function emitChallengeEvent(event) {
      if (!challengeTracker) return [];
      if (event && event.type === 'item-used') militaryEventStats.itemEvents += 1;
      if (event && event.type === 'chapter-advanced') militaryEventStats.chapterEvents += 1;
      if (event && event.type === 'run-ended') militaryEventStats.runEndedEvents += 1;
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
      syncStorageWarning();
      ledgerCollectionsDirty = true;
      enqueueMilitaryRewards(committed.rewards);
      renderMilitaryUI();
      return committed.rewards;
    }
    function endMilitaryRun(reason) {
      if (!challengeTracker || runEnded) return;
      runEnded = true;
      emitChallengeEvent({ type: 'run-ended', reason: reason });
    }
    function toggleImperialGlow() {
      var effectId = 'effect-imperial-glow';
      if (!ledgerState.unlocks.effects || ledgerState.unlocks.effects.indexOf(effectId) === -1) return;
      ledgerState = ledgerStore.setActiveEffect(ledgerState.unlocks.activeEffect === effectId ? '' : effectId);
      syncStorageWarning();
      ledgerCollectionsDirty = true;
      imperialGlowEnabled = ledgerState.unlocks.activeEffect === effectId;
      ledgerPresenter.renderEffectToggle(ledgerState.unlocks);
      renderMilitaryUI();
      drawBoard();
      drawNext();
      announce('帝国晨辉已' + (imperialGlowEnabled ? '开启' : '关闭'));
    }
    function focusGameCanvas() {
      if (!ui.gameCanvas || !ui.gameCanvas.focus) return;
      try { ui.gameCanvas.focus({ preventScroll: true }); }
      catch (focusError) { ui.gameCanvas.focus(); }
    }
    function restoreModalFocus() {
      if (!modalRestoreFocus || !modalRestoreFocus.focus) return;
      if (modalRestoreFocus === ui.gameCanvas) focusGameCanvas();
      else modalRestoreFocus.focus();
    }
    function resetPageScroll() {
      if (!windowRef.scrollTo) return;
      try { windowRef.scrollTo({ top: 0, left: 0, behavior: 'auto' }); }
      catch (scrollError) { windowRef.scrollTo(0, 0); }
    }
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
    function canUseStoryItem() { return modeId === 'story' && !paused && !rulesOpen && !dialogueOpen && !endingOpen && !gameOver; }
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
    function closeItemDrawerAfterUse() {
      var restoreFocus = Boolean(itemDrawerOpen && ui.itemPanel && ui.itemPanel.contains(documentRef.activeElement));
      setItemDrawerOpen(false);
      if (restoreFocus && ui.itemDrawerToggle && ui.itemDrawerToggle.focus) ui.itemDrawerToggle.focus();
    }
    function copyItemState() {
      return { clearanceUsed: Boolean(itemState.clearanceUsed), hourglassUsed: Boolean(itemState.hourglassUsed), hourglassRemaining: itemState.hourglassRemaining, swapUsed: Boolean(itemState.swapUsed) };
    }
    function hideItemFeedback() {
      if (itemFeedbackTimer !== null) {
        var cancel = windowRef.clearTimeout || global.clearTimeout; if (cancel) cancel(itemFeedbackTimer);
        itemFeedbackTimer = null;
      }
      if (ui.itemFeedback) {
        ui.itemFeedback.hidden = true;
        ui.itemFeedback.classList.remove('is-clearance'); ui.itemFeedback.classList.remove('is-hourglass'); ui.itemFeedback.classList.remove('is-swap');
      }
    }
    function clearItemFeedback() {
      hideItemFeedback();
      if (ui.itemFeedbackTitle) ui.itemFeedbackTitle.textContent = ''; if (ui.itemFeedbackDetail) ui.itemFeedbackDetail.textContent = '';
      if (ui.clearanceStatus) ui.clearanceStatus.textContent = ''; if (ui.hourglassStatus) ui.hourglassStatus.textContent = ''; if (ui.swapStatus) ui.swapStatus.textContent = '';
    }
    function showItemFeedback(kind, title, detail) {
      hideItemFeedback(); if (!ui.itemFeedback) return;
      ui.itemFeedback.setAttribute('aria-hidden', 'true'); ui.itemFeedback.classList.add('is-' + kind); ui.itemFeedback.hidden = false;
      if (ui.itemFeedbackTitle) ui.itemFeedbackTitle.textContent = title; if (ui.itemFeedbackDetail) ui.itemFeedbackDetail.textContent = detail;
      var schedule = windowRef.setTimeout || global.setTimeout;
      if (schedule) itemFeedbackTimer = schedule(guardAfterDestroy(function () { hideItemFeedback(); }), 1400);
    }
    function useClearance() {
      if (!canUseStoryItem() || itemState.clearanceUsed) return;
      var result = engine.removeLowestOccupiedRow();
      if (!result.removed) {
        announce(result.reason === 'blocked' ? '活动方块阻挡移行，清障令未使用' : '棋盘暂无可清除方块');
        return;
      }
      itemState = Modes.markItemUsed(itemState, 'clearance'); closeItemDrawerAfterUse(); playTone(392, 0.12);
      emitChallengeEvent({ type: 'item-used', itemId: 'clearance' });
      showItemFeedback('clearance', '清障令已生效', '最低锁定行已移除'); announce('清障令已移除最低非空行'); updateUI();
    }
    function useHourglass() {
      if (!canUseStoryItem() || itemState.hourglassUsed) return;
      itemState = Modes.startHourglass(itemState); closeItemDrawerAfterUse(); elapsedDrop = 0; playTone(293.66, 0.16);
      emitChallengeEvent({ type: 'item-used', itemId: 'hourglass' });
      showItemFeedback('hourglass', '白夜沙漏已启动', '自动下落减慢八秒'); announce('白夜沙漏启动，下落减慢八秒'); updateUI();
    }
    function useSwap() {
      if (!canUseStoryItem() || itemState.swapUsed) return;
      var result = engine.swapCurrentWithNext();
      if (!result.swapped) { announce('顶部空间不足，换位令未使用'); return; }
      itemState = Modes.markItemUsed(itemState, 'swap'); closeItemDrawerAfterUse(); elapsedDrop = 0; playTone(493.88, 0.14);
      emitChallengeEvent({ type: 'item-used', itemId: 'swap' });
      showItemFeedback('swap', '换位令已生效', '当前与下一个方块已交换'); announce('换位令已交换当前与下一个方块'); updateUI();
    }
    function clearSecretBuffer() { runState.secretBuffer = ''; }
    function setPauseReason(reason, preserveSecretBuffer) {
      pauseReason = reason || null; paused = Boolean(pauseReason);
      if (pauseReason) setItemDrawerOpen(false);
      if (pauseReason !== 'manual' && !preserveSecretBuffer) clearSecretBuffer();
    }
    function hideEasterEggBanner() {
      if (easterEggTimer !== null) {
        var cancel = windowRef.clearTimeout || global.clearTimeout; if (cancel) cancel(easterEggTimer);
        easterEggTimer = null;
      }
      if (ui.easterEggBanner) {
        ui.easterEggBanner.hidden = true;
        ui.easterEggBanner.classList.remove('is-1762');
        ui.easterEggBanner.classList.remove('is-white-night');
      }
    }
    function showEasterEggBanner(kind, title, detail) {
      hideEasterEggBanner(); if (!ui.easterEggBanner) return;
      ui.easterEggBanner.classList.add(kind); ui.easterEggBanner.hidden = false;
      if (ui.easterEggTitle) ui.easterEggTitle.textContent = title;
      if (ui.easterEggDetail) ui.easterEggDetail.textContent = detail;
      var schedule = windowRef.setTimeout || global.setTimeout;
      if (schedule) easterEggTimer = schedule(guardAfterDestroy(function () { hideEasterEggBanner(); }), 1800);
    }
    function ensureAudioContext() {
      try {
        var AudioConstructor = windowRef.AudioContext || windowRef.webkitAudioContext;
        if (!AudioConstructor) return null;
        if (!audioContext) audioContext = new AudioConstructor();
        if (audioContext.state === 'suspended' && audioContext.resume) {
          var resumed = audioContext.resume();
          if (resumed && resumed.catch) resumed.catch(function () { return; });
        }
        return audioContext;
      } catch (error) { return audioContext; }
    }
    function getRunningAudioContext() { return audioContext && audioContext.state === 'running' ? audioContext : null; }
    function cleanupAudioNodes(nodes) {
      nodes.forEach(function (node) {
        if (node.oscillator) {
          try { node.oscillator.stop(); } catch (stopError) { /* best effort */ }
          try { node.oscillator.disconnect(); } catch (oscillatorDisconnectError) { /* best effort */ }
        }
        if (node.gain) {
          try { node.gain.disconnect(); } catch (gainDisconnectError) { /* best effort */ }
        }
      });
    }
    function prepareToneNode(context, node, frequency, start, end, volume) {
      node.oscillator = context.createOscillator(); node.gain = context.createGain(); node.start = start; node.end = end;
      node.oscillator.frequency.value = frequency; node.oscillator.type = 'triangle';
      node.gain.gain.setValueAtTime(volume, start); node.gain.gain.exponentialRampToValueAtTime(0.001, end);
      node.oscillator.connect(node.gain); node.gain.connect(context.destination); return node;
    }
    function scheduleTone(frequency, offset, duration, volume) {
      var context = getRunningAudioContext(); if (!context) return;
      var node = {}; var nodes = [node]; var start = context.currentTime + offset; var end = start + duration;
      try {
        prepareToneNode(context, node, frequency, start, end, volume);
        node.oscillator.start(start); node.oscillator.stop(end);
      } catch (error) { cleanupAudioNodes(nodes); }
    }
    function playTone(frequency, duration) { scheduleTone(frequency, 0, duration, 0.035); }
    function playPalaceSalute() {
      scheduleTone(176.2, 0, 0.12, 0.045);
      scheduleTone(352.4, 0.13, 0.14, 0.045);
      scheduleTone(704.8, 0.29, 0.2, 0.05);
    }
    function playWhiteNightChime(offset) {
      var startOffset = typeof offset === 'number' ? offset : 0;
      scheduleTone(987.77, startOffset, 0.18, 0.045);
      scheduleTone(1318.51, startOffset + 0.16, 0.24, 0.045);
    }
    function playVictoryFanfare() {
      var context = getRunningAudioContext(); if (!context) return;
      var notes = [[523.25, 0], [659.25, 0.13], [783.99, 0.26], [1046.5, 0.42]]; var baseTime = context.currentTime; var nodes = [];
      try {
        notes.forEach(function (note, index) {
          var node = {}; nodes.push(node); var start = baseTime + note[1];
          prepareToneNode(context, node, note[0], start, start + (index === 3 ? 0.3 : 0.2), 0.055);
        });
      } catch (prepareError) { cleanupAudioNodes(nodes); return; }
      try {
        nodes.forEach(function (node) { node.oscillator.start(node.start); node.oscillator.stop(node.end); });
      } catch (startError) { cleanupAudioNodes(nodes); }
    }
    function playGoldSealChime(offset) {
      var startOffset = typeof offset === 'number' ? offset : 0;
      scheduleTone(659.25, startOffset, 0.12, 0.04);
      scheduleTone(783.99, startOffset + 0.12, 0.12, 0.042);
      scheduleTone(987.77, startOffset + 0.24, 0.15, 0.045);
      scheduleTone(1318.51, startOffset + 0.39, 0.22, 0.05);
    }
    function playMilitaryRewardSound(reward) {
      var type = reward && reward.type;
      if (!Object.prototype.hasOwnProperty.call(REWARD_PRIORITY, type)) return;
      militarySoundEvents.push(type);
      ensureAudioContext();
      if (type === 'run') {
        scheduleTone(523.25, 0, 0.1, 0.038);
        scheduleTone(659.25, 0.11, 0.1, 0.04);
        scheduleTone(783.99, 0.22, 0.14, 0.044);
      } else if (type === 'daily') {
        playGoldSealChime(0);
      } else if (type === 'medal') {
        playVictoryFanfare();
      } else if (type === 'unlock') {
        playGoldSealChime(0);
        scheduleTone(1567.98, 0.58, 0.28, 0.055);
      }
    }
    var COLORS = { I: '#32e8ff', J: '#5277ff', L: '#ff9d34', O: '#ffe65a', S: '#62f58c', T: '#c56cff', Z: '#ff5478' };
    function drawBlock(context, x, y, size, cell, alpha) {
      var inset = Math.max(1, size * 0.08); context.save(); context.globalAlpha = typeof alpha === 'number' ? alpha : 1;
      context.fillStyle = COLORS[cell.type] || '#fff'; context.shadowColor = COLORS[cell.type] || '#fff'; context.shadowBlur = size * 0.24;
      if (imperialGlowEnabled) {
        context.shadowColor = '#ffd66b';
        context.shadowBlur = size * 0.42;
      }
      context.fillRect(x + inset, y + inset, size - inset * 2, size - inset * 2); context.shadowBlur = 0;
      context.fillStyle = 'rgba(255,255,255,.35)'; context.fillRect(x + inset * 1.5, y + inset * 1.5, size - inset * 3, Math.max(1, size * 0.1));
      context.strokeStyle = 'rgba(255,255,255,.5)'; context.lineWidth = Math.max(1, size * 0.045);
      context.strokeRect(x + inset, y + inset, size - inset * 2, size - inset * 2);
      context.restore();
    }
    function drawBoard() {
      if (!ui.gameCanvas || !ui.gameCanvas.getContext) return; var canvas = ui.gameCanvas; var context = canvas.getContext('2d');
      var width = canvas.width || 300; var height = canvas.height || 600; var size = width / Engine.BOARD_WIDTH;
      context.clearRect(0, 0, width, height); context.fillStyle = '#050a1b'; context.fillRect(0, 0, width, height);
      context.strokeStyle = 'rgba(62,232,255,.10)'; context.lineWidth = 1;
      for (var x = 0; x <= Engine.BOARD_WIDTH; x += 1) { context.beginPath(); context.moveTo(x * size, 0); context.lineTo(x * size, height); context.stroke(); }
      for (var y = 0; y <= Engine.BOARD_HEIGHT; y += 1) { context.beginPath(); context.moveTo(0, y * size); context.lineTo(width, y * size); context.stroke(); }
      engine.board.forEach(function (row, rowIndex) { row.forEach(function (cell, columnIndex) { if (cell) drawBlock(context, columnIndex * size, rowIndex * size, size, cell); }); });
      if (!engine.gameOver && engine.current) {
        var ghostDistance = Engine.hardDropDistance(engine.board, engine.current);
        engine.current.matrix.forEach(function (row, rowIndex) { row.forEach(function (filled, columnIndex) {
          if (!filled) return; var ghostY = engine.current.y + rowIndex + ghostDistance;
          if (ghostY >= 0) drawBlock(context, (engine.current.x + columnIndex) * size, ghostY * size, size, { type: engine.current.type }, 0.17);
        }); });
        var visualY = hardDropAnimation ? hardDropVisualY() : engine.current.y;
        engine.current.matrix.forEach(function (row, rowIndex) { row.forEach(function (filled, columnIndex) {
          if (!filled) return; var boardY = visualY + rowIndex;
          if (boardY >= 0) drawBlock(context, (engine.current.x + columnIndex) * size, boardY * size, size, engine.current);
        }); });
      }
    }
    function drawNext() {
      if (!ui.nextCanvas || !ui.nextCanvas.getContext) return; var canvas = ui.nextCanvas; var context = canvas.getContext('2d');
      var width = canvas.width || 120; var height = canvas.height || 92; context.clearRect(0, 0, width, height);
      var matrix = Engine.SHAPES[engine.nextType]; var size = Math.min(24, (width - 20) / matrix[0].length, (height - 16) / matrix.length);
      var startX = (width - matrix[0].length * size) / 2; var startY = (height - matrix.length * size) / 2;
      matrix.forEach(function (row, rowIndex) { row.forEach(function (filled, columnIndex) { if (filled) drawBlock(context, startX + columnIndex * size, startY + rowIndex * size, size, { type: engine.nextType }); }); });
    }
    function syncScoreRecord() {
      if (modeId) scoreRecords.update(modeId, engine.score);
    }
    function renderScoreRecords() {
      var progress = Records.getGuinnessProgress(modeId ? engine.score : 0);
      if (ui.globalBest) ui.globalBest.textContent = Records.formatScore(scoreRecords.getGlobalBest());
      if (ui.endlessBest) ui.endlessBest.textContent = Records.formatScore(scoreRecords.getModeBest('endless'));
      if (ui.storyBest) ui.storyBest.textContent = Records.formatScore(scoreRecords.getModeBest('story'));
      if (ui.modeBest) ui.modeBest.textContent = Records.formatScore(modeId ? scoreRecords.getModeBest(modeId) : 0);
      if (ui.guinnessProgress) ui.guinnessProgress.textContent = progress.percent.toFixed(2) + '%';
      if (ui.guinnessStatus) ui.guinnessStatus.textContent = progress.reached
        ? '已达到本作的吉尼斯分数挑战线'
        : '距离挑战线 ' + Records.formatScore(progress.target - progress.score) + ' 分';
      return progress;
    }
    function updateUI() {
      syncScoreRecord();
      renderScoreRecords();
      if (!modeId) {
        if (ui.menu) ui.menu.hidden = false;
        if (ui.game) ui.game.hidden = true;
        if (ui.itemDrawerToggle) ui.itemDrawerToggle.hidden = true;
        renderMilitaryUI();
        return;
      }
      if (ui.menu) ui.menu.hidden = true; if (ui.game) ui.game.hidden = false;
      if (ui.worldName) ui.worldName.textContent = modeId === 'endless' ? '无尽模式' : '剧情模式';
      if (storyState) {
        var chapter = Story.CAMPAIGN.chapters[storyState.chapter], goal = Story.getCampaignGoal(storyState);
        if (ui.chapterName) ui.chapterName.textContent = String(storyState.chapter + 1).padStart(2, '0') + ' · ' + chapter.title;
        if (ui.storyGoal) ui.storyGoal.textContent = goal.label; if (ui.goalProgress) ui.goalProgress.textContent = goal.progress;
        if (ui.storyDialoguePreview) ui.storyDialoguePreview.textContent = chapter.dialogue;
      }
      if (ui.score) ui.score.textContent = String(engine.score).padStart(8, '0'); if (ui.level) ui.level.textContent = String(engine.level); if (ui.lines) ui.lines.textContent = String(engine.lines);
      if (ui.pause) { ui.pause.textContent = paused && !rulesOpen && !dialogueOpen && !endingOpen ? '继续' : '暂停'; ui.pause.disabled = rulesOpen || dialogueOpen || endingOpen || gameOver; }
      if (ui.pauseOverlay) ui.pauseOverlay.hidden = !paused || rulesOpen || dialogueOpen || gameOver;
      if (ui.storyPanel) ui.storyPanel.hidden = !mode.story;
      if (ui.itemPanel) ui.itemPanel.hidden = !mode.story;
      if (ui.itemDrawerToggle) ui.itemDrawerToggle.hidden = !mode.story;
      if (ui.itemClearance) ui.itemClearance.disabled = !canUseStoryItem() || itemState.clearanceUsed;
      if (ui.itemHourglass) ui.itemHourglass.disabled = !canUseStoryItem() || itemState.hourglassUsed;
      if (ui.itemSwap) ui.itemSwap.disabled = !canUseStoryItem() || itemState.swapUsed;
      if (ui.clearanceStatus) ui.clearanceStatus.textContent = itemState.clearanceUsed ? '已使用' : '移除最低非空行 · 1 次';
      if (ui.hourglassStatus) {
        if (itemState.hourglassRemaining > 0) ui.hourglassStatus.textContent = '减慢下落 · ' + (itemState.hourglassRemaining / 1000).toFixed(1) + ' 秒';
        else ui.hourglassStatus.textContent = itemState.hourglassUsed ? '白夜沙漏已使用' : '减慢下落 8 秒 · 1 次';
      }
      if (ui.swapStatus) ui.swapStatus.textContent = itemState.swapUsed ? '已使用' : '交换当前与下一个 · 1 次';
      if (ui.dialogueConfirm) ui.dialogueConfirm.hidden = endingOpen;
      if (ui.endingActions) ui.endingActions.hidden = !endingOpen;
      if (ui.endingContinue) ui.endingContinue.hidden = !endingOpen;
      if (ui.endingSettle) ui.endingSettle.hidden = !endingOpen;
      if (ui.achievementReset) { ui.achievementReset.hidden = !mode.story; ui.achievementReset.disabled = rulesOpen || dialogueOpen || endingOpen || gameOver; }
      if (ui.rulesClearToggle) ui.rulesClearToggle.hidden = !mode.story;
      if (ui.bestChapter) ui.bestChapter.textContent = mode.story ? '最高章节 ' + (highestChapter + 1) + ' / 6' : '经典生存';
      if (documentRef.body && documentRef.body.dataset) documentRef.body.dataset.mode = modeId;
      drawBoard();
      drawNext();
      renderMilitaryUI();
    }
    function setBackgroundInert(value) {
      if (ui.menu) ui.menu.inert = Boolean(value);
      if (ui.game) ui.game.inert = Boolean(value);
    }
    function setAchievementClearEnabled(value) {
      achievementClearEnabled = Boolean(value); var pressed = String(achievementClearEnabled);
      if (ui.rulesClearToggle) {
        ui.rulesClearToggle.setAttribute('aria-pressed', pressed);
        ui.rulesClearToggle.textContent = '成就后清空棋盘：' + (achievementClearEnabled ? '开启' : '关闭');
      }
      if (ui.achievementReset) {
        ui.achievementReset.setAttribute('aria-pressed', pressed);
        ui.achievementReset.textContent = '成就重整：' + (achievementClearEnabled ? '开启' : '关闭');
      }
    }
    function toggleAchievementClear() {
      setAchievementClearEnabled(!achievementClearEnabled);
      announce('成就重整已' + (achievementClearEnabled ? '开启' : '关闭')); updateUI();
    }
    function renderReward(reward) {
      if (ui.rewardSingle) ui.rewardSingle.hidden = !reward || reward.mode !== 'single';
      if (ui.dialogueConfirm) ui.dialogueConfirm.textContent = '确认并继续';
      if (!reward) return;
      if (reward.mode === 'single') {
        if (ui.rewardArt) {
          ui.rewardArt.dataset.artId = reward.artId;
          ui.rewardArt.classList.toggle('is-concealed', reward.concealed);
          ui.rewardArt.setAttribute('aria-label', reward.concealed ? reward.label + '的封印剪影' : reward.label + '小画');
        }
        if (ui.rewardName) ui.rewardName.textContent = reward.label;
        if (ui.rewardDescription) ui.rewardDescription.textContent = reward.description;
      }
    }
    function showRules(unlockAudioOnFallback) {
      if (!mode) return;
      if (!ui.rules || !ui.rulesClearToggle || !ui.rulesConfirm) {
        if (unlockAudioOnFallback) ensureAudioContext();
        rulesOpen = false; if (ui.rules) ui.rules.hidden = true;
        if (mode.story) showDialogue(0); else { setPauseReason(null); setBackgroundInert(false); elapsedDrop = 0; lastFrame = now(); updateUI(); }
        return;
      }
      rulesOpen = true; dialogueOpen = false; setPauseReason('rules'); modalRestoreFocus = ui.gameCanvas || documentRef.activeElement; setBackgroundInert(true);
      if (ui.rules) ui.rules.hidden = false; if (ui.dialogue) ui.dialogue.hidden = true;
      if (ui.rulesWorldName) ui.rulesWorldName.textContent = modeId === 'endless' ? '无尽模式' : '剧情模式';
      if (ui.rulesWorldObjective) ui.rulesWorldObjective.textContent = modeId === 'endless' ? '坚持消行，直到方块顶出。' : '完成五项成就，稳住冬宫并迎来女皇黎明。';
      if (ui.rulesWorldSpecial) ui.rulesWorldSpecial.textContent = modeId === 'endless' ? '纯经典规则，无剧情、道具或特殊能力。' : '每局拥有清障令、白夜沙漏、换位令各一次。';
      if (ui.rulesStoryAchievements) ui.rulesStoryAchievements.hidden = !mode.story;
      if (ui.rulesEndlessDetails) ui.rulesEndlessDetails.hidden = mode.story;
      if (ui.rulesEndlessDescription) ui.rulesEndlessDescription.textContent = '单行 100 · 双行 300 · 三行 500 · 四行 800，均乘当前等级；每累计 10 行提升等级；方块顶出即结束。';
      if (ui.rulesEndlessAchievementChoice) ui.rulesEndlessAchievementChoice.hidden = mode.story;
      if (!mode.story) {
        pendingEndlessMilitaryPreference = endlessMilitaryPreference;
        if (ui.endlessAchievementsPure) ui.endlessAchievementsPure.checked = !pendingEndlessMilitaryPreference;
        if (ui.endlessAchievementsMilitary) ui.endlessAchievementsMilitary.checked = pendingEndlessMilitaryPreference;
      }
      if (ui.rulesConfirm) ui.rulesConfirm.textContent = mode.story ? '了解规则，进入序章' : '开始无尽模式';
      announce(mode.story ? '作战规则已打开，成就重整' + (achievementClearEnabled ? '开启' : '关闭') : '无尽规则已打开'); updateUI();
      var firstRuleControl = mode.story ? ui.rulesClearToggle : pendingEndlessMilitaryPreference ? ui.endlessAchievementsMilitary : ui.endlessAchievementsPure;
      if (firstRuleControl && firstRuleControl.focus) firstRuleControl.focus();
    }
    function closeRules() { if (!rulesOpen) return; confirmRules(); }
    function confirmRules() {
      ensureAudioContext(); rulesOpen = false; if (ui.rules) ui.rules.hidden = true; setBackgroundInert(false);
      if (mode && mode.story) showDialogue(0);
      else {
        endlessMilitaryPreference = endlessPreferenceStore.set(pendingEndlessMilitaryPreference);
        runAchievementsEnabled = endlessMilitaryPreference;
        if (!runAchievementsEnabled) clearPendingMilitaryFeedback();
        if (!challengeTracker) configureChallengeTracker();
        setPauseReason(null); elapsedDrop = 0; lastFrame = now(); announce('无尽模式开始'); updateUI(); focusGameCanvas();
      }
    }
    function hasOrdinaryDialogueUI() {
      return Boolean(ui.dialogue && ui.dialogueTitle && ui.dialogueText && ui.dialogueConfirm);
    }
    function hasEndingUI() {
      return Boolean(ui.dialogue && ui.dialogueTitle && ui.dialogueText && ui.endingActions && ui.endingContinue && ui.endingSettle);
    }
    function skipUnavailableDialogue() {
      rulesOpen = false; dialogueOpen = false; endingOpen = false;
      if (ui.rules) ui.rules.hidden = true; if (ui.dialogue) ui.dialogue.hidden = true;
      setBackgroundInert(false); if (!gameOver) setPauseReason(null);
      elapsedDrop = 0; lastFrame = now(); modalRestoreFocus = null;
      announce('剧情内容暂不可用，已跳过弹窗，游戏继续'); updateUI();
      focusGameCanvas();
    }
    function showDialogue(chapterIndex, options) {
      if (!storyState) return;
      var dialogueOptions = options || {}; var chapter = Story.CAMPAIGN.chapters[chapterIndex]; var reward = Story.getCampaignReward(chapterIndex);
      if (!chapter || !hasOrdinaryDialogueUI()) { skipUnavailableDialogue(); return false; }
      rulesOpen = false; endingOpen = false; dialogueOpen = true; setPauseReason('dialogue');
      if (ui.rules) ui.rules.hidden = true;
      modalRestoreFocus = ui.gameCanvas || documentRef.activeElement; setBackgroundInert(true);
      if (ui.dialogue) { ui.dialogue.hidden = false; ui.dialogue.setAttribute('role', 'dialog'); ui.dialogue.setAttribute('aria-modal', 'true'); }
      if (ui.dialogueTitle) ui.dialogueTitle.textContent = chapter.title;
      if (ui.dialogueText) ui.dialogueText.textContent = chapter.dialogue + (storyState.completed ? ' ' + Story.CAMPAIGN.ending : '');
      renderReward(reward);
      var rewardAnnouncement = reward ? '获得' + reward.label : '新章节：' + chapter.title;
      announce(dialogueOptions.announcement ? dialogueOptions.announcement + '；' + rewardAnnouncement : rewardAnnouncement);
      updateUI(); if (ui.dialogueConfirm && ui.dialogueConfirm.focus) ui.dialogueConfirm.focus();
      return true;
    }
    function openEnding() {
      if (!storyState || !storyState.completed || gameOver) return;
      var chapter = Story.CAMPAIGN.chapters[storyState.chapter];
      if (!chapter || !hasEndingUI()) {
        var finalScore = engine.score; syncScoreRecord(); renderScoreRecords(); returnToMenu(null, 'story-settlement'); modalRestoreFocus = null;
        announce('结局界面暂不可用，剧情已保存；最终得分 ' + finalScore + '，已安全返回模式选择');
        return false;
      }
      rulesOpen = false; endingOpen = true; dialogueOpen = true; setPauseReason('dialogue', true);
      modalRestoreFocus = ui.gameCanvas || documentRef.activeElement; setBackgroundInert(true);
      if (ui.rules) ui.rules.hidden = true;
      if (ui.dialogue) { ui.dialogue.hidden = false; ui.dialogue.setAttribute('role', 'dialog'); ui.dialogue.setAttribute('aria-modal', 'true'); }
      if (ui.dialogueTitle) ui.dialogueTitle.textContent = chapter.title;
      if (ui.dialogueText) ui.dialogueText.textContent = Story.CAMPAIGN.ending + ' 当前得分 ' + engine.score + ' 分。';
      renderReward(Story.getCampaignReward(storyState.chapter));
      announce('故事完成，请选择继续挑战或完成结算'); updateUI();
      if (ui.endingContinue && ui.endingContinue.focus) ui.endingContinue.focus();
      return true;
    }
    function continueAfterEnding() {
      if (!endingOpen) return;
      endingOpen = false; dialogueOpen = false;
      if (ui.dialogue) ui.dialogue.hidden = true; if (ui.endingActions) ui.endingActions.hidden = true;
      setBackgroundInert(false); setPauseReason(null, true); elapsedDrop = 0; lastFrame = now();
      announce('故事完成，继续挑战'); updateUI();
      restoreModalFocus(); modalRestoreFocus = null;
    }
    function settleEnding() {
      if (!endingOpen) return;
      var finalScore = engine.score; syncScoreRecord(); renderScoreRecords(); returnToMenu('剧情结算完成，最终得分 ' + finalScore, 'story-settlement');
    }
    function closeDialogue() {
      if (!dialogueOpen || endingOpen) return; dialogueOpen = false; if (ui.dialogue) ui.dialogue.hidden = true; if (!gameOver) setPauseReason(null); setBackgroundInert(false);
      elapsedDrop = 0; lastFrame = now(); announce(storyState.completed ? '故事通关，游戏继续' : '游戏继续'); updateUI();
      restoreModalFocus(); modalRestoreFocus = null;
    }
    function handleGameOver() {
      cancelHardDropAnimation();
      endMilitaryRun('game-over');
      gameOver = true; engine.gameOver = true; setPauseReason('game-over'); rulesOpen = false; endingOpen = false; dialogueOpen = false; modalRestoreFocus = ui.gameCanvas || documentRef.activeElement; setBackgroundInert(true);
      if (ui.rules) ui.rules.hidden = true; if (ui.dialogue) ui.dialogue.hidden = true; if (ui.gameOver) ui.gameOver.hidden = false;
      if (ui.finalScore) ui.finalScore.textContent = String(engine.score); announce('游戏结束，最终得分 ' + engine.score); updateUI();
      if (ui.gameOverRestart && ui.gameOverRestart.focus) ui.gameOverRestart.focus();
    }
    function applyProgress(metrics, progressOptions) {
      var progressSettings = progressOptions || {};
      if (!storyState) return { advanced: false };
      if (storyState.completed) { updateUI(); return { state: storyState, advanced: false }; }
      storyState = Story.withCampaignMetrics(storyState, metrics);
      var chapterResult = Story.advanceCampaignIfReady(storyState); storyState = chapterResult.state;
      if (chapterResult.advanced) {
        highestChapter = Story.saveCampaignProgress(storyState.chapter, storage, highestChapter);
        ledgerCollectionsDirty = true;
        emitChallengeEvent({
          type: 'chapter-advanced',
          chapter: storyState.chapter,
          totalLines: engine.lines,
          itemsRemaining: ['clearanceUsed', 'hourglassUsed', 'swapUsed'].filter(function (key) { return !itemState[key]; }).length
        });
        if (progressSettings.suppressDialogue || gameOver) updateUI();
        else if (storyState.completed) openEnding();
        else showDialogue(storyState.chapter);
      }
      else updateUI(); return chapterResult;
    }
    function achievementAnnouncement(achievement, whiteNight) {
      var parts = [];
      if (achievement && whiteNight) parts.push('成就达成');
      else if (achievement) parts.push(achievementClearEnabled ? '成就达成，棋盘已重整' : '成就达成，棋盘保持原状');
      if (whiteNight) parts.push('白夜奇迹触发，棋盘已净空，奖励 5000 分');
      return parts.join('；');
    }
    function handleLockResult(result) {
      emitChallengeEvent({
        type: 'piece-locked',
        linesCleared: result.linesCleared,
        hardDropPoints: result.distance ? result.distance * 2 : 0,
        score: engine.score,
        level: engine.level,
        totalLines: engine.lines,
        tetris: Boolean(result.tetris),
        topDangerBeforeClear: Boolean(result.topDangerBeforeClear),
        perfectClear: engine.board.every(function (row) {
          return row.every(function (cell) { return !cell; });
        })
      });
      if (result.linesCleared) playTone(result.linesCleared === 4 ? 660 : 440, 0.09);
      if (!mode || !mode.story) {
        if (!engine.spawnNext()) { handleGameOver(); return; }
        updateUI(); return;
      }
      handleStoryLockResult(result);
    }
    function handleStoryLockResult(result) {
      var chapterResult = applyProgress({ lines: engine.lines, level: engine.level, tetrises: engine.tetrises }, { suppressDialogue: true });
      var achievement = chapterResult.advanced;
      var whiteNight = modeId === 'story' && mode.easterEggs && EasterEggs.isWhiteNightEligible({
        used: runState.whiteNightUsed,
        achievementClearEnabled: achievementClearEnabled,
        linesCleared: result.linesCleared,
        topDangerBeforeClear: result.topDangerBeforeClear
      });
      if (whiteNight) {
        runState.whiteNightUsed = true; engine.clearLockedBoard(); engine.score += EasterEggs.WHITE_NIGHT_BONUS; syncScoreRecord();
      } else if (achievement && achievementClearEnabled) engine.clearLockedBoard();
      if (!engine.spawnNext()) { handleGameOver(); return; }
      if (achievement) {
        playVictoryFanfare();
      }
      if (whiteNight) {
        playWhiteNightChime(achievement ? 0.78 : 0);
        showEasterEggBanner('is-white-night', '白夜奇迹 · 方阵重生', '+5000');
      }
      if (achievement && storyState.completed) openEnding();
      else if (achievement) showDialogue(storyState.chapter, { announcement: achievementAnnouncement(true, whiteNight) });
      else {
        if (whiteNight) announce(achievementAnnouncement(false, true));
        updateUI();
      }
    }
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
    function togglePause() {
      if (!modeId || rulesOpen || dialogueOpen || gameOver) return;
      cancelHardDropAnimation();
      if (paused) setPauseReason(null); else setPauseReason('manual');
      elapsedDrop = 0; lastFrame = now(); announce(paused ? '游戏已暂停' : '游戏继续'); updateUI();
    }
    function startMode(id, options) {
      if (destroyed) return;
      var startOptions = options || {}, nextMode = Modes.getMode(id); if (!nextMode) return;
      endMilitaryRun(startOptions.endReason || 'new-run');
      refreshDailyOrder();
      cancelHardDropAnimation();
      resetPageScroll();
      modeId = id; mode = nextMode; if (!startOptions.preserveAchievementSetting) setAchievementClearEnabled(true);
      engine = new Engine.GameEngine({ random: random }); api.engine = engine;
      storyState = mode.story ? Story.createCampaignState() : null; itemState = Modes.createItemState();
      runState = EasterEggs.createRunState(); modalRestoreFocus = null; clearItemFeedback(); hideEasterEggBanner();
      highestChapter = Math.max(highestChapter, Story.loadCampaignProgress(storage));
      runSerial += 1;
      runEnded = false;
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
      setPauseReason('rules'); rulesOpen = false; dialogueOpen = false; endingOpen = false; gameOver = false; elapsedDrop = 0;
      if (ui.menu) ui.menu.hidden = true; if (ui.game) ui.game.hidden = false; if (ui.rules) ui.rules.hidden = true;
      if (ui.dialogue) ui.dialogue.hidden = true; if (ui.gameOver) ui.gameOver.hidden = true;
      if (startOptions.showRules === false) {
        if (mode.story) showDialogue(0);
        else { setPauseReason(null); setBackgroundInert(false); lastFrame = now(); updateUI(); focusGameCanvas(); }
      } else showRules(Boolean(startOptions.unlockAudioOnRulesFallback));
    }
    function chooseMode(id) { startMode(id, { showRules: true, preserveAchievementSetting: false }); }
    function restart() { if (!modeId) return; startMode(modeId, { showRules: false, preserveAchievementSetting: true, endReason: 'restart' }); announce('新一局开始'); }
    function returnToMenu(finalAnnouncement, militaryReason) {
      var announcement = typeof finalAnnouncement === 'string' ? finalAnnouncement : '已返回模式选择';
      endMilitaryRun(militaryReason || 'menu');
      cancelHardDropAnimation();
      modeId = null; mode = null; storyState = null; itemState = Modes.createItemState(); runState = EasterEggs.createRunState(); clearItemFeedback(); hideEasterEggBanner();
      challengeTracker = null;
      setPauseReason('menu'); rulesOpen = false; dialogueOpen = false; endingOpen = false; gameOver = false;
      setBackgroundInert(false); if (ui.rules) ui.rules.hidden = true; if (ui.dialogue) ui.dialogue.hidden = true; if (ui.gameOver) ui.gameOver.hidden = true; if (ui.menu) ui.menu.hidden = false; if (ui.game) ui.game.hidden = true;
      if (ui.endingActions) ui.endingActions.hidden = true; if (ui.endingContinue) ui.endingContinue.hidden = true; if (ui.endingSettle) ui.endingSettle.hidden = true;
      if (ui.dialogueConfirm) ui.dialogueConfirm.hidden = false; modalRestoreFocus = null;
      if (documentRef.body && documentRef.body.dataset) documentRef.body.dataset.mode = '';
      refreshDailyOrder();
      renderMilitaryUI();
      announce(announcement);
      if (ui.endlessMode && ui.endlessMode.focus) ui.endlessMode.focus();
    }
    function spawnNextPiece() { if (!modeId) return false; var spawned = engine.spawnNext(); if (!spawned) handleGameOver(); else updateUI(); return spawned; }
    function advanceFrame(delta) {
      if (hardDropAnimation) {
        hardDropAnimation.elapsed += Math.max(0, delta || 0);
        if (hardDropAnimation.elapsed >= hardDropAnimation.duration) completeHardDrop();
        else updateUI();
        return;
      }
      var activePlay = modeId === 'story' && !paused && !rulesOpen && !dialogueOpen && !endingOpen && !gameOver;
      var hourglassWasActive = modeId === 'story' && itemState.hourglassRemaining > 0;
      itemState = Modes.tickHourglass(itemState, delta, activePlay);
      if (modeId && !paused && !rulesOpen && !dialogueOpen && !endingOpen && !gameOver) {
        elapsedDrop += Math.max(0, delta || 0); var interval = Engine.dropInterval(engine.level); if (hourglassWasActive) interval *= 2; var movedDown = false;
        while (elapsedDrop >= interval && !paused && !gameOver) {
          elapsedDrop -= interval;
          if (engine.move(0, 1)) { movedDown = true; continue; }
          break;
        }
        if (!gameOver && engine.advanceLock(movedDown ? 0 : delta)) handleLockResult(engine.lock(true));
      }
      updateUI();
    }
    function frame(timestamp) { var delta = Math.min(1000, Math.max(0, timestamp - lastFrame)); lastFrame = timestamp; advanceFrame(delta); frameId = windowRef.requestAnimationFrame(guardedFrame); }
    var guardedFrame = guardAfterDestroy(frame);
    function getSnapshot() {
      var challenge = Records.getGuinnessProgress(engine.score);
      var medals = {};
      Object.keys(ledgerState.medals).forEach(function (key) {
        medals[key] = { count: ledgerState.medals[key].count, tier: ledgerState.medals[key].tier };
      });
      var unlocks = {
        collections: ledgerState.unlocks.collections.slice(),
        titles: ledgerState.unlocks.titles.slice(),
        badges: ledgerState.unlocks.badges.slice(),
        effects: ledgerState.unlocks.effects.slice(),
        activeEffect: ledgerState.unlocks.activeEffect
      };
      var militaryStats = Object.assign({}, ledgerState.stats, militaryEventStats);
      return { mode: modeId, storyActive: Boolean(mode && mode.story), chapter: storyState ? storyState.chapter : 0, completed: storyState ? storyState.completed : false,
        score: engine.score, level: engine.level, lines: engine.lines, tetrises: engine.tetrises,
        paused: paused, pauseReason: pauseReason, rulesOpen: rulesOpen, dialogueOpen: dialogueOpen, endingOpen: endingOpen, gameOver: gameOver, achievementClearEnabled: achievementClearEnabled, itemDrawerOpen: itemDrawerOpen,
        secretBuffer: runState.secretBuffer, secretUsed: runState.secretUsed, whiteNightUsed: runState.whiteNightUsed,
        items: copyItemState(), itemState: copyItemState(), modeBest: modeId ? scoreRecords.getModeBest(modeId) : 0, globalBest: scoreRecords.getGlobalBest(),
        guinnessPercent: challenge.percent, guinnessReached: challenge.reached,
        hardDropAnimating: Boolean(hardDropAnimation), hardDropProgress: hardDropAnimation ? hardDropProgress() : 0, dropElapsed: elapsedDrop,
        military: {
          dateKey: todayKey,
          dailyTaskId: dailyChallenge && dailyChallenge.id,
          dailyProgress: challengeTracker ? challengeTracker.dailyProgress : ledgerState.daily.progress,
          dailyCompleted: ledgerState.daily.completed,
          runTaskId: challengeTracker && challengeTracker.runChallenge && challengeTracker.runChallenge.id,
          runProgress: challengeTracker ? Challenges.getProgress(challengeTracker.runChallenge, challengeTracker) : 0,
          runCompleted: Boolean(challengeTracker && challengeTracker.runCompleted),
          runId: challengeTracker && challengeTracker.runId,
          achievementsEnabled: runAchievementsEnabled,
          endlessMilitaryPreference: endlessMilitaryPreference,
          seals: ledgerState.seals.total,
          medals: medals,
          unlocks: unlocks,
          rewardQueue: {
            activeType: militaryFeedbackReward ? militaryFeedbackReward.type : null,
            pendingTypes: militaryRewardQueue.map(function (reward) { return reward.type; }),
            presentedTypes: militaryPresentedRewards.slice()
          },
          soundEvents: militarySoundEvents.slice(),
          stats: militaryStats
        } };
    }
    function onBlur() {
      if (modeId && !rulesOpen && !dialogueOpen && !gameOver && (!paused || pauseReason === 'manual')) {
        cancelHardDropAnimation();
        setPauseReason('blur'); elapsedDrop = 0; announce('窗口失去焦点，游戏已暂停'); updateUI();
      }
    }
    function refreshDailyOrderWhenInactive() {
      if (modeId) return;
      refreshDailyOrder();
      renderMilitaryUI();
    }
    function onVisibilityChange() {
      if (documentRef.hidden) onBlur();
      else refreshDailyOrderWhenInactive();
    }
    function onPageHide(event) {
      if (event && event.persisted) return;
      endMilitaryRun('pagehide');
    }
    function trigger1762Secret() {
      var removal = engine.removeLowestOccupiedRow();
      if (!removal.removed) {
        if (removal.reason === 'blocked') announce('活动方块阻挡移行，1762 密令未触发');
        return false;
      }
      runState.secretUsed = true; engine.score += EasterEggs.SECRET_BONUS;
      playPalaceSalute(); showEasterEggBanner('is-1762', '1762 密令 · 宫廷礼炮', '+1762');
      announce('1762 密令响应，宫廷礼炮移除一行，奖励 1762 分'); updateUI(); return true;
    }
    function handleSecretKey(event) {
      if (modeId !== 'story' || !mode || !mode.easterEggs || pauseReason !== 'manual' || rulesOpen || dialogueOpen || endingOpen || gameOver || runState.secretUsed) return false;
      if (Controller.isInteractiveTarget(event.target) || event.isComposing || event.repeat) return false;
      var result = EasterEggs.advanceSecretSequence(runState.secretBuffer, event);
      if (!result.accepted) return false;
      event.preventDefault(); runState.secretBuffer = result.buffer;
      if (result.matched && EasterEggs.hasLockedCells(engine.board)) trigger1762Secret();
      return true;
    }
    function onModalKeyDown(event) {
      if (handleSecretKey(event)) return;
      var key = event.key || event.code;
      if (key === 'Tab' && (rulesOpen || dialogueOpen || endingOpen || gameOver)) {
        var controls = rulesOpen
          ? mode && mode.story
            ? [ui.rulesClearToggle, ui.rulesConfirm]
            : [ui.endlessAchievementsPure, ui.endlessAchievementsMilitary, ui.rulesConfirm]
          : endingOpen ? [ui.endingContinue, ui.endingSettle] : dialogueOpen ? [ui.dialogueConfirm] : [ui.gameOverRestart, ui.gameOverMenu];
        controls = controls.filter(function (control) { return control && !control.hidden && !control.disabled; }); if (!controls.length) return;
        var index = controls.indexOf(documentRef.activeElement); var nextIndex;
        if (event.shiftKey) nextIndex = index <= 0 ? controls.length - 1 : index - 1;
        else nextIndex = index < 0 || index === controls.length - 1 ? 0 : index + 1;
        event.preventDefault(); controls[nextIndex].focus(); return;
      }
      if (key === 'Escape' || event.code === 'Escape') {
        if (rulesOpen || dialogueOpen || endingOpen || gameOver) { event.preventDefault(); return; }
        if (modeId && paused) { event.preventDefault(); togglePause(); }
      }
    }
    var directListeners = [];
    function listen(target, type, handler) {
      if (!target || !target.addEventListener) return;
      var guardedHandler = guardAfterDestroy(handler); target.addEventListener(type, guardedHandler);
      directListeners.push({ target: target, type: type, handler: guardedHandler });
    }
    function unbindDirectListeners() {
      directListeners.forEach(function (entry) { entry.target.removeEventListener(entry.type, entry.handler); });
      directListeners = [];
    }
    listen(ui.endlessMode, 'click', function () { startMode('endless', { showRules: true, preserveAchievementSetting: false, unlockAudioOnRulesFallback: true }); });
    listen(ui.storyMode, 'click', function () { startMode('story', { showRules: true, preserveAchievementSetting: false, unlockAudioOnRulesFallback: true }); });
    listen(ui.rulesClearToggle, 'click', toggleAchievementClear);
    listen(ui.endlessAchievementsPure, 'change', function () {
      if (!ui.endlessAchievementsPure.checked) return;
      pendingEndlessMilitaryPreference = false;
      clearPendingMilitaryFeedback();
    });
    listen(ui.endlessAchievementsMilitary, 'change', function () { if (ui.endlessAchievementsMilitary.checked) pendingEndlessMilitaryPreference = true; });
    listen(ui.rulesConfirm, 'click', confirmRules);
    listen(ui.itemClearance, 'click', useClearance);
    listen(ui.itemHourglass, 'click', useHourglass);
    listen(ui.itemSwap, 'click', useSwap);
    listen(ui.itemDrawerToggle, 'click', toggleItemDrawer);
    listen(ui.endingContinue, 'click', continueAfterEnding);
    listen(ui.endingSettle, 'click', settleEnding);
    listen(ui.achievementReset, 'click', function () { if (!rulesOpen && !dialogueOpen && !gameOver) toggleAchievementClear(); });
    listen(ui.dialogueConfirm, 'click', closeDialogue); listen(ui.pause, 'click', togglePause);
    listen(ui.restart, 'click', restart); listen(ui.menuButton, 'click', returnToMenu);
    listen(ui.gameOverRestart, 'click', restart); listen(ui.gameOverMenu, 'click', returnToMenu);
    listen(windowRef, 'blur', onBlur);
    listen(windowRef, 'focus', refreshDailyOrderWhenInactive);
    listen(windowRef, 'pagehide', onPageHide);
    listen(documentRef, 'visibilitychange', onVisibilityChange);
    listen(documentRef, 'keydown', onModalKeyDown);
    var unbindControls = Controller.bindControls(documentRef, guardAfterDestroy(processAction), { now: now, duplicateWindow: 90 });
    function destroy() {
      if (destroyed) return;
      endMilitaryRun('destroy');
      returnToMenu();
      if (militaryFeedbackTimer !== null) {
        var cancelFeedback = windowRef.clearTimeout || global.clearTimeout;
        if (cancelFeedback) cancelFeedback(militaryFeedbackTimer);
        militaryFeedbackTimer = null;
      }
      militaryRewardQueue = [];
      militaryFeedbackActive = false;
      militaryFeedbackReward = null;
      ledgerPresenter.hideFeedback();
      destroyed = true; setItemDrawerOpen(false); cancelHardDropAnimation(); unbindControls(); unbindDirectListeners();
      if (frameId !== null && windowRef.cancelAnimationFrame) windowRef.cancelAnimationFrame(frameId); frameId = null;
      unbindLedgerNavigation();
      ledgerPresenter.destroy();
      highestChapter = 0; achievementClearEnabled = true; elapsedDrop = 0;
      if (ui.pauseOverlay) ui.pauseOverlay.hidden = true; if (ui.itemPanel) ui.itemPanel.hidden = true; if (ui.storyPanel) ui.storyPanel.hidden = true;
    }
    var api = { engine: engine, chooseMode: guardAfterDestroy(chooseMode), startMode: guardAfterDestroy(startMode), showRules: guardAfterDestroy(showRules), closeRules: guardAfterDestroy(closeRules),
      setAchievementClearEnabled: guardAfterDestroy(setAchievementClearEnabled), restart: guardAfterDestroy(restart), returnToMenu: guardAfterDestroy(returnToMenu), processAction: guardAfterDestroy(processAction),
      continueAfterEnding: guardAfterDestroy(continueAfterEnding), settleEnding: guardAfterDestroy(settleEnding),
      applyProgress: guardAfterDestroy(applyProgress), advanceFrame: guardAfterDestroy(advanceFrame), spawnNextPiece: guardAfterDestroy(spawnNextPiece), handleGameOver: guardAfterDestroy(handleGameOver), getSnapshot: getSnapshot,
      destroy: destroy };
    refreshDailyOrder();
    if (settings.bindLedgerNavigation !== false) {
      unbindLedgerNavigation = ledgerPresenter.bindNavigation({
        onOpen: function () {
          refreshDailyOrder();
          renderMilitaryUI(true);
          announce('宫廷军功册已打开');
        },
        onClose: function () {
          refreshDailyOrder();
          renderMilitaryUI();
          announce('已返回模式选择');
        },
        onEffectToggle: toggleImperialGlow
      });
    }
    setAchievementClearEnabled(true); updateUI(); if (autoLoop && windowRef.requestAnimationFrame) frameId = windowRef.requestAnimationFrame(guardedFrame); return api;
  }
  global.TetrisGame = { createApp: createApp, instance: null };
  if (typeof document !== 'undefined' && typeof window !== 'undefined') {
    var start = function () { if (!global.TetrisGame.instance) global.TetrisGame.instance = createApp(document, window); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this));
