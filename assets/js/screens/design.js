(function () {
  'use strict';

  var B18 = window.B18;

  function render(root, api) {
    var ui = api.ui;
    var esc = ui.esc;
    var state = api.state;
    var schemes = api.config.SCHEMES;
    var order = ['cream', 'grey'];
    var selected = state.scheme && schemes[state.scheme] ? state.scheme : null;

    var cards = order.map(function (id) {
      var s = schemes[id];
      var isSelected = selected === id;
      return '<button class="design-card' + (isSelected ? ' is-selected' : '') + '" type="button"' +
        ' role="radio" aria-checked="' + (isSelected ? 'true' : 'false') + '" data-scheme="' + esc(id) + '">' +
        '<span class="design-figure">' +
          '<img src="' + esc(s.img) + '" alt="' + esc(s.name) + '配色示意：保留木地板的客厅" loading="lazy" width="1200" height="900">' +
          '<span class="design-chip" aria-hidden="true">' + (isSelected ? '已选 ✓' : '选这版') + '</span>' +
          '<span class="design-colorbar" aria-hidden="true"><i style="background:' + (id === 'cream' ? '#e8dcc8' : '#d9dad6') + '"></i><i style="background:#c8a37b"></i><i style="background:#6f5b47"></i></span>' +
        '</span>' +
        '<span class="design-meta">' +
          '<span class="design-meta-top">' +
            '<span><span class="design-en">' + esc(s.en) + '</span><span class="design-name">' + esc(s.name) + '</span></span>' +
            '<span class="design-dot" aria-hidden="true"></span>' +
          '</span>' +
          '<span class="design-desc">' + esc(s.desc) + '</span>' +
        '</span>' +
      '</button>';
    }).join('');

    var current = selected ? schemes[selected] : null;

    root.innerHTML =
      '<div class="b18-page design-page">' +
        '<div class="b18-page-head design-head">' +
          '<div>' +
            '<p class="eyebrow">02 · 两版配色</p>' +
            '<h1>同一间客厅，<br class="design-br">两版配色。</h1>' +
            '<p class="lede">保留木地板与原有格局，只比较墙面颜色。选一版，作为暂估方案的配色依据。</p>' +
          '</div>' +
          '<span class="b18-badge b18-badge-info">预置配色示意 · 非实拍</span>' +
        '</div>' +

        '<div class="design-grid" role="radiogroup" aria-label="选择墙面配色">' + cards + '</div>' +

        '<div class="design-panel b18-card b18-card--soft">' +
          '<div class="design-summary">' +
            '<p class="eyebrow">当前方案</p>' +
            '<h2 class="design-summary-title" id="design-summary-title">' +
              (current ? '<span class="summary-swatch summary-swatch--' + esc(current.id) + '"></span>' + esc(current.name) + ' · 保留木地板的客厅' : '还没有选择配色') +
            '</h2>' +
            '<p class="b18-hint">' +
              (current
                ? '确认后进入暂估单：墙面涂刷 32 平方米 × 30 元 = 960 元，另有 3 项待核查，不写 0 元。'
                : '先在上面选一版配色；两版都不改变工程量，只影响墙面效果与业主选择。') +
            '</p>' +
          '</div>' +
          '<div class="b18-actions design-actions">' +
            '<button class="b18-textlink" type="button" data-go="quote">先看暂估单怎么算</button>' +
            '<button class="b18-btn b18-btn-primary" type="button" data-confirm' + (current ? '' : ' disabled') + '>' +
              (current ? '用「' + esc(current.name) + '」生成暂估单 →' : '请先选择一版配色') +
            '</button>' +
          '</div>' +
        '</div>' +

        '<p class="design-footnote">' +
          '<span class="dot" aria-hidden="true"></span>' +
          '两版图片均为预置配色示意，非实拍；本次演示不接实时图像生成模型。' +
        '</p>' +
      '</div>';

    var cardButtons = Array.prototype.slice.call(root.querySelectorAll('.design-card'));

    cardButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-scheme');
        if (!api.config.SCHEMES[id]) return;
        var result = api.actions.selectScheme(id);
        if (!result.ok) ui.toast(result.error || '选择失败，请重试。', 'error');
      });
    });

    var group = root.querySelector('.design-grid');
    if (group) {
      group.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        e.preventDefault();
        var currentId = api.state.scheme || order[0];
        var idx = order.indexOf(currentId);
        var step = (e.key === 'ArrowRight' || e.key === 'ArrowDown') ? 1 : -1;
        var nextId = order[(idx + step + order.length) % order.length];
        api.actions.selectScheme(nextId);
        var nextBtn = document.querySelector('.design-card[data-scheme="' + nextId + '"]');
        if (nextBtn) nextBtn.focus();
      });
    }

    var confirmBtn = root.querySelector('[data-confirm]');
    if (confirmBtn) {
      confirmBtn.addEventListener('click', function () {
        var s = api.state.scheme;
        if (!s) {
          ui.toast('先选一版配色，再生成暂估单。', 'error');
          return;
        }
        var a = api.actions.selectScheme(s);
        if (!a.ok) { ui.toast(a.error || '选择失败，请重试。', 'error'); return; }
        var r = api.actions.generateEstimate();
        if (!r.ok) { ui.toast(r.error || '生成暂估单失败。', 'error'); return; }
        api.go('quote');
      });
    }

    Array.prototype.slice.call(root.querySelectorAll('[data-go]')).forEach(function (el) {
      el.addEventListener('click', function () { api.go(el.getAttribute('data-go')); });
    });
  }

  B18.screens.design = { id: 'design', render: render };
})();
