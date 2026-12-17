/* 가족 비밀 편지 – 웹페이지
   API_URL: 시트의 Apps Script를 "웹 앱"으로 배포한 뒤 받은 주소를 넣어요.
   비워 두면 시험 모드(가짜 가족, 이 기기 안에서만)로 동작해요. */
const API_URL = 'https://script.google.com/macros/s/AKfycbxSQ4HKcSlP49O0EN4thdcm4umjiIgBaGh_n2KD6YC3arO3wSuglrD81KsndcG-sPX8Jw/exec';

const MAX_LEN = 3000;
const $app = document.getElementById('app');
const params = new URLSearchParams(location.search);
const KEY = (params.get('k') || '').trim();
const DEMO = !API_URL || params.has('demo');

let S = null;          // 서버에서 받은 내 정보
let tab = 'inbox';
let writing = false;

/* ---------- 한국어 조사 ---------- */
function hasBatchim(word) {
  const c = word.charCodeAt(word.length - 1);
  return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 !== 0;
}
const iga = w => w + (hasBatchim(w) ? '이' : '가');     // 시온이 / 소리가
const eunNeun = w => w + (hasBatchim(w) ? '은' : '는');

/* ---------- 서버와 이야기하기 ---------- */
async function api(action, body) {
  if (DEMO) return demoApi(action, body);
  let r;
  if (action === 'me') {
    r = await fetch(API_URL + '?action=me&k=' + encodeURIComponent(KEY), { cache: 'no-store' });
  } else {
    r = await fetch(API_URL, { method: 'POST', body: JSON.stringify(Object.assign({ action: action, k: KEY }, body)) });
  }
  return r.json();
}

