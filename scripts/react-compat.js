/*
 * Tiny hook compatibility layer for this single-screen game.
 * React/ReactDOM are bundled locally (React 16.0.x); this supplies the small
 * useState/useEffect surface used by this app and a createRoot-like entrypoint.
 * It intentionally re-renders the one root component after state changes.
 */
(function () {
  'use strict';

  var rootNode = null;
  var rootComponent = null;
  var rootProps = null;
  var stateSlots = [];
  var initializedSlots = {};
  var effectSlots = [];
  var hookCursor = 0;
  var pendingEffects = [];
  var renderQueued = false;
  var rendering = false;

  function showBootError(message) {
    var box = document.getElementById('boot-error');
    var detail = document.getElementById('boot-error-detail');
    if (detail) detail.textContent = String(message || '未知錯誤');
    if (box) box.hidden = false;
  }

  if (!window.React || !window.ReactDOM || typeof window.ReactDOM.render !== 'function') {
    showBootError('遊戲核心函式庫未能載入。請重新下載完整 ZIP，並確認 vendor 資料夾與 index.html 位於同一層。');
    return;
  }

  var React = window.React;
  var ReactDOM = window.ReactDOM;
  var domRender = ReactDOM.render.bind(ReactDOM);

  function scheduleRender() {
    if (renderQueued || !rootNode || !rootComponent) return;
    renderQueued = true;
    Promise.resolve().then(function () {
      renderQueued = false;
      renderRoot();
    });
  }

  function useState(initialValue) {
    var slot = hookCursor++;
    if (!initializedSlots[slot]) {
      stateSlots[slot] = typeof initialValue === 'function' ? initialValue() : initialValue;
      initializedSlots[slot] = true;
    }
    function setState(nextValue) {
      var next = typeof nextValue === 'function' ? nextValue(stateSlots[slot]) : nextValue;
      if (Object.is(next, stateSlots[slot])) return;
      stateSlots[slot] = next;
      scheduleRender();
    }
    return [stateSlots[slot], setState];
  }

  function sameDeps(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return false;
    return true;
  }

  function useEffect(effect, deps) {
    var slot = hookCursor++;
    var previous = effectSlots[slot];
    var shouldRun = !previous || !Array.isArray(deps) || !sameDeps(previous.deps, deps);
    if (!shouldRun) return;
    pendingEffects.push(function () {
      var current = effectSlots[slot];
      if (current && typeof current.cleanup === 'function') {
        try { current.cleanup(); } catch (error) { console.error(error); }
      }
      var cleanup = effect();
      effectSlots[slot] = { deps: Array.isArray(deps) ? deps.slice() : null, cleanup: cleanup };
    });
  }

  function useMemo(factory, deps) {
    var slot = hookCursor++;
    var previous = effectSlots[slot];
    if (!previous || !sameDeps(previous.deps, deps)) {
      var value = factory();
      effectSlots[slot] = { deps: Array.isArray(deps) ? deps.slice() : null, value: value };
      return value;
    }
    return previous.value;
  }

  React.useState = useState;
  React.useEffect = useEffect;
  React.useMemo = useMemo;

  function renderRoot() {
    if (!rootNode || !rootComponent || rendering) return;
    rendering = true;
    hookCursor = 0;
    pendingEffects = [];
    try {
      domRender(React.createElement(rootComponent, rootProps || {}), rootNode);
      var effectsToRun = pendingEffects.slice();
      pendingEffects = [];
      for (var i = 0; i < effectsToRun.length; i++) {
        try { effectsToRun[i](); } catch (error) { console.error(error); showBootError(error && error.message ? error.message : error); }
      }
    } catch (error) {
      console.error('遊戲畫面渲染失敗：', error);
      showBootError(error && error.stack ? error.stack : error);
    } finally {
      rendering = false;
    }
  }

  ReactDOM.createRoot = function (container) {
    rootNode = container;
    return {
      render: function (element) {
        if (!element || typeof element.type !== 'function') {
          showBootError('遊戲入口元件格式不正確。');
          return;
        }
        rootComponent = element.type;
        rootProps = element.props || {};
        renderRoot();
      }
    };
  };

  window.addEventListener('error', function (event) {
    if (event && event.message && !event.target) showBootError(event.message);
  });
  window.addEventListener('unhandledrejection', function (event) {
    var reason = event && event.reason;
    showBootError(reason && reason.message ? reason.message : reason || '非同步執行錯誤');
  });
})();
