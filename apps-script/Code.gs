/* 가족 비밀 편지 – 시트 프로그램
   Apps Script 에 이 파일 전체를 붙여넣어요. (처음 설정 방법은 setupAll 위 설명을 봐요)
   웹페이지(app.js)는 이 프로그램과만 이야기해요.
   비밀 지키기: 각 사람에게는 "자기가 쓸 상대"와 "자기가 받은/보낸 편지"만 돌려줘요. */

const NAMES = ['거룩', '순결', '소리', '시온', '보금'];   // 처음 설정할 때만 쓰여요
const TAB = { family: '가족', draw: '추첨', letters: '편지', settings: '설정' };
const MAX_LEN = 3000;
const DEFAULT_SITE = 'https://skyazery.github.io/family-letter/';
const TZ = 'Asia/Tbilisi';            // 날짜는 모두 트빌리시 시간
const DAY_MS = 24 * 3600 * 1000;
/* 설정 탭 (거룩 화면 ⚙️ 칸에서 바꿔요)
   추첨 날짜들   : 2026-12-21,2026-12-25 처럼 여러 날. 그날 0시에 추첨
   쓰기 기간(일) : 추첨일부터 며칠 동안 쓸지 (1 = 그날 하루)
   전달 시각     : 쓰기가 끝난 다음 날 몇 시에 도착할지 (예: 08:00). end = 쓰기가 끝난 즉시, now = 보내자마자 바로
   반복 간격(일) : 마지막 날짜 뒤로 자동 반복 (0 = 안 함, 7 = 매주) */
const ADMIN_NAME = '거룩';             // 웹페이지에서 추첨 날짜를 정할 수 있는 사람 (설정 탭 「관리자」로 바꿀 수 있음)

/* 편지를 저장하는 시트: 시트에 붙은 프로그램이면 그 시트, 아니면 setupAll 이 만든 시트 */
let SS_CACHE = null;
function ss_() {
  if (SS_CACHE) return SS_CACHE;
  let ss = null;
  try { ss = SpreadsheetApp.getActive(); } catch (e) { ss = null; }
  if (!ss) {
    const id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
    if (id) ss = SpreadsheetApp.openById(id);
  }
  SS_CACHE = ss;
  return ss;
}

/* ---------- 시트 메뉴 ---------- */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('💌 비밀 편지')
    .addItem('① 처음 설정하기 (한 번만)', 'setupAll')
    .addItem('다음 추첨 날짜 정하기', 'menuSetNextDraw')
    .addItem('지금 바로 새로 추첨하기', 'menuDrawNow')
    .addItem('개인 주소 다시 만들기', 'menuRebuildLinks')
    .addToUi();
}

/* 처음 설정. 두 가지 방법 모두 돼요.
   - 시트에 붙은 프로그램: 시트 메뉴 「💌 비밀 편지 → ① 처음 설정하기」
   - 따로 만든 프로그램: Apps Script 편집 화면 위쪽에서 setupAll 을 고르고 ▶ 실행
     → 「가족 비밀 편지 (시트)」가 새로 만들어지고, 실행 로그에 시트 주소가 나와요. */
