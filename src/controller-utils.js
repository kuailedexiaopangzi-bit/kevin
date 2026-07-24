(function (global) {
  'use strict';
  function keyToAction(event) {
    var key = String(event.key || '').toLowerCase(); var code = event.code || '';
    if (key === 'arrowleft' || code === 'ArrowLeft') return 'left';
    if (key === 'arrowright' || code === 'ArrowRight') return 'right';
    if (key === 'arrowdown' || code === 'ArrowDown') return 'softDrop';
    if (key === 'arrowup' || key === 'x' || code === 'ArrowUp' || code === 'KeyX') return 'rotate';
    if (key === ' ' || code === 'Space') return 'hardDrop';
    if (key === 'p' || code === 'KeyP') return 'pause';
    return null;
  }
  function createActionDispatcher(handler, options) {
    var settings = options || {}; var now = settings.now || function () { return Date.now(); };
    var duplicateWindow = typeof settings.duplicateWindow === 'number' ? settings.duplicateWindow : 90; var last = null;
    return function dispatch(action, source, event) {
      var time = now();
      if (last && last.action === action && last.source !== source && time - last.time < duplicateWindow) { if (event && event.preventDefault) event.preventDefault(); return false; }
      last = { action: action, source: source, time: time }; handler(action, { source: source, event: event || null }); return true;
    };
  }
  function isInteractiveTarget(target) {
    if (!target) return false;
    if (typeof target.closest === 'function') {
      return Boolean(target.closest('button,a,input,select,textarea,[role="button"],[contenteditable="true"]'));
    }
    var node = target;
    while (node) {
      var tag = String(node.tagName || '').toUpperCase();
      var role = node.getAttribute ? String(node.getAttribute('role') || '').toLowerCase() : '';
      var editable = node.getAttribute ? String(node.getAttribute('contenteditable') || '').toLowerCase() : '';
      if (tag === 'BUTTON' || tag === 'A' || tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || role === 'button' || editable === 'true') return true;
      node = node.parentElement || null;
    }
    return false;
  }
  function bindControls(documentRef, handler, options) {
    var dispatch = createActionDispatcher(handler, options);
    function onKeyDown(event) {
      if (isInteractiveTarget(event.target) || event.isComposing) return;
      var action = keyToAction(event); if (!action) return;
      if (event.repeat && (action === 'pause' || action === 'hardDrop' || action === 'rotate')) { event.preventDefault(); return; }
      event.preventDefault(); dispatch(action, 'keyboard', event);
    }
    documentRef.addEventListener('keydown', onKeyDown);
    var controls = Array.from(documentRef.querySelectorAll('[data-action]'));
    var controlHandlers = controls.map(function (element) {
      var pointerListener = function (event) { event.preventDefault(); dispatch(element.dataset.action, 'pointer', event); };
      var clickListener = function (event) {
        if (event.detail !== 0) return;
        event.preventDefault(); dispatch(element.dataset.action, 'accessible-click', event);
      };
      element.addEventListener('pointerdown', pointerListener); element.addEventListener('click', clickListener);
      return { element: element, pointerListener: pointerListener, clickListener: clickListener };
    });
    return function unbind() {
      documentRef.removeEventListener('keydown', onKeyDown);
      controlHandlers.forEach(function (binding) {
        binding.element.removeEventListener('pointerdown', binding.pointerListener);
        binding.element.removeEventListener('click', binding.clickListener);
      });
    };
  }
  global.TetrisController = { keyToAction: keyToAction, createActionDispatcher: createActionDispatcher, isInteractiveTarget: isInteractiveTarget, bindControls: bindControls };
}(typeof globalThis !== 'undefined' ? globalThis : this));