/* ---------- 시험 모드: 이 기기의 저장소만 사용 ---------- */
const DEMO_FAMILY = ['해', '달', '별', '숲', '강'];
const H = 3600e3;
function demoDb() {
  let db = JSON.parse(localStorage.getItem('fl-demo3') || 'null');
  if (!db) {
    const now = Date.now();
    db = { round: 2, dates: [], days: 1, time: 'end', gap: 0,
      times: { 1: { start: now - 50 * H, end: now - 26 * H, deliver: now - 18 * H }, 2: { start: now - 2 * H, end: now + 22 * H, deliver: now + 30 * H } },
      draw: { 1: { 해: '달', 달: '별', 별: '강', 숲: '해', 강: '숲' }, 2: { 해: '별', 달: '강', 별: '숲', 숲: '해', 강: '달' } },
      letters: [
        { from: '숲', to: '해', round: 1, at: new Date(now - 40 * H).toISOString(), text: '해야, 요즘 아침마다 깨워 줘서 고마워.\n덕분에 학교에 한 번도 안 늦었어! 🌞' },
        { from: '숲', to: '해', round: 2, at: new Date(now - H).toISOString(), text: '아직 도착 전인 편지예요' }
      ] };
    localStorage.setItem('fl-demo3', JSON.stringify(db));
  }
  return db;
}
function demoApi(action, body) {
  const db = demoDb();
  const me = KEY.replace(/^demo-/, '');
  const fail = e => Promise.resolve({ ok: false, error: e });
  if (DEMO_FAMILY.indexOf(me) < 0) return fail('nokey');
  const now = Date.now();
  const cur = db.times[db.round];
  if (action === 'send') {
    const text = String(body.text || '').trim();
    if (!text) return fail('empty');
    if (now >= cur.end) return fail('closed');
    if (db.letters.some(l => l.from === me && l.round === db.round)) return fail('already');
    db.letters.push({ from: me, to: db.draw[db.round][me], round: db.round, at: new Date().toISOString(), text: text });
  }
  if (action === 'setDraw') { db.dates = body.dates.slice().sort(); db.days = body.days; db.time = body.time; db.gap = body.gap; if (body.time === 'now') cur.deliver = cur.start; }
  if (action === 'drawNow') {
    db.round++; db.times[db.round] = { start: now, end: now + db.days * 24 * H, deliver: db.time === 'now' ? now : now + db.days * 24 * H + (db.time === 'end' ? 0 : 8 * H) };
    db.draw[db.round] = { 해: '강', 달: '해', 별: '달', 숲: '별', 강: '숲' };
  }
  localStorage.setItem('fl-demo3', JSON.stringify(db));
  const inst = r => db.times[r].deliver <= db.times[r].start;
  const end = l => inst(l.round) ? Date.parse(l.at) : db.times[l.round].deliver;
  const mine = db.letters.filter(l => l.from === me || l.to === me);
  const toMe = mine.filter(l => l.to === me);
  const res = {
    ok: true, me: me, family: DEMO_FAMILY, round: db.round, target: db.draw[db.round][me],
    sent: mine.some(l => l.from === me && l.round === db.round),
    writeOpen: now >= cur.start && now < cur.end, deadline: new Date(cur.end).toISOString(),
    deliver: new Date(cur.deliver).toISOString(), instant: inst(db.round), nextDraw: db.dates[0] || '',
    inbox: toMe.filter(l => end(l) <= now).map(l => Object.assign({}, l, { at: new Date(end(l)).toISOString() })).reverse(),
    coming: toMe.filter(l => end(l) > now).map(l => ({ round: l.round, arrive: new Date(end(l)).toISOString() })),
    outbox: mine.filter(l => l.from === me).map(l => Object.assign({ arrive: new Date(end(l)).toISOString() }, l)).reverse()
  };
  const t = new Date();
  if (me === '해') res.admin = { dates: db.dates, days: db.days, time: db.time, gap: db.gap, today: t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0') };
  return new Promise(r => setTimeout(() => r(res), 250));
}

/* ---------- 도우미 ---------- */
function el(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const k in attrs || {}) {
    if (k === 'class') e.className = attrs[k];
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), attrs[k]);
    else if (attrs[k] !== false && attrs[k] != null) e.setAttribute(k, attrs[k]);
  }
  kids.flat().forEach(k => { if (k != null && k !== false) e.append(k.nodeType ? k : String(k)); });
  return e;
}
const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
function fmtDay(txt) {
  const m = String(txt || '').match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!m) return '';
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  return (d.getMonth() + 1) + '월 ' + d.getDate() + '일(' + DAYS[d.getDay()] + ')';
}
function fmtWhen(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return '';
  const h = d.getHours(), m = d.getMinutes(), mi = String(m).padStart(2, '0');
  const day = (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ';
  if (h === 0 && m === 0) return day + '0시';
  return day + (h < 12 ? '오전 ' : '오후 ') + ((h % 12) || 12) + ':' + mi;
}
/* 마감 시각: 0시 마감은 "전날 밤 12시"로 보여 줘요 */
function fmtUntil(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return '';
  if (d.getHours() === 0 && d.getMinutes() === 0) {
    const p = new Date(d.getTime() - 60000);
    return (p.getMonth() + 1) + '월 ' + p.getDate() + '일 밤 12시';
  }
  return fmtWhen(iso);
}
/* 도착 시각 말하기: 쓰기 마감과 같은 순간이면 "17일 밤 12시, 쓰기가 끝나자마자" */
function arriveTxt(iso) {
  const instant = S && S.deadline && new Date(iso).getTime() === new Date(S.deadline).getTime();
  return instant ? fmtUntil(iso) + ', 쓰기가 끝나자마자' : fmtWhen(iso) + '에';
}
const draftKey = () => 'fl-draft-' + KEY + '-' + (S ? S.round : 0);
const seenKey = () => 'fl-seen-' + KEY;
const revealedKey = () => 'fl-revealed-' + KEY + '-' + S.round;

/* ---------- 화면 그리기 ---------- */
function showError(title, text) {
  $app.replaceChildren(el('div', { class: 'error' }, el('strong', null, title), text));
}

function render() {
  const kids = [];
  if (DEMO) kids.push(demoBar());
  kids.push(el('p', { class: 'merry' }, 'Merry Christmas'));
  kids.push(el('h1', { class: 'hello' }, '안녕, ' + S.me));
  kids.push(divider());
  kids.push(el('div', { class: 'chips' },
    el('span', { class: 'chip' }, S.round ? S.round + '회차' : '추첨 전'),
    S.writeOpen ? el('span', { class: 'chip hot' }, '⏰ ' + fmtUntil(S.deadline) + '까지 쓰기') : null,
    S.nextDraw ? el('span', { class: 'chip' }, '다음 추첨 ' + fmtDay(S.nextDraw)) : null));
  kids.push(writing ? writeCard() : mainCard());
  if (S.coming && S.coming.length) kids.push(comingNote());
  kids.push(lettersBlock());
  if (S.admin) kids.push(adminCard());
  $app.replaceChildren(...kids);
}

function demoBar() {
  return el('div', { class: 'demo' },
    el('div', null, '🧪 시험 모드예요. 이 기기 안에서만 저장돼요.'),
    DEMO_FAMILY.map(n => el('a', { href: '?k=demo-' + encodeURIComponent(n) }, n)),
    el('a', { href: '#', onclick: e => { e.preventDefault(); localStorage.removeItem('fl-demo3'); location.reload(); } }, '처음부터'));
}

const nextTxt = () => S.nextDraw ? fmtDay(S.nextDraw) + '에 새 마니또를 뽑아요.' : '다음 추첨 날짜를 기다려 주세요.';

function mainCard() {
  if (!S.round || !S.target) {
    return el('section', { class: 'card center' },
      art(wreathSvg()),
      el('h2', null, '아직 추첨 전이에요'),
      el('p', null, S.nextDraw ? fmtDay(S.nextDraw) + '에 추첨해요.' : '추첨 날짜가 정해지면 편지를 쓸 수 있어요.'));
  }
  if (S.sent) {
    return el('section', { class: 'card center' },
      art(baubleSvg()),
      el('h2', { class: 'sent-ok' }, '이번 회차 편지를 보냈어요!'),
      el('p', null, S.instant
        ? S.target + '에게 편지가 바로 도착했어요. 💌 ' + (S.writeOpen ? '' : nextTxt())
        : S.writeOpen
        ? S.target + '에게 ' + arriveTxt(S.deliver || S.deadline) + ' 도착해요. 그때까지는 비밀이에요 🤫'
        : (new Date(S.deliver).getTime() > Date.now() ? S.target + '에게 ' + arriveTxt(S.deliver) + ' 도착해요. ' : S.target + '에게 도착했어요. ') + nextTxt()),
      el('button', { type: 'button', class: 'btn ghost', onclick: () => { tab = 'outbox'; render(); } }, '보낸 편지 보기'));
  }
  if (!S.writeOpen) {
    return el('section', { class: 'card center' },
      art(candleSvg()),
      el('h2', null, '이번 회차 편지 쓰기가 끝났어요'),
      el('p', null, (!S.instant && S.deliver && new Date(S.deliver).getTime() > Date.now() ? '편지는 ' + arriveTxt(S.deliver) + ' 도착해요. ' : '') + nextTxt()));
  }
  return el('section', { class: 'card center' },
    art(envelopeSvg(104)),
    el('h2', null, '이번 회차 편지를 써 볼까요?'),
    el('p', null, '버튼을 누르면 편지를 쓸 사람이 나와요. ' + fmtUntil(S.deadline) + '까지 보내면, ' + (S.instant ? '보내자마자 바로 받는 사람에게 도착해요.' : (arriveTxt(S.deliver || S.deadline).indexOf('쓰기가 끝나자마자') >= 0 ? '쓰기가 끝나자마자' : fmtWhen(S.deliver) + '에') + ' 모두에게 한꺼번에 도착해요.')),
    el('button', { type: 'button', class: 'btn wide', onclick: startWriting }, '편지 쓰기'));
}

function comingNote() {
  const t = S.coming.map(c => c.arrive).sort()[0];
  return el('div', { class: 'coming' }, '나에게 오는 편지가 ' + S.coming.length + '통 있어요! ' + arriveTxt(t) + ' 도착해요.');
}

function addDays(ymd, n) {
  const m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const d = new Date(+m[1], +m[2] - 1, +m[3] + n);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function fmtClock(t) {
  const [h, m] = t.split(':').map(Number);
  if (h === 0 && m === 0) return '0시';
  return (h < 12 ? '오전 ' : '오후 ') + ((h % 12) || 12) + (m ? ':' + String(m).padStart(2, '0') : '시');
}

let adminDraft = null;   // 저장 전 고친 내용
let lastClock = '';
function adminCard() {
  const A = S.admin;
  if (!adminDraft) adminDraft = { dates: A.dates.slice(), days: A.days || 1, time: A.time || 'end', gap: A.gap || 0 };
  const D = adminDraft;
  const msg = el('p', { class: 'admin-msg', role: 'status' });
  const redraw = () => { const y = window.scrollY; render(); window.scrollTo(0, y); };

  const list = el('div', { class: 'date-list' }, D.dates.length ? D.dates.map(t =>
    el('span', { class: 'date-chip' }, fmtDay(t),
      el('button', { type: 'button', 'aria-label': fmtDay(t) + ' 빼기', onclick: () => { D.dates = D.dates.filter(x => x !== t); redraw(); } }, '✕')))
    : el('span', { class: 'muted' }, '정해진 추첨 날짜가 없어요'));
  const pick = el('input', { type: 'date', id: 'adminDate', min: A.today });
  const addBtn = el('button', { type: 'button', class: 'btn small', onclick: () => {
    const v = pick.value;
    if (!v) { msg.textContent = '달력에서 날짜를 먼저 골라 주세요.'; return; }
    if (v < A.today) { msg.textContent = '오늘이나 그 뒤 날짜를 골라 주세요.'; return; }
    if (D.dates.indexOf(v) < 0) D.dates = D.dates.concat(v).sort();
    redraw();
  } }, '＋ 추가');

  const days = el('select', { id: 'adminDays', onchange: e => { D.days = +e.target.value; redraw(); } },
    [1, 2, 3, 4, 5, 6, 7].map(n => el('option', { value: n }, n === 1 ? '1일 (추첨일 하루)' : n + '일')));
  days.value = String(D.days);
  const now = D.time === 'now';
  const instant = D.time === 'end' || now;   // 시각 칸이 필요 없는 경우
  const when = el('select', { id: 'adminWhen', onchange: e => { const v = e.target.value; D.time = v === 'clock' ? (lastClock || '08:00') : v; redraw(); } },
    el('option', { value: 'now' }, '보내자마자 바로'), el('option', { value: 'end' }, '쓰기가 끝난 즉시 (다 같이)'), el('option', { value: 'clock' }, '다음 날 정한 시각에 (다 같이)'));
  when.value = now ? 'now' : D.time === 'end' ? 'end' : 'clock';
  const time = el('input', { type: 'time', id: 'adminTime', step: 300, 'aria-label': '도착 시각', onchange: e => { if (e.target.value) { D.time = lastClock = e.target.value; redraw(); } } });
  time.value = instant ? (lastClock || '08:00') : D.time;
  const gap = el('select', { id: 'adminGap', onchange: e => { D.gap = +e.target.value; redraw(); } },
    [[0, '반복 안 함'], [7, '매주 반복'], [14, '2주마다 반복']].map(([v, t]) => el('option', { value: v }, t)));
  gap.value = String([0, 7, 14].indexOf(D.gap) >= 0 ? D.gap : 0);

  const ex = D.dates[0];
  const example = ex ? el('p', { class: 'example' },
    '예) ' + fmtDay(ex) + ' 0시 추첨 → ' + fmtDay(addDays(ex, D.days - 1)).replace(/\(.\)$/, '') + ' 밤 12시까지 쓰기 → '
    + (now ? '보내자마자 바로 도착' : instant ? '끝나자마자 도착' : fmtDay(addDays(ex, D.days)) + ' ' + fmtClock(D.time) + ' 도착')) : null;

  const why = { baddate: '날짜 모양이 달라요.', pastdate: '지난 날짜가 있어요. 빼고 다시 저장해 주세요.', baddays: '쓰기 기간을 다시 골라 주세요.', badtime: '도착 시각을 다시 골라 주세요.', notadmin: '설정을 바꿀 수 없는 주소예요.' };
  const run = async (action, body, okText) => {
    msg.textContent = '저장하는 중…';
    try {
      const r = await api(action, body);
      if (!r.ok) throw r;
      S = r; adminDraft = null; redraw();
      document.querySelector('.admin-msg').textContent = okText;
    } catch (e) { msg.textContent = (e && why[e.error]) || '저장하지 못했어요. 다시 눌러 주세요.'; }
  };
  const changed = JSON.stringify([D.dates, D.days, D.time, D.gap]) !== JSON.stringify([A.dates, A.days, A.time, A.gap]);

  return el('section', { class: 'card admin' },
    el('h2', null, '⚙️ 추첨 설정'),
    el('p', null, S.me + '에게만 보이는 칸이에요. 다른 가족의 마니또나 편지는 여기서도 보이지 않아요.'),
    el('label', { for: 'adminDate' }, '추첨 날짜 (여러 날 넣을 수 있어요)'),
    list,
    el('div', { class: 'row' }, pick, addBtn),
    el('label', { for: 'adminDays' }, '편지 쓰는 기간'), days,
    el('label', { for: 'adminWhen' }, '편지 도착'), when, instant ? null : time,
    el('label', { for: 'adminGap' }, '마지막 날짜가 지나면'), gap,
    example,
    el('button', { type: 'button', class: 'btn wide', disabled: !changed, onclick: () => run('setDraw', D, '저장했어요 ✓') }, changed ? '저장' : '저장됨 ✓'),
    el('button', { type: 'button', class: 'btn ghost wide', onclick: () => {
      if (!confirm('지금 바로 새로 추첨할까요?\n지금부터 ' + D.days + '일 동안 편지를 쓰고, ' + (D.time === 'now' ? '보내자마자 바로' : D.time === 'end' ? '끝나자마자' : '그다음 ' + fmtClock(D.time) + '에') + ' 도착해요.\n이번 회차에 아직 안 쓴 사람은 더 쓸 수 없어요.')) return;
      run('drawNow', {}, (S.round + 1) + '회차 추첨을 했어요.');
    } }, '지금 바로 새로 추첨하기'),
    msg);
}

function writeCard() {
  const ta = el('textarea', { id: 'letter', maxlength: MAX_LEN + 500, placeholder: '마음을 담아 써 주세요…', 'aria-label': S.target + '에게 쓰는 편지' });
  ta.value = localStorage.getItem(draftKey()) || '';
  const count = el('span', { class: 'count' });
  const msg = el('p', { class: 'msg', role: 'alert' });
  const sendBtn = el('button', { type: 'button', class: 'btn' }, '보내기 📮');
  const upd = () => {
    const n = ta.value.trim().length;
    count.textContent = n + ' / ' + MAX_LEN;
    count.classList.toggle('over', n > MAX_LEN);
    sendBtn.disabled = n === 0 || n > MAX_LEN;
    localStorage.setItem(draftKey(), ta.value);
  };
  ta.addEventListener('input', upd);
  sendBtn.addEventListener('click', async () => {
    const text = ta.value.trim();
    if (!text) return;
    if (!confirm(S.target + '에게 편지를 보낼까요?\n보낸 뒤에는 고칠 수 없어요.')) return;
    sendBtn.disabled = true; sendBtn.textContent = '보내는 중…'; msg.textContent = '';
    try {
      const r = await api('send', { text: text });
      if (!r.ok) throw r;
      localStorage.removeItem(draftKey());
      S = r; writing = false; tab = 'outbox'; render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      const why = { empty: '내용을 써 주세요.', long: '편지가 너무 길어요.', already: '이번 회차 편지는 이미 보냈어요.', noround: '지금은 추첨된 회차가 없어요.', closed: '편지 쓰기 시간이 끝났어요. 다음 회차에 써 주세요.' };
      msg.textContent = (e && why[e.error]) || '보내지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요. (쓴 내용은 남아 있어요)';
      sendBtn.disabled = false; sendBtn.textContent = '보내기 📮';
      if (e && (e.error === 'already' || e.error === 'noround' || e.error === 'closed')) { localStorage.removeItem(draftKey()); writing = false; load(); }
    }
  });
  setTimeout(() => { upd(); ta.focus(); }, 0);
  return el('section', null,
    el('div', { class: 'paper' },
      el('p', { class: 'paper-to' }, S.target + '에게'),
      ta,
      el('p', { class: 'paper-from' }, S.me + ' 씀')),
    el('div', { class: 'write-foot' },
      el('button', { type: 'button', class: 'btn ghost', onclick: () => { writing = false; render(); } }, '← 나중에'),
      count, sendBtn),
    msg);
}

function lettersBlock() {
  const seen = +localStorage.getItem(seenKey()) || 0;
  const list = tab === 'inbox' ? S.inbox : S.outbox;
  const tabBtn = (id, label, n) => el('button', {
    type: 'button', class: 'tab', role: 'tab', 'aria-selected': String(tab === id),
    onclick: () => { tab = id; render(); }
  }, label + (n ? ' ' + n : ''));
  const items = list.map(l => {
    const who = tab === 'inbox' ? iga(l.from) + ' 보낸 편지' : l.to + '에게 보낸 편지';
    const isNew = tab === 'inbox' && new Date(l.at).getTime() > seen;
    return el('button', { type: 'button', class: 'env' + (isNew ? ' new' : ''), onclick: () => openLetter(l, tab === 'inbox') },
      (() => { const i = el('span', { class: 'env-icon', 'aria-hidden': 'true' }); i.innerHTML = envelopeSvg(46); return i; })(),
      el('span', { class: 'env-body' },
        el('div', { class: 'env-who' }, (isNew ? '● ' : '') + who),
        el('div', { class: 'env-when' }, l.round + '회차 · ' + (tab === 'inbox' ? fmtWhen(l.at) + ' 도착'
          : (new Date(l.arrive).getTime() > Date.now() ? '📬 ' + fmtWhen(l.arrive) + ' 도착 예정' : fmtWhen(l.arrive) + ' 도착'))),
        el('div', { class: 'env-preview' }, l.text.split('\n')[0])));
  });
  return el('section', null,
    el('div', { class: 'tabs', role: 'tablist' },
      tabBtn('inbox', '받은 편지', S.inbox.length),
      tabBtn('outbox', '보낸 편지', S.outbox.length)),
    el('div', { class: 'list' }, items.length ? items :
      el('p', { class: 'empty' }, tab === 'inbox' ? '아직 받은 편지가 없어요.' : '아직 보낸 편지가 없어요.')));
}

/* ---------- 편지 읽기 ---------- */
const $reader = document.getElementById('reader');
function openLetter(l, inbox) {
  document.getElementById('readerTo').textContent = (inbox ? S.me : l.to) + '에게';
  document.getElementById('readerText').textContent = l.text;
  document.getElementById('readerFrom').textContent = (inbox ? l.from : S.me) + ' 씀';
  document.getElementById('readerMeta').textContent = l.round + '회차 · ' + (inbox ? fmtWhen(l.at) + ' 도착' : fmtWhen(l.at) + ' 보냄');
  $reader.hidden = false;
  document.getElementById('readerClose').focus();
  if (inbox) {
    const seen = +localStorage.getItem(seenKey()) || 0;
    const t = new Date(l.at).getTime();
    if (t > seen) localStorage.setItem(seenKey(), String(t));
  }
}
function closeReader() { $reader.hidden = true; render(); }
document.getElementById('readerClose').addEventListener('click', closeReader);
$reader.addEventListener('click', e => { if (e.target === $reader) closeReader(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$reader.hidden) closeReader(); });

/* ---------- 룰렛 ---------- */
function startWriting() {
  if (localStorage.getItem(revealedKey())) { writing = true; render(); return; }
  const others = S.family.filter(n => n !== S.me);
  const $box = document.getElementById('roulette');
  const $name = document.getElementById('rouletteName');
  const $res = document.getElementById('rouletteResult');
  const $go = document.getElementById('rouletteGo');
  $box.hidden = false; $go.hidden = true; $res.textContent = ''; $name.classList.remove('done');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const steps = reduce ? 1 : 22 + others.indexOf(S.target) + Math.floor(Math.random() * 2) * others.length;
  let i = Math.floor(Math.random() * others.length), step = 0;
  const tick = () => {
    step++;
    if (step >= steps) {
      $name.textContent = S.target; $name.classList.add('done');
      $res.textContent = '이번 회차 마니또는 ' + S.target + '!';
      $go.hidden = false; $go.focus();
      localStorage.setItem(revealedKey(), '1');
      return;
    }
    i = (i + 1) % others.length;
    $name.textContent = others[i];
    setTimeout(tick, 60 + Math.pow(step / steps, 3) * 380);
  };
  tick();
  $go.onclick = () => { $box.hidden = true; writing = true; render(); };
}

/* ---------- 장식 그림 (금박 선화) ---------- */
const GOLD = '#c9a45c', CRIMSON = '#9e2a2f', PINE = '#1f5a44', PINE2 = '#2f7458';
function wreathSvg() {
  let leaves = '';
  for (let i = 0; i < 26; i++) {
    const a = i / 26 * 360, r = i % 2 ? 31 : 36;
    leaves += '<ellipse cx="60" cy="' + (60 - r) + '" rx="5.5" ry="11" fill="' + (i % 3 ? PINE : PINE2) + '" transform="rotate(' + a + ' 60 60) rotate(' + (i % 2 ? 35 : -35) + ' 60 ' + (60 - r) + ')"/>';
  }
  let berries = '';
  [20, 75, 140, 215, 290, 335].forEach(a => {
    const x = 60 + 34 * Math.sin(a * Math.PI / 180), y = 60 - 34 * Math.cos(a * Math.PI / 180);
    berries += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="3.4" fill="' + CRIMSON + '"/><circle cx="' + (x + 4).toFixed(1) + '" cy="' + (y + 2).toFixed(1) + '" r="2.8" fill="#b8353a"/>';
  });
  return '<svg viewBox="0 0 120 120" width="84" height="84" aria-hidden="true">'
    + '<circle cx="60" cy="60" r="34" fill="none" stroke="' + GOLD + '" stroke-width=".8" opacity=".7"/>' + leaves + berries
    + '<path d="M60 92 C48 82 38 88 42 98 C46 106 56 98 60 92 Z M60 92 C72 82 82 88 78 98 C74 106 64 98 60 92 Z" fill="' + CRIMSON + '" stroke="' + GOLD + '" stroke-width="1"/>'
    + '<path d="M58 94 L50 114 M62 94 L70 114" stroke="' + CRIMSON + '" stroke-width="4" stroke-linecap="round"/>'
    + '<circle cx="60" cy="93" r="4" fill="' + GOLD + '"/></svg>';
}
function envelopeSvg(size) {
  return '<svg viewBox="0 0 120 90" width="' + (size || 96) + '" height="' + Math.round((size || 96) * .75) + '" aria-hidden="true">'
    + '<rect x="6" y="10" width="108" height="72" rx="6" fill="#fbf4e4" stroke="' + GOLD + '" stroke-width="1.6"/>'
    + '<path d="M6 16 L60 52 L114 16" fill="none" stroke="' + GOLD + '" stroke-width="1.6"/>'
    + '<path d="M6 80 L46 44 M114 80 L74 44" fill="none" stroke="' + GOLD + '" stroke-width="1" opacity=".6"/>'
    + '<circle cx="60" cy="52" r="13" fill="' + CRIMSON + '"/><circle cx="60" cy="52" r="9.5" fill="none" stroke="#d9b56a" stroke-width="1.2"/>'
    + '<path d="M60 45.5 C63 49 63 55 60 58.5 C57 55 57 49 60 45.5 Z" fill="#d9b56a"/></svg>';
}
function baubleSvg() {
  return '<svg viewBox="0 0 120 120" width="84" height="84" aria-hidden="true">'
    + '<path d="M60 6 V26" stroke="' + GOLD + '" stroke-width="1.4"/>'
    + '<rect x="51" y="24" width="18" height="11" rx="2" fill="' + GOLD + '"/>'
    + '<circle cx="60" cy="72" r="38" fill="' + CRIMSON + '"/>'
    + '<path d="M24 64 Q60 80 96 64" fill="none" stroke="#d9b56a" stroke-width="2"/>'
    + '<path d="M23 76 Q60 92 97 76" fill="none" stroke="#d9b56a" stroke-width="1" opacity=".7"/>'
    + '<circle cx="60" cy="71" r="2.6" fill="#f3dfa8"/><circle cx="44" cy="67" r="1.8" fill="#f3dfa8"/><circle cx="76" cy="67" r="1.8" fill="#f3dfa8"/>'
    + '<ellipse cx="45" cy="52" rx="9" ry="5" fill="#fff" opacity=".25" transform="rotate(-30 45 52)"/></svg>';
}
function candleSvg() {
  return '<svg viewBox="0 0 120 120" width="84" height="84" aria-hidden="true">'
    + '<circle cx="60" cy="30" r="20" fill="#f3d27a" opacity=".18"/>'
    + '<path d="M60 14 C68 26 66 36 60 40 C54 36 52 26 60 14 Z" fill="#f0b94b"/>'
    + '<path d="M60 24 C63 30 63 35 60 38 C57 35 57 30 60 24 Z" fill="#fff4cf"/>'
    + '<rect x="47" y="42" width="26" height="54" rx="3" fill="#fbf4e4" stroke="' + GOLD + '" stroke-width="1.4"/>'
    + '<path d="M47 52 H73" stroke="' + CRIMSON + '" stroke-width="3"/>'
    + '<path d="M30 98 H90 L84 106 H36 Z" fill="' + GOLD + '"/>'
    + '<path d="M22 100 C28 90 36 92 38 98 M98 100 C92 90 84 92 82 98" fill="none" stroke="' + PINE + '" stroke-width="5" stroke-linecap="round"/>'
    + '<circle cx="36" cy="94" r="3" fill="' + CRIMSON + '"/><circle cx="84" cy="94" r="3" fill="' + CRIMSON + '"/></svg>';
}
function art(svg) { const s = document.createElement('div'); s.className = 'art'; s.innerHTML = svg; return s; }
function divider() {
  const d = document.createElement('div'); d.className = 'divider'; d.setAttribute('aria-hidden', 'true');
  d.innerHTML = '<span></span><svg viewBox="0 0 24 12" width="24" height="12"><circle cx="12" cy="6" r="3" fill="' + GOLD + '"/><circle cx="4" cy="6" r="1.5" fill="' + GOLD + '"/><circle cx="20" cy="6" r="1.5" fill="' + GOLD + '"/></svg><span></span>';
  return d;
}

/* ---------- 눈 내리기 (움직임 줄이기 설정이면 멈춘 눈) ---------- */
(function snow() {
  const box = document.getElementById('snow');
  if (!box) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  for (let i = 0; i < 28; i++) {
    const f = document.createElement('i');
    const size = 4 + Math.random() * 6;
    f.style.left = (Math.random() * 100) + 'vw';
    f.style.width = f.style.height = size + 'px';
    f.style.opacity = (0.35 + Math.random() * 0.5).toFixed(2);
    if (still) f.style.top = (Math.random() * 100) + 'vh';
    else {
      f.style.animationDuration = (9 + Math.random() * 10).toFixed(1) + 's';
      f.style.animationDelay = (-Math.random() * 18).toFixed(1) + 's';
    }
    box.appendChild(f);
  }
})();

/* ---------- 시작 ---------- */
async function load() {
  if (!KEY) {
    if (DEMO) { location.replace('?k=demo-' + encodeURIComponent(DEMO_FAMILY[0])); return; }
    showError('주소가 필요해요', '받은 개인 주소를 그대로 열어 주세요.');
    return;
  }
  try {
    const r = await api('me');
    if (!r.ok) {
      if (r.error === 'nokey') showError('주소가 맞지 않아요', '받은 개인 주소를 그대로 열어 주세요.');
      else showError('잠시 문제가 생겼어요', '조금 뒤에 다시 열어 주세요.');
      return;
    }
    S = r;
    if (!S.target || S.sent) writing = false;
    render();
  } catch (e) {
    showError('편지함을 열지 못했어요', '인터넷 연결을 확인하고 다시 열어 주세요.');
  }
}
load();
