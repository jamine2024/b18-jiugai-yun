(function () {
  'use strict';

  var B18 = window.B18;

  var STATUS = {
    estimated: { label: '已暂估', cls: 'b18-badge-info' },
    confirmed: { label: '现场确认', cls: 'b18-badge-ok' },
    pending: { label: '待核查', cls: 'b18-badge-pending' }
  };

  function statusOf(row) {
    return STATUS[row.status] || STATUS.pending;
  }

  function qtyCell(row, ui) {
    if (row.status === 'pending') return '<span class="quote-pending-text">待核查</span>';
    return '<span class="b18-num">' + ui.esc(row.qty) + '</span> <span class="quote-unit">' + ui.esc(row.unit) + '</span>';
  }

  function priceCell(row, ui) {
    if (row.status === 'pending') return '<span class="quote-pending-text">待核查</span>';
    return '<span class="b18-num">' + ui.money(row.price) + '</span>';
  }

  function amountCell(row, ui) {
    if (row.status === 'pending') return '<span class="quote-pending-text">待核查</span>';
    return '<span class="b18-num quote-amount">' + ui.money(row.amount) + '</span>';
  }

  function rowsHtml(rows, ui) {
    return rows.map(function (row) {
      var st = statusOf(row);
      var pending = row.status === 'pending';
      return '' +
        '<tr class="quote-row' + (pending ? ' is-pending' : '') + ' quote-row--' + ui.esc(row.status) + '">' +
          '<td class="item-name">' +
            '<span class="quote-item-name">' + ui.esc(row.item) + '</span>' +
            (row.note ? '<span class="sub">' + ui.esc(row.note) + '</span>' : '') +
          '</td>' +
          '<td class="num">' + qtyCell(row, ui) + '</td>' +
          '<td class="num">' + priceCell(row, ui) + '</td>' +
          '<td class="num">' + amountCell(row, ui) + '</td>' +
          '<td class="quote-status-cell"><span class="b18-badge ' + st.cls + '">' + st.label + '</span></td>' +
        '</tr>';
    }).join('');
  }

  function breakdownHtml(rows, totals, ui) {
    var priced = rows.filter(function (r) { return r.status !== 'pending'; });
    var html = priced.map(function (row) {
      var prefix = row.status === 'confirmed' ? '+' : '';
      return '<div class="quote-breakdown-row' + (row.status === 'confirmed' ? ' quote-plus' : '') + '">' +
        '<span>' + ui.esc(row.item) + '</span>' +
        '<span class="b18-num">' + prefix + ui.money(row.amount) + '</span>' +
      '</div>';
    }).join('');
    html += '<div class="quote-breakdown-row is-pending">' +
      '<span>待核查项目</span><span>' + totals.pendingCount + ' 项 · 不计入</span>' +
    '</div>';
    return html;
  }

  function checkListHtml(rows, ui) {
    var pending = rows.filter(function (r) { return r.status === 'pending'; });
    if (!pending.length) {
      return '<p class="b18-hint">暂无待核查项。</p>';
    }
    return '<ul class="quote-check-list">' + pending.map(function (row) {
      return '<li>' +
        '<div class="quote-check-copy">' +
          '<strong>' + ui.esc(row.item) + '</strong>' +
          '<span>' + ui.esc(row.note || '待现场查看') + '</span>' +
        '</div>' +
        '<span class="b18-badge b18-badge-pending">待核查</span>' +
      '</li>';
    }).join('') + '</ul>';
  }

  function schemeStripHtml(state, api) {
    var esc = api.ui.esc;
    if (state.scheme && B18.SCHEMES[state.scheme]) {
      var scheme = B18.SCHEMES[state.scheme];
      return '' +
        '<div class="quote-scheme-strip">' +
          '<span class="quote-swatch quote-swatch--' + esc(scheme.id) + '" aria-hidden="true"></span>' +
          '<span class="quote-scheme-copy">当前配色：<strong>' + esc(scheme.name) + '</strong>' +
            '<span class="quote-scheme-en">' + esc(scheme.en) + '</span>' +
          '</span>' +
          '<button class="b18-textlink" type="button" data-go="design">更换配色</button>' +
        '</div>';
    }
    return '' +
      '<div class="b18-note quote-scheme-warn">' +
        '<span><strong>建议先选一版配色。</strong> 暂估单仍可查看；生成暂估单并预约前，需要先选定米白或浅灰。</span>' +
        '<button class="b18-btn b18-btn-sm b18-btn-primary" type="button" data-go="design">去选配色 →</button>' +
      '</div>';
  }

  B18.screens.quote = {
    id: 'quote',
    render: function (root, api) {
      var ui = api.ui;
      var esc = ui.esc;
      var state = api.state;
      var rows = api.quote.rows(state);
      var totals = api.quote.totals(state);
      var pendingCount = totals.pendingCount;
      var done = state.onsiteConfirmed === true;
      var scheme = state.scheme && B18.SCHEMES[state.scheme] ? B18.SCHEMES[state.scheme] : null;
      var stateLabel = done ? '现场核查后 · 已更新' : '核查前 · 暂估';
      var stateBadge = done ? 'b18-badge-ok' : 'b18-badge-pending';

      var primaryAction = done
        ? '<button class="b18-btn b18-btn-primary b18-btn-block" type="button" data-go="progress">查看采购与进度 →</button>'
        : '<button class="b18-btn b18-btn-primary b18-btn-block" type="button" id="quote-go-appointment">预约现场核查 →</button>';

      root.innerHTML = '' +
        '<div class="b18-page quote-page">' +
          '<header class="b18-page-head quote-page-head">' +
            '<div>' +
              '<p class="eyebrow">03 · 旧改预算</p>' +
              '<div class="quote-title-row">' +
                '<h1>暂估单</h1>' +
                '<span class="b18-badge ' + stateBadge + '">' + stateLabel + '</span>' +
                (done ? '<span class="b18-badge b18-badge-ok">已核查</span>' : '') +
              '</div>' +
              '<p class="lede">先把能算的算清楚，把还没看的单独列出来。暂估不是最终价，核查后才会更新。</p>' +
            '</div>' +
            '<div class="quote-policy" aria-label="报价口径">' +
              '<span class="quote-policy-dot" aria-hidden="true"></span>' +
              '<span>未检查项目不写 0 元</span>' +
            '</div>' +
          '</header>' +

          schemeStripHtml(state, api) +

          '<div class="quote-layout">' +
            '<section class="b18-card quote-sheet" aria-labelledby="quote-sheet-title">' +
              '<div class="quote-print-only">' +
                '<strong>旧改云 · 免拆翻新在线估价</strong>' +
                '<span>暂估单 · 组委会模拟数据 · 仅作演示</span>' +
              '</div>' +
              '<div class="quote-sheet-head">' +
                '<div>' +
                  '<div class="quote-brandline">' +
                    '<span class="quote-logo">旧改云</span>' +
                    '<span class="quote-doc">暂估单</span>' +
                  '</div>' +
                  '<p class="b18-hint" id="quote-sheet-title">模拟案例：保留木地板的客厅 · 净墙面 32 平方米</p>' +
                '</div>' +
                '<div class="quote-sheet-meta">' +
                  '<span>单号：DEMO-B18-001</span>' +
                  '<span>状态：' + (done ? '现场核查后' : '核查前') + ' · 暂估</span>' +
                '</div>' +
              '</div>' +

              '<div class="quote-meta-grid">' +
                '<div><span>案例</span><strong>保留木地板的客厅</strong></div>' +
                '<div><span>配色</span><strong>' + (scheme ? esc(scheme.name) + ' · ' + esc(scheme.en) : '未选择') + '</strong></div>' +
                '<div><span>待核查</span><strong>' + pendingCount + ' 项</strong></div>' +
              '</div>' +

              '<p class="quote-scroll-hint" aria-hidden="true">表格可左右滑动查看全部列 →</p>' +

              '<div class="b18-table-wrap quote-table-wrap">' +
                '<table class="b18-table quote-table">' +
                  '<caption class="sr-only">B18 模拟案例暂估单明细</caption>' +
                  '<thead>' +
                    '<tr>' +
                      '<th scope="col">项目</th>' +
                      '<th scope="col" class="num">数量</th>' +
                      '<th scope="col" class="num">单价</th>' +
                      '<th scope="col" class="num">小计</th>' +
                      '<th scope="col">状态</th>' +
                    '</tr>' +
                  '</thead>' +
                  '<tbody>' + rowsHtml(rows, ui) + '</tbody>' +
                '</table>' +
              '</div>' +

              '<p class="quote-print-foot">组委会模拟数据 · 仅作演示。暂估金额不构成最终报价或结算承诺。</p>' +
            '</section>' +

            '<aside class="quote-aside">' +
              '<section class="b18-card b18-card--brand quote-total-card" aria-label="暂估合计">' +
                '<p class="quote-total-cap">暂估合计</p>' +
                '<div class="quote-total b18-num" data-quote-total>' + ui.money(totals.total) + '</div>' +
                '<p class="quote-total-note">不含 ' + pendingCount + ' 项待核查费用，核查后更新。</p>' +
                '<div class="quote-breakdown">' + breakdownHtml(rows, totals, ui) + '</div>' +
                '<p class="quote-inline-error" id="quote-error" role="alert" hidden></p>' +
                '<div class="quote-actions no-print">' +
                  primaryAction +
                  '<div class="quote-actions-row">' +
                    '<button class="b18-btn b18-btn-ghost b18-btn-sm" type="button" data-print-quote>打印暂估单</button>' +
                    '<button class="b18-textlink" type="button" data-go="design">返回看配色</button>' +
                  '</div>' +
                '</div>' +
                '<p class="quote-disclaimer">不承诺按暂估价结算；未核价项目不显示 0 元。</p>' +
              '</section>' +

              '<section class="b18-card b18-card--soft quote-check-card" aria-labelledby="quote-check-title">' +
                '<div class="quote-check-head">' +
                  '<h2 class="b18-section-title" id="quote-check-title">待核查清单</h2>' +
                  '<span class="b18-badge b18-badge-pending">' + pendingCount + ' 项</span>' +
                '</div>' +
                checkListHtml(rows, ui) +
                '<p class="b18-hint">核查后，未核价项才进入报价；在此之前不写 0 元，也不写成免费。</p>' +
              '</section>' +
            '</aside>' +
          '</div>' +
        '</div>';

      // 所有跳转都通过 router 的 go()，与 app.js 的 hashchange 渲染保持一致。
      Array.prototype.forEach.call(root.querySelectorAll('[data-go]'), function (btn) {
        btn.addEventListener('click', function () {
          api.go(btn.getAttribute('data-go'));
        });
      });

      var printBtn = root.querySelector('[data-print-quote]');
      if (printBtn) {
        printBtn.addEventListener('click', function () {
          window.print();
        });
      }

      var appointmentBtn = root.querySelector('#quote-go-appointment');
      var errorBox = root.querySelector('#quote-error');

      function showInlineError(message) {
        if (!errorBox) return;
        errorBox.textContent = message || '请先完成上一步。';
        errorBox.hidden = false;
      }

      if (appointmentBtn) {
        appointmentBtn.addEventListener('click', function () {
          var result = api.actions.generateEstimate();
          if (result && result.ok === false) {
            showInlineError(result.error);
            api.ui.toast(result.error || '请先选择配色。', 'error');
            return;
          }
          api.go('appointment');
        });
      }
    }
  };
})();
