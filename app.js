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
function demoDb() {
  let db = JSON.parse(localStorage.getItem('fl-demo') || 'null');
  if (!db) {
    db = { round: 1, draw: { 해: '별', 달: '강', 별: '숲', 숲: '해', 강: '달' }, letters: [
      { from: '숲', to: '해', round: 1, at: new Date(Date.now() - 864e5).toISOString(), text: '해야, 요즘 아침마다 깨워 줘서 고마워.\n덕분에 학교에 한 번도 안 늦었어! 🌞' },
      { from: '강', to: '달', round: 1, at: new Date().toISOString(), text: '달에게 쓴 편지 (해는 볼 수 없어요)' }
    ] };
    localStorage.setItem('fl-demo', JSON.stringify(db));
  }
  return db;
}
function demoApi(action, body) {
  const db = demoDb();
  const me = KEY.replace(/^demo-/, '');
  if (DEMO_FAMILY.indexOf(me) < 0) return Promise.resolve({ ok: false, error: 'nokey' });
  if (action === 'send') {
    const text = String(body.text || '').trim();
    if (!text) return Promise.resolve({ ok: false, error: 'empty' });
    if (db.letters.some(l => l.from === me && l.round === db.round)) return Promise.resolve({ ok: false, error: 'already' });
    db.letters.push({ from: me, to: db.draw[me], round: db.round, at: new Date().toISOString(), text: text });
    localStorage.setItem('fl-demo', JSON.stringify(db));
  }
  const mine = db.letters.filter(l => l.from === me || l.to === me);
  const d = new Date(); d.setDate(d.getDate() + 7 - ((d.getDay() + 6) % 7));
  return new Promise(res => setTimeout(() => res({
    ok: true, me: me, family: DEMO_FAMILY, round: db.round, target: db.draw[me],
    sent: mine.some(l => l.from === me && l.round === db.round),
    nextDraw: d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(),
    inbox: mine.filter(l => l.to === me).reverse(),
    outbox: mine.filter(l => l.from === me).reverse()
  }), 250));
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
  const h = d.getHours(), mi = String(d.getMinutes()).padStart(2, '0');
  return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + (h < 12 ? '오전 ' : '오후 ') + ((h % 12) || 12) + ':' + mi;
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
  kids.push(el('h1', { class: 'hello' }, '안녕, ' + S.me + '! 💌'));
  kids.push(el('div', { class: 'chips' },
    el('span', { class: 'chip' }, S.round ? S.round + '회차' : '추첨 전'),
    S.nextDraw ? el('span', { class: 'chip' }, '다음 추첨 ' + fmtDay(S.nextDraw)) : null));
  kids.push(writing ? writeCard() : mainCard());
  kids.push(lettersBlock());
  $app.replaceChildren(...kids);
}

function demoBar() {
  return el('div', { class: 'demo' },
    el('div', null, '🧪 시험 모드예요. 이 기기 안에서만 저장돼요.'),
    DEMO_FAMILY.map(n => el('a', { href: '?k=demo-' + encodeURIComponent(n) }, n)),
    el('a', { href: '#', onclick: e => { e.preventDefault(); localStorage.removeItem('fl-demo'); location.reload(); } }, '처음부터'));
}

function mainCard() {
  if (!S.round || !S.target) {
    return el('section', { class: 'card center' },
      el('div', { class: 'big-envelope' }, '⏳'),
      el('h2', null, '아직 추첨 전이에요'),
      el('p', null, S.nextDraw ? fmtDay(S.nextDraw) + '에 추첨해요.' : '추첨 날짜가 정해지면 편지를 쓸 수 있어요.'));
  }
  if (S.sent) {
    return el('section', { class: 'card center' },
      el('div', { class: 'big-envelope' }, '📮'),
      el('h2', { class: 'sent-ok' }, '이번 회차 편지를 보냈어요!'),
      el('p', null, S.target + '에게 잘 전해졌어요. ' + (S.nextDraw ? fmtDay(S.nextDraw) + '에 새 마니또를 뽑아요.' : '다음 추첨을 기다려 주세요.')),
      el('button', { type: 'button', class: 'btn ghost', onclick: () => { tab = 'outbox'; render(); } }, '보낸 편지 보기'));
  }
  return el('section', { class: 'card center' },
    el('div', { class: 'big-envelope' }, '✉️'),
    el('h2', null, '이번 회차 편지를 써 볼까요?'),
    el('p', null, '버튼을 누르면 이번 회차에 편지를 쓸 사람이 나와요. 다른 가족은 누가 누구에게 쓰는지 몰라요.'),
    el('button', { type: 'button', class: 'btn wide', onclick: startWriting }, '💌 편지 쓰기'));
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
      const why = { empty: '내용을 써 주세요.', long: '편지가 너무 길어요.', already: '이번 회차 편지는 이미 보냈어요.', noround: '지금은 추첨된 회차가 없어요.' };
      msg.textContent = (e && why[e.error]) || '보내지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요. (쓴 내용은 남아 있어요)';
      sendBtn.disabled = false; sendBtn.textContent = '보내기 📮';
      if (e && (e.error === 'already' || e.error === 'noround')) load();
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
    return el('button', { type: 'button', class: 'env' + (isNew ? ' new' : ''), onclick: () => openLetter(l) },
      el('span', { class: 'env-icon', 'aria-hidden': 'true' }),
      el('span', { class: 'env-body' },
        el('div', { class: 'env-who' }, (isNew ? '🆕 ' : '') + who),
        el('div', { class: 'env-when' }, l.round + '회차 · ' + fmtWhen(l.at)),
        el('div', { class: 'env-preview' }, l.text.split('\n')[0])));
  });
  return el('section', null,
    el('div', { class: 'tabs', role: 'tablist' },
      tabBtn('inbox', '📥 받은 편지', S.inbox.length),
      tabBtn('outbox', '📤 보낸 편지', S.outbox.length)),
    el('div', { class: 'list' }, items.length ? items :
      el('p', { class: 'empty' }, tab === 'inbox' ? '아직 받은 편지가 없어요.' : '아직 보낸 편지가 없어요.')));
}

/* ---------- 편지 읽기 ---------- */
const $reader = document.getElementById('reader');
function openLetter(l) {
  const inbox = 'from' in l;
  document.getElementById('readerTo').textContent = (inbox ? S.me : l.to) + '에게';
  document.getElementById('readerText').textContent = l.text;
  document.getElementById('readerFrom').textContent = (inbox ? l.from : S.me) + ' 씀';
  document.getElementById('readerMeta').textContent = l.round + '회차 · ' + fmtWhen(l.at);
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