function setupAll() {
  let ss = ss_();
  if (!ss) {
    ss = SpreadsheetApp.create('가족 비밀 편지 (시트)');
    PropertiesService.getScriptProperties().setProperty('SHEET_ID', ss.getId());
    SS_CACHE = ss;
  }
  ensureTabs_(ss);
  ['시트1', 'Sheet1'].forEach(n => {
    const s = ss.getSheetByName(n);
    if (s && s.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(s);
  });

  const fam = ss.getSheetByName(TAB.family);
  if (fam.getLastRow() < 2) {
    const used = {};
    const rows = NAMES.map(n => [n, newKey_(used), '']);
    fam.getRange(2, 1, rows.length, 3).setValues(rows);
  }

  let ui = null;
  try { ui = SpreadsheetApp.getUi(); } catch (e) { ui = null; }
  if (!ui) {   // 편집 화면에서 실행: 기본값으로 설정
    if (!getSetting_('사이트 주소')) setSetting_('사이트 주소', DEFAULT_SITE);
    buildLinks_();
    if (currentRound_() === 0) drawRound_(new Date(), false);
    if (!getSetting_('다음 추첨 날짜')) {
      const t = new Date();
      setSetting_('다음 추첨 날짜', fmtDate_(new Date(t.getFullYear(), t.getMonth(), t.getDate() + 7 - ((t.getDay() + 6) % 7))));
    }
    Logger.log('✅ 설정 끝! 시트 주소: ' + ss.getUrl());
    Logger.log('다음 추첨: ' + getSetting_('다음 추첨 날짜') + ' / 반복 간격: ' + getSetting_('반복 간격(일)') + '일');
    Logger.log('추첨 날짜는 시트의 「설정」 탭에서 바꿀 수 있어요.');
    return;
  }

  const site = ui.prompt('웹페이지 주소',
    '편지 웹페이지 주소를 넣어 주세요.\n예: https://skyazery.github.io/family-letter/\n(아직 모르면 비워 두고 나중에 「개인 주소 다시 만들기」를 눌러요)',
    ui.ButtonSet.OK);
  if (site.getSelectedButton() === ui.Button.OK && site.getResponseText().trim()) {
    setSetting_('사이트 주소', site.getResponseText().trim());
  }
  buildLinks_();

  if (currentRound_() === 0) drawRound_(new Date(), false);
  if (!getDates_().length) menuSetNextDraw();
  ui.alert('설정이 끝났어요. 「가족」 탭에 각자의 개인 주소가 있어요.\n주소는 그 사람에게만 따로 보내 주세요.');
}

function menuSetNextDraw() {
  const ui = SpreadsheetApp.getUi();
  ensureTabs_(ss_());
  const now = getDates_().join(', ') || '(없음)';
  const d = ui.prompt('다음 추첨 날짜',
    '지금 설정: ' + now + '\n\n새 날짜를 2026-12-21 처럼 넣어 주세요.\n그날 0시가 지나면 새 회차가 추첨돼요.\n(비워 두면 자동 추첨을 하지 않아요)',
    ui.ButtonSet.OK_CANCEL);
  if (d.getSelectedButton() !== ui.Button.OK) return;
  const txt = d.getResponseText().trim();
  if (txt && !parseDate_(txt)) { ui.alert('날짜 모양이 달라요. 2026-12-21 처럼 넣어 주세요.'); return; }
  setDates_(txt ? [fmtDate_(parseDate_(txt))] : []);

  const curGap = getSetting_('반복 간격(일)') || '7';
  const g = ui.prompt('반복 간격',
    '추첨 날이 지나면 며칠 뒤에 다시 추첨할까요?\n7 = 매주, 14 = 2주마다, 0 = 반복 안 함 (그때마다 직접 날짜를 정해요)\n지금 설정: ' + curGap,
    ui.ButtonSet.OK_CANCEL);
  if (g.getSelectedButton() === ui.Button.OK) {
    const n = parseInt(g.getResponseText().trim(), 10);
    if (!isNaN(n) && n >= 0) setSetting_('반복 간격(일)', String(n));
  }
  ui.alert('저장했어요.\n다음 추첨: ' + (txt || '(자동 추첨 없음)') + '\n반복 간격: ' + getSetting_('반복 간격(일)') + '일');
}

function menuDrawNow() {
  const ui = SpreadsheetApp.getUi();
  const ok = ui.alert('지금 바로 새로 추첨할까요?',
    '지금 회차가 끝나고 새 회차가 시작돼요.\n이번 회차에 아직 편지를 안 쓴 사람은 쓸 수 없게 돼요.',
    ui.ButtonSet.YES_NO);
  if (ok !== ui.Button.YES) return;
  withLock_(() => drawRound_(new Date(), false));
  ui.alert(currentRound_() + '회차 추첨을 했어요.');
}

function menuRebuildLinks() {
  buildLinks_();
  SpreadsheetApp.getUi().alert('「가족」 탭의 개인 주소를 다시 만들었어요.');
}

/* ---------- 웹페이지와 이야기하기 ---------- */

function doGet(e) {
  const p = (e && e.parameter) || {};
  return out_(handle_(p.action, p.k, p));
}

function doPost(e) {
  let p = {};
  try { p = JSON.parse(e.postData.contents); } catch (err) { return out_({ ok: false, error: 'bad' }); }
  return out_(handle_(p.action, p.k, p));
}

function handle_(action, key, p) {
  try {
    return withLock_(() => {
      if (!ss_()) return { ok: false, error: 'nosheet' };
      maybeAutoDraw_();
      const me = whoIs_(key);
      if (!me) return { ok: false, error: 'nokey' };
      if (action === 'me') return state_(me);
      if (action === 'send') return send_(me, String(p.text || ''));
      if (action === 'setDraw' || action === 'drawNow') {
        if (!isAdmin_(me)) return { ok: false, error: 'notadmin' };
        if (action === 'drawNow') { drawRound_(new Date(), false); return state_(me); }
        const today = fmtDate_(new Date());
        const list = Array.isArray(p.dates) ? p.dates : [];
        const dates = [];
        for (const x of list) {
          const d = parseDate_(String(x));
          if (!d) return { ok: false, error: 'baddate' };
          const t = fmtDate_(d);
          if (t < today) return { ok: false, error: 'pastdate' };
          if (dates.indexOf(t) < 0) dates.push(t);
        }
        const days = parseInt(p.days, 10), gap = parseInt(p.gap, 10), time = String(p.time || '');
        if (isNaN(days) || days < 1 || days > 14) return { ok: false, error: 'baddays' };
        if (time !== 'end' && time !== 'now' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return { ok: false, error: 'badtime' };
        setDates_(dates);
        setSetting_('쓰기 기간(일)', String(days));
        setSetting_('전달 시각', time);
        setSetting_('반복 간격(일)', String(!isNaN(gap) && gap >= 0 && gap <= 60 ? gap : 0));
        if (time === 'now') makeRoundInstant_(currentRound_());   // 지금 회차도 바로 도착으로
        return state_(me);
      }
      return { ok: false, error: 'bad' };
    });
  } catch (err) {
    return { ok: false, error: 'server', msg: String(err) };
  }
}

/* 받는 사람에게는 그 회차의 쓰기 마감이 지난 편지만 보여요 (다음 날 전달). */
function state_(me) {
  const now = Date.now();
  const round = currentRound_();
  const target = targetOf_(round, me);
  const times = roundTimes_();
  const cur = times[round] || null;
  const open = !!(cur && target && now >= cur.start && now < cur.end);
  /* 편지마다 도착 시각: 「보내자마자 바로」 회차면 보낸 시각, 아니면 그 회차의 전달 시각 */
  const deliverAt = l => {
    const t = times[l.round];
    if (!t) return 0;
    return t.instant ? (Date.parse(l.at) || t.start) : t.deliver;
  };
  const letters = readLetters_();
  const mine = letters.filter(l => l.from === me || l.to === me);
  const sent = mine.some(l => l.from === me && l.round === round);
  const toMe = mine.filter(l => l.to === me);
  const res = {
    ok: true,
    me: me,
    family: familyNames_(),
    round: round,
    target: target,
    sent: sent,
    writeOpen: open,
    deadline: cur ? new Date(cur.end).toISOString() : '',
    deliver: cur ? new Date(cur.deliver).toISOString() : '',
    instant: !!(cur && cur.instant),
    nextDraw: getDates_()[0] || '',
    inbox: toMe.filter(l => deliverAt(l) <= now)
      .map(l => ({ from: l.from, round: l.round, at: new Date(deliverAt(l)).toISOString(), text: l.text })).reverse(),
    coming: toMe.filter(l => deliverAt(l) > now)
      .map(l => ({ round: l.round, arrive: new Date(deliverAt(l)).toISOString() })),
    outbox: mine.filter(l => l.from === me)
      .map(l => ({ to: l.to, round: l.round, at: l.at, arrive: new Date(deliverAt(l)).toISOString(), text: l.text })).reverse()
  };
  if (isAdmin_(me)) {
    const o = opts_();
    res.admin = { dates: getDates_(), days: o.days, time: o.time, gap: o.gap, today: fmtDate_(new Date()) };
  }
  return res;
}

function isAdmin_(me) {
  return me === (getSetting_('관리자') || ADMIN_NAME);
}

/* 회차마다 { start: 쓰기 시작, end: 쓰기 마감 = 전달 시각 } (밀리초) */
function roundTimes_() {
  const out = {};
  rows_(TAB.draw).forEach(r => {
    const n = Number(r[0]) || 0;
    if (!n || out[n]) return;
    const start = toMs_(r[3]);
    const end = toMs_(r[4]) || (start + DAY_MS);
    const deliver = toMs_(r[5]) || end;
    out[n] = { start: start, end: end, deliver: deliver, instant: deliver <= start };   // 전달 시각 = 쓰기 시작 → 보내자마자 바로
  });
  return out;
}

function toMs_(v) {
  if (v instanceof Date) return v.getTime();
  const t = Date.parse(String(v || ''));
  return isNaN(t) ? 0 : t;
}

function send_(me, text) {
  text = text.replace(/\r\n/g, '\n').trim();
  if (!text) return { ok: false, error: 'empty' };
  if (text.length > MAX_LEN) return { ok: false, error: 'long' };
  const round = currentRound_();
  const target = targetOf_(round, me);
  if (!target) return { ok: false, error: 'noround' };
  const cur = roundTimes_()[round];
  if (!cur || Date.now() >= cur.end) return { ok: false, error: 'closed' };
  const already = readLetters_().some(l => l.from === me && l.round === round);
  if (already) return { ok: false, error: 'already' };
  const safe = /^[=+\-@]/.test(text) ? "'" + text : text;   // 시트 수식으로 바뀌지 않게
  ss_().getSheetByName(TAB.letters)
    .appendRow([new Date().toISOString(), round, me, target, safe]);
  return state_(me);
}

/* ---------- 추첨 ---------- */

function maybeAutoDraw_() {
  const dates = getDates_();
  const now = new Date();
  const due = dates.filter(t => parseDate_(t) <= now);
  if (!due.length) return;
  const last = due[due.length - 1];
  drawRound_(parseDate_(last), true);   // 추첨일 0시부터 쓰기 시작
  const rest = dates.filter(t => due.indexOf(t) < 0);
  const gap = opts_().gap;
  if (!rest.length && gap > 0) {
    let n = parseDate_(last);
    while (n <= now) n = new Date(n.getTime() + gap * DAY_MS);
    rest.push(fmtDate_(n));
  }
  setDates_(rest);
}

/* 설정값 읽기 */
function opts_() {
  const days = parseInt(getSetting_('쓰기 기간(일)') || '1', 10);
  const time = getSetting_('전달 시각') || 'end';
  const gap = parseInt(getSetting_('반복 간격(일)') || '0', 10);
  return { days: days >= 1 ? days : 1, time: time === 'end' || time === 'now' || /^\d\d:\d\d$/.test(time) ? time : 'end', gap: gap > 0 ? gap : 0 };
}

function getDates_() {
  let txt = getSetting_('추첨 날짜들');
  if (!txt) txt = getSetting_('다음 추첨 날짜');   // 예전 설정
  return txt.split(/[,\s]+/).map(t => parseDate_(t)).filter(Boolean).map(fmtDate_)
    .filter((t, i, a) => a.indexOf(t) === i).sort();
}

function setDates_(list) {
  setSetting_('추첨 날짜들', list.slice().sort().join(','));
  if (getSetting_('다음 추첨 날짜')) setSetting_('다음 추첨 날짜', '');
}

/* 쓰기 마감 뒤 처음 오는 「전달 시각」 (마감이 0시이고 전달 시각이 08:00이면 그날 아침 8시) */
function deliverTime_(end, time) {
  if (time === 'end') return end;   // 쓰기가 끝난 즉시
  const day = Utilities.formatDate(end, TZ, 'yyyy-MM-dd');
  let d = Utilities.parseDate(day + ' ' + time, TZ, 'yyyy-MM-dd HH:mm');
  if (d < end) d = new Date(d.getTime() + DAY_MS);
  return d;
}

/* 모두 한 명씩 쓰고 한 명씩 받기. 자기 자신은 안 됨. 가능하면 지난 회차와 다른 짝. */
/* onDate: 추첨일 0시에 시작하면 true → 쓰기 마감은 (쓰기 기간)일 뒤 0시. false(지금 바로) → 지금부터 (쓰기 기간)×24시간 */
function drawRound_(startAt, onDate) {
  const start = startAt || new Date();
  const o = opts_();
  const end = onDate ? parseDate_(fmtDate_(new Date(start.getTime() + o.days * DAY_MS + 12 * 3600 * 1000)))
                     : new Date(start.getTime() + o.days * DAY_MS);
  const deliver = o.time === 'now' ? start : deliverTime_(end, o.time);   // now: 보내자마자 바로
  const names = familyNames_();
  const round = currentRound_();
  const prev = {};
  if (round > 0) names.forEach(n => { prev[n] = targetOf_(round, n); });

  let best = null;
  for (let t = 0; t < 2000; t++) {
    const p = shuffle_(names.slice());
    if (p.some((x, i) => x === names[i])) continue;
    best = p;
    if (!p.some((x, i) => prev[names[i]] === x)) break;
  }
  const sh = ss_().getSheetByName(TAB.draw);
  if (!sh.getRange(1, 6).getValue()) sh.getRange(1, 4, 1, 3).setValues([['쓰기 시작', '쓰기 마감', '전달 시각']]).setFontWeight('bold');
  const rows = names.map((n, i) => [round + 1, n, best[i], start.toISOString(), end.toISOString(), deliver.toISOString()]);
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, 6).setValues(rows);
}

/* 이미 추첨한 회차를 「보내자마자 바로」로: 그 회차의 전달 시각을 쓰기 시작 시각으로 */
function makeRoundInstant_(round) {
  if (!round) return;
  const sh = ss_().getSheetByName(TAB.draw);
  const data = rows_(TAB.draw);
  data.forEach((r, i) => {
    if (Number(r[0]) === round && r[3]) sh.getRange(i + 2, 6).setValue(r[3] instanceof Date ? r[3].toISOString() : String(r[3]));
  });
}

function shuffle_(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

/* ---------- 시트 읽고 쓰기 ---------- */

function ensureTabs_(ss) {
  const heads = {};
  heads[TAB.family] = ['이름', '비밀 글자', '개인 주소'];
  heads[TAB.draw] = ['회차', '쓰는 사람', '받는 사람', '추첨 시각'];
  heads[TAB.letters] = ['보낸 시각', '회차', '보낸 사람', '받는 사람', '내용'];
  heads[TAB.settings] = ['항목', '값'];
  Object.keys(heads).forEach(name => {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, heads[name].length).setValues([heads[name]]).setFontWeight('bold');
      sh.setFrozenRows(1);
    }
  });
  ss.getSheetByName(TAB.settings).getRange('B:B').setNumberFormat('@');
  if (!getSetting_('반복 간격(일)')) setSetting_('반복 간격(일)', '7');
}

