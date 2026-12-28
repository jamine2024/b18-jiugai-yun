// B18 全链路验收：用本机 Chrome headless + CDP 跑完整演示路径。
// 运行：node tests/e2e.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const chrome = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const port = 9400 + Math.floor(Math.random() * 400);
const profile = path.join(os.tmpdir(), 'b18-e2e-' + Date.now());
const shotDir = path.join(root, '.tmp-e2e');
fs.mkdirSync(shotDir, { recursive: true });

// 默认跑本地 file://；验收线上版本时设置 B18_E2E_URL=https://.../
const pageUrl = process.env.B18_E2E_URL
  ? process.env.B18_E2E_URL.replace(/\/?$/, '/') + '#/knowledge'
  : 'file:///' + root.replace(/\\/g, '/') + '/index.html#/knowledge';
const allowedOrigin = process.env.B18_E2E_URL ? new URL(process.env.B18_E2E_URL).origin + '/' : null;
let failures = 0;
let checks = 0;
function ok(cond, label, extra) {
  checks += 1;
  if (cond) console.log('  ok  ' + label);
  else { failures += 1; console.error('FAIL  ' + label + (extra === undefined ? '' : ' :: ' + JSON.stringify(extra))); }
}
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

const chromeProc = spawn(chrome, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
  '--remote-debugging-port=' + port, '--user-data-dir=' + profile,
  '--window-size=1440,1100', 'about:blank'
], { stdio: 'ignore' });

let ws;
const pending = new Map();
const events = [];
let seq = 0;
let externalRequests = [];
let consoleErrors = [];

function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function waitJson(url, timeout = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      const r = await fetch(url);
      if (r.ok) return await r.json();
    } catch (e) {}
    await sleep(150);
  }
  throw new Error('DevTools endpoint timeout: ' + url);
}

async function connect() {
  const list = await waitJson('http://127.0.0.1:' + port + '/json/list');
  const target = list.find(t => t.type === 'page');
  if (!target) throw new Error('no page target');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  ws.addEventListener('message', ev => {
    const msg = JSON.parse(ev.data);
    if (msg.id) {
      const p = pending.get(msg.id);
      if (!p) return;
      pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message));
      else p.resolve(msg.result);
      return;
    }
    events.push(msg);
    if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      consoleErrors.push('exception: ' + (d.exception?.description || d.text));
    }
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      consoleErrors.push('console.error: ' + msg.params.args.map(a => a.value ?? a.description ?? '').join(' '));
    }
    if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
      consoleErrors.push('log: ' + msg.params.entry.text);
    }
    if (msg.method === 'Network.requestWillBeSent') {
      const u = msg.params.request.url;
      // 本地 file:// 验收时任何 http(s) 请求都算外链；线上验收时只允许本站同源静态资源。
      if (/^https?:\/\//i.test(u) && !(allowedOrigin && u.startsWith(allowedOrigin))) externalRequests.push(u);
    }
  });
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Network.enable');
}

