(function () {
  'use strict';

  var B18 = window.B18;
  var ui = B18.ui;
  var root = document.getElementById('screen-root');
  var stepper = document.getElementById('stepper');
  var lastScreen = null;

  function screenDef(id) {
    for (var i = 0; i < B18.SCREEN_LIST.length; i++) {
      if (B18.SCREEN_LIST[i].id === id) return B18.SCREEN_LIST[i];
    }
    return B18.SCREEN_LIST[0];
  }

  function stepIndex(step) {
    var i = B18.STEP_ORDER.indexOf(step);
    return i < 0 ? 0 : i;
  }

  function renderStepper(activeId, state) {
    if (!stepper) return;
    var doneIdx = stepIndex(state.step);
    var html = '';
    B18.SCREEN_LIST.forEach(function (item, i) {
      var active = item.id === activeId;
      var done = i <= doneIdx && !active;
      var cls = 'step' + (active ? ' is-active' : '') + (done ? ' is-done' : '');
      html += '<a class="' + cls + '" href="#/' + item.id + '"' + (active ? ' aria-current="page"' : '') + '>' +
        '<span class="step-num">' + (done ? '✓' : (i + 1)) + '</span>' +
        '<span class="step-label">' + ui.esc(item.label) + '</span>' +
        '</a>';
      if (i < B18.SCREEN_LIST.length - 1) html += '<span class="step-line" aria-hidden="true"></span>';
    });
    stepper.innerHTML = html;
  }

  function render() {
    var id = B18.router.current();
    var def = screenDef(id);
    var state = B18.store.get();
    var screen = B18.screens[id];

    root.innerHTML = '';
    var section = document.createElement('section');
    section.className = 'screen screen-' + id;
    section.id = 'screen-' + id;
    root.appendChild(section);

    var api = {
      get state() { return B18.store.get(); },
      go: B18.go,
      actions: B18.actions,
      quote: B18.quote,
      ui: ui,
      config: B18
    };

    renderStepper(id, state);
    document.title = def.title + ' · 旧改云 | B18 演示原型';

    try {
      if (screen && typeof screen.render === 'function') {
        screen.render(section, api);
      } else {
        section.innerHTML = '<div class="b18-card"><p>模块加载中：' + ui.esc(id) + '</p></div>';
      }
    } catch (err) {
      console.error('[B18] render failed:', id, err);
      section.innerHTML = '<div class="b18-card b18-note">页面出了点问题，请点右上角「重置演示」后重试。</div>';
    }

    if (lastScreen !== id) {
      lastScreen = id;
      window.scrollTo(0, 0);
    }
  }

  function bindGlobal() {
    document.addEventListener('click', function (e) {
      var reset = e.target.closest ? e.target.closest('[data-reset-demo]') : null;
      if (!reset) return;
      e.preventDefault();
      B18.actions.resetDemo();
      B18.go('knowledge');
      ui.toast('已重置为初始演示状态');
    });
    window.addEventListener('hashchange', render);
    var btn = document.getElementById('reset-demo');
    if (btn) btn.setAttribute('type', 'button');
  }

  B18.__render = render;
  B18.__onRouteSame = function () { render(); };

  function boot() {
    if (!location.hash || !B18.router.parse()) {
      if (history.replaceState) history.replaceState(null, '', '#/knowledge');
      else location.hash = '#/knowledge';
    }
    bindGlobal();
    render();
    if (B18.store && typeof B18.store.subscribe === 'function') {
      B18.store.subscribe(render);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
