(function () {
  'use strict';

  var B18 = window.B18;

  var ICON_CHECK = '<svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true"><path d="M4.5 10.4l3.4 3.3 7.6-7.4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var ICON_ARROW = '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M4 10h11M11 5.5 15.5 10 11 14.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function findProgress(state, phase) {
    if (!state || !Array.isArray(state.progress)) return null;
    for (var i = 0; i < state.progress.length; i++) {
      if (state.progress[i] && state.progress[i].phase === phase) return state.progress[i];
    }
    return null;
  }

  function bind(root, api) {
    var confirmBtn = root.querySelector('[data-action="confirm-onsite"]');
    if (confirmBtn) {
      confirmBtn.addEventListener('click', function () {
        var official = api.quote.isOfficialTemplate(api.state);
        var opts = {};
        var qtyEl = root.querySelector('#onsite-repair-qty');
        var priceEl = root.querySelector('#onsite-repair-price');
        var noteEl = root.querySelector('#onsite-note-input');
        if (official && qtyEl && priceEl) {
          opts.repairQty = qtyEl.value;
          opts.repairPrice = priceEl.value;
        }
        if (noteEl) opts.note = noteEl.value;
        var res = api.actions.confirmOnsite(opts);
        if (res && res.ok) {
          // store 变化后 app 会同步重渲染到「已确认」态，这里只负责反馈。
          var t = api.quote.totals(api.state);
          api.ui.toast(official ? '已更新报价：' + api.ui.money(t.officialTotal) + '（演示）' : '现场核查已确认（演示）');
        } else if (res && res.error) {
          api.ui.toast(res.error, 'error');
        }
      });
    }
    var pickerBtn = root.querySelector('[data-action="open-onsite-picker"]');
    if (pickerBtn) {
      pickerBtn.addEventListener('click', function () {
        if (api.picker && typeof api.picker.open === 'function') api.picker.open({ from: 'onsite' });
      });
    }
    var goProgress = root.querySelector('[data-action="go-progress"]');
    if (goProgress) {
      goProgress.addEventListener('click', function () { api.go('progress'); });
    }
    var goQuote = root.querySelector('[data-action="go-quote"]');
    if (goQuote) {
      goQuote.addEventListener('click', function () { api.go('quote'); });
    }

    // 现场实测录入：面积 / 单价改动时即时重算「本次新增小计」与「确认后合计」，不写状态。
    var qtyInput = root.querySelector('#onsite-repair-qty');
    var priceInput = root.querySelector('#onsite-repair-price');
    if (qtyInput && priceInput) {
      var sync = function () { updateLivePreview(root, api); };
      qtyInput.addEventListener('input', sync);
      priceInput.addEventListener('input', sync);
      updateLivePreview(root, api);
    }
  }

  // 只改页面上的预览数字；真正的合计在确认时由 confirmOnsite() 按输入重算并写入状态。
  function updateLivePreview(root, api) {
    var qtyEl = root.querySelector('#onsite-repair-qty');
    var priceEl = root.querySelector('#onsite-repair-price');
    if (!qtyEl || !priceEl) return;
    var qty = Number(qtyEl.value);
    var price = Number(priceEl.value);
    var qtyOk = qtyEl.value !== '' && isFinite(qty) && qty > 0;
    var priceOk = priceEl.value !== '' && isFinite(price) && price > 0;
    var valid = qtyOk && priceOk;
    qtyEl.classList.toggle('is-invalid', !qtyOk);
    priceEl.classList.toggle('is-invalid', !priceOk);
    var before = api.quote.totals(api.state).officialTotal;
    var amount = valid ? Math.round(qty * price * 100) / 100 : null;
    var set = function (id, text) {
      var el = root.querySelector('#' + id);
      if (el) el.textContent = text;
    };
    set('onsite-repair-subtotal', amount === null ? '待填写' : api.ui.money(amount));
    set('onsite-after-total', amount === null ? '—' : api.ui.money(before + amount));
    set('onsite-delta', amount === null ? '—' : '+' + amount + ' 元');
    // 顶部「现场记录单」上的数量 / 单价 / 小计 / 计价方式跟着实测录入一起变，避免同屏两个口径。
    set('onsite-metric-qty', qtyOk ? String(Math.round(qty * 100) / 100) : '待填');
    set('onsite-metric-price', priceOk ? String(Math.round(price * 100) / 100) : '待填');
    set('onsite-metric-sum', amount === null ? '待填写' : api.ui.money(amount));
    set('onsite-metric-way', amount === null ? '待填写' : (Math.round(qty * 100) / 100) + ' 平方米 × ' + (Math.round(price * 100) / 100) + ' 元 / 平方米');
    set('onsite-measure-hint', !valid
      ? '面积和单价都要大于 0，才能确认。'
      : ((Math.round(qty * 100) / 100 === 3 && Math.round(price * 100) / 100 === 40)
          ? '默认口径：3 平方米 × 40 元 = 120 元'
          : '按现场实测重算；确认后会写入「官方改写」，标「已修改」并可还原。'));
  }

  function renderPending(root, api) {
    var ui = api.ui;
    var state = api.state;
    var before = api.quote.totals(state);
    // 用同一个计算函数计算「确认后」的口径，避免在页面里写死 1,080。
    var afterState = Object.assign({}, state, { onsiteConfirmed: true });
    var after = api.quote.totals(afterState);
    var procurement = api.quote.procurement(afterState);
    var delta = after.officialTotal - before.officialTotal;
    var customRows = api.quote.rows(state).filter(function (r) { return r.source !== 'official'; });
    var customPriced = customRows.filter(function (r) { return r.status !== 'pending'; }).length;
    var extraBlock = '';
    if (customRows.length) {
      extraBlock =
        '<div class="b18-card b18-card--soft onsite-extra">' +
          '<div class="onsite-extra-copy">' +
            '<p class="onsite-extra-label">扩展项（演示填写）</p>' +
            '<p class="onsite-extra-title">' + ui.esc(customRows.length) + ' 项 · ' +
              (customPriced ? '已定价 ' + ui.esc(customPriced) + ' 项 / 演示小计 ' + ui.esc(ui.money(before.customTotal)) : '待核价') +
            '</p>' +
            '<p class="b18-hint">扩展项单独计入演示小计，不改变官方样例的 960 → 1,080。</p>' +
          '</div>' +
          '<button class="b18-btn b18-btn-sm b18-btn-ghost" type="button" data-action="open-onsite-picker">＋ 添加现场新增项</button>' +
        '</div>';
    }

    root.innerHTML =
      '<div class="b18-page onsite-page">' +
        '<header class="b18-page-head onsite-head">' +
          '<div>' +
            '<p class="eyebrow">06 · 现场核查</p>' +
            '<h1>把现场记录，变成可核对的价格</h1>' +
            '<p class="lede">只需确认现场记录，报价、采购与进度一起更新。未核查的项目仍然不写 0 元。</p>' +
          '</div>' +
          '<span class="onsite-head-tip">' + ICON_CHECK + ' 现场记录 · 演示预填</span>' +
        '</header>' +

        '<div class="onsite-layout">' +
          '<div class="onsite-main">' +
            '<article class="b18-card onsite-record" aria-labelledby="onsite-record-title">' +
              '<div class="onsite-record-top">' +
                '<span class="onsite-kicker">现场记录单 · 阶段 2</span>' +
                '<span class="b18-badge b18-badge-pending">待确认 · 演示预填</span>' +
              '</div>' +
              '<div class="onsite-record-body">' +
                '<h2 class="onsite-flow" id="onsite-record-title">' +
                  '<span class="onsite-flow-from">窗边起皮</span>' +
                  '<span class="onsite-flow-arrow" aria-hidden="true">→</span>' +
                  '<span class="onsite-flow-to">基层局部修补</span>' +
                '</h2>' +
                '<p class="onsite-record-sub">现场打开检查后新增的额外工序，按实际修补面积计价。</p>' +

                '<div class="onsite-metrics">' +
                  '<div class="onsite-metric">' +
                    '<span class="onsite-metric-label">数量</span>' +
                    '<span class="onsite-metric-value"><span id="onsite-metric-qty">3</span><span class="onsite-metric-unit">平方米</span></span>' +
                  '</div>' +
                  '<div class="onsite-metric">' +
                    '<span class="onsite-metric-label">单价</span>' +
                    '<span class="onsite-metric-value">¥<span id="onsite-metric-price">40</span><span class="onsite-metric-unit">元 / 平方米</span></span>' +
                  '</div>' +
                  '<div class="onsite-metric onsite-metric--sum">' +
                    '<span class="onsite-metric-label">小计 · 额外工序</span>' +
                    '<span class="onsite-metric-value" id="onsite-metric-sum">' + ui.esc(ui.money(120)) + '</span>' +
                  '</div>' +
                '</div>' +

                '<dl class="onsite-meta">' +
                  '<div class="onsite-meta-item">' +
                    '<dt>记录来源</dt>' +
                    '<dd>已完成现场检查，未采购</dd>' +
                  '</div>' +
                  '<div class="onsite-meta-item">' +
                    '<dt>计价方式</dt>' +
                    '<dd id="onsite-metric-way">3 平方米 × 40 元 / 平方米</dd>' +
                  '</div>' +
                  '<div class="onsite-meta-item onsite-meta-item--wide">' +
                    '<dt>记录口径</dt>' +
                    '<dd>组委会模拟资料 · 第 2 阶段记录</dd>' +
                  '</div>' +
                '</dl>' +
              '</div>' +
            '</article>' +

            '<article class="b18-card onsite-checklist" aria-labelledby="onsite-checklist-title">' +
              '<div class="onsite-block-head">' +
                '<h2 class="b18-section-title" id="onsite-checklist-title">现场核查清单</h2>' +
                '<span class="b18-badge b18-badge-info">本次确认 1 项 · 仍待确认 3 项</span>' +
              '</div>' +
              '<ul class="onsite-check-list">' +
                '<li class="check-row is-done"><span class="check-ico" aria-hidden="true">✓</span><div class="check-main"><strong>墙面涂刷</strong><small>32 平方米 × 30 元 = 960 元 · 核查前暂估</small></div><span class="b18-badge b18-badge-ok">已确认</span></li>' +
                '<li class="check-row is-today"><span class="check-ico" aria-hidden="true">＋</span><div class="check-main"><strong>窗边起皮 → 基层局部修补</strong><small>现场打开检查后新增的额外工序，按实测面积计价</small></div><span class="b18-badge b18-badge-clay">本次确认</span></li>' +
                '<li class="check-row"><span class="check-ico" aria-hidden="true">?</span><div class="check-main"><strong>窗边起皮整体处理范围</strong><small>范围待查看：不估价、不写 0 元，也不写成免费</small></div><span class="b18-badge b18-badge-pending">仍待确认</span></li>' +
                '<li class="check-row"><span class="check-ico" aria-hidden="true">?</span><div class="check-main"><strong>木地板保护</strong><small>原样保留，保护费用待核</small></div><span class="b18-badge b18-badge-pending">仍待确认</span></li>' +
                '<li class="check-row"><span class="check-ico" aria-hidden="true">?</span><div class="check-main"><strong>可施工日期</strong><small>周五前，未确认</small></div><span class="b18-badge b18-badge-pending">仍待确认</span></li>' +
              '</ul>' +
            '</article>' +

            '<article class="b18-card onsite-measure" aria-labelledby="onsite-measure-title">' +
              '<div class="onsite-block-head">' +
                '<h2 class="b18-section-title" id="onsite-measure-title">现场实测录入</h2>' +
                '<span class="b18-badge b18-badge-info">官方默认 3 平方米 × 40 元</span>' +
              '</div>' +
              '<div class="onsite-measure-grid">' +
                '<div class="b18-field">' +
                  '<label for="onsite-repair-qty">修补面积（平方米）</label>' +
                  '<input class="b18-input b18-num" id="onsite-repair-qty" type="number" min="0.01" step="0.01" inputmode="decimal" value="3">' +
                '</div>' +
                '<div class="b18-field">' +
                  '<label for="onsite-repair-price">单价（元 / 平方米）</label>' +
                  '<input class="b18-input b18-num" id="onsite-repair-price" type="number" min="0.01" step="0.01" inputmode="decimal" value="40">' +
                '</div>' +
                '<div class="onsite-measure-sum" aria-live="polite">' +
                  '<span>本次新增小计</span>' +
                  '<strong class="b18-num" id="onsite-repair-subtotal">' + ui.esc(ui.money(120)) + '</strong>' +
                  '<small id="onsite-measure-hint">默认口径：3 平方米 × 40 元 = 120 元</small>' +
                '</div>' +
              '</div>' +
              '<div class="onsite-sketch-row" aria-label="现场示意图">' +
                '<figure class="onsite-sketch">' +
                  '<svg viewBox="0 0 220 120" role="img" aria-label="窗边起皮范围示意"><rect x="4" y="6" width="212" height="108" rx="8" fill="#faf6ee" stroke="#d3c5b1"/><rect x="150" y="22" width="46" height="76" rx="2" fill="#eef1f4" stroke="#9aa7b1" stroke-width="2"/><path d="M150 60h46M173 22v76" stroke="#9aa7b1" stroke-width="1.5"/><path d="M110 28c14 8 18 22 12 34s4 22-8 34" fill="none" stroke="#b9653f" stroke-width="2" stroke-dasharray="5 4"/><text x="14" y="26" font-size="11" fill="#7c7266">墙面</text><text x="14" y="104" font-size="11" fill="#7c7266">起皮范围 · 示意</text></svg>' +
                  '<figcaption>窗边起皮范围 · 示意（非实拍）</figcaption>' +
                '</figure>' +
                '<figure class="onsite-sketch">' +
                  '<svg viewBox="0 0 220 120" role="img" aria-label="基层局部修补范围示意"><rect x="4" y="6" width="212" height="108" rx="8" fill="#faf6ee" stroke="#d3c5b1"/><rect x="150" y="22" width="46" height="76" rx="2" fill="#eef1f4" stroke="#9aa7b1" stroke-width="2"/><rect x="108" y="30" width="34" height="60" rx="4" fill="#e7efe9" stroke="#2f5c4d" stroke-width="2" stroke-dasharray="4 3"/><text x="14" y="26" font-size="11" fill="#7c7266">基层局部修补</text><text x="14" y="104" font-size="11" fill="#7c7266">3 平方米 · 示意</text></svg>' +
                  '<figcaption>基层局部修补 3㎡ · 示意（非实拍）</figcaption>' +
                '</figure>' +
              '</div>' +
              '<div class="b18-field onsite-note-field">' +
                '<label for="onsite-note-input">现场记录补充 <span class="opt">选填 · 最多 200 字</span></label>' +
                '<textarea class="b18-textarea" id="onsite-note-input" maxlength="200" placeholder="例如：窗边起皮约 3 平方米，基层受潮，先局部铲除再修补"></textarea>' +
              '</div>' +
            '</article>' +

            '<p class="b18-note onsite-scope-note">' +
              '<strong>本次只确认「基层局部修补 3 平方米 × 40 元」。</strong>' +
              '窗边起皮的整体处理范围、木地板保护费与可施工日期仍需确认，仍为待核查项，不计入本次合计。' +
            '</p>' +
            extraBlock +
          '</div>' +

          '<aside class="b18-card onsite-impact" aria-labelledby="onsite-impact-title">' +
            '<p class="onsite-impact-eyebrow">确认前先看清</p>' +
            '<h2 id="onsite-impact-title">确认后会发生什么</h2>' +
            '<div class="impact-list">' +
              '<div class="impact-row">' +
                '<span class="impact-icon" aria-hidden="true">1</span>' +
                '<div>' +
                  '<div class="impact-label">报价合计</div>' +
                  '<div class="impact-value impact-price">' +
                    '<span class="impact-old">' + ui.esc(ui.money(before.officialTotal)) + '</span>' +
                    '<span class="impact-to" aria-hidden="true">→</span>' +
                    '<span class="impact-new" id="onsite-after-total">' + ui.esc(ui.money(after.officialTotal)) + '</span>' +
                    '<span class="impact-delta" id="onsite-delta">+' + ui.esc(delta) + ' 元</span>' +
                  '</div>' +
                '</div>' +
              '</div>' +
              '<div class="impact-row">' +
                '<span class="impact-icon" aria-hidden="true">2</span>' +
                '<div>' +
                  '<div class="impact-label">采购清单</div>' +
                  '<div class="impact-value">生成 ' + ui.esc(procurement.length) + ' 项 <small>· 未采购，不含规格与单价</small></div>' +
                '</div>' +
              '</div>' +
              '<div class="impact-row">' +
                '<span class="impact-icon" aria-hidden="true">3</span>' +
                '<div>' +
                  '<div class="impact-label">施工进度</div>' +
                  '<div class="impact-value">已核查 <small>→</small> 待采购</div>' +
                '</div>' +
              '</div>' +
            '</div>' +
            '<button class="b18-btn b18-btn-primary b18-btn-block onsite-confirm-btn" type="button" data-action="confirm-onsite">确认核查结果并更新报价</button>' +
            '<p class="b18-hint onsite-impact-foot">确认后仍可回看现场记录；3 项待核查不会因此变成已解决。</p>' +
            '<p class="b18-hint onsite-impact-foot">本页为现场记录演示，不构成真实报价或施工承诺。</p>' +
          '</aside>' +
        '</div>' +
      '</div>';

    bind(root, api);
  }

  function renderConfirmed(root, api) {
    var ui = api.ui;
    var state = api.state;
    var totals = api.quote.totals(state);
    var rows = api.quote.rows(state);
    var paint = null;
    var repair = null;
    rows.forEach(function (row) {
      if (row.id === 'paint') paint = row;
      if (row.id === 'repair') repair = row;
    });
    var procurement = api.quote.procurement(state);
    var verified = findProgress(state, '已核查');
    var verifiedAt = verified && verified.at ? ui.when(verified.at) : '';
    var customRows = rows.filter(function (r) { return r.source !== 'official'; });
    var customPriced = customRows.filter(function (r) { return r.status !== 'pending'; }).length;
    var extraBlock = '';
    if (customRows.length) {
      extraBlock =
        '<div class="b18-card b18-card--soft onsite-extra onsite-extra--confirmed">' +
          '<div class="onsite-extra-copy">' +
            '<p class="onsite-extra-label">扩展项（演示填写）</p>' +
            '<p class="onsite-extra-title">' + ui.esc(customRows.length) + ' 项 · ' +
              (customPriced ? '已定价 ' + ui.esc(customPriced) + ' 项 / 演示小计 ' + ui.esc(ui.money(totals.customTotal)) : '待核价') +
            '</p>' +
            '<p class="b18-hint">扩展项单独计入演示小计，不影响上方官方样例合计；待核价项不计入。</p>' +
          '</div>' +
          '<button class="b18-btn b18-btn-sm b18-btn-ghost" type="button" data-action="open-onsite-picker">＋ 添加现场新增项</button>' +
        '</div>';
    }

    root.innerHTML =
      '<div class="b18-page onsite-page onsite-page--confirmed">' +
        '<header class="b18-page-head onsite-head">' +
          '<div>' +
            '<p class="eyebrow">06 · 现场核查</p>' +
            '<h1>现场核查已确认，报价已更新</h1>' +
            '<p class="lede">现场记录已写入，报价、采购清单与施工进度一起更新。</p>' +
          '</div>' +
          '<span class="b18-badge b18-badge-ok onsite-confirmed-badge">' + ICON_CHECK + ' 现场核查已确认</span>' +
        '</header>' +

        '<div class="onsite-success-grid">' +
          '<section class="b18-card b18-card--brand onsite-result" aria-labelledby="onsite-result-label">' +
            '<div>' +
              '<p class="onsite-result-label" id="onsite-result-label">更新后两项合计 · 暂估</p>' +
              '<p class="onsite-result-amount">' + ui.esc(ui.money(totals.officialTotal)) + '</p>' +
              '<p class="onsite-result-sub">墙面涂刷 + 基层局部修补；不含尚未核价的项目。</p>' +
              '<div class="onsite-result-breakdown">' +
                '<span class="onsite-result-chip">墙面涂刷 <strong>' + ui.esc(ui.money(paint ? paint.amount : 960)) + '</strong></span>' +
                '<span class="onsite-result-chip">基层局部修补 <strong>' + ui.esc(ui.money(repair ? repair.amount : 120)) + '</strong></span>' +
              '</div>' +
            '</div>' +
            '<div class="onsite-result-foot">' +
              '<p>其余 ' + ui.esc(totals.officialPending) + ' 项待核查仍不计入：窗边起皮整体处理范围、木地板保护费、可施工日期（周五前未确认）。</p>' +
              '<p>本页为演示口径，不构成最终报价或施工承诺。</p>' +
            '</div>' +
          '</section>' +

          '<section class="b18-card onsite-detail" aria-labelledby="onsite-detail-title">' +
            '<div class="onsite-detail-head">' +
              '<h2 id="onsite-detail-title">本次确认的现场记录</h2>' +
              '<span class="b18-badge b18-badge-ok">已核查</span>' +
            '</div>' +
            '<div class="onsite-detail-record">' +
              '<div class="onsite-detail-name">窗边起皮 → 基层局部修补</div>' +
              '<div class="onsite-detail-formula">' + ui.esc(repair ? repair.qty : 3) + ' 平方米 × ' + ui.esc(repair ? repair.price : 40) + ' 元 / 平方米 = <strong>' + ui.esc(ui.money(repair ? repair.amount : 120)) + '</strong></div>' +
              '<p class="b18-hint">记录来源：已完成现场检查，未采购</p>' +
              (state.onsiteNote ? '<p class="onsite-verified-note">现场补充：' + ui.esc(state.onsiteNote) + '</p>' : '') +
              (repair && repair.edited ? '<p class="onsite-verified-note">面积为现场实测改写（演示），标「已修改」，可回暂估单还原官方 3 平方米 × 40 元。</p>' : '') +
            '</div>' +
            '<ul class="onsite-check-list onsite-check-list--mini">' +
              '<li class="check-row is-done"><span class="check-ico" aria-hidden="true">✓</span><div class="check-main"><strong>墙面涂刷</strong><small>' + ui.esc(paint ? (paint.qty + ' 平方米 × ' + paint.price + ' 元 = ' + ui.money(paint.amount)) : '32 平方米 × 30 元 = 960 元') + '</small></div><span class="b18-badge b18-badge-ok">已确认</span></li>' +
              '<li class="check-row is-done"><span class="check-ico" aria-hidden="true">✓</span><div class="check-main"><strong>基层局部修补</strong><small>' + ui.esc(repair ? (repair.qty + ' 平方米 × ' + repair.price + ' 元 = ' + ui.money(repair.amount)) : '3 平方米 × 40 元 = 120 元') + '</small></div><span class="b18-badge b18-badge-ok">已确认</span></li>' +
              '<li class="check-row"><span class="check-ico" aria-hidden="true">?</span><div class="check-main"><strong>窗边起皮整体处理范围 · 木地板保护 · 可施工日期</strong><small>仍待确认 ' + ui.esc(totals.officialPending) + ' 项，不计入合计</small></div><span class="b18-badge b18-badge-pending">仍待确认</span></li>' +
            '</ul>' +
            '<div class="onsite-detail-grid">' +
              '<div class="onsite-detail-tile">' +
                '<span class="onsite-detail-tile-label">采购清单</span>' +
                '<strong>已生成 ' + ui.esc(procurement.length) + ' 项</strong>' +
                '<span>状态：未采购</span>' +
              '</div>' +
              '<div class="onsite-detail-tile">' +
                '<span class="onsite-detail-tile-label">施工进度</span>' +
                '<strong>已核查 → 待采购</strong>' +
                '<span>下一步：登记开始施工（演示）</span>' +
              '</div>' +
            '</div>' +
            (verifiedAt ? '<p class="onsite-verified-time">确认时间：' + ui.esc(verifiedAt) + '</p>' : '') +
          '</section>' +
        '</div>' +

        extraBlock +

        '<div class="b18-card b18-card--soft onsite-next">' +
          '<div>' +
            '<h2 class="b18-section-title">下一步：看采购清单与施工进度</h2>' +
            '<p class="b18-hint">采购清单由已确认的报价项推导；进度为演示登记，不是工地实时监控。</p>' +
          '</div>' +
          '<div class="b18-actions onsite-next-actions">' +
            '<button class="b18-btn b18-btn-primary" type="button" data-action="go-progress">查看采购与进度 ' + ICON_ARROW + '</button>' +
            '<button class="b18-btn b18-btn-ghost" type="button" data-action="go-quote">查看更新后的暂估单</button>' +
          '</div>' +
        '</div>' +
      '</div>';

    bind(root, api);
  }

  /* ---------- 扩展模板：现场核查 ---------- */

  function templateOf(api, state) {
    var tpl = (api.catalog && api.catalog.TEMPLATE_BY_ID && api.catalog.TEMPLATE_BY_ID[state.templateId]) || { name: '扩展模板', desc: '' };
    // 按「改造范围」生成的清单：现场页标题用范围标签（整屋全改 · 轻改 · 半包 等）。
    if (state.scope && state.scope.label && api.config && typeof api.config.scopeLabel === 'function') {
      return Object.assign({}, tpl, { name: api.config.scopeLabel(state) });
    }
    return tpl;
  }

  function scopeListHtml(rows, ui) {
    if (!rows.length) return '<li class="ext-empty-line">还没有项目。点击「添加现场新增项」或回到暂估单从项目库添加。</li>';
    return rows.map(function (row) {
      var pending = row.status === 'pending';
      return '<li class="ext-scope-row' + (pending ? ' is-pending' : '') + '">' +
        '<div class="ext-scope-main">' +
          '<span class="ext-scope-name">' + ui.esc(row.name) + '</span>' +
          (row.note ? '<span class="ext-scope-note">' + ui.esc(row.note) + '</span>' : '') +
        '</div>' +
        '<div class="ext-scope-qty">' + (row.qty != null ? ui.esc(row.qty + ' ' + (row.unit || '')) : '数量待填') + '</div>' +
        '<div class="ext-scope-status">' + (pending
          ? '<span class="b18-badge b18-badge-pending">待核价</span>'
          : '<span class="b18-badge b18-badge-ok">演示填写</span><span class="ext-scope-amount">' + ui.esc(ui.money(row.amount)) + '</span>') +
        '</div>' +
      '</li>';
    }).join('');
  }

  function onsiteItemsHtml(state, ui) {
    var items = (state.customItems || []).filter(function (x) { return x.origin === 'onsite'; });
    if (!items.length) return '<p class="b18-hint">还没有现场新增项。可从项目库添加；加入后回暂估单填写数量与演示单价，未填写前按待核价处理。</p>';
    return '<ul class="ext-onsite-list">' + items.map(function (x) {
      var priced = x.qty != null && x.price != null && Number(x.qty) > 0 && Number(x.price) > 0;
      return '<li><span class="ext-onsite-name">' + ui.esc(x.name) + '</span>' +
        '<span class="ext-onsite-meta">' + ui.esc((x.qty == null ? '数量待填' : x.qty) + ' ' + (x.unit || '')) + '</span>' +
        (priced ? '<span class="b18-badge b18-badge-ok">演示填写 ' + ui.esc(ui.money(Number(x.qty) * Number(x.price))) + '</span>'
          : '<span class="b18-badge b18-badge-pending">待核价</span>') + '</li>';
    }).join('') + '</ul>';
  }

  function renderExtensionPending(root, api) {
    var ui = api.ui;
    var state = api.state;
    var tpl = templateOf(api, state);
    var rows = api.quote.rows(state);
    var totals = api.quote.totals(state);
    var pendingCount = rows.filter(function (r) { return r.status === 'pending'; }).length;
    var pricedCount = rows.length - pendingCount;
    var summary = totals.hasPriced ? ui.money(totals.total) : '待核价';

    root.innerHTML =
      '<div class="b18-page onsite-page onsite-page--ext">' +
        '<header class="b18-page-head onsite-head">' +
          '<div>' +
            '<p class="eyebrow">06 · 现场核查 · 扩展模板</p>' +
            '<h1>现场记录（演示模板）</h1>' +
            '<p class="lede">扩展模板不会自动注入官方样例的基层局部修补；现场新增项按待核价进入清单，填写数量与演示单价后才计入演示合计。</p>' +
          '</div>' +
          '<span class="onsite-head-tip">扩展模板 · ' + ui.esc(tpl.name) + '</span>' +
        '</header>' +

        '<div class="onsite-layout">' +
          '<div class="onsite-main">' +
            '<article class="b18-card onsite-record" aria-labelledby="onsite-ext-record-title">' +
              '<div class="onsite-record-top">' +
                '<span class="onsite-kicker">当前模板 · ' + ui.esc(tpl.name) + '</span>' +
                '<span class="b18-badge b18-badge-pending">扩展模板 · 演示</span>' +
              '</div>' +
              '<div class="onsite-record-body">' +
                '<h2 class="onsite-ext-title" id="onsite-ext-record-title">先看范围，再确认现场记录</h2>' +
                '<p class="onsite-record-sub">' + ui.esc(tpl.desc || '') + '</p>' +
                '<div class="onsite-ext-stats">' +
                  '<div class="onsite-ext-stat"><span>当前范围</span><strong>' + ui.esc(rows.length) + '<small> 项</small></strong></div>' +
                  '<div class="onsite-ext-stat"><span>已定价 · 演示填写</span><strong>' + ui.esc(pricedCount) + '<small> 项</small></strong></div>' +
                  '<div class="onsite-ext-stat"><span>待核价</span><strong>' + ui.esc(pendingCount) + '<small> 项</small></strong></div>' +
                '</div>' +
                '<h3 class="onsite-ext-subtitle">当前模板范围</h3>' +
                '<ul class="ext-scope-list">' + scopeListHtml(rows, ui) + '</ul>' +
              '</div>' +
            '</article>' +

            '<section class="b18-card b18-card--soft onsite-ext-onsite" aria-labelledby="onsite-ext-onsite-title">' +
              '<div class="onsite-extra-head">' +
                '<div><p class="onsite-extra-label">现场新增</p><h2 class="onsite-ext-subtitle" id="onsite-ext-onsite-title">现场新增项</h2></div>' +
                '<button class="b18-btn b18-btn-sm b18-btn-ghost" type="button" data-action="open-onsite-picker">＋ 添加现场新增项</button>' +
              '</div>' +
              onsiteItemsHtml(state, ui) +
              '<p class="b18-hint">数量与演示单价请回暂估单填写；未填写前不生成采购项，也不计入演示合计。</p>' +
            '</section>' +

            '<section class="b18-card b18-card--soft onsite-note-card">' +
              '<div class="b18-field onsite-note-field">' +
                '<label for="onsite-note-input">现场记录补充 <span class="opt">选填 · 最多 200 字</span></label>' +
                '<textarea class="b18-textarea" id="onsite-note-input" maxlength="200" placeholder="例如：现场查看后未新增修补项，窗边范围仍需复查"></textarea>' +
              '</div>' +
            '</section>' +

            '<p class="b18-note onsite-scope-note">' +
              '<strong>为什么这里没有 1,080 元？</strong> 1,080 元只属于官方样例「保留木地板的客厅」。扩展模板只带项目范围与示例数量，单价全部为空并标「待核价」；页面固定提示「非组委会数据」。' +
            '</p>' +
          '</div>' +

          '<aside class="b18-card onsite-impact" aria-labelledby="onsite-ext-impact-title">' +
            '<p class="onsite-impact-eyebrow">确认前先看清</p>' +
            '<h2 id="onsite-ext-impact-title">确认后会发生什么</h2>' +
            '<div class="impact-list">' +
              '<div class="impact-row">' +
                '<span class="impact-icon" aria-hidden="true">1</span>' +
                '<div><div class="impact-label">演示合计</div>' +
                '<div class="impact-value impact-price"><span class="impact-new">' + ui.esc(summary) + '</span>' +
                '<span class="impact-delta">不自动加 120 元</span></div>' +
                '<span class="b18-hint">当前已定价 ' + ui.esc(pricedCount) + ' 项 / 待核价 ' + ui.esc(pendingCount) + ' 项</span></div>' +
              '</div>' +
              '<div class="impact-row">' +
                '<span class="impact-icon" aria-hidden="true">2</span>' +
                '<div><div class="impact-label">采购清单</div>' +
                '<div class="impact-value">按已定价项目推导 <small>· 未采购，不含规格与单价</small></div>' +
                '<span class="b18-hint">待核价项目不会进入采购清单。</span></div>' +
              '</div>' +
              '<div class="impact-row">' +
                '<span class="impact-icon" aria-hidden="true">3</span>' +
                '<div><div class="impact-label">施工进度</div>' +
                '<div class="impact-value">已核查 <small>→</small> 待采购</div>' +
                '<span class="b18-hint">进度为演示登记，非工地实时监控。</span></div>' +
              '</div>' +
            '</div>' +
            '<button class="b18-btn b18-btn-primary b18-btn-block onsite-confirm-btn" type="button" data-action="confirm-onsite">确认现场记录（不改变演示合计）</button>' +
            '<p class="b18-hint onsite-impact-foot">确认后仍可回看现场记录；待核价项不会变成已定价。</p>' +
            '<p class="b18-hint onsite-impact-foot">本页为扩展模板演示，不构成真实报价或施工承诺。</p>' +
          '</aside>' +
        '</div>' +
      '</div>';

    bind(root, api);
  }

  function renderExtensionConfirmed(root, api) {
    var ui = api.ui;
    var state = api.state;
    var tpl = templateOf(api, state);
    var totals = api.quote.totals(state);
    var rows = api.quote.rows(state);
    var procurement = api.quote.procurement(state);
    var pendingCount = totals.pendingCount;
    var pricedCount = rows.filter(function (r) { return r.status !== 'pending'; }).length;
    var summary = totals.hasPriced ? ui.money(totals.total) : '待核价';
    var verified = findProgress(state, '已核查');
    var verifiedAt = verified && verified.at ? ui.when(verified.at) : '';

    root.innerHTML =
      '<div class="b18-page onsite-page onsite-page--ext onsite-page--confirmed">' +
        '<header class="b18-page-head onsite-head">' +
          '<div>' +
            '<p class="eyebrow">06 · 现场核查 · 扩展模板</p>' +
            '<h1>现场核查已确认（演示模板）</h1>' +
            '<p class="lede">扩展模板的现场记录已确认；不会自动加入官方样例的 3㎡ × 40 元，演示合计只随已填写数量和演示单价的项目变化。</p>' +
          '</div>' +
          '<span class="b18-badge b18-badge-ok onsite-confirmed-badge">' + ICON_CHECK + ' 现场核查已确认</span>' +
        '</header>' +

        '<div class="onsite-success-grid">' +
          '<section class="b18-card b18-card--brand onsite-result" aria-labelledby="onsite-ext-result-label">' +
            '<div>' +
              '<p class="onsite-result-label" id="onsite-ext-result-label">演示合计（价格由填写者确定）</p>' +
              '<p class="onsite-result-amount">' + ui.esc(summary) + '</p>' +
              '<p class="onsite-result-sub">' + (totals.hasPriced
                ? '含 ' + ui.esc(pendingCount) + ' 项待核价未计入；演示单价来自填写者输入，非企业报价。'
                : '全部项目仍为待核价：请回暂估单填写数量与演示单价。') + '</p>' +
              '<div class="onsite-result-breakdown">' +
                '<span class="onsite-result-chip">已定价 <strong>' + ui.esc(pricedCount) + ' 项</strong></span>' +
                '<span class="onsite-result-chip">待核价 <strong>' + ui.esc(pendingCount) + ' 项</strong></span>' +
                '<span class="onsite-result-chip">官方自动新增 <strong>0 项</strong></span>' +
              '</div>' +
            '</div>' +
            '<div class="onsite-result-foot">' +
              '<p>扩展模板不自动注入官方样例的基层局部修补；采购清单只按已定价项目推导。</p>' +
              '<p>本页为演示口径，不构成最终报价或施工承诺。</p>' +
            '</div>' +
          '</section>' +

          '<section class="b18-card onsite-detail" aria-labelledby="onsite-ext-detail-title">' +
            '<div class="onsite-detail-head">' +
              '<h2 id="onsite-ext-detail-title">本次确认的现场记录</h2>' +
              '<span class="b18-badge b18-badge-ok">已核查</span>' +
            '</div>' +
            '<div class="onsite-detail-record">' +
              '<div class="onsite-detail-name">现场记录 · ' + ui.esc(tpl.name) + '</div>' +
              '<div class="onsite-detail-formula">模板范围 ' + ui.esc(rows.length) + ' 项 · 已定价 ' + ui.esc(pricedCount) + ' 项</div>' +
              '<p class="b18-hint">记录来源：' + ui.esc(tpl.badge || '扩展模板') + ' · 演示。</p>' +
              (state.onsiteNote ? '<p class="onsite-verified-note">现场补充：' + ui.esc(state.onsiteNote) + '</p>' : '') +
            '</div>' +
            '<div class="onsite-detail-grid">' +
              '<div class="onsite-detail-tile">' +
                '<span class="onsite-detail-tile-label">采购清单</span>' +
                '<strong>' + (procurement.length ? '可推导 ' + ui.esc(procurement.length) + ' 项' : '暂无可推导采购项') + '</strong>' +
                '<span>' + (procurement.length ? '状态：未采购' : '全部待核价或未定价') + '</span>' +
              '</div>' +
              '<div class="onsite-detail-tile">' +
                '<span class="onsite-detail-tile-label">施工进度</span>' +
                '<strong>已核查 → 待采购</strong>' +
                '<span>下一步：登记开始施工（演示）</span>' +
              '</div>' +
            '</div>' +
            (verifiedAt ? '<p class="onsite-verified-time">确认时间：' + ui.esc(verifiedAt) + '</p>' : '') +
          '</section>' +
        '</div>' +

        '<div class="b18-card b18-card--soft onsite-extra onsite-extra--confirmed">' +
          '<div class="onsite-extra-copy">' +
            '<p class="onsite-extra-label">现场新增项</p>' +
            '<p class="onsite-extra-title">' + ui.esc((state.customItems || []).filter(function (x) { return x.origin === 'onsite'; }).length) + ' 项</p>' +
            '<p class="b18-hint">可在确认后继续从项目库添加；新增项按待核价加入清单，需回暂估单填写数量与演示单价。</p>' +
          '</div>' +
          '<button class="b18-btn b18-btn-sm b18-btn-ghost" type="button" data-action="open-onsite-picker">＋ 添加现场新增项</button>' +
        '</div>' +

        '<div class="b18-card b18-card--soft onsite-next">' +
          '<div>' +
            '<h2 class="b18-section-title">下一步：看采购清单与施工进度</h2>' +
            '<p class="b18-hint">扩展模板的采购清单只来自已定价项目；未填写数量或演示单价的项目不会生成采购项。</p>' +
          '</div>' +
          '<div class="b18-actions onsite-next-actions">' +
            '<button class="b18-btn b18-btn-primary" type="button" data-action="go-progress">查看采购与进度 ' + ICON_ARROW + '</button>' +
            '<button class="b18-btn b18-btn-ghost" type="button" data-action="go-quote">查看更新后的暂估单</button>' +
          '</div>' +
        '</div>' +
      '</div>';

    bind(root, api);
  }

  B18.screens.onsite = {
    id: 'onsite',
    render: function (root, api) {
      var official = api.quote.isOfficialTemplate(api.state);
      if (official) {
        if (api.state.onsiteConfirmed === true) renderConfirmed(root, api);
        else renderPending(root, api);
      } else {
        if (api.state.onsiteConfirmed === true) renderExtensionConfirmed(root, api);
        else renderExtensionPending(root, api);
      }
    }
  };
})();