async function evaluate(expression) {
  const r = await send('Runtime.evaluate', {
    expression, returnByValue: true, awaitPromise: true, userGesture: true
  });
  if (r.exceptionDetails) {
    throw new Error('evaluate failed: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text) + ' :: ' + expression.slice(0, 120));
  }
  return r.result.value;
}

async function waitFor(expression, label, timeout = 5000) {
  const start = Date.now();
  let last;
  while (Date.now() - start < timeout) {
    try {
      last = await evaluate(expression);
      if (last) return last;
    } catch (e) { last = e.message; }
    await sleep(120);
  }
  throw new Error('waitFor timeout: ' + label + ' :: ' + JSON.stringify(last));
}

async function click(selector, label) {
  const hit = await evaluate(`(function(){var el=document.querySelector(${JSON.stringify(selector)}); if(!el) return false; el.click(); return true;})()`);
  if (!hit) throw new Error('click target missing: ' + selector + ' (' + label + ')');
  await sleep(220);
}

async function setValue(selector, value) {
  const hit = await evaluate(`(function(){var el=document.querySelector(${JSON.stringify(selector)}); if(!el) return false; el.focus(); el.value=${JSON.stringify(value)}; el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true})); return true;})()`);
  if (!hit) throw new Error('input missing: ' + selector);
}

async function shot(name) {
  const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(path.join(shotDir, name + '.png'), Buffer.from(r.data, 'base64'));
}

async function goto(hash) {
  await evaluate(`location.hash = ${JSON.stringify(hash)}`);
  await sleep(350);
}

function localTomorrow() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  const p = n => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

async function checkNoOverflow(label) {
  const m = await evaluate('({sw:document.documentElement.scrollWidth, iw:window.innerWidth, body:document.body.scrollWidth})');
  ok(m.sw <= m.iw + 1 && m.body <= m.iw + 1, label + ' 无横向溢出 (' + m.sw + '/' + m.body + ' vs ' + m.iw + ')', m);
}

async function main() {
  await connect();
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: pageUrl });
  await waitFor("document.readyState==='complete' && document.querySelectorAll('.qa-q').length===6", 'knowledge loaded');

  ok((await evaluate('document.querySelector("h1").innerText')).includes('先看效果'), '首页主标题');
  ok((await evaluate('document.querySelectorAll(".qa-q").length')) === 6, '知识问答 6 题');
  await click('.qa-q[data-q="5"]', '第 6 题');
  ok((await evaluate('document.getElementById("qa-answer-title").innerText')).includes('最终报价'), '第 6 题答案切换');
  ok((await evaluate('document.body.innerText')).includes('不是最终报价') || (await evaluate('document.body.innerText')).includes('不是'), '第 6 题答案口径');
  await shot('01-knowledge');

  // 重置
  await click('#reset-demo', '重置演示');
  await waitFor("location.hash==='#/knowledge'", 'reset -> knowledge');
  ok((await evaluate('B18.store.get().step')) === 'inquiry', '重置后 step=inquiry');
  ok((await evaluate('B18.store.get().scheme')) === null, '重置后 scheme=null');

  // 配色
  await click('a[href="#/design"]', '开始选配色');
  await waitFor("location.hash==='#/design'", 'route design');
  await waitFor("document.querySelectorAll('.design-card').length===2", 'design cards');
  ok((await evaluate('document.querySelectorAll(".design-card").length')) === 2, '两版配色卡');
  ok((await evaluate('document.body.innerText')).includes('预置配色示意'), '配色标注非实拍');
  await click('.design-card[data-scheme="cream"]', '选米白');
  ok((await evaluate('B18.store.get().scheme')) === 'cream', 'scheme=cream');
  await shot('02-design');
  await click('[data-confirm]', '生成暂估单');
  await waitFor("location.hash==='#/quote'", 'route quote');
  await waitFor("document.querySelector('[data-quote-total]')", 'quote rendered');

  // 暂估单
  ok((await evaluate('document.querySelector("[data-quote-total]").innerText')).includes('960'), '暂估合计 960');
  ok((await evaluate('document.querySelectorAll(".b18-table tr.is-pending").length')) === 3, '3 项待核查');
  ok(!(await evaluate('document.querySelector(".b18-table").innerText')).match(/¥\s*0\b/), '待核查表格无 ¥0');
  ok((await evaluate('document.body.innerText')).includes('不含 3 项待核查'), '合计口径含待核查说明');
  await shot('03-quote');

  // 预约
  await click('#quote-go-appointment', '预约现场核查');
  await waitFor("location.hash==='#/appointment'", 'route appointment');
  await waitFor("document.querySelector('#appointment-form')", 'appointment form');
  await shot('04-appointment');
  // 空提交必须被拦截
  await click('#appt-submit', '空提交');
  ok((await evaluate('location.hash')) === '#/appointment', '空表单不跳转');
  ok((await evaluate('document.querySelectorAll(".b18-field-error:not([hidden])").length')) >= 3, '空表单显示字段错误');
  ok((await evaluate('B18.store.get().appointment')) === null, '空提交未写预约');

  await setValue('[name="date"]', localTomorrow());
  await click('input[name="slot"]', '选时段');
  await setValue('[name="address"]', '昆明市五华区演示路 18 号 3 栋 501（演示）');
  await setValue('[name="contact"]', '王女士（演示）');
  await setValue('[name="note"]', '保留木地板，希望周五前完工（仅记录诉求）');
  await click('#appt-submit', '提交预约');
  await waitFor("B18.store.get().appointment !== null", 'appointment saved');
  await waitFor("document.body.innerText.indexOf('已预约')>=0", 'appointment success card');
  ok((await evaluate('B18.store.get().appointment.address')).includes('演示路'), '预约地址已保存');
  ok((await evaluate('document.body.innerText')).includes('模拟工作人员录入现场记录'), '预约成功卡有进入现场记录按钮');
  await shot('05-appointment-success');
  await click('#appt-to-onsite', '进入现场记录');
  await waitFor("location.hash==='#/onsite'", 'route onsite');
  await waitFor("document.querySelector('[data-action=\"confirm-onsite\"]')", 'onsite pre-confirm');
  await shot('06-onsite-pre');

  // 现场确认
  await click('[data-action="confirm-onsite"]', '确认核查结果');
  await waitFor('B18.store.get().onsiteConfirmed===true', 'onsiteConfirmed');
  ok((await evaluate('B18.quote.totals(B18.store.get()).total')) === 1080, '确认后 1080');
  ok((await evaluate('B18.quote.totals(B18.store.get()).pendingCount')) === 3, '确认后仍 3 项待核查');
  ok((await evaluate('document.body.innerText')).includes('1,080'), '现场页显示 1,080');
  ok(await evaluate('!document.querySelector(\'[data-action="confirm-onsite"]\')'), '确认按钮已消失');
  const p1 = await evaluate('B18.store.get().progress.length');
  await evaluate('B18.actions.confirmOnsite(); B18.actions.confirmOnsite();');
  const p2 = await evaluate('B18.store.get().progress.length');
  ok(p1 === 1 && p2 === 1 && (await evaluate('B18.quote.totals(B18.store.get()).total')) === 1080, '重复确认幂等');
  await shot('07-onsite-done');

  await click('[data-action="go-progress"]', '查看采购与进度');
  await waitFor("location.hash==='#/progress'", 'route progress');
  await waitFor("document.querySelectorAll('.proc-row, .proc-item, [data-proc-row]').length>=2 || document.body.innerText.indexOf('墙面涂料')>=0", 'progress rendered');
  const progText = await evaluate('document.body.innerText');
  ok(progText.includes('墙面涂料') && progText.includes('基层修补材料'), '采购清单 2 种材料');
  ok(progText.includes('未采购'), '采购状态未采购');
  ok(progText.includes('待采购'), '进度到待采购');
  await shot('08-progress');
  await click('[data-action="start-construction"]', '登记开始施工');
  await waitFor("B18.store.get().progress.some(p=>p.phase==='施工中')", '施工中 saved');
  ok((await evaluate('document.body.innerText')).includes('施工中'), '页面显示施工中');
  ok(await evaluate('!document.querySelector(\'[data-action="start-construction"]\')'), '施工按钮消失');
  await evaluate('B18.actions.startConstruction();');
  ok((await evaluate('B18.store.get().progress.filter(p=>p.phase==="施工中").length')) === 1, '施工登记幂等');
  await shot('09-progress-building');

  // 刷新保持
  await send('Page.reload', { ignoreCache: true });
  await waitFor("document.readyState==='complete' && document.querySelector('.progress-page, #screen-progress')", 'reload progress');
  ok((await evaluate('B18.store.get().onsiteConfirmed')) === true, '刷新后现场确认仍在');
  ok((await evaluate('B18.quote.totals(B18.store.get()).total')) === 1080, '刷新后仍是 1080');
  ok((await evaluate('B18.store.get().progress.some(p=>p.phase==="施工中")')) === true, '刷新后施工中仍在');

  // 更新后的暂估单
  await goto('#/quote');
  await waitFor("document.querySelector('[data-quote-total]')", 'quote updated');
  ok((await evaluate('document.querySelector("[data-quote-total]").innerText')).includes('1,080'), '更新后暂估单 1,080');
  ok((await evaluate('document.querySelectorAll(".b18-table tr.is-pending").length')) === 3, '更新后仍 3 项待核查');
  ok(!(await evaluate('document.querySelector(".b18-table").innerText')).match(/¥\s*0\b/), '更新后表格无 ¥0');
  await shot('10-quote-updated');
  const pdf = await send('Page.printToPDF', { printBackground: true, preferCSSPageSize: true });
  fs.writeFileSync(path.join(shotDir, 'quote-updated.pdf'), Buffer.from(pdf.data, 'base64'));
  ok(pdf.data.length > 20000, '打印 PDF 生成 (' + Math.round(pdf.data.length * 0.75 / 1024) + ' KB)');

  // 重置回初始
  await click('#reset-demo', '再次重置');
  await waitFor("location.hash==='#/knowledge'", 'reset back to knowledge');
  ok((await evaluate('B18.store.get().onsiteConfirmed')) === false, '重置后现场确认清空');
  ok((await evaluate('B18.quote.totals(B18.store.get()).total')) === 960, '重置后回到 960');

  // 375 视图：初始态各屏
  await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: true });
  for (const id of ['knowledge', 'design', 'quote', 'appointment', 'onsite', 'progress']) {
    await goto('#/' + id);
    await sleep(200);
    await checkNoOverflow('375 初始 ' + id);
  }
  await shot('11-mobile-quote-empty');
  // 375 视图：完成态
  await evaluate(`(function(){
    B18.store.reset();
    B18.actions.selectScheme('grey');
    B18.actions.generateEstimate();
    B18.actions.bookAppointment({date:'2026-12-29',slot:'上午 9:00–12:00',address:'昆明市五华区演示路 18 号（演示）',contact:'王女士（演示）',note:''});
    B18.actions.confirmOnsite();
    B18.actions.startConstruction();
  })()`);
  for (const id of ['design', 'quote', 'appointment', 'onsite', 'progress']) {
    await goto('#/' + id);
    await sleep(200);
    await checkNoOverflow('375 完成态 ' + id);
  }
  await shot('12-mobile-progress-done');
  await goto('#/quote');
  await shot('13-mobile-quote-updated');

  ok(externalRequests.length === 0, '无外部网络请求', externalRequests);
  ok(consoleErrors.length === 0, '控制台无错误', consoleErrors);
}

try {
  await main();
  console.log('\n' + checks + ' checks, ' + failures + ' failed');
} catch (err) {
  failures += 1;
  console.error('\nE2E ABORTED: ' + (err && err.stack || err));
  console.error('consoleErrors:', consoleErrors);
  console.error('externalRequests:', externalRequests);
} finally {
  try { if (ws) ws.close(); } catch (e) {}
  try { chromeProc.kill(); } catch (e) {}
  await sleep(300);
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {}
  process.exitCode = failures ? 1 : 0;
}
