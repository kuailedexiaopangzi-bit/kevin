(function (global) {
  'use strict';
  var STORAGE_KEY = 'dual-mode-endless-military-enabled:v1';

  function createStore(storage) {
    var enabled = false;
    var persistent = Boolean(storage);
    if (persistent) {
      try {
        enabled = storage.getItem(STORAGE_KEY) === 'true';
        if (enabled) storage.setItem(STORAGE_KEY, 'true');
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
