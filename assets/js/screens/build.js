(function () {
  'use strict';

  var B18 = window.B18;

  var ICON_CHECK = '<svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true"><path d="M4.5 10.4l3.4 3.3 7.6-7.4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var ARROW = '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M4 10h11M11 5.5 15.5 10 11 14.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  // 屏内页签（不写路由、不写 state）：「采购 · 进场」「施工节点」「进度」。
  // 默认：还有采购项没进场时看采购，否则看节点；切页签后重渲染会保留。
  var activeTab = null;
  var activeTabCode = '';
  var TABS = ['purchase', 'nodes', 'progress'];

  function tabOf(view) {
    // 换了施工单（重新现场确认 / 重置后再确认）就不沿用上一张单的页签。
    if (activeTabCode !== view.code) { activeTab = null; activeTabCode = view.code; }
    if (activeTab && TABS.indexOf(activeTab) >= 0) return activeTab;
    var pending = view.purchase.some(function (p) { return p.status !== 'accepted'; });
    return pending ? 'purchase' : 'nodes';
  }

  var BUY_STATUS = {
    todo: { label: '待采购', cls: 'b18-badge-pending' },
    ordered: { label: '已下单', cls: 'b18-badge-info' },
    arrived: { label: '已到货', cls: 'b18-badge-clay' },
    accepted: { label: '已进场', cls: 'b18-badge-ok' }
  };

  var NODE_STATUS = {
    todo: { label: '未开始', cls: 'b18-badge-pending' },
    doing: { label: '施工中', cls: 'b18-badge-clay' },
    done: { label: '已完成', cls: 'b18-badge-ok' }
  };

  function nodeStatusText(n) {
    if (n.status === 'todo') return n.ready ? '可开工' : '未开始';
    return NODE_STATUS[n.status] ? NODE_STATUS[n.status].label : n.status;
  }

  function nodeStatusCls(n) {
    if (n.status === 'todo') return n.ready ? 'b18-badge-info' : 'b18-badge-pending';
    return NODE_STATUS[n.status] ? NODE_STATUS[n.status].cls : 'b18-badge-info';
  }

  // 期望完工只读：官方样例用「可施工日期」那行的记录（如 周五前，未确认）；扩展模板用预约里填的期望完工。
  function finishHint(state, api) {
    if (api.quote.isOfficialTemplate(state)) {
      var rows = api.quote.rows(state);
      for (var i = 0; i < rows.length; i++) {
        if (rows[i].id === 'date' && rows[i].note) return '期望完工：' + rows[i].note;
      }
      return '';
    }
    if (state.appointment && state.appointment.deadline) return '期望完工：' + state.appointment.deadline;
    return '';
  }

  function bind(root, api) {
    Array.prototype.forEach.call(root.querySelectorAll('[data-build-tab]'), function (btn) {
      btn.addEventListener('click', function () {
        activeTab = btn.getAttribute('data-build-tab');
        if (typeof B18.__render === 'function') B18.__render();
      });
    });
    Array.prototype.forEach.call(root.querySelectorAll('[data-action="go-onsite"]'), function (btn) {
      btn.addEventListener('click', function () { api.go('onsite'); });
    });
    Array.prototype.forEach.call(root.querySelectorAll('[data-action="go-quote"]'), function (btn) {
      btn.addEventListener('click', function () { api.go('quote'); });
    });
    Array.prototype.forEach.call(root.querySelectorAll('[data-buy-order]'), function (btn) {
      btn.addEventListener('click', function () {
        var res = api.actions.orderPurchase(btn.getAttribute('data-buy-order'));
        if (res && res.ok) api.ui.toast('已下单');
        else if (res && res.error) api.ui.toast(res.error, 'error');
      });
    });
    Array.prototype.forEach.call(root.querySelectorAll('[data-buy-receive]'), function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-buy-receive');
        var input = root.querySelector('[data-arrived-qty="' + id + '"]');
        var res = api.actions.receivePurchase(id, input ? input.value : undefined);
        if (res && res.ok) api.ui.toast('已到货');
        else if (res && res.error) api.ui.toast(res.error, 'error');
      });
    });
    Array.prototype.forEach.call(root.querySelectorAll('[data-buy-accept]'), function (btn) {
      btn.addEventListener('click', function () {
        var res = api.actions.acceptPurchase(btn.getAttribute('data-buy-accept'));
        if (res && res.ok) api.ui.toast('已验收入场');
        else if (res && res.error) api.ui.toast(res.error, 'error');
      });
    });
    Array.prototype.forEach.call(root.querySelectorAll('[data-node-start]'), function (btn) {
      btn.addEventListener('click', function () {
        var res = api.actions.startNode(btn.getAttribute('data-node-start'));
        if (res && res.ok) api.ui.toast('已开始施工');
        else if (res && res.error) api.ui.toast(res.error, 'error');
      });
    });
    Array.prototype.forEach.call(root.querySelectorAll('[data-node-finish]'), function (btn) {
      btn.addEventListener('click', function () {
        var res = api.actions.finishNode(btn.getAttribute('data-node-finish'));
        if (res && res.ok) api.ui.toast(res.finished ? '已完工' : '节点已完成');
        else if (res && res.error) api.ui.toast(res.error, 'error');
      });
    });
    var journalBtn = root.querySelector('[data-action="add-journal"]');
    if (journalBtn) {
      journalBtn.addEventListener('click', function () {
        var input = root.querySelector('#journal-input');
        var res = api.actions.addJournal(input ? input.value : '');
        if (res && res.ok) api.ui.toast('施工日志已记录');
        else api.ui.toast((res && res.error) || '日志保存失败', 'error');
      });
    }
  }

  function renderGate(root, api) {
    var ui = api.ui;
    var state = api.state;
    var ordered = !!state.order;
    activeTab = null;
    activeTabCode = '';
    root.innerHTML =
      '<div class="b18-page build-page">' +
        '<header class="b18-page-head build-head">' +
          '<div>' +
            '<p class="eyebrow">07 · 施工</p>' +
            '<h1>现场确认后，生成施工单</h1>' +
            '<p class="lede">下单 → 现场确认 → 施工：采购项（柜子、瓷砖、涂料…）进场，节点开工，进度推进，最后完工。</p>' +
          '</div>' +
          '<span class="b18-badge b18-badge-info build-gate-badge">' + (ordered ? '已下单 · 待现场确认' : '尚未下单') + '</span>' +
        '</header>' +
        '<section class="b18-card build-gate" aria-labelledby="build-gate-title">' +
          '<h2 class="b18-section-title" id="build-gate-title">还没有施工单</h2>' +
          '<p class="b18-hint">施工单在「确认现场核查结果」那一刻生成：采购项从已确认的报价行派生（墙面涂料 32㎡、基层修补材料 3㎡），节点按工序排好。</p>' +
          '<div class="b18-actions build-gate-actions">' +
            '<button class="b18-btn b18-btn-primary" type="button" data-action="go-onsite">去现场确认 ' + ARROW + '</button>' +
            '<button class="b18-btn b18-btn-ghost" type="button" data-action="go-quote">看暂估单</button>' +
          '</div>' +
        '</section>' +
      '</div>';
    bind(root, api);
  }

  function buyRowHtml(p, nodeNames, ui) {
    var st = BUY_STATUS[p.status] || BUY_STATUS.todo;
    var qtyText = p.qty + ' ' + (p.unit || '项');
    var stateHtml = '<span class="b18-badge ' + st.cls + '">' + st.label + '</span>';
    var act = '';
    if (p.status === 'todo') {
      act = '<button class="b18-btn b18-btn-sm b18-btn-primary" type="button" data-buy-order="' + ui.esc(p.id) + '">下单</button>';
    } else if (p.status === 'ordered') {
      act = '<div class="buy-receive">' +
        '<label class="sr-only" for="arrived-' + ui.esc(p.id) + '">到货数量（' + ui.esc(p.unit) + '）</label>' +
        '<input class="b18-input buy-input" id="arrived-' + ui.esc(p.id) + '" data-arrived-qty="' + ui.esc(p.id) + '" type="number" inputmode="decimal" min="0" step="any" value="' + ui.esc(p.qty) + '">' +
        '<span class="buy-unit">' + ui.esc(p.unit) + '</span>' +
        '<button class="b18-btn b18-btn-sm b18-btn-primary" type="button" data-buy-receive="' + ui.esc(p.id) + '">登记到货</button>' +
      '</div>';
    } else if (p.status === 'arrived') {
      var arrived = p.arrivedQty == null ? '' : ('实到 ' + p.arrivedQty + ' ' + ui.esc(p.unit));
      var short = p.shortfall > 0 ? '<span class="buy-short">缺 ' + ui.esc(p.shortfall) + ' ' + ui.esc(p.unit) + '，补足后才能验收</span>' : '';
      // 短少时允许分批补到：输入本次补到的数量（已按剩余缺口预填），累计不能超过采购量。
      var more = p.shortfall > 0
        ? '<div class="buy-receive buy-receive--more">' +
            '<label class="sr-only" for="more-' + ui.esc(p.id) + '">本次补到数量（' + ui.esc(p.unit) + '）</label>' +
            '<input class="b18-input buy-input" id="more-' + ui.esc(p.id) + '" data-arrived-qty="' + ui.esc(p.id) + '" type="number" inputmode="decimal" min="0" step="any" max="' + ui.esc(p.shortfall) + '" value="' + ui.esc(p.shortfall) + '">' +
            '<span class="buy-unit">' + ui.esc(p.unit) + '</span>' +
            '<button class="b18-btn b18-btn-sm b18-btn-ghost" type="button" data-buy-receive="' + ui.esc(p.id) + '">补登记到货</button>' +
          '</div>'
        : '';
      act = '<div class="buy-arrived">' +
        '<span class="buy-arrived-qty b18-num">' + arrived + '</span>' + short + more +
        '<button class="b18-btn b18-btn-sm b18-btn-primary" type="button" data-buy-accept="' + ui.esc(p.id) + '"' + (p.shortfall > 0 ? ' disabled' : '') + '>验收入场</button>' +
      '</div>';
    } else {
      act = '<span class="buy-ok">' + ICON_CHECK + ' 已进场 · ' + ui.esc(ui.when(p.acceptedAt)) + '</span>';
    }
    return '<li class="buy-row buy-row--' + ui.esc(p.status) + '" data-buy-row="' + ui.esc(p.id) + '">' +
      '<div class="buy-main">' +
        '<span class="buy-material">' + ui.esc(p.material) + '</span>' +
        '<span class="buy-sub">用于「' + ui.esc(nodeNames[p.nodeId] || p.nodeId) + '」 · 来源：' + ui.esc(p.source || '报价行') + '</span>' +
      '</div>' +
      '<div class="buy-qty b18-num">' + ui.esc(qtyText) + '</div>' +
      '<div class="buy-state">' + stateHtml + '</div>' +
      '<div class="buy-act">' + act + '</div>' +
    '</li>';
  }

  function purchasePanel(view, ui) {
    var nodeNames = {};
    view.nodes.forEach(function (n) { nodeNames[n.id] = n.name; });
    var list = view.purchase.map(function (p) { return buyRowHtml(p, nodeNames, ui); }).join('');
    return '<section class="b18-card build-panel" data-build-panel="purchase" role="tabpanel" aria-label="采购 · 进场">' +
      '<div class="build-panel-head">' +
        '<h2 class="b18-section-title">采购 · 进场</h2>' +
        '<span class="b18-badge ' + (view.accepted === view.purchaseTotal ? 'b18-badge-ok' : 'b18-badge-pending') + '">已进场 ' + view.accepted + ' / ' + view.purchaseTotal + '</span>' +
      '</div>' +
      '<p class="b18-hint">采购项由已确认的报价行（材料名 × 数量）派生，不进金额。状态逐级推进：待采购 → 已下单 → 已到货 → 已进场；实到少于采购量时标「缺」，补足后才能验收。</p>' +
      (view.purchase.length
        ? '<ul class="buy-list">' + list + '</ul>'
        : '<p class="b18-hint build-empty-line">这份施工单没有已定价的采购项：先回暂估单给项目填好数量与单价，再现场确认。</p>') +
    '</section>';
  }

  function nodeNeedsHtml(nodeId, view, ui) {
    var items = view.purchase.filter(function (p) { return p.nodeId === nodeId; });
    if (!items.length) return '<p class="node-needs">本节点没有采购项</p>';
    var ok = items.filter(function (p) { return p.status === 'accepted'; }).length;
    return '<p class="node-needs">需要 ' + ui.esc(items.map(function (p) { return p.material + ' ' + p.qty + ' ' + p.unit; }).join('、')) + ' · 已进场 ' + ok + ' / ' + items.length + '</p>';
  }

  function nodesPanel(view, ui) {
    var rows = view.nodes.map(function (n, i) {
      var act = '';
      if (n.status === 'todo') {
        var btnLabel = n.ready ? '开始施工' : '未满足开工条件';
        act = '<button class="b18-btn b18-btn-sm ' + (n.ready ? 'b18-btn-primary' : 'b18-btn-ghost') + '" type="button" data-node-start="' + ui.esc(n.id) + '"' + (n.ready ? '' : ' disabled') + '>' + btnLabel + '</button>';
      } else if (n.status === 'doing') {
        act = '<button class="b18-btn b18-btn-sm b18-btn-primary" type="button" data-node-finish="' + ui.esc(n.id) + '">完成节点</button>';
      } else {
        act = '<span class="node-done">' + ICON_CHECK + ' 完成于 ' + ui.esc(ui.when(n.doneAt)) + '</span>';
      }
      var timeBits = [];
      if (n.startedAt) timeBits.push('开始 ' + ui.when(n.startedAt));
      if (n.doneAt) timeBits.push('完成 ' + ui.when(n.doneAt));
      return '<li class="node-row node-row--' + ui.esc(n.status) + (n.ready ? ' node-row--ready' : '') + '" data-node="' + ui.esc(n.id) + '">' +
        '<span class="node-seq b18-num">' + (i + 1 < 10 ? '0' : '') + (i + 1) + '</span>' +
        '<div class="node-main">' +
          '<div class="node-head"><span class="node-name">' + ui.esc(n.name) + '</span><span class="b18-badge ' + nodeStatusCls(n) + '">' + ui.esc(nodeStatusText(n)) + '</span></div>' +
          nodeNeedsHtml(n.id, view, ui) +
          (n.reasons.length ? '<p class="node-reasons">' + ui.esc(n.reasons.join('；')) + '</p>' : '') +
          (timeBits.length ? '<p class="node-time">' + ui.esc(timeBits.join(' · ')) + '</p>' : '') +
        '</div>' +
        '<div class="node-act">' + act + '</div>' +
      '</li>';
    }).join('');
    var todoWaiting = view.nodes.filter(function (n) { return n.status === 'todo' && !n.ready; }).length;
    var hint = view.finishedAt
      ? '全部节点已完成，施工单已完工。'
      : (todoWaiting ? '「未开始」的节点还缺条件：等采购项进场，或等前一个节点完成。采购项在「采购 · 进场」页签推进。' : '当前可开工的节点已标「可开工」，点「开始施工」→「完成节点」推进。');
    return '<section class="b18-card build-panel" data-build-panel="nodes" role="tabpanel" aria-label="施工节点">' +
      '<div class="build-panel-head">' +
        '<h2 class="b18-section-title">施工节点</h2>' +
        '<span class="b18-badge ' + (view.finishedAt ? 'b18-badge-ok' : 'b18-badge-info') + '">已完成 ' + view.done + ' / ' + view.total + '</span>' +
      '</div>' +
      '<ol class="node-list">' + rows + '</ol>' +
      '<p class="b18-hint">' + ui.esc(hint) + '</p>' +
    '</section>';
  }

  function progressPanel(state, view, ui) {
    var blockers = view.nodes.filter(function (n) { return n.status === 'todo' && n.reasons.length; });
    var blockerHtml = blockers.length
      ? '<ul class="blocker-list">' + blockers.map(function (n) {
          return '<li><strong>' + ui.esc(n.name) + '</strong><span>' + ui.esc(n.reasons.join('；')) + '</span></li>';
        }).join('') + '</ul>'
      : '<p class="b18-hint">当前没有阻塞项。</p>';
    var timeline = view.nodes.map(function (n, i) {
      var cls = n.status === 'done' ? 'is-done' : (n.status === 'doing' ? 'is-current' : (n.ready ? 'is-ready' : 'is-pending'));
      var status = nodeStatusText(n);
      var when = [];
      if (n.startedAt) when.push('开始 ' + ui.when(n.startedAt));
      if (n.doneAt) when.push('完成 ' + ui.when(n.doneAt));
      return '<li class="tl-item ' + cls + '">' +
        '<span class="tl-dot" aria-hidden="true">' + (n.status === 'done' ? ICON_CHECK : (i + 1)) + '</span>' +
        '<div class="tl-body">' +
          '<div class="tl-head"><span class="tl-title">' + ui.esc(n.name) + '</span><span class="tl-status">' + ui.esc(status) + '</span></div>' +
          (when.length ? '<div class="tl-time">' + ui.esc(when.join(' · ')) + '</div>' : '') +
        '</div>' +
      '</li>';
    }).join('');
    var journal = Array.isArray(state.journal) ? state.journal : [];
    var journalHtml = journal.length
      ? '<ul class="journal-list">' + journal.slice().reverse().map(function (j) {
          return '<li><span class="journal-time">' + ui.esc(ui.when(j.at)) + '</span><span class="journal-text">' + ui.esc(j.text) + '</span></li>';
        }).join('') + '</ul>'
      : '<p class="b18-hint">还没有施工日志。</p>';
    return '<section class="b18-card build-panel" data-build-panel="progress" role="tabpanel" aria-label="进度">' +
      '<div class="build-panel-head">' +
        '<h2 class="b18-section-title">进度</h2>' +
        '<span class="b18-badge ' + (view.finishedAt ? 'b18-badge-ok' : 'b18-badge-info') + '">已完成 ' + view.done + ' / ' + view.total + ' 个节点 · ' + view.pct + '%</span>' +
      '</div>' +
      '<div class="prog-bar prog-bar--lg" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + view.pct + '" aria-label="施工进度"><span style="width:' + view.pct + '%"></span></div>' +
      (view.finishedAt ? '<p class="build-done-note">' + ICON_CHECK + ' 已完工 · ' + ui.esc(ui.when(view.finishedAt)) + '</p>' : '') +
      '<h3 class="build-sub-title">节点时间线</h3>' +
      '<ol class="timeline build-timeline">' + timeline + '</ol>' +
      '<h3 class="build-sub-title">阻塞项</h3>' + blockerHtml +
      '<h3 class="build-sub-title">施工日志</h3>' +
      '<div class="build-journal">' +
        '<label class="sr-only" for="journal-input">施工日志</label>' +
        '<input class="b18-input" id="journal-input" type="text" maxlength="200" placeholder="记录今天的施工进展（≤200 字）">' +
        '<button class="b18-btn b18-btn-sm b18-btn-primary" type="button" data-action="add-journal">记录日志</button>' +
      '</div>' +
      journalHtml +
    '</section>';
  }

  function renderMain(root, api) {
    var ui = api.ui;
    var state = api.state;
    var view = api.quote.build.view(state);
    var tab = tabOf(view);
    var t = api.quote.totals(state);
    var hint = finishHint(state, api);
    var tabsHtml = '' +
      '<button type="button" role="tab" class="build-tab' + (tab === 'purchase' ? ' is-active' : '') + '" data-build-tab="purchase" aria-selected="' + (tab === 'purchase') + '">采购 · 进场 <span class="build-tab-n">' + view.accepted + ' / ' + view.purchaseTotal + '</span></button>' +
      '<button type="button" role="tab" class="build-tab' + (tab === 'nodes' ? ' is-active' : '') + '" data-build-tab="nodes" aria-selected="' + (tab === 'nodes') + '">施工节点 <span class="build-tab-n">' + view.done + ' / ' + view.total + '</span></button>' +
      '<button type="button" role="tab" class="build-tab' + (tab === 'progress' ? ' is-active' : '') + '" data-build-tab="progress" aria-selected="' + (tab === 'progress') + '">进度 <span class="build-tab-n">' + view.pct + '%</span></button>';
    var panel = tab === 'purchase' ? purchasePanel(view, ui)
      : (tab === 'nodes' ? nodesPanel(view, ui) : progressPanel(state, view, ui));

    root.innerHTML =
      '<div class="b18-page build-page">' +
        '<header class="b18-page-head build-head">' +
          '<div>' +
            '<p class="eyebrow">07 · 施工</p>' +
            '<h1>施工：采购进场，节点推进</h1>' +
            '<p class="lede">现场确认后生成施工单：采购项进场 → 节点开工 → 进度推进 → 完工。</p>' +
          '</div>' +
          '<div class="build-meta">' +
            '<span class="build-meta-chip">施工单 <b>' + ui.esc(view.code) + '</b></span>' +
            '<span class="build-meta-chip">订单 <b>' + ui.esc(view.orderCode || '—') + '</b></span>' +
            '<span class="build-meta-chip">已确认 <b class="b18-num" data-build-total>' + ui.esc(ui.money(t.total)) + '</b></span>' +
            (hint ? '<span class="build-meta-chip build-meta-chip--muted">' + ui.esc(hint) + '</span>' : '') +
          '</div>' +
        '</header>' +

        '<section class="b18-card build-progress-card" aria-label="施工进度">' +
          '<div class="build-progress-top">' +
            '<div class="build-progress-main"><span class="build-progress-cap">施工进度</span><strong class="build-progress-pct b18-num" data-build-pct>' + view.pct + '%</strong></div>' +
            '<span class="build-progress-detail">已完成 ' + view.done + ' / ' + view.total + ' 个节点 · 已进场 ' + view.accepted + ' / ' + view.purchaseTotal + ' 项</span>' +
            (view.finishedAt ? '<span class="b18-badge b18-badge-ok">已完工</span>' : '') +
          '</div>' +
          '<div class="prog-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + view.pct + '" aria-label="施工进度"><span style="width:' + view.pct + '%"></span></div>' +
        '</section>' +

        '<div class="build-tabs" role="tablist" aria-label="施工视图">' + tabsHtml + '</div>' +
        panel +
      '</div>';

    bind(root, api);
  }

  B18.screens.build = {
    id: 'build',
    render: function (root, api) {
      var state = api.state;
      if (state.onsiteConfirmed === true && state.build) renderMain(root, api);
      else renderGate(root, api);
    }
  };
})();