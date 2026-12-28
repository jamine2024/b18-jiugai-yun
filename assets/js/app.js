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

  function renderModeBanner(state) {
    var banner = document.getElementById('mode-banner');
    if (!banner) return;
    var id = state.templateId || 'official';
    var tpl = B18.catalog.TEMPLATE_BY_ID[id];
    if (id !== 'official' && tpl) {
      // 按「改造范围」生成的清单显示范围标签（整屋全改 / 局部改 …），其余模板仍显示模板名。
      var label = typeof B18.scopeLabel === 'function' ? B18.scopeLabel(state) : tpl.name;
      banner.hidden = false;
      banner.innerHTML = '<div class="mode-banner-inner"><span class="mode-dot"></span>' +
        '<span><b>扩展演示模板 · ' + ui.esc(label) + '</b>　数量为示例、单价待填；非组委会数据</span>' +
        '<button class="mode-banner-btn" type="button" data-restore-official>回到官方样例</button></div>';
      return;
    }
    var extra = state.customItems ? state.customItems.length : 0;
    var edited = state.officialEdits ? Object.keys(state.officialEdits).length : 0;
    if (extra > 0 || edited > 0) {
      var bits = [];
      if (edited > 0) bits.push('官方样例已手动修改 ' + edited + ' 行');
      if (extra > 0) bits.push('已添加 ' + extra + ' 个扩展演示项');
      var tail = edited > 0
        ? '　当前数字含演示修改，不是组委会原始数据；扩展项单独标「演示填写」'
        : '　官方样例小计不变，扩展项单独标「演示填写」，非组委会数据';
      banner.hidden = false;
      banner.innerHTML = '<div class="mode-banner-inner"><span class="mode-dot"></span>' +
        '<span><b>' + bits.join(' · ') + '</b>' + tail + '</span>' +
        '<button class="mode-banner-btn" type="button" data-restore-official>恢复官方样例</button></div>';
      return;
    }
    banner.hidden = true;
    banner.innerHTML = '';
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
      config: B18,
      catalog: B18.catalog,
      picker: B18.itemPicker
    };

    renderStepper(id, state);
    renderModeBanner(state);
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
      var restore = e.target.closest ? e.target.closest('[data-restore-official]') : null;
      if (restore) {
        e.preventDefault();
        B18.actions.restoreOfficialSample();
        B18.go('knowledge');
        ui.toast('已恢复官方样例');
        return;
      }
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
    if (B18.workspace && typeof B18.workspace.init === 'function') B18.workspace.init();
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
