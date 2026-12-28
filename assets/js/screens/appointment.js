(function () {
  'use strict';

  var B18 = window.B18;
  var SLOTS = ['上午 9:00–12:00', '下午 14:00–17:00'];

  // 仅用于「修改预约」的屏内视图切换，不写入演示状态。
  var editingExisting = false;

  function pad(n) {
    return n < 10 ? '0' + n : '' + n;
  }

  function dateStamp(offsetDays) {
    var d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + offsetDays);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function formatDateCN(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    if (!m) return iso || '—';
    var d = new Date(+m[1], +m[2] - 1, +m[3]);
    var wd = ['日', '一', '二', '三', '四', '五', '六'][d.getDay()];
    return m[1] + ' 年 ' + (+m[2]) + ' 月 ' + (+m[3]) + ' 日 · 周' + wd;
  }

  function fieldError(form, name) {
    return form.querySelector('[data-err="' + name + '"]');
  }

  function setError(form, name, message) {
    var err = fieldError(form, name);
    if (err) {
      err.textContent = message || '';
      err.hidden = !message;
    }
    var inputs = form.querySelectorAll('[name="' + name + '"]');
    Array.prototype.forEach.call(inputs, function (input) {
      input.classList.toggle('has-error', !!message);
      if (message) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
    });
  }

  function clearErrors(form) {
    Array.prototype.forEach.call(form.querySelectorAll('.b18-field-error'), function (el) {
      el.textContent = '';
      el.hidden = true;
    });
    Array.prototype.forEach.call(form.querySelectorAll('.has-error'), function (el) {
      el.classList.remove('has-error');
      el.removeAttribute('aria-invalid');
    });
  }

  function showGeneralError(form, message) {
    var box = form.querySelector('#appt-form-error');
    if (!box) return;
    box.textContent = message || '';
    box.hidden = !message;
  }

  function readAndValidate(form, minDate) {
    var dateEl = form.querySelector('[name="date"]');
    var slotEl = form.querySelector('input[name="slot"]:checked');
    var addressEl = form.querySelector('[name="address"]');
    var contactEl = form.querySelector('[name="contact"]');
    var noteEl = form.querySelector('[name="note"]');
    var errors = {};

    var date = dateEl ? dateEl.value.trim() : '';
    var slot = slotEl ? slotEl.value : '';
    var address = addressEl ? addressEl.value.trim() : '';
    var contact = contactEl ? contactEl.value.trim() : '';
    var note = noteEl ? noteEl.value.trim() : '';

    if (!date) errors.date = '请选择上门日期。';
    else if (date < minDate) errors.date = '请选择明天及之后的日期。';
    if (!slot) errors.slot = '请选择一个上门时段。';
    if (!address) errors.address = '请填写上门地址。';
    if (!contact) errors.contact = '请填写联系人。';

    return {
      errors: errors,
      values: { date: date, slot: slot, address: address, contact: contact, note: note }
    };
  }

  function headerHtml(state, api, showSuccess) {
    var ui = api.ui;
    var total = api.quote.totals(state).total;
    return '' +
      '<header class="b18-page-head appointment-head">' +
        '<div>' +
          '<p class="eyebrow">04 · 预约上门</p>' +
          '<h1>预约现场核查</h1>' +
          '<p class="lede">' + (showSuccess
            ? '预约已记下。接下来由工作人员上门核查，再把现场记录带回报价单。'
            : '先约一个方便的时间，让工作人员上门看看墙皮、地板保护与可施工日期。') + '</p>' +
        '</div>' +
        '<div class="appointment-head-side">' +
          '<span class="appointment-head-kicker">当前暂估</span>' +
          '<strong class="appointment-head-amount b18-num">' + ui.money(total) + '</strong>' +
          '<span class="b18-hint">现场核查后更新</span>' +
        '</div>' +
      '</header>';
  }

  function asideStepsHtml() {
    return '' +
      '<aside class="appointment-aside">' +
        '<section class="b18-card b18-card--soft appointment-steps-card">' +
          '<h2 class="b18-section-title">预约之后会发生什么</h2>' +
          '<ol class="appointment-steps">' +
            '<li>' +
              '<span class="appointment-step-num" aria-hidden="true">1</span>' +
              '<div><strong>上门核查</strong><p>看窗边起皮范围、木地板保护与可施工日期。</p></div>' +
            '</li>' +
            '<li>' +
              '<span class="appointment-step-num" aria-hidden="true">2</span>' +
              '<div><strong>录入现场记录</strong><p>例如确认基层局部修补 3 平方米 × 40 元 = 120 元。</p></div>' +
            '</li>' +
            '<li>' +
              '<span class="appointment-step-num" aria-hidden="true">3</span>' +
              '<div><strong>更新暂估单</strong><p>960 元 + 120 元 = 1,080 元，并生成采购清单与进度。</p></div>' +
            '</li>' +
          '</ol>' +
        '</section>' +
        '<section class="b18-card b18-card--clay appointment-note-card">' +
          '<p class="appointment-note-label">口径提醒</p>' +
          '<p>暂估 960 元不含窗边起皮、木地板保护与可施工日期确认；现场核查后才更新，不承诺最终价或工期。</p>' +
        '</section>' +
      '</aside>';
  }

  function formHtml(state, api, minDate) {
    var ui = api.ui;
    var esc = ui.esc;
    var appt = state.appointment || {};
    var isEdit = !!state.appointment;
    var slotOptions = SLOTS.map(function (slot) {
      var checked = appt.slot === slot ? ' checked' : '';
      return '' +
        '<label class="slot-option">' +
          '<input type="radio" name="slot" value="' + esc(slot) + '"' + checked + '>' +
          '<span>' + esc(slot) + '</span>' +
        '</label>';
    }).join('');

    return '' +
      '<div class="appointment-layout">' +
        '<section class="b18-card appointment-form-card">' +
          '<div class="appointment-card-head">' +
            '<div>' +
              '<h2 class="b18-section-title">' + (isEdit ? '修改预约信息' : '预约信息') + '</h2>' +
              '<p class="b18-hint">带 <span class="req">*</span> 为必填；信息仅保存在本机浏览器。</p>' +
            '</div>' +
            '<span class="b18-badge b18-badge-info">演示预约</span>' +
          '</div>' +
          '<form id="appointment-form" class="appointment-form" novalidate>' +
            '<div class="appointment-form-grid">' +
              '<div class="b18-field">' +
                '<label for="appt-date">上门日期 <span class="req">*</span></label>' +
                '<input class="b18-input" type="date" id="appt-date" name="date" min="' + minDate + '" value="' + esc(appt.date || '') + '">' +
                '<p class="b18-field-error" data-err="date" hidden></p>' +
              '</div>' +
              '<div class="b18-field">' +
                '<label id="appt-slot-label">上门时段 <span class="req">*</span></label>' +
                '<div class="slot-group" role="radiogroup" aria-labelledby="appt-slot-label">' + slotOptions + '</div>' +
                '<p class="b18-field-error" data-err="slot" hidden></p>' +
              '</div>' +
            '</div>' +

            '<div class="b18-field">' +
              '<label for="appt-address">上门地址 <span class="req">*</span></label>' +
              '<input class="b18-input" type="text" id="appt-address" name="address" maxlength="120" autocomplete="street-address" ' +
                'placeholder="例如：昆明市五华区 XX 小区 3 栋 501（演示填写）" value="' + esc(appt.address || '') + '">' +
              '<p class="b18-field-error" data-err="address" hidden></p>' +
            '</div>' +

            '<div class="appointment-form-grid appointment-form-grid--contact">' +
              '<div class="b18-field">' +
                '<label for="appt-contact">联系人 <span class="req">*</span></label>' +
                '<input class="b18-input" type="text" id="appt-contact" name="contact" maxlength="40" autocomplete="name" ' +
                  'placeholder="如：王女士" value="' + esc(appt.contact || '') + '">' +
                '<p class="b18-field-error" data-err="contact" hidden></p>' +
              '</div>' +
              '<div class="b18-field">' +
                '<label for="appt-note">备注 <span class="opt">选填</span></label>' +
                '<textarea class="b18-textarea" id="appt-note" name="note" maxlength="300" ' +
                  'placeholder="例如：保留木地板，希望周五前完工">' + esc(appt.note || '') + '</textarea>' +
              '</div>' +
            '</div>' +

            '<p class="b18-field-error appointment-form-error" id="appt-form-error" role="alert" hidden></p>' +

            '<div class="appointment-form-foot">' +
              '<p class="b18-hint">演示预约，不会真实上门服务；信息只保存在本机浏览器。</p>' +
              '<div class="appointment-form-actions">' +
                (isEdit ? '<button type="button" class="b18-btn b18-btn-ghost" id="appt-cancel-edit">取消修改</button>' : '') +
                '<button type="submit" class="b18-btn b18-btn-primary" id="appt-submit">' + (isEdit ? '保存修改（演示）' : '提交预约（演示）') + ' →</button>' +
              '</div>' +
            '</div>' +
          '</form>' +
        '</section>' +
        asideStepsHtml() +
      '</div>';
  }

  function successHtml(state, api) {
    var ui = api.ui;
    var esc = ui.esc;
    var appt = state.appointment || {};
    var done = state.onsiteConfirmed === true;
    var note = appt.note ? esc(appt.note) : '<span class="appt-empty">未填写</span>';
    var submitted = ui.when(appt.createdAt) || '—';

    var nextCard = done
      ? '' +
        '<section class="b18-card b18-card--brand appointment-next-card">' +
          '<p class="appointment-next-cap">进度回顾</p>' +
          '<h2>现场核查已完成</h2>' +
          '<ul class="appointment-next-list">' +
            '<li><span class="appointment-next-tag">已更新</span><div><strong>暂估单 1,080 元</strong><p>960 元 + 基层局部修补 120 元。</p></div></li>' +
            '<li><span class="appointment-next-tag">待采购</span><div><strong>采购清单 2 项</strong><p>墙面涂料、基层修补材料，均标「未采购」。</p></div></li>' +
            '<li><span class="appointment-next-tag">仍待确认</span><div><strong>3 项</strong><p>窗边起皮范围、木地板保护费、可施工日期。</p></div></li>' +
          '</ul>' +
          '<p class="appointment-next-note">点击下方按钮查看采购清单与施工进度。</p>' +
        '</section>'
      : '' +
        '<section class="b18-card b18-card--brand appointment-next-card">' +
          '<p class="appointment-next-cap">下一步</p>' +
          '<h2>现场记录会改什么？</h2>' +
          '<ul class="appointment-next-list">' +
            '<li><span class="appointment-next-tag">新增</span><div><strong>基层局部修补</strong><p>3 平方米 × 40 元 = 120 元（额外工序，示例记录）</p></div></li>' +
            '<li><span class="appointment-next-tag">更新</span><div><strong>暂估单</strong><p>960 元 → 1,080 元，并生成待采购清单与进度。</p></div></li>' +
            '<li><span class="appointment-next-tag">仍待确认</span><div><strong>3 项</strong><p>窗边起皮范围、木地板保护费、可施工日期。</p></div></li>' +
          '</ul>' +
          '<p class="appointment-next-note">演示中点击「模拟工作人员录入现场记录」，直接进入现场记录页。</p>' +
        '</section>';

    var primary = done
      ? '<button class="b18-btn b18-btn-primary" type="button" data-go="progress">查看采购与进度 →</button>'
      : '<button class="b18-btn b18-btn-primary" type="button" id="appt-to-onsite">模拟工作人员录入现场记录 →</button>';

    return '' +
      '<div class="appointment-layout">' +
        '<section class="b18-card appointment-success-card">' +
          '<div class="appointment-success-top">' +
            '<span class="appointment-check" aria-hidden="true">' +
              '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">' +
                '<path d="M4 12.5l5 5L20 6.5"/>' +
              '</svg>' +
            '</span>' +
            '<div>' +
              '<span class="b18-badge b18-badge-ok">已预约 · 演示</span>' +
              '<h2>预约已记下</h2>' +
              '<p class="b18-hint">接下来由工作人员上门核查，再把现场记录带回报价单。</p>' +
            '</div>' +
          '</div>' +

          '<dl class="appointment-summary">' +
            '<div><dt>上门日期</dt><dd>' + esc(formatDateCN(appt.date)) + '</dd></div>' +
            '<div><dt>时段</dt><dd>' + esc(appt.slot) + '</dd></div>' +
            '<div class="is-wide"><dt>上门地址</dt><dd>' + esc(appt.address) + '</dd></div>' +
            '<div><dt>联系人</dt><dd>' + esc(appt.contact) + '</dd></div>' +
            '<div><dt>提交时间</dt><dd>' + esc(submitted) + '</dd></div>' +
            '<div class="is-wide"><dt>备注</dt><dd>' + note + '</dd></div>' +
          '</dl>' +

          '<div class="appointment-expected">' +
            '<span class="b18-badge b18-badge-pending">待确认</span>' +
            '<span>期望完工：周五前（仅记录诉求，现场核查后更新）</span>' +
          '</div>' +

          '<div class="b18-actions appointment-success-actions no-print">' +
            primary +
            '<button class="b18-btn" type="button" id="appt-edit">修改预约</button>' +
            '<button class="b18-textlink" type="button" data-go="quote">返回暂估单</button>' +
          '</div>' +
          '<p class="b18-hint appointment-privacy">演示预约，不会真实上门服务；信息只保存在本机浏览器。</p>' +
        '</section>' +
        '<aside class="appointment-aside">' +
          nextCard +
          '<section class="b18-card b18-card--soft appointment-tip">' +
            '<p class="b18-hint">' + (done
              ? '现场核查已确认，当前暂估合计为 1,080 元；窗边起皮、木地板保护与可施工日期仍为待核查项。'
              : '现场核查前，暂估合计固定为 ¥960；不会把未检查项目写成 0 元或免费。') + '</p>' +
          '</section>' +
        '</aside>' +
      '</div>';
  }

  function bindForm(root, api, minDate) {
    var form = root.querySelector('#appointment-form');
    if (!form) return;

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      clearErrors(form);
      showGeneralError(form, '');

      var checked = readAndValidate(form, minDate);
      var names = Object.keys(checked.errors);
      if (names.length) {
        names.forEach(function (name) { setError(form, name, checked.errors[name]); });
        var first = form.querySelector('.has-error');
        if (first && typeof first.focus === 'function') first.focus();
        return;
      }

      var wasEditing = editingExisting;
      editingExisting = false;
      var result = api.actions.bookAppointment(checked.values);
      if (result && result.ok === false) {
        editingExisting = wasEditing;
        showGeneralError(form, result.error || '预约信息不完整，请检查后重试。');
        api.ui.toast(result.error || '预约信息不完整。', 'error');
        return;
      }
      api.ui.toast('预约已记录（演示）');
    });

    var cancel = root.querySelector('#appt-cancel-edit');
    if (cancel) {
      cancel.addEventListener('click', function () {
        editingExisting = false;
        api.go('appointment');
      });
    }
  }

  function bindSuccess(root, api) {
    Array.prototype.forEach.call(root.querySelectorAll('[data-go]'), function (btn) {
      btn.addEventListener('click', function () {
        api.go(btn.getAttribute('data-go'));
      });
    });

    var toOnsite = root.querySelector('#appt-to-onsite');
    if (toOnsite) {
      toOnsite.addEventListener('click', function () {
        api.go('onsite');
      });
    }

    var edit = root.querySelector('#appt-edit');
    if (edit) {
      edit.addEventListener('click', function () {
        editingExisting = true;
        api.go('appointment');
      });
    }
  }

  B18.screens.appointment = {
    id: 'appointment',
    render: function (root, api) {
      var state = api.state;
      if (!state.appointment) editingExisting = false;

      var showSuccess = !!state.appointment && !editingExisting;
      var minDate = dateStamp(1);

      root.innerHTML = '' +
        '<div class="b18-page appointment-page">' +
          headerHtml(state, api, showSuccess) +
          (showSuccess ? successHtml(state, api) : formHtml(state, api, minDate)) +
        '</div>';

      if (showSuccess) bindSuccess(root, api);
      else bindForm(root, api, minDate);
    }
  };
})();
