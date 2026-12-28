(function () {
  'use strict';

  var B18 = window.B18;

  var ICON_CHECK = '<svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true"><path d="M4.5 10.4l3.4 3.3 7.6-7.4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var ICON_CLIPBOARD = '<svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true"><rect x="8" y="7" width="16" height="20" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12.5 7V5.8h7V7M12 14h8M12 18.5h8M12 23h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  var ARROW = '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M4 10h11M11 5.5 15.5 10 11 14.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function findEntry(state, phase) {
    if (!state || !Array.isArray(state.progress)) return null;
    for (var i = 0; i < state.progress.length; i++) {
      var p = state.progress[i];
      if (p && p.phase === phase) return p;
    }
    return null;
  }

  function findRow(rows, id) {
    for (var i = 0; i < rows.length; i++) if (rows[i].id === id) return rows[i];
    return null;
  }

  function bind(root, api) {
    var startBtn = root.querySelector('[data-action="start-construction"]');
    if (startBtn) {
      startBtn.addEventListener('click', function () {
        var res = api.actions.startConstruction();
        if (res && res.ok) {
          // 状态更新后 app 会同步重渲染，时间线与按钮都由最新 state 推导。
          api.ui.toast('进度已更新为「施工中」（演示）');
        } else if (res && res.error) {
          api.ui.toast(res.error, 'error');
        }
      });
    }
    var goOnsite = root.querySelector('[data-action="go-onsite"]');
    if (goOnsite) {
      goOnsite.addEventListener('click', function () { api.go('onsite'); });
    }
    var goQuote = root.querySelector('[data-action="go-quote"]');
    if (goQuote) {
      goQuote.addEventListener('click', function () { api.go('quote'); });
    }
  }

  function renderEmpty(root, api) {
    var ui = api.ui;
    var stages = ['待核查', '已核查', '待采购', '施工中'];
    var preview = '';
    stages.forEach(function (name, i) {
      preview +=
        '<div class="preview-node">' +
          '<span class="preview-node-num">0' + (i + 1) + '</span>' +
          '<span class="preview-node-name">' + ui.esc(name) + '</span>' +
          '<span class="preview-node-state">未开始</span>' +
        '</div>';
    });

    root.innerHTML =
      '<div class="b18-page progress-page">' +
        '<header class="b18-page-head progress-head">' +
          '<div>' +
            '<p class="eyebrow">环节 6 · 更新</p>' +
            '<h1>采购与施工进度</h1>' +
            '<p class="lede">现场核查确认后，采购清单与施工进度会在这里一起生成。</p>' +
          '</div>' +
          '<span class="b18-badge b18-badge-info progress-empty-badge">尚未确认现场记录</span>' +
        '</header>' +

        '<section class="b18-card progress-empty" aria-labelledby="progress-empty-title">' +
          '<span class="progress-empty-icon" aria-hidden="true">' + ICON_CLIPBOARD + '</span>' +
          '<div class="progress-empty-body">' +
            '<h2 id="progress-empty-title">现场核查确认后，这里会生成采购清单与施工进度</h2>' +
            '<p class="b18-hint">当前没有采购项，施工也尚未开始。先回到现场记录，确认本次核查结果；报价、采购与进度会一起更新。</p>' +
            '<div class="b18-actions progress-empty-actions">' +
              '<button class="b18-btn b18-btn-primary" type="button" data-action="go-onsite">去现场记录 ' + ARROW + '</button>' +
            '</div>' +
          '</div>' +
        '</section>' +

        '<section class="b18-card b18-card--soft progress-preview" aria-labelledby="progress-preview-title">' +
          '<div class="progress-card-head">' +
            '<h2 class="b18-section-title" id="progress-preview-title">进度阶段预览</h2>' +
            '<span class="b18-badge b18-badge-info">全部未开始</span>' +
          '</div>' +
          '<div class="progress-preview-grid">' + preview + '</div>' +
          '<p class="b18-hint progress-preview-foot">当前仅是流程预览，未确认现场核查前不会产生已完成节点。</p>' +
        '</section>' +
      '</div>';

    bind(root, api);
  }

  function renderConfirmed(root, api) {
    var ui = api.ui;
    var state = api.state;
    var totals = api.quote.totals(state);
    var rows = api.quote.rows(state);
    var paint = findRow(rows, 'paint');
    var repair = findRow(rows, 'repair');
    var list = api.quote.procurement(state);
    var verified = findEntry(state, '已核查');
    var construction = findEntry(state, '施工中');
    var started = !!construction;

    var procHtml = '';
    list.forEach(function (item) {
      procHtml +=
        '<li class="proc-row">' +
          '<div class="proc-field proc-field--material">' +
            '<span class="proc-label">材料</span>' +
            '<span class="proc-material">' + ui.esc(item.material) + '</span>' +
            (item.note ? '<span class="proc-note">' + ui.esc(item.note) + '</span>' : '') +
          '</div>' +
          '<div class="proc-field">' +
            '<span class="proc-label">备料数量</span>' +
            '<span class="proc-value">' + ui.esc(item.qty) + '</span>' +
          '</div>' +
          '<div class="proc-field">' +
            '<span class="proc-label">来源报价项</span>' +
            '<span class="proc-value">' + ui.esc(item.source) + '</span>' +
          '</div>' +
          '<div class="proc-field proc-field--status">' +
            '<span class="proc-label">采购状态</span>' +
            '<span class="b18-badge b18-badge-pending">' + ui.esc(item.state) + '</span>' +
          '</div>' +
        '</li>';
    });
    if (!procHtml) {
      procHtml = '<li class="proc-row"><span class="b18-hint">采购清单待生成，请先确认现场核查记录。</span></li>';
    }

    // 时间线完全由 state 推导：不编造节点时间，只在 progress 里真有记录时显示时间。
    var stages = [
      {
        name: '待核查',
        cls: 'is-done',
        status: '已完成',
        time: '',
        note: ''
      },
      {
        name: '已核查',
        cls: 'is-done',
        status: '已完成',
        time: verified && verified.at ? ui.when(verified.at) : '',
        note: verified && verified.note ? verified.note : ''
      },
      {
        name: '待采购',
        cls: started ? 'is-done' : 'is-current',
        status: started ? '已完成' : '当前阶段',
        time: '',
        note: started ? '' : '采购清单已生成，当前状态「未采购」。'
      },
      {
        name: '施工中',
        cls: started ? 'is-current' : 'is-pending',
        status: started ? '当前阶段' : '待开始',
        time: construction && construction.at ? ui.when(construction.at) : '',
        note: construction && construction.note ? construction.note : ''
      }
    ];

    var timeline = '';
    stages.forEach(function (stage, i) {
      timeline +=
        '<li class="tl-item ' + stage.cls + '">' +
          '<span class="tl-dot" aria-hidden="true">' + (stage.cls === 'is-done' ? ICON_CHECK : (i + 1)) + '</span>' +
          '<div class="tl-body">' +
            '<div class="tl-head">' +
              '<span class="tl-title">' + ui.esc(stage.name) + '</span>' +
              '<span class="tl-status">' + ui.esc(stage.status) + '</span>' +
            '</div>' +
            (stage.time ? '<div class="tl-time">' + ui.esc(stage.time) + '</div>' : '') +
            (stage.note ? '<p class="tl-note">' + ui.esc(stage.note) + '</p>' : '') +
          '</div>' +
        '</li>';
    });

    root.innerHTML =
      '<div class="b18-page progress-page">' +
        '<header class="b18-page-head progress-head">' +
          '<div>' +
            '<p class="eyebrow">环节 6 · 更新</p>' +
            '<h1>采购与施工进度</h1>' +
            '<p class="lede">采购清单由已确认报价项推导；进度为演示登记，可随时回到现场记录核对。</p>' +
          '</div>' +
          '<div class="progress-head-badges">' +
            '<span class="b18-badge b18-badge-pending">已完成现场检查 · 未采购</span>' +
            (started ? '<span class="b18-badge b18-badge-clay">施工中 · 演示</span>' : '') +
          '</div>' +
        '</header>' +

        '<div class="progress-layout">' +
          '<div class="progress-main">' +
            '<section class="b18-card proc-card" aria-labelledby="proc-title">' +
              '<div class="progress-card-head">' +
                '<h2 class="b18-section-title" id="proc-title">采购清单</h2>' +
                '<span class="b18-badge b18-badge-pending">' + ui.esc(list.length) + ' 项 · 未采购</span>' +
              '</div>' +
              '<ul class="proc-list">' + procHtml + '</ul>' +
              '<p class="b18-hint proc-foot">清单由已确认报价项推导；不含规格、品牌和单价，规格与用量以现场核算为准。</p>' +
            '</section>' +

            '<section class="b18-card timeline-card" aria-labelledby="timeline-title">' +
              '<div class="progress-card-head">' +
                '<h2 class="b18-section-title" id="timeline-title">施工进度</h2>' +
                '<span class="b18-badge b18-badge-info">演示登记</span>' +
              '</div>' +
              '<ol class="timeline">' + timeline + '</ol>' +
              '<div class="progress-cta">' +
                (started
                  ? '<span class="progress-done-pill">' + ICON_CHECK + ' 已登记施工中（演示）</span>'
                  : '<button class="b18-btn b18-btn-primary" type="button" data-action="start-construction">登记开始施工（演示）</button>') +
                '<p class="b18-hint progress-cta-hint">进度为演示登记，非工地实时监控；可施工日期仍待确认。</p>' +
              '</div>' +
            '</section>' +
          '</div>' +

          '<aside class="progress-side">' +
            '<section class="b18-card b18-card--brand progress-summary" aria-labelledby="progress-summary-title">' +
              '<p class="progress-summary-label" id="progress-summary-title">更新后两项合计 · 暂估</p>' +
              '<p class="progress-summary-amount">' + ui.esc(ui.money(totals.total)) + '</p>' +
              '<p class="progress-summary-sub">含 ' + ui.esc(totals.pendingCount) + ' 项待核查未计入</p>' +
              '<div class="progress-summary-lines">' +
                '<div><span>墙面涂刷</span><span>' + ui.esc(ui.money(paint ? paint.amount : 960)) + '</span></div>' +
                '<div><span>基层局部修补</span><span>' + ui.esc(ui.money(repair ? repair.amount : 120)) + '</span></div>' +
              '</div>' +
              '<p class="progress-summary-pending">仍待确认：窗边起皮整体处理范围、木地板保护费、可施工日期（周五前未确认）。</p>' +
              '<div class="progress-summary-actions">' +
                '<button class="b18-btn b18-btn-ghost b18-btn-block progress-summary-btn" type="button" data-action="go-quote">查看更新后的暂估单</button>' +
                '<button class="progress-summary-link" type="button" data-action="go-onsite">回到现场记录</button>' +
              '</div>' +
            '</section>' +
          '</aside>' +
        '</div>' +
      '</div>';

    bind(root, api);
  }

  B18.screens.progress = {
    id: 'progress',
    render: function (root, api) {
      if (api.state.onsiteConfirmed === true) renderConfirmed(root, api);
      else renderEmpty(root, api);
    }
  };
})();
