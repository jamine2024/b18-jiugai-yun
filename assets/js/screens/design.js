(function () {
  'use strict';

  var B18 = window.B18;
  var activeFamily = 'all';

  function familyName(api, id) {
    var list = api.catalog.COLOR_FAMILIES;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i].name;
    return id;
  }

  function render(root, api) {
    var ui = api.ui;
    var esc = ui.esc;
    var state = api.state;
    var colors = api.catalog.COLORS;
    var byId = api.catalog.COLOR_BY_ID;
    var families = api.catalog.COLOR_FAMILIES;
    var officialOrder = ['cream', 'grey'];
    var primary = state.scheme && byId[state.scheme] ? byId[state.scheme] : null;
    var compareIds = (state.compareColors || []).filter(function (id) { return !!byId[id]; }).slice(0, 3);
    var compareSet = {};
    compareIds.forEach(function (id) { compareSet[id] = true; });

    if (activeFamily !== 'all' && !families.some(function (f) { return f.id === activeFamily; })) activeFamily = 'all';
    var demoColors = colors.filter(function (c) {
      if (c.official) return false;
      return activeFamily === 'all' || c.family === activeFamily;
    });

    // 官方样例两张大卡：保留 .design-card / data-scheme 供原有验收选择器使用。
    var officialCards = officialOrder.map(function (id) {
      var c = byId[id];
      var isSelected = primary && primary.id === id;
      return '<button class="design-card' + (isSelected ? ' is-selected' : '') + '" type="button"' +
        ' role="radio" aria-checked="' + (isSelected ? 'true' : 'false') + '" data-scheme="' + esc(id) + '">' +
        '<span class="design-figure">' +
          '<img src="' + esc(c.img) + '" alt="' + esc(c.name) + '配色示意：保留木地板的客厅" loading="lazy" width="1280" height="854">' +
          '<span class="design-chip" aria-hidden="true">' + (isSelected ? '当前主色 ✓' : '设为主色') + '</span>' +
          '<span class="design-colorbar" aria-hidden="true"><i style="background:' + esc(c.wall) + '"></i><i style="background:#c8a37b"></i><i style="background:#6f5b47"></i></span>' +
        '</span>' +
        '<span class="design-meta">' +
          '<span class="design-meta-top">' +
            '<span><span class="design-en">' + esc(c.en) + ' · 官方样例</span><span class="design-name">' + esc(c.name) + '</span></span>' +
            '<span class="design-dot" aria-hidden="true"></span>' +
          '</span>' +
          '<span class="design-desc">' + esc(c.desc) + '</span>' +
        '</span>' +
      '</button>';
    }).join('');

    // 三格对比条
    var compareSlots = '';
    for (var slot = 0; slot < 3; slot++) {
      var cid = compareIds[slot];
      if (!cid) {
        compareSlots += '<div class="compare-slot compare-slot--empty">' +
          '<span class="compare-plus" aria-hidden="true">＋</span>' +
          '<strong>还空一个对比位</strong>' +
          '<p>在下方演示色卡里点选颜色加入对比（最多 3 色）</p>' +
          '</div>';
        continue;
      }
      var c = byId[cid];
      var isPrimary = primary && primary.id === cid;
      compareSlots += '<article class="compare-card' + (isPrimary ? ' is-primary' : '') + '" data-compare="' + esc(cid) + '">' +
        '<figure class="compare-figure">' +
          '<img src="' + esc(c.img) + '" alt="' + esc(c.name) + '配色示意：保留木地板的客厅" loading="lazy" width="1280" height="854">' +
          '<figcaption class="compare-caption"><span class="compare-dot" style="background:' + esc(c.wall) + '"></span>' +
            '<span><strong>' + esc(c.name) + '</strong><small>' + esc(familyName(api, c.family)) + ' · ' + esc(c.wall) + '</small></span>' +
            (c.official ? '<span class="b18-badge b18-badge-ok">官方</span>' : '<span class="b18-badge b18-badge-pending">演示色卡</span>') +
          '</figcaption>' +
        '</figure>' +
        '<div class="compare-actions">' +
          '<button class="b18-btn b18-btn-sm ' + (isPrimary ? 'b18-btn-ghost' : 'b18-btn-primary') + '" type="button" data-set-primary="' + esc(cid) + '"' + (isPrimary ? ' aria-pressed="true"' : '') + '>' + (isPrimary ? '当前主色 ✓' : '设为主色') + '</button>' +
          '<button class="compare-remove" type="button" data-remove-compare="' + esc(cid) + '"' + (compareIds.length <= 1 ? ' disabled' : '') + '>移出对比</button>' +
        '</div>' +
      '</article>';
    }

    // 色系筛选
    var familyTabs = '<button class="family-tab' + (activeFamily === 'all' ? ' is-active' : '') + '" type="button" role="tab" aria-selected="' + (activeFamily === 'all' ? 'true' : 'false') + '" data-family="all">全部</button>' +
      families.map(function (f) {
        return '<button class="family-tab' + (activeFamily === f.id ? ' is-active' : '') + '" type="button" role="tab" aria-selected="' + (activeFamily === f.id ? 'true' : 'false') + '" data-family="' + esc(f.id) + '">' + esc(f.name) + '</button>';
      }).join('');

    // 演示色卡网格
    var swatches = demoColors.map(function (c) {
      var inCompare = !!compareSet[c.id];
      var isPrimary = primary && primary.id === c.id;
      return '<div class="swatch-card' + (isPrimary ? ' is-primary' : '') + (inCompare ? ' is-compared' : '') + '">' +
        '<button class="swatch" type="button" data-color="' + esc(c.id) + '" aria-pressed="' + (inCompare ? 'true' : 'false') + '" aria-label="' + (inCompare ? '移出对比：' : '加入对比：') + esc(c.name) + '">' +
          '<span class="swatch-dot" style="background:' + esc(c.wall) + '"></span>' +
          '<span class="swatch-text"><strong>' + esc(c.name) + '</strong><small>' + esc(c.note) + '</small></span>' +
          '<span class="swatch-state">' + (inCompare ? '对比中 ✓' : '＋ 对比') + '</span>' +
        '</button>' +
        '<button class="swatch-primary" type="button" data-set-primary="' + esc(c.id) + '"' + (isPrimary ? ' aria-pressed="true"' : '') + '>' + (isPrimary ? '当前主色 ✓' : '设为主色') + '</button>' +
      '</div>';
    }).join('');

    var current = primary;
    var currentKind = current ? (current.official ? '官方样例' : '演示色卡') : '';

    root.innerHTML =
      '<div class="b18-page design-page">' +
        '<div class="b18-page-head design-head">' +
          '<div>' +
            '<p class="eyebrow">02 · 配色工作室</p>' +
            '<h1>同一间客厅，<br class="design-br">更多配色。</h1>' +
            '<p class="lede">16 种预置配色 = 官方样例 2 色 + 演示色卡 14 色。只比较墙面颜色；选色不改变工程量与价格。</p>' +
          '</div>' +
          '<span class="b18-badge b18-badge-info">预置配色示意 · 非实拍</span>' +
        '</div>' +

        '<section class="design-section" aria-labelledby="official-title">' +
          '<div class="design-section-head">' +
            '<div><p class="eyebrow">官方样例</p><h2 class="design-section-title" id="official-title">米白 / 浅灰：组委会样例的两版配色</h2></div>' +
            '<p class="b18-hint">官方样例的 2 色沿用组委会口径；不改变 32㎡ × 30 元的暂估。</p>' +
          '</div>' +
          '<div class="design-grid" role="radiogroup" aria-label="官方样例配色">' + officialCards + '</div>' +
        '</section>' +

        '<section class="design-section design-compare" aria-labelledby="compare-title">' +
          '<div class="design-section-head">' +
            '<div><p class="eyebrow">同时对比</p><h2 class="design-section-title" id="compare-title">把想看的颜色放在一起</h2></div>' +
            '<span class="b18-badge" id="compare-count">对比中 ' + compareIds.length + ' / 3</span>' +
          '</div>' +
          '<div class="compare-grid">' + compareSlots + '</div>' +
          '<p class="b18-hint">点下方演示色卡可加入或移出对比（最多 3 个）；对比只影响预览，点「设为主色」才写入当前方案。</p>' +
        '</section>' +

        '<section class="design-section design-library" aria-labelledby="library-title">' +
          '<div class="design-section-head">' +
            '<div><p class="eyebrow">演示色卡 · 14 色</p><h2 class="design-section-title" id="library-title">更多颜色，按色系挑</h2></div>' +
            '<div class="family-tabs" role="tablist" aria-label="色系筛选">' + familyTabs + '</div>' +
          '</div>' +
          '<div class="swatch-grid">' + swatches + '</div>' +
          '<p class="b18-hint">演示色卡仅作配色示意，不代表真实涂料色号；点击色卡加入对比，点「设为主色」再写入方案。</p>' +
        '</section>' +

        '<div class="design-panel b18-card b18-card--soft">' +
          '<div class="design-summary">' +
            '<p class="eyebrow">当前方案</p>' +
            '<h2 class="design-summary-title" id="design-summary-title">' +
              (current
                ? '<span class="summary-swatch" style="background:' + esc(current.wall) + '"></span>' + esc(current.name) +
                  ' <span class="b18-badge ' + (current.official ? 'b18-badge-ok' : 'b18-badge-pending') + '">' + esc(currentKind) + '</span>'
                : '还没有选择主色') +
            '</h2>' +
            '<p class="b18-hint">' +
              (current
                ? (current.official
                    ? '确认后进入暂估单：墙面涂刷 32 平方米 × 30 元 = 960 元，另有 3 项待核查，不写 0 元。'
                    : '演示色卡，仅作示意；不改变官方工程量与价格，也不代表真实涂料色号。')
                : '先在官方样例或演示色卡里选一版主色；选色不改变工程量，只影响墙面效果与方案记录。') +
            '</p>' +
          '</div>' +
          '<div class="b18-actions design-actions">' +
            '<button class="b18-textlink" type="button" data-go="quote">先看暂估单怎么算</button>' +
            '<button class="b18-btn b18-btn-primary" type="button" data-confirm' + (current ? '' : ' disabled') + '>' +
              (current ? '用「' + esc(current.name) + '」生成暂估单 →' : '请先选择主色') +
            '</button>' +
          '</div>' +
        '</div>' +

        '<p class="design-footnote">' +
          '<span class="dot" aria-hidden="true"></span>' +
          '16 张图片均为预置配色示意，非实拍；本次演示不接实时图像生成模型，14 个演示色卡不代表真实色号。' +
        '</p>' +
      '</div>';

    // 官方样例两卡：点击设为主色；保留左右方向键切换。
    var cardButtons = Array.prototype.slice.call(root.querySelectorAll('.design-card'));
    cardButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-scheme');
        if (!byId[id]) return;
        var result = api.actions.selectScheme(id);
        if (!result.ok) ui.toast(result.error || '选择失败，请重试。', 'error');
      });
    });
    var officialGroup = root.querySelector('.design-grid');
    if (officialGroup) {
      officialGroup.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        e.preventDefault();
        var currentId = api.state.scheme || officialOrder[0];
        var idx = officialOrder.indexOf(currentId);
        if (idx < 0) idx = 0;
        var step = (e.key === 'ArrowRight' || e.key === 'ArrowDown') ? 1 : -1;
        var nextId = officialOrder[(idx + step + officialOrder.length) % officialOrder.length];
        api.actions.selectScheme(nextId);
        var nextBtn = root.querySelector('.design-card[data-scheme="' + nextId + '"]');
        if (nextBtn) nextBtn.focus();
      });
    }

    // 演示色卡：点击加入/移出对比。
    Array.prototype.slice.call(root.querySelectorAll('.swatch')).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-color');
        var c = byId[id];
        if (!c) return;
        var wasIn = (api.state.compareColors || []).indexOf(id) >= 0;
        var res = api.actions.toggleCompareColor(id);
        if (res && res.ok) ui.toast((wasIn ? '已移出对比：' : '已加入对比：') + c.name);
        else ui.toast((res && res.error) || '对比色操作失败。', 'error');
      });
    });

    // 对比条与色卡上的「设为主色」
    Array.prototype.slice.call(root.querySelectorAll('[data-set-primary]')).forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        var id = btn.getAttribute('data-set-primary');
        var c = byId[id];
        if (!c) return;
        var res = api.actions.selectScheme(id);
        if (res && res.ok) ui.toast('主色已设为：' + c.name);
        else ui.toast((res && res.error) || '设置失败。', 'error');
      });
    });

    // 移出对比
    Array.prototype.slice.call(root.querySelectorAll('[data-remove-compare]')).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-remove-compare');
        var res = api.actions.toggleCompareColor(id);
        if (res && !res.ok) ui.toast(res.error || '至少保留一个对比颜色。', 'error');
      });
    });

    // 色系筛选只切换本地筛选状态，重新渲染本屏。
    Array.prototype.slice.call(root.querySelectorAll('.family-tab')).forEach(function (btn) {
      btn.addEventListener('click', function () {
        activeFamily = btn.getAttribute('data-family');
        render(root, api);
      });
    });

    var confirmBtn = root.querySelector('[data-confirm]');
    if (confirmBtn) {
      confirmBtn.addEventListener('click', function () {
        var s = api.state.scheme;
        if (!s) {
          ui.toast('先选一版主色，再生成暂估单。', 'error');
          return;
        }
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