function rows_(tab) {
  const sh = ss_().getSheetByName(tab);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).getValues();
}

function familyNames_() {
  return rows_(TAB.family).map(r => String(r[0]).trim()).filter(Boolean);
}

function whoIs_(key) {
  key = String(key || '').trim();
  if (!key) return null;
  const r = rows_(TAB.family).find(r => String(r[1]).trim() === key);
  return r ? String(r[0]).trim() : null;
}

function currentRound_() {
  return rows_(TAB.draw).reduce((m, r) => Math.max(m, Number(r[0]) || 0), 0);
}

function targetOf_(round, name) {
  const r = rows_(TAB.draw).find(r => Number(r[0]) === round && String(r[1]).trim() === name);
  return r ? String(r[2]).trim() : '';
}

function readLetters_() {
  return rows_(TAB.letters).map(r => ({
    at: r[0] instanceof Date ? r[0].toISOString() : String(r[0]),
    round: Number(r[1]) || 0,
    from: String(r[2]).trim(),
    to: String(r[3]).trim(),
    text: String(r[4])
  }));
}

function getSetting_(name) {
  const r = rows_(TAB.settings).find(r => String(r[0]).trim() === name);
  if (!r) return '';
  const v = r[1];
  return v instanceof Date ? fmtDate_(v) : String(v).trim();
}

