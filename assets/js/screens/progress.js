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
    Array.prototype.forEach.call(root.querySelectorAll('[data-proc-toggle]'), function (btn) {
      btn.addEventListener('click', function () {
        var res = api.actions.toggleProcurement(btn.getAttribute('data-proc-toggle'));
        if (res && res.ok) api.ui.toast(res.bought ? '已标记为已采购（演示）' : '已改回未采购（演示）');
        else if (res && res.error) api.ui.toast(res.error, 'error');
      });
    });
    var allBtn = root.querySelector('[data-proc-all]');
    if (allBtn) {
      allBtn.addEventListener('click', function () {
        var res = api.actions.markAllProcurement();
        if (res && res.ok) api.ui.toast('采购清单已全部标记为已采购（演示）');
        else if (res && res.error) api.ui.toast(res.error, 'error');
      });
    }
    var finishBtn = root.querySelector('[data-action="finish-construction"]');
    if (finishBtn) {
      finishBtn.addEventListener('click', function () {
        var res = api.actions.finishConstruction();
        if (res && res.ok) api.ui.toast('已登记完工（演示）');
        else if (res && res.error) api.ui.toast(res.error, 'error');
      });
    }
    var journalBtn = root.querySelector('[data-action="add-journal"]');
    if (journalBtn) {
      journalBtn.addEventListener('click', function () {
        var input = root.querySelector('#journal-input');
        var res = api.actions.addJournal(input ? input.value : '');
        if (res && res.ok) api.ui.toast('施工日志已记录（演示）');
        else api.ui.toast((res && res.error) || '日志保存失败', 'error');
      });
    }
  }

  function previewHtml(ui) {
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
    return preview;
  }

  function renderEmpty(root, api) {
    var ui = api.ui;
    var state = api.state;
    var official = api.quote.isOfficialTemplate(state);
    // 按「改造范围」生成的清单显示范围标签；其它模板回退模板名。
    var tplName = (api.config && typeof api.config.scopeLabel === 'function') ? api.config.scopeLabel(state) : ((api.catalog.TEMPLATE_BY_ID[state.templateId] || { name: '扩展模板' }).name);
    var badge = official ? '尚未确认现场记录' : '扩展模板 · 尚未确认';
    var title = official
      ? '现场核查确认后，这里会生成采购清单与施工进度'
      : '确认现场记录后，这里会按已定价项目推导采购清单与进度';
    var hint = official
      ? '当前没有采购项，施工也尚未开始。先回到现场记录，确认本次核查结果；报价、采购与进度会一起更新。'
      : '当前没有采购项。扩展模板不自动注入官方 3㎡ × 40 元；只有填写了数量和演示单价的项目才会进入采购清单与演示合计，待核价项目不计入。';

    root.innerHTML =
      '<div class="b18-page progress-page">' +
        '<header class="b18-page-head progress-head">' +
          '<div>' +
            '<p class="eyebrow">07 · 更新' + (official ? '' : ' · 扩展模板') + '</p>' +
            '<h1>采购与施工进度</h1>' +
            '<p class="lede">' + (official
              ? '现场核查确认后，采购清单与施工进度会在这里一起生成。'
              : '扩展模板：确认现场记录后，按已定价的扩展项目推导采购清单与进度。') + '</p>' +
          '</div>' +
          '<span class="b18-badge b18-badge-info progress-empty-badge">' + ui.esc(badge) + (official ? '' : ' · ' + ui.esc(tplName)) + '</span>' +
        '</header>' +

        '<section class="b18-card progress-empty" aria-labelledby="progress-empty-title">' +
          '<span class="progress-empty-icon" aria-hidden="true">' + ICON_CLIPBOARD + '</span>' +
          '<div class="progress-empty-body">' +
            '<h2 id="progress-empty-title">' + ui.esc(title) + '</h2>' +
            '<p class="b18-hint">' + ui.esc(hint) + '</p>' +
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
          '<div class="progress-preview-grid">' + previewHtml(ui) + '</div>' +
          '<p class="b18-hint progress-preview-foot">当前仅是流程预览，未确认现场核查前不会产生已完成节点。</p>' +
        '</section>' +
      '</div>';

    bind(root, api);
  }

  function timelineHtml(state, ui, official, listLength) {
    var verified = findEntry(state, '已核查');
    var construction = findEntry(state, '施工中');
    var finishedEntry = findEntry(state, '已完工');
    var started = !!construction;
    var finished = !!finishedEntry;
    var purchaseNote = started
      ? ''
      : (official
        ? '采购清单已生成，当前状态「未采购」。'
        : (listLength ? '采购清单已按已定价项目生成，当前状态「未采购」。' : '当前没有已定价项目，采购清单为空。'));
    var stages = [
      { name: '待核查', cls: 'is-done', status: '已完成', time: '', note: '' },
      { name: '已核查', cls: 'is-done', status: '已完成', time: verified && verified.at ? ui.when(verified.at) : '', note: verified && verified.note ? verified.note : '' },
      { name: '待采购', cls: started ? 'is-done' : 'is-current', status: started ? '已完成' : '当前阶段', time: '', note: purchaseNote },
      { name: '施工中', cls: finished ? 'is-done' : (started ? 'is-current' : 'is-pending'), status: finished ? '已完成' : (started ? '当前阶段' : '待开始'), time: construction && construction.at ? ui.when(construction.at) : '', note: construction && construction.note ? construction.note : '' },
      { name: '已完工', cls: finished ? 'is-current' : 'is-pending', status: finished ? '当前阶段' : '待开始', time: finishedEntry && finishedEntry.at ? ui.when(finishedEntry.at) : '', note: finishedEntry && finishedEntry.note ? finishedEntry.note : '' }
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
    return { html: timeline, started: started, finished: finished };
  }

  function renderConfirmed(root, api) {
    var ui = api.ui;
    var state = api.state;
    var official = api.quote.isOfficialTemplate(state);
    // 按「改造范围」生成的清单显示范围标签；其它模板回退模板名。
    var tplName = (api.config && typeof api.config.scopeLabel === 'function') ? api.config.scopeLabel(state) : ((api.catalog.TEMPLATE_BY_ID[state.templateId] || { name: '扩展模板' }).name);
    var totals = api.quote.totals(state);
    var rows = api.quote.rows(state);
    var paint = findRow(rows, 'paint');
    var repair = findRow(rows, 'repair');
    var list = api.quote.procurement(state);
    var tl = timelineHtml(state, ui, official, list.length);
    var started = tl.started;
    var finished = tl.finished;
    var procMap = state.procurement && typeof state.procurement === 'object' ? state.procurement : {};
    var boughtCount = 0;

    var procHtml = '';
    list.forEach(function (item) {
      var bought = !!(procMap[item.id] && procMap[item.id].bought);
      if (bought) boughtCount += 1;
      procHtml +=
        '<li class="proc-row' + (bought ? ' proc-row--bought' : '') + '">' +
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
            (bought
              ? '<span class="b18-badge b18-badge-ok">已采购（演示）</span>' + (procMap[item.id].at ? '<span class="proc-time b18-num">' + ui.esc(ui.when(procMap[item.id].at)) + '</span>' : '')
              : '<span class="b18-badge b18-badge-pending">' + ui.esc(item.state) + '</span>') +
            '<button class="proc-toggle" type="button" data-proc-toggle="' + ui.esc(item.id) + '">' + (bought ? '改回未采购' : '标记已采购') + '</button>' +
          '</div>' +
        '</li>';
    });
    if (!procHtml) {
      procHtml = '<li class="proc-row proc-row--empty"><span class="b18-hint">' +
        (official ? '采购清单待生成，请先确认现场核查记录。' : '暂无可推导的采购项：当前项目全部待核价。') +
        '</span></li>';
    }

    var allBought = list.length > 0 && boughtCount === list.length;
    var headBadges;
    if (official) {
      headBadges =
        '<span class="b18-badge ' + (allBought ? 'b18-badge-ok' : 'b18-badge-pending') + '">已完成现场检查 · ' + (list.length ? (allBought ? '已全部采购（演示）' : '已采购 ' + boughtCount + ' / ' + list.length) : '未采购') + '</span>' +
        (finished ? '<span class="b18-badge b18-badge-ok">已完工 · 演示</span>' : (started ? '<span class="b18-badge b18-badge-clay">施工中 · 演示</span>' : ''));
    } else {
      headBadges =
        '<span class="b18-badge b18-badge-pending">扩展模板 · 演示推导</span>' +
        (list.length
          ? '<span class="b18-badge ' + (allBought ? 'b18-badge-ok' : 'b18-badge-info') + '">已完成现场检查 · ' + (allBought ? '已全部采购（演示）' : '已采购 ' + boughtCount + ' / ' + list.length) + '</span>'
          : '<span class="b18-badge b18-badge-info">待核价 · 暂无采购项</span>') +
        (finished ? '<span class="b18-badge b18-badge-ok">已完工 · 演示</span>' : (started ? '<span class="b18-badge b18-badge-clay">施工中 · 演示</span>' : ''));
    }

    var procBadge = list.length
      ? ui.esc(list.length) + ' 项 · 已采购 ' + ui.esc(boughtCount) + ' / ' + ui.esc(list.length)
      : (official ? '0 项' : '待核价 · 暂无采购项');
    var procPct = list.length ? Math.round(boughtCount / list.length * 100) : 0;
    var procProgressHtml = list.length
      ? '<div class="proc-progress" aria-label="采购进度">' +
          '<div class="proc-progress-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + procPct + '"><i style="width:' + procPct + '%"></i></div>' +
          '<span class="proc-progress-text">已采购 <strong class="b18-num">' + ui.esc(boughtCount) + ' / ' + ui.esc(list.length) + '</strong>（演示登记）</span>' +
          (boughtCount < list.length ? '<button class="b18-btn b18-btn-sm b18-btn-ghost" type="button" data-proc-all>全部标记已采购</button>' : '') +
        '</div>'
      : '';
    var procFoot = official
      ? '清单由已确认报价项推导；不含规格、品牌和单价，规格与用量以现场核算为准。'
      : '清单由已定价的扩展项目推导；待核价项目不生成采购项；不含规格、品牌和单价，规格与用量以现场核算为准。';
    var ctaHint = official
      ? '进度为演示登记，非工地实时监控；可施工日期仍待确认。'
      : '进度为演示登记，非工地实时监控；扩展模板的施工日期以实际确认为准。';

    var journal = Array.isArray(state.journal) ? state.journal : [];
    var journalHtml =
      '<section class="b18-card journal-card" aria-labelledby="journal-title">' +
        '<div class="progress-card-head">' +
          '<h2 class="b18-section-title" id="journal-title">施工日志</h2>' +
          '<span class="b18-badge b18-badge-info">演示登记 · ' + ui.esc(journal.length) + ' 条</span>' +
        '</div>' +
        (journal.length
          ? '<ul class="journal-list">' + journal.slice().reverse().map(function (j) {
              return '<li><time class="b18-num">' + ui.esc(ui.when(j.at)) + '</time><p>' + ui.esc(j.text) + '</p></li>';
            }).join('') + '</ul>'
          : '<p class="b18-hint">还没有施工日志。记录一条现场进展（演示），只保存在本机浏览器。</p>') +
        '<div class="journal-form">' +
          '<label class="journal-label" for="journal-input">新增一条日志（最多 200 字）</label>' +
          '<div class="journal-input-row">' +
            '<input class="b18-input" id="journal-input" type="text" maxlength="200" autocomplete="off" placeholder="例如：墙面基层清理完成，明天开始涂刷">' +
            '<button class="b18-btn b18-btn-sm b18-btn-primary" type="button" data-action="add-journal">记录</button>' +
          '</div>' +
        '</div>' +
      '</section>';

    var recent = (state.history || []).slice(-8).reverse();
    var updatesHtml =
      '<section class="b18-card b18-card--soft updates-card" aria-labelledby="updates-title">' +
        '<div class="progress-card-head">' +
          '<h2 class="b18-section-title" id="updates-title">更新记录</h2>' +
          '<span class="b18-badge b18-badge-info">最近 ' + ui.esc(recent.length) + ' 条</span>' +
        '</div>' +
        (recent.length
          ? '<ul class="upd-list">' + recent.map(function (e) {
              return '<li class="upd-item"><time class="b18-num">' + ui.esc(ui.when(e.at)) + '</time><span>' + ui.esc(e.text) + '</span></li>';
            }).join('') + '</ul>'
          : '<p class="b18-hint">还没有更新记录。</p>') +
      '</section>';

    var sideHtml = '';
    if (official) {
      var customPricedLines = rows.filter(function (r) { return r.source !== 'official' && r.status !== 'pending'; }).map(function (r) {
        return '<div class="progress-summary-line"><span>' + ui.esc(r.name) + ' <small>演示填写</small></span><span>' + ui.esc(ui.money(r.amount)) + '</span></div>';
      }).join('');
      var extraPending = Math.max(0, totals.pendingCount - totals.officialPending);
      sideHtml =
        '<section class="b18-card b18-card--brand progress-summary" aria-labelledby="progress-summary-title">' +
          '<p class="progress-summary-label" id="progress-summary-title">更新后两项合计 · 暂估</p>' +
          '<p class="progress-summary-amount">' + ui.esc(ui.money(totals.officialTotal)) + '</p>' +
          '<p class="progress-summary-sub">含 ' + ui.esc(totals.officialPending) + ' 项待核查未计入' + (extraPending ? ' · 另有 ' + ui.esc(extraPending) + ' 项扩展待核价' : '') + '</p>' +
          '<div class="progress-summary-lines">' +
            '<div><span>墙面涂刷</span><span>' + ui.esc(ui.money(paint ? paint.amount : 960)) + '</span></div>' +
            '<div><span>基层局部修补</span><span>' + ui.esc(ui.money(repair ? repair.amount : 120)) + '</span></div>' +
            (customPricedLines
              ? '<div class="progress-summary-extra-title">扩展项（演示填写）</div>' + customPricedLines +
                '<div class="progress-summary-line progress-summary-line--extra"><span>扩展项小计</span><span>' + ui.esc(ui.money(totals.customTotal)) + '</span></div>'
              : '') +
          '</div>' +
          '<p class="progress-summary-pending">仍待确认：窗边起皮整体处理范围、木地板保护费、可施工日期（周五前未确认）。</p>' +
          '<div class="progress-summary-actions">' +
            '<button class="b18-btn b18-btn-ghost b18-btn-block progress-summary-btn" type="button" data-action="go-quote">查看更新后的暂估单</button>' +
            '<button class="progress-summary-link" type="button" data-action="go-onsite">回到现场记录</button>' +
          '</div>' +
        '</section>';
    } else {
      var pricedRows = rows.filter(function (r) { return r.status !== 'pending'; });
      var pricedLines = pricedRows.slice(0, 5).map(function (r) {
        return '<div><span>' + ui.esc(r.name) + '</span><span>' + ui.esc(ui.money(r.amount)) + '</span></div>';
      }).join('');
      if (pricedRows.length > 5) pricedLines += '<div><span>另有 ' + ui.esc(pricedRows.length - 5) + ' 项</span><span>见暂估单</span></div>';
      if (!pricedLines) pricedLines = '<div><span>暂无已定价项目</span><span>待核价</span></div>';
      sideHtml =
        '<section class="b18-card b18-card--brand progress-summary progress-summary--ext" aria-labelledby="progress-summary-title">' +
          '<p class="progress-summary-label" id="progress-summary-title">' + ui.esc(tplName) + ' · 演示合计</p>' +
          '<p class="progress-summary-amount">' + (totals.hasPriced ? ui.esc(ui.money(totals.total)) : '待核价') + '</p>' +
          '<p class="progress-summary-sub">价格由填写者确定，非企业报价；含 ' + ui.esc(totals.pendingCount) + ' 项待核价未计入</p>' +
          '<div class="progress-summary-lines">' + pricedLines + '</div>' +
          '<p class="progress-summary-pending">' + (totals.pendingCount
            ? '待核价 ' + ui.esc(totals.pendingCount) + ' 项：回暂估单填写数量与演示单价后才计入。'
            : '所有项目均已填写演示单价；仍不代表企业真实报价。') + '</p>' +
          '<div class="progress-summary-actions">' +
            '<button class="b18-btn b18-btn-ghost b18-btn-block progress-summary-btn" type="button" data-action="go-quote">查看更新后的暂估单</button>' +
            '<button class="progress-summary-link" type="button" data-action="go-onsite">回到现场记录</button>' +
          '</div>' +
        '</section>';
    }

    root.innerHTML =
      '<div class="b18-page progress-page' + (official ? '' : ' progress-page--ext') + '">' +
        '<header class="b18-page-head progress-head">' +
          '<div>' +
            '<p class="eyebrow">07 · 更新' + (official ? '' : ' · 扩展模板') + '</p>' +
            '<h1>采购与施工进度</h1>' +
            '<p class="lede">' + (official
              ? '采购清单由已确认报价项推导；进度为演示登记，可随时回到现场记录核对。'
              : '采购清单按已定价的扩展项目推导；待核价项目不计入；进度为演示登记，不是真实采购或监控。') + '</p>' +
          '</div>' +
          '<div class="progress-head-badges">' + headBadges + '</div>' +
        '</header>' +

        '<div class="progress-layout">' +
          '<div class="progress-main">' +
            '<section class="b18-card proc-card" aria-labelledby="proc-title">' +
              '<div class="progress-card-head">' +
                '<h2 class="b18-section-title" id="proc-title">采购清单</h2>' +
                '<span class="b18-badge b18-badge-pending">' + procBadge + '</span>' +
              '</div>' +
              procProgressHtml +
              '<ul class="proc-list">' + procHtml + '</ul>' +
              '<p class="b18-hint proc-foot">' + ui.esc(procFoot) + '</p>' +
            '</section>' +

            '<section class="b18-card timeline-card" aria-labelledby="timeline-title">' +
              '<div class="progress-card-head">' +
                '<h2 class="b18-section-title" id="timeline-title">施工进度</h2>' +
                '<span class="b18-badge b18-badge-info">演示登记</span>' +
              '</div>' +
              '<ol class="timeline">' + tl.html + '</ol>' +
              '<div class="progress-cta">' +
                (finished
                  ? '<span class="progress-done-pill">' + ICON_CHECK + ' 已登记完工（演示）</span>'
                  : (started
                    ? '<button class="b18-btn b18-btn-primary" type="button" data-action="finish-construction">登记完工（演示）</button>'
                    : '<button class="b18-btn b18-btn-primary" type="button" data-action="start-construction">登记开始施工（演示）</button>')) +
                '<p class="b18-hint progress-cta-hint">' + ui.esc(ctaHint) + '</p>' +
              '</div>' +
            '</section>' +

            journalHtml +
            updatesHtml +
          '</div>' +

          '<aside class="progress-side">' + sideHtml + '</aside>' +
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
