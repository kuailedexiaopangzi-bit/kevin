(function (global) {
  'use strict';
  var DISCLAIMER = '本游戏为架空历史奇幻作品，人物与事件均为虚构演绎。';
  var CAMPAIGN = {
    id: 'story', title: '剧情模式', subtitle: '叶卡捷琳娜二世救援纪事',
    chapters: [
      { title: '冬宫裂缝', dialogue: '冬宫地基在极光中开裂。叶卡捷琳娜二世命你以方块筑起第一道支撑，救援从此刻开始。' },
      { title: '琥珀齿轮', dialogue: '第一处裂缝已被封住。失落的琥珀齿轮在废墟间发光，它将重新驱动宫廷机关。', reward: { mode: 'single', artId: 'normal-amber-gear', label: '琥珀齿轮', description: '重新驱动冬宫机关。', concealed: false } },
      { title: '冰封长廊', dialogue: '齿轮转动，冰封长廊的大门缓缓开启。继续清除阻塞，为被困的人们开辟道路。', reward: { mode: 'single', artId: 'normal-corridor-key', label: '长廊钥匙', description: '开启冰封长廊的下一道门。', concealed: false } },
      { title: '钟楼密令', dialogue: '钟声穿透暴雪。女皇的密令指向旧钟楼，那里藏着修复王冠的最后线索。', reward: { mode: 'single', artId: 'normal-tower-order', label: '钟楼密令', description: '指明王冠线索所在的位置。', concealed: false } },
      { title: '破碎皇冠', dialogue: '皇冠碎片终于齐聚，但冬宫仍在震颤。稳住阵线，完成最后的四行壮举。', reward: { mode: 'single', artId: 'normal-crown-shards', label: '皇冠碎片', description: '拼合修复王冠所需的缺口。', concealed: false } },
      { title: '女皇黎明', dialogue: '晨光照进修复后的冬宫。叶卡捷琳娜二世向你致意，这座城市因你的勇气迎来新生。', reward: { mode: 'single', artId: 'normal-dawn', label: '女皇黎明', description: '冬宫获救的纪念画。', concealed: false } }
    ],
    ending: '冬宫获救，女皇与城中众人迎来平静的黎明。'
  };
  var GOALS = [
    { kind: 'lines', value: 5 }, { kind: 'lines', value: 15 }, { kind: 'level', value: 3 },
    { kind: 'lines', value: 30 }, { kind: 'final', level: 5, tetrises: 1 }
  ];
  var GOAL_LABELS = ['累计消除 5 行', '累计消除 15 行', '达到 3 级', '累计消除 30 行', '达到 5 级，并完成至少一次四行消除'];
  var PROGRESS_KEY = 'dual-mode-story-highest-chapter';
  var LEGACY_PROGRESS_KEY = 'dual-tetris.highest.normal';
  var MIGRATION_KEY = 'dual-mode-story-progress:migrated-v1';
  function copyState(state) {
    return { chapter: state.chapter, lines: state.lines, level: state.level, tetrises: state.tetrises, completed: Boolean(state.completed) };
  }
  function createCampaignState() { return { chapter: 0, lines: 0, level: 1, tetrises: 0, completed: false }; }
  function withCampaignMetrics(state, metrics) {
    var next = copyState(state);
    if (typeof metrics.lines === 'number') next.lines = Math.max(0, Math.floor(metrics.lines));
    if (typeof metrics.level === 'number') next.level = Math.max(1, Math.floor(metrics.level));
    if (typeof metrics.tetrises === 'number') next.tetrises = Math.max(0, Math.floor(metrics.tetrises));
    return next;
  }
  function goalReached(state) {
    var goal = GOALS[state.chapter]; if (!goal || state.completed) return false;
    if (goal.kind === 'lines') return state.lines >= goal.value;
    if (goal.kind === 'level') return state.level >= goal.value;
    return state.level >= goal.level && state.tetrises >= goal.tetrises;
  }
  function objectiveRatio(state) {
    switch (state.chapter) {
      case 0: return Math.min(1, state.lines / 5);
      case 1: return Math.min(1, Math.max(0, state.lines - 5) / 10);
      case 2: return Math.min(1, Math.max(0, state.level - 1) / 2);
      case 3: return Math.min(1, Math.max(0, state.lines - 15) / 15);
      case 4: return Math.min(Math.min(1, Math.max(0, state.level - 3) / 2), Math.min(1, state.tetrises));
      default: return 1;
    }
  }
  function advanceCampaignIfReady(state) {
    if (!goalReached(state)) return { state: copyState(state), advanced: false };
    var next = copyState(state); next.chapter = Math.min(next.chapter + 1, CAMPAIGN.chapters.length - 1);
    if (next.chapter === CAMPAIGN.chapters.length - 1) next.completed = true;
    return { state: next, advanced: true };
  }
  function getCampaignReward(chapterIndex) {
    var chapter = CAMPAIGN.chapters[chapterIndex], reward = chapter && chapter.reward;
    return reward ? { mode: 'single', artId: reward.artId, label: reward.label, description: reward.description, concealed: false, items: [] } : null;
  }
  function getCampaignGoal(state) {
    if (state.completed) return { label: '全部章节完成', progress: '冬宫救援已载入史册', ratio: 1 };
    var goal = GOALS[state.chapter], progress;
    if (goal.kind === 'lines') progress = state.lines + ' / ' + goal.value + ' 行';
    else if (goal.kind === 'level') progress = state.level + ' / ' + goal.value + ' 级';
    else progress = state.level + ' / ' + goal.level + ' 级 · 四行消除 ' + state.tetrises + ' / 1';
    return { label: GOAL_LABELS[state.chapter], progress: progress, ratio: objectiveRatio(state) };
  }
  function sanitizeProgress(value) {
    var progress = Number(value);
    return Number.isFinite(progress) ? Math.max(0, Math.min(5, Math.floor(progress))) : 0;
  }
  function readItem(storage, key) {
    if (!storage) return { ok: false, value: null };
    try { return { ok: true, value: storage.getItem(key) }; }
    catch (error) { return { ok: false, value: null }; }
  }
  function readProgress(storage, key) {
    var result = readItem(storage, key);
    return { ok: result.ok, value: result.ok ? sanitizeProgress(result.value) : 0 };
  }
  function writeItem(storage, key, value) {
    if (!storage) return false;
    try { storage.setItem(key, String(value)); return true; }
    catch (error) { return false; }
  }
  function loadCampaignProgress(storage) {
    var target = readProgress(storage, PROGRESS_KEY), current = target.value;
    var migration = readItem(storage, MIGRATION_KEY);
    if (migration.ok && migration.value !== '1') {
      var legacy = readProgress(storage, LEGACY_PROGRESS_KEY);
      if (legacy.ok) current = Math.max(current, legacy.value);
      if (target.ok && legacy.ok && writeItem(storage, PROGRESS_KEY, current)) writeItem(storage, MIGRATION_KEY, '1');
    }
    return current;
  }
  function saveCampaignProgress(chapter, storage, sessionPrevious) {
    var next = Math.max(sanitizeProgress(sessionPrevious), sanitizeProgress(chapter));
    var persisted = readProgress(storage, PROGRESS_KEY);
    if (!persisted.ok) return next;
    next = Math.max(next, persisted.value);
    if (next > persisted.value) writeItem(storage, PROGRESS_KEY, next);
    return next;
  }
  global.TetrisStory = {
    DISCLAIMER: DISCLAIMER, CAMPAIGN: CAMPAIGN, GOALS: GOALS,
    createCampaignState: createCampaignState, withCampaignMetrics: withCampaignMetrics,
    advanceCampaignIfReady: advanceCampaignIfReady, getCampaignReward: getCampaignReward,
    getCampaignGoal: getCampaignGoal, loadCampaignProgress: loadCampaignProgress,
    saveCampaignProgress: saveCampaignProgress
  };
}(typeof globalThis !== 'undefined' ? globalThis : this));