function setSetting_(name, value) {
  const sh = ss_().getSheetByName(TAB.settings);
  const data = rows_(TAB.settings);
  const i = data.findIndex(r => String(r[0]).trim() === name);
  if (i >= 0) sh.getRange(i + 2, 2).setValue(value);
  else sh.appendRow([name, value]);
}

function buildLinks_() {
  const sh = ss_().getSheetByName(TAB.family);
  let site = getSetting_('사이트 주소');
  if (!site || sh.getLastRow() < 2) return;
  if (!/\/$/.test(site) && !/\.html$/.test(site)) site += '/';
  const data = sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues();
  sh.getRange(2, 3, data.length, 1).setValues(data.map(r => [r[1] ? site + '?k=' + r[1] : '']));
}

function newKey_(used) {
  const abc = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let k;
  do {
    k = '';
    for (let i = 0; i < 10; i++) k += abc[Math.floor(Math.random() * abc.length)];
  } while (used[k]);
  used[k] = true;
  return k;
}

function parseDate_(txt) {
  const m = String(txt).trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!m) return null;
  const s = m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
  const d = Utilities.parseDate(s, TZ, 'yyyy-MM-dd');   // 그날 0시 (트빌리시)
  return fmtDate_(d) === s ? d : null;
}

function fmtDate_(d) {
  return Utilities.formatDate(d, TZ, 'yyyy-MM-dd');
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
