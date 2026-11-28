'use strict';
{
const APP_VER = 'Rev.0.1b8';
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const yen = v => v == null || v === '' || isNaN(v) ? '—' : Number(v).toLocaleString('ja-JP', {maximumFractionDigits: 1});
const iso = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const now = new Date(), TODAY = iso(now);
const fyOf = s => { const [y, m] = s.split('-').map(Number); return m >= 4 ? y : y - 1; };
const CUR_FY = fyOf(TODAY);
$('#today').textContent = `${TODAY}（${CUR_FY}年度）${' ' + APP_VER}`;
{ const hv = document.querySelector('meta[name=pw-version]')?.content;
  if (hv !== APP_VER) setTimeout(() => { const el = document.querySelector('#scanStatus'); el.textContent = `画面（index.html：${hv || '旧版'}）とプログラム（app.js：${APP_VER}）の版が違う。両方を差し替えて、アプリを閉じてから開き直す`; el.classList.add('on'); }, 0); }
$('#saleTitle').textContent = `本日（${now.getMonth()+1}/${now.getDate()}）の特売`;

// ---------- 端末内保存
const LS = 'pw_v1';
const blank = () => ({obs: [], flyer: [], prodx: {}, geo: {}, alias: {}, autoConfirm: false, store: null, key: '', model: '', seed: null});
let D;
try { D = Object.assign(blank(), JSON.parse(localStorage.getItem(LS) || '{}')); } catch (e) { D = blank(); }
for (const k of ['storeAdd']) D[k] = D[k] || [];
for (const k of ['storex', 'recx', 'merge']) D[k] = D[k] || {};
let SAVE_NG = false;
const save = () => {
  try { localStorage.setItem(LS, JSON.stringify(D)); if (SAVE_NG) { SAVE_NG = false; renderNag(); } }
  catch (e) { SAVE_NG = true; renderNag(); }
};
// ブラウザに「このサイトのデータを自動で消さない」よう依頼（対応端末のみ）
navigator.storage?.persist?.().then(ok => { D.persisted = !!ok; }).catch(() => {});
let S = [], SALL = [], P = [], R = [];
function orderStores() { const o = new Map((D.storeOrder || []).map((id, i) => [id, i])); S.sort((a, b) => (o.has(a.id) ? o.get(a.id) : 1e9) - (o.has(b.id) ? o.get(b.id) : 1e9)); }
// 店の一覧：初期データの店＋追加した店。名前の変更・非表示を反映（S は表示中の店だけ）
function buildStores() {
  SALL = [...SEED_S, ...D.storeAdd].map(s => ({...s, ...(D.storex[s.id]?.n ? {n: D.storex[s.id].n} : {})}));
  S = SALL.filter(s => !D.storex[s.id]?.hidden); orderStores();
}
let SEED_S = [];
function loadSeed(d) { SEED_S = d.stores.slice(); P = d.products; R = d.records; buildStores(); }

function flash(sel, msg) { const el = $(sel); el.textContent = msg; el.classList.toggle('on', !!msg); }
const pmap = () => { const m = {}; for (const p of P) m[p.id] = {...p}; for (const k in D.prodx) { const x = D.prodx[k]; if (m[k]) { for (const f of ['n', 'c', 'u', 'jan']) if (x[f]) m[k][f] = x[f]; m[k].hidden = !!x.hidden; } else if (!x.deleted) m[k] = {id: k, n: x.n, c: x.c || '未分類', u: x.u || '1個', jan: x.jan, hidden: !!x.hidden}; } return m; };
// 統合先をたどる（A→B→C なら C）
const mergedTo = id => { let k = id, n = 0; while (D.merge[k] && n++ < 20) k = D.merge[k]; return k; };
// 選択欄・一覧に出す商品（非表示・統合済みは除く）
const allProducts = () => Object.values(pmap()).filter(p => !p.hidden && !D.merge[p.id]);
const sname = id => (SALL.find(s => s.id === id) || {}).n || '';

function allRecs() {
  const a = [];
  R.forEach((r, i) => { const k = 'r' + i, x = D.recx[k]; if (x?.del) return;
    a.push({key: k, fy: +r[0], pid: r[1], sid: r[2], price: r[3], type: r[4], avail: r[5], qty: r[6], carried: !!r[7], note: r[8], date: '', src: 'Excel移行', ...(x || {}), edited: !!x}); });
  for (const o of D.obs) a.push({...o, key: 'o' + o.ts, carried: false, avail: o.avail || '販売'});
  const qo = D.qty || {};
  for (const r of a) { r.pid = mergedTo(r.pid); const v = qo[r.pid + '|' + r.sid]; if (v && !r.qtyFixed) r.qty = v; }   // 店ごとの比較単位数量の上書き
  return a;
}
function latest() {
  const m = {}, rank = x => x.fy * 1e5 + (x.carried ? 0 : 5e4) + (x.date ? Number(x.date.replace(/-/g, '')) % 1e4 : 0);
  for (const r of allRecs()) { const k = r.pid + '|' + r.sid, o = m[k]; if (!o || rank(r) >= rank(o)) m[k] = r; }
  return m;
}
function saveObs(o) { D.obs.push({avail: '販売', ...o, date: TODAY, fy: CUR_FY, ts: Date.now()}); save(); renderAll(); }
// 区分の選択肢（取扱なし＝その店で見当たらない・扱っていない）
const typeOpts = t => ['通常', '特売', '取扱なし'].map(x => `<option ${x === (t === '特売' || t === '取扱なし' ? t : '通常') ? 'selected' : ''}>${x}</option>`).join('');

// ---------- バックアップの催促と保存失敗の警告
function renderNag() {
  const el = $('#bkNag'); if (!el) return;
  const since = D.obs.length - (D.obsAtExport || 0);
  const days = D.lastExport ? Math.floor((Date.now() - new Date(D.lastExport).getTime()) / 864e5) : null;
  let msg = '';
  if (SAVE_NG) msg = '<b>保存できていない</b>（端末の保存領域がいっぱい）。今すぐ書き出して、データを守る';
  else if (since >= 50 || (since > 0 && (days == null ? D.obs.length >= 10 : days >= 7)))
    msg = `前回の書き出し${days == null ? '：まだ一度もない' : `から${days}日`}・新しい記録 ${since}件。ブラウザのデータ削除で消えないよう書き出す`;
  el.innerHTML = msg ? `${msg}<div class="row" style="margin-top:6px"><button class="primary" id="nagExport">今すぐ書き出す</button></div>` : '';
  el.classList.toggle('on', !!msg);
  $('#nagExport')?.addEventListener('click', () => $('#exportBtn').click());
}

// ---------- 店舗とGPS
let geoPending = null, geoSuggest = [];   // GPSで覚えた場所（3分で失効）／GPSが提案した店
const geoFresh = () => geoPending && Date.now() - geoPending.t < 180000;
function addStore(n) {
  n = String(n || '').trim(); if (!n) return null;
  const ex = SALL.find(s => s.n === n);
  if (ex) { if (D.storex[ex.id]?.hidden) D.storex[ex.id].hidden = false; buildStores(); return ex.id; }
  const id = 'U' + Date.now(); D.storeAdd.push({id, n}); buildStores(); return id;
}
function regGeo(sid, here) { D.geo[sid] = {lat: here.lat, lng: here.lng, r: 100}; flash('#geoStatus', `${sname(sid)}の位置を登録。次回から自動選択`); }

function renderStores(nearIds = []) {
  $('#storeChips').innerHTML = S.map(s => `<button class="chip ${nearIds.includes(s.id) ? 'near' : ''}" data-s="${esc(s.id)}" aria-pressed="${s.id === D.store}">${esc(s.n)}</button>`).join('') + '<button class="chip add" id="addStoreChip">＋新しい店</button>';
  $('#flyerStore').innerHTML = '<option value="">（AIに判定させる）</option>' + S.map(s => `<option value="${esc(s.id)}">${esc(s.n)}</option>`).join('');
  $('#geoList').innerHTML = S.map(s => { const g = D.geo[s.id]; return `<div class="prod" data-sid="${esc(s.id)}" style="align-items:center;flex-wrap:wrap"><span class="hd" data-sdrag aria-label="並べ替え">≡</span><div style="flex:1">${esc(s.n)}<div class="muted">${g ? `位置：登録済み（半径${g.r}m）` : '位置：未登録'}</div></div><div class="row" style="flex:0 1 auto;margin:0"><button data-sren="${esc(s.id)}">名前</button>${g ? `<button data-ungeo="${esc(s.id)}">位置を解除</button>` : ''}<button data-shide="${esc(s.id)}">非表示</button></div></div>`; }).join('');
  const hid = SALL.filter(s => D.storex[s.id]?.hidden);
  $('#hiddenStores').innerHTML = hid.length ? '<p class="muted" style="margin:10px 0 2px">非表示の店</p>' + hid.map(s => `<div class="prod" style="align-items:center"><div style="flex:1">${esc(s.n)}</div><button data-sshow="${esc(s.id)}">再表示</button></div>`).join('') : '';
}
$('#storeChips').addEventListener('click', e => {
  if (e.target.closest('#addStoreChip')) {
    const n = prompt('新しい店の名前（例：西友 大船店）'); const id = addStore(n); if (!id) return;
    D.store = id; const here = geoFresh() ? geoPending : null; geoPending = null; geoSuggest = [];
    save(); renderStores(); renderQuick();
    if (here && confirm(`いまの場所を「${sname(id)}」の位置として登録する？（次回から自動選択）`)) { regGeo(id, here); save(); renderStores(); }
    else if (!here && confirm(`「${sname(id)}」を追加した。いまこの店にいるなら、現在地を店の位置として登録する？`)) {
      navigator.geolocation?.getCurrentPosition(pos => { regGeo(id, {lat: pos.coords.latitude, lng: pos.coords.longitude}); save(); renderStores(); }, () => flash('#geoStatus', '位置情報を取得できない。店は追加済み'), {enableHighAccuracy: true, timeout: 15000});
    } else flash('#geoStatus', `「${sname(id)}」を追加して選択`);
    return;
  }
  const b = e.target.closest('[data-s]'); if (!b) return;
  const sid = b.dataset.s; D.store = sid;
  if (geoSuggest.length && !geoSuggest.includes(sid)) {
    // GPSの提案と違う店を選んだ：提案と覚えた場所は捨てる（位置は登録しない）
    geoPending = null; geoSuggest = []; flash('#geoStatus', `GPSの提案を取り消し、${sname(sid)}を選択`);
  } else if (geoFresh()) {
    const here = geoPending; geoPending = null;
    if (confirm(`いまの場所を「${sname(sid)}」の位置として登録する？（次回から自動選択）`)) regGeo(sid, here); else flash('#geoStatus', '位置は登録しなかった');
  } else { geoPending = null; geoSuggest = []; flash('#geoStatus', ''); }
  save(); renderStores(); renderQuick();
});
// 設定画面で店の並び順を入れ替える（≡ を押さえて上下に動かす）
{
  let sd = null;
  const clr = () => document.querySelectorAll('#geoList .drop').forEach(x => x.classList.remove('drop'));
  $('#geoList').addEventListener('pointerdown', e => {
    const h = e.target.closest('[data-sdrag]'); if (!h) return;
    e.preventDefault(); const row = h.closest('[data-sid]'); sd = {id: row.dataset.sid, row, target: null}; row.classList.add('dragging'); h.setPointerCapture?.(e.pointerId);
  });
  $('#geoList').addEventListener('pointermove', e => {
    if (!sd) return; e.preventDefault();
    if (e.clientY < 80) scrollBy(0, -12); else if (e.clientY > innerHeight - 110) scrollBy(0, 12);
    const t = document.elementFromPoint(e.clientX, e.clientY)?.closest('#geoList [data-sid]');
    clr(); sd.target = t && t !== sd.row ? t : null; if (sd.target) sd.target.classList.add('drop');
  });
  const end = () => {
    if (!sd) return; const t = sd.target; sd.row.classList.remove('dragging'); clr();
    if (t) { const ids = S.map(x => x.id).filter(id => id !== sd.id); ids.splice(ids.indexOf(t.dataset.sid), 0, sd.id); D.storeOrder = ids; orderStores(); save(); renderAll(); }
    sd = null;
  };
  $('#geoList').addEventListener('pointerup', end); $('#geoList').addEventListener('pointercancel', end);
}
$('#geoList').addEventListener('click', e => {
  const u = e.target.closest('[data-ungeo]'); if (u) { delete D.geo[u.dataset.ungeo]; save(); renderStores(); return; }
  const r = e.target.closest('[data-sren]'); if (r) { const id = r.dataset.sren, n = prompt('店の名前', sname(id)); if (n && n.trim()) { D.storex[id] = {...(D.storex[id] || {}), n: n.trim()}; buildStores(); save(); renderAll(); } return; }
  const h = e.target.closest('[data-shide]'); if (h) { const id = h.dataset.shide; if (!confirm(`「${sname(id)}」を非表示にする？（記録は残る。下の一覧から再表示できる）`)) return;
    D.storex[id] = {...(D.storex[id] || {}), hidden: true}; if (D.store === id) D.store = null; buildStores(); save(); renderAll(); }
});
$('#hiddenStores').addEventListener('click', e => { const b = e.target.closest('[data-sshow]'); if (b) { D.storex[b.dataset.sshow].hidden = false; buildStores(); save(); renderAll(); } });
$('#newStoreBtn').onclick = () => { const id = addStore($('#newStoreName').value); if (!id) return; $('#newStoreName').value = ''; save(); renderAll(); };
const dist = (a, b) => { const R = 6371e3, t = x => x * Math.PI / 180, dl = t(b.lat - a.lat), dn = t(b.lng - a.lng); const h = Math.sin(dl/2)**2 + Math.cos(t(a.lat)) * Math.cos(t(b.lat)) * Math.sin(dn/2)**2; return 2 * R * Math.asin(Math.sqrt(h)); };
function locate(manual) {
  if (!navigator.geolocation) { if (manual) flash('#geoStatus', 'この端末では位置情報が使えない'); return; }
  flash('#geoStatus', '現在地を確認中…');
  navigator.geolocation.getCurrentPosition(pos => {
    const here = {lat: pos.coords.latitude, lng: pos.coords.longitude}, acc = Math.round(pos.coords.accuracy);
    const near = S.filter(s => D.geo[s.id]).map(s => ({s, d: dist(here, D.geo[s.id])})).filter(x => x.d <= D.geo[x.s.id].r + Math.min(acc, 150)).sort((a, b) => a.d - b.d);
    geoPending = null; geoSuggest = near.map(x => x.s.id);
    if (near.length === 1) { D.store = near[0].s.id; save(); renderStores([D.store]); renderQuick(); flash('#geoStatus', `${near[0].s.n}と判定（約${Math.round(near[0].d)}m、精度±${acc}m）。違う店なら選び直す`); }
    else if (near.length > 1) { renderStores(geoSuggest); flash('#geoStatus', `近くに${near.length}店舗（緑枠）。どちらか選択`); }
    else { geoPending = {...here, t: Date.now()}; renderStores(); flash('#geoStatus', `登録済みの店が近くにない（精度±${acc}m）。いまいる店を選ぶか「＋新しい店」で追加すると、この場所を登録できる（3分以内）`); }
  }, err => flash('#geoStatus', '位置情報を取得できない：' + (err.code === 1 ? '許可が必要（ブラウザの設定で位置情報を許可）' : err.message)), {enableHighAccuracy: true, timeout: 15000, maximumAge: 30000});
}
$('#geoBtn').onclick = () => locate(true);

// ---------- AI（Gemini）
const CFG0 = {still: 300, gap: 2500, auto: 2000, rcWait: 1500, res: 1400};
D.cfg = {...CFG0, ...(D.cfg || {})};
if ((D.cfgVer || 0) < 2) { if (D.cfg.still === 500) D.cfg.still = 300; if (D.cfg.res === 1000) D.cfg.res = 1400; D.cfgVer = 2; }   // 既定値の変更を反映
D.ai = Object.assign({fast: {model: '', think: 'minimal'}, deep: {model: '', think: 'low'}}, D.ai || {});
if (D.model && !D.ai.fast.model) D.ai.fast.model = D.model;   // 旧設定からの引き継ぎ
let LAST_MS = 0;
// 無料枠の管理：日次の回数はアメリカ太平洋時間の0時（日本時間17時前後）にリセット
const pacDay = () => new Date().toLocaleDateString('en-CA', {timeZone: 'America/Los_Angeles'});
D.usage = D.usage?.day === pacDay() ? D.usage : {day: pacDay(), n: {}};
D.quota = D.quota || {};
const countUse = m => { if (D.usage.day !== pacDay()) D.usage = {day: pacDay(), n: {}}; D.usage.n[m] = (D.usage.n[m] || 0) + 1; save(); renderUsage(); };
const hhmm = t => new Date(t).toLocaleTimeString('ja-JP', {hour: '2-digit', minute: '2-digit'});
const blocked = m => (D.quota[m] || 0) > Date.now();
function renderUsage() {
  const el = $('#usage'); if (!el) return;
  const rows = Object.entries(D.usage.n).map(([m, n]) => `${esc(m)}：${n}回${blocked(m) ? `（上限到達。${hhmm(D.quota[m])}ごろ回復）` : ''}`);
  el.innerHTML = rows.length ? rows.join('<br>') : 'まだ使っていない';
}
const NOTHINK = new Set();   // 考える量の指定を受け付けなかったモデル
const KIND = {fast: '店頭（かざす・棚札）', deep: 'レシート・チラシ'};
async function callModel(model, parts, think) {
  const gen = {responseMimeType: 'application/json'};
  if (think && think !== 'auto' && !NOTHINK.has(model)) gen.thinkingConfig = {thinkingLevel: think};
  countUse(model);
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST', headers: {'Content-Type': 'application/json', 'x-goog-api-key': D.key},
    body: JSON.stringify({contents: [{role: 'user', parts}], generationConfig: gen})
  });
  let j = {}; try { j = await res.json(); } catch (e) {}
  if (!res.ok) {
    // 考える量の指定に非対応のモデルは、指定を外してやり直す
    if (res.status === 400 && gen.thinkingConfig && /think/i.test(j.error?.message || '')) { NOTHINK.add(model); return callModel(model, parts, 'auto'); }
    const msg = j.error?.message || '';
    if (res.status === 429) {
      const r = msg.match(/retry in\s*(?:(\d+)h)?(?:(\d+)m)?(?:([\d.]+)s)?/i), ms = r ? ((+r[1] || 0) * 3600 + (+r[2] || 0) * 60 + (+r[3] || 0)) * 1000 : 60000;
      const daily = /per day|PerDay/i.test(msg);
      D.quota[model] = Date.now() + Math.max(ms, 5000); save(); renderUsage();
      const e = new Error(daily ? `${model} は本日の無料枠を使い切った（${hhmm(D.quota[model])}ごろ回復）` : `${model} は1分あたりの上限に達した（少し待って再試行）`);
      e.status = 429; e.body = msg; throw e;
    }
    const e = new Error(`[${res.status}] ${j.error?.status || ''} ${msg}`.trim()); e.status = res.status; e.body = msg; throw e;
  }
  const c = j.candidates?.[0];
  const t = (c?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('');
  if (!t) throw new Error(`応答が空（${c?.finishReason || j.promptFeedback?.blockReason || '理由不明'}）`);
  return t;
}
async function gemini(prompt, blob, kind = 'fast') {
  if (!D.key) throw new Error('設定でGeminiのAPIキーを登録');
  if (!D.ai[kind].model) await pickModel();
  const blobs = Array.isArray(blob) ? blob : [blob];
  const b64s = await Promise.all(blobs.map(b => new Promise(r => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(',')[1]); fr.readAsDataURL(b); })));
  const parts = [{text: prompt}, ...b64s.map(d => ({inline_data: {mime_type: 'image/jpeg', data: d}}))];
  const main = D.ai[kind].model, other = D.ai[kind === 'fast' ? 'deep' : 'fast'].model;
  const all = [...new Set([main, other, ...(D.models || []).filter(n => /flash|hydrogen/.test(n))].filter(Boolean))];
  const cands = all.filter(m => !blocked(m)).slice(0, 3);
  if (!cands.length) throw new Error('使えるモデルがすべて上限に達している。' + all.slice(0, 3).map(m => `${m}：${hhmm(D.quota[m])}ごろ回復`).join('、'));
  const tried = []; let last;
  for (const m of cands) {
    const t0 = performance.now();
    try {
      const t = await callModel(m, parts, m === main ? D.ai[kind].think : 'auto');
      LAST_MS = performance.now() - t0;
      try { return JSON.parse(t.replace(/^[\s\S]*?(\{[\s\S]*\})[\s\S]*$/, '$1')); }
      catch (e) { throw new Error('応答を解釈できない：' + t.slice(0, 80)); }
    } catch (e) {
      last = e; tried.push(m);
      if (!(e.status === 404 || e.status === 429 || e.status === 503 || (e.status === 400 && /model|support|deprecat|not found/i.test(e.body)))) break;
    }
  }
  throw new Error(last.message + (tried.length > 1 ? `（試したモデル：${tried.join('、')}）` : `（モデル：${tried[0]}）`));
}
const secs = () => LAST_MS ? `（AI応答 ${(LAST_MS / 1000).toFixed(1)}秒）` : '';
const ver = n => parseFloat((n.match(/gemini-(\d+(?:\.\d+)?)/) || [0, 0])[1]);
function bestOf(ms, re) { return ms.filter(n => re.test(n) && !/preview|exp/.test(n)).sort((a, b) => ver(b) - ver(a))[0]; }
// モデル一覧の取得と、新モデルへの追随
const recFor = (ms, k) => k === 'fast'
  ? (bestOf(ms, /flash-lite/) || bestOf(ms, /hydrogen/) || bestOf(ms, /flash/) || ms[0] || '')
  : (bestOf(ms, /flash-lite/) || bestOf(ms, /hydrogen/) || bestOf(ms, /flash$/) || ms[0] || '');
async function pickModel(silent) {
  const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', {headers: {'x-goog-api-key': D.key}});
  const j = await res.json(); if (!res.ok) throw new Error(j.error?.message || res.status);
  const ms = (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => m.name.replace('models/', ''))
    .filter(n => /^gemini/.test(n) && !/tts|image|embed|audio|live|veo|imagen|robotics|computer|native/.test(n))
    .sort((a, b) => ver(b) - ver(a) || a.localeCompare(b));
  if (!ms.length) { D.modelsAt = Date.now(); save(); return ms; }   // 一覧が空なら現在の選択を変えない
  const seen = new Set(D.modelsSeen || []), first = !seen.size;
  const fresh = first ? [] : ms.filter(n => !seen.has(n));
  D.models = ms; D.modelsSeen = [...new Set([...seen, ...ms])]; D.modelsAt = Date.now();
  const notes = [];
  D.modelNotice = D.modelNotice || {};
  for (const k of ['fast', 'deep']) {
    const cur = D.ai[k].model, rec = recFor(ms, k);
    if (!cur || !ms.includes(cur)) {               // 未設定、または提供終了 → 推奨へ自動で切り替え
      if (cur) notes.push(`${KIND[k]}用の ${cur} が一覧から消えたため ${rec} に切り替えた`);
      D.ai[k].model = rec; delete D.modelNotice[k]; continue;
    }
    if (rec && rec !== cur && !(D.modelSkip || []).includes(rec)) {
      if (D.autoUpgrade) { D.ai[k].model = rec; NOTHINK.delete(rec); notes.push(`${KIND[k]}用を新しい ${rec} に切り替えた`); delete D.modelNotice[k]; }
      else D.modelNotice[k] = rec;
    } else delete D.modelNotice[k];
  }
  if (fresh.length) D.modelNews = fresh;
  if (notes.length) D.modelLog = notes;
  save(); renderAiSettings(); renderModelNotice();
  return ms;
}
function renderModelNotice() {
  const n = D.modelNotice || {}, ks = Object.keys(n);
  let h = '';
  if (D.modelLog?.length) h += `<p>${D.modelLog.map(esc).join('<br>')}</p>`;
  if (D.modelNews?.length) h += `<p>新しく使えるようになったモデル：${D.modelNews.map(esc).join('、')}</p>`;
  for (const k of ks) h += `<div class="row" style="margin-top:6px"><span style="flex:1 1 60%">${KIND[k]}用のおすすめ：<b>${esc(n[k])}</b>（現在 ${esc(D.ai[k].model)}）</span><button data-up="${k}" class="primary" style="flex:0 1 110px">切り替える</button><button data-skip="${k}" style="flex:0 1 90px">見送る</button></div>`;
  if (h) h += `<div class="row" style="margin-top:6px"><button id="noticeOk" style="flex:0 1 120px">表示を閉じる</button></div>`;
  $('#modelNotice').innerHTML = h; $('#modelNotice').hidden = !h;
  document.querySelector('nav button[data-v=set] b').textContent = ks.length || D.modelNews?.length ? '設定●' : '設定';
  $('#modelNotice').querySelectorAll('[data-up]').forEach(b => b.onclick = () => { const k = b.dataset.up; D.ai[k].model = n[k]; delete n[k]; save(); renderAiSettings(); renderModelNotice(); flash('#keyStatus', `${KIND[k]}用を ${D.ai[k].model} に切り替えた。「試験」で応答を確認できる`); });
  $('#modelNotice').querySelectorAll('[data-skip]').forEach(b => b.onclick = () => { const k = b.dataset.skip; D.modelSkip = [...(D.modelSkip || []), n[k]]; delete n[k]; save(); renderModelNotice(); });
  $('#noticeOk')?.addEventListener('click', () => { D.modelNews = []; D.modelLog = []; save(); renderModelNotice(); });
}
$('#autoUp').checked = !!D.autoUpgrade;
$('#autoUp').onchange = e => { D.autoUpgrade = e.target.checked; save(); };
$('#refreshModels').onclick = async () => {
  if (!D.key) { flash('#keyStatus', '先にAPIキーを保存'); return; }
  flash('#keyStatus', 'モデル一覧を更新中…');
  try { const ms = await pickModel(); flash('#keyStatus', `モデル一覧を更新（${ms.length}件）` + (Object.keys(D.modelNotice || {}).length ? '。おすすめの切り替えあり' : '。現在の選択が最新のおすすめ')); }
  catch (e) { flash('#keyStatus', '更新できない：' + e.message); }
};
const THINK = [['auto', 'モデル任せ'], ['minimal', '最小（最速）'], ['low', '低'], ['medium', '中'], ['high', '高（遅い）']];
function renderAiSettings() {
  for (const k of ['fast', 'deep']) {
    const ms = D.models?.length ? D.models : [D.ai[k].model].filter(Boolean);
    $(`#m_${k}`).innerHTML = ms.length ? ms.map(n => `<option ${n === D.ai[k].model ? 'selected' : ''}>${esc(n)}</option>`).join('') : '<option value="">（キー保存後に自動選択）</option>';
    $(`#t_${k}`).innerHTML = THINK.map(([v, l]) => `<option value="${v}" ${v === D.ai[k].think ? 'selected' : ''}>${l}</option>`).join('');
  }
  for (const k in CFG0) $(`#c_${k}`).value = D.cfg[k] / (k === 'res' ? 1 : 1000);
}
for (const k of ['fast', 'deep']) {
  $(`#m_${k}`).onchange = e => { D.ai[k].model = e.target.value; save(); };
  $(`#t_${k}`).onchange = e => { D.ai[k].think = e.target.value; NOTHINK.delete(D.ai[k].model); save(); };
  $(`#test_${k}`).onclick = async () => {
    if (!D.key) { flash('#keyStatus', '先にAPIキーを保存'); return; }
    flash('#keyStatus', `${KIND[k]}用を試験中…`);
    const t0 = performance.now();
    try { await callModel(D.ai[k].model, [{text: '{"ok":true} とだけJSONで返す'}], D.ai[k].think); flash('#keyStatus', `${KIND[k]}用 ${D.ai[k].model}：応答OK（${((performance.now() - t0) / 1000).toFixed(1)}秒）`); }
    catch (e) { flash('#keyStatus', `${KIND[k]}用 ${D.ai[k].model}：失敗 ${e.message}`); }
  };
}
for (const k in CFG0) $(`#c_${k}`).onchange = e => { const v = Number(e.target.value); if (v > 0) { D.cfg[k] = k === 'res' ? Math.round(v) : Math.round(v * 1000); save(); } };
D.hand = D.hand || 'left';
function applyHand() {
  const o = $('#hover'); o.classList.remove('hand-left', 'hand-right', 'hand-std', 'hand-custom'); o.classList.add('hand-' + D.hand);
  for (const id of ['hvShot', 'hvRc']) {   // 自由配置：保存した位置（画面に対する割合）に置く
    const b = $('#' + id), p = D.hand === 'custom' && (D.btnPos || {})[id];
    if (p) Object.assign(b.style, {left: p.x + '%', top: p.y + '%', right: 'auto', bottom: 'auto'});
    else b.removeAttribute('style');
  }
}
$('#handSel').value = D.hand;
$('#handSel').onchange = e => { D.hand = e.target.value; save(); applyHand(); };
$('#cfgReset').onclick = () => { D.cfg = {...CFG0}; D.ai.fast.think = 'minimal'; D.ai.deep.think = 'low'; save(); renderAiSettings(); flash('#keyStatus', '速度の設定を既定に戻した'); };
$('#key').value = D.key;
renderAiSettings(); renderModelNotice(); renderUsage();
if (D.key && Date.now() - (D.modelsAt || 0) > 3 * 864e5) pickModel(true).catch(() => {});
$('#keySave').onclick = async () => {
  D.key = $('#key').value.trim(); save();
  flash('#keyStatus', '接続確認中…');
  try {
    const ms = await pickModel(); renderAll();
    if (!ms.length) { flash('#keyStatus', '接続はできたが利用可能なモデルが見つからない'); return; }
    const out = [];
    for (const k of ['fast', 'deep']) {
      const t0 = performance.now();
      try { await callModel(D.ai[k].model, [{text: '{"ok":true} とだけJSONで返す'}], D.ai[k].think); out.push(`${KIND[k]}：${D.ai[k].model} OK（${((performance.now() - t0) / 1000).toFixed(1)}秒）`); }
      catch (e) { out.push(`${KIND[k]}：${D.ai[k].model} 失敗 ${e.message}`); }
    }
    flash('#keyStatus', out.join(' ／ '));
  }
  catch (e) { flash('#keyStatus', '接続できない：' + e.message); }
};

// ---------- 画像（縮小・バーコード・破棄）
async function decodeCode(src) {
  try { if ('BarcodeDetector' in window) { const d = await new BarcodeDetector({formats: ['ean_13', 'ean_8']}).detect(src); if (d[0]) return d[0].rawValue; } } catch (e) {}
  return null;
}
async function shrink(file, max = 1600) {
  const bmp = await createImageBitmap(file); const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close?.();
  let code = await decodeCode(c);
  if (!code && window.ZXing) { try { code = (await new ZXing.BrowserMultiFormatReader().decodeFromImageUrl(c.toDataURL('image/jpeg', .9))).getText(); } catch (e) {} }
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .85));
  c.width = c.height = 0;
  return {blob, code};
}

// ---------- 棚札
// 写真から読み込む：レシートか棚札かをAIが見分けて振り分ける（1回の送信で両方に対応）
$('#photoIn').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; readPhoto(f); });
async function readPhoto(f) {
  if (!f) return;
  flash('#scanStatus', '写真を読み取り中…'); $('#scanResult').innerHTML = '';
  try {
    let {blob, code} = await shrink(f, 2400);
    const j = await gemini(`画像は日本の店舗の「レシート」か「棚札・商品」のどちらか。まず判定し、次のJSONだけを返す。
{"type":"receipt"または"tag","receipt":typeがreceiptのとき ${RC_SCHEMA}（それ以外はnull）,"tag":typeがtagのとき ${TAG_SCHEMA}（それ以外はnull）}
レシートの場合の注意：
${RC_RULES}棚札の場合：税込と本体価格の併記なら税込。棚札が複数写っていれば中央に最も近いもの。
${LIST()}`, blob, 'deep');
    blob = null;
    if (j.type === 'receipt' && j.receipt) { applyReceipt(j.receipt); return; }
    const t = j.tag || j; t.jan = code || t.jan || null;
    if (!D.store) { flash('#scanStatus', '棚札として読み取った。「いまの店」を選んでから、もう一度読み込む'); scrollTo(0, 0); return; }
    const pm = pmap(), byJan = code && Object.values(pm).find(p => p.jan === code);
    renderScan(t, byJan?.id || (pm[t.match_id] ? t.match_id : ''));
    flash('#scanStatus', '棚札として読み取り' + (code ? '・バーコード読取済み' : '') + secs());
  } catch (err) { flash('#scanStatus', '読み取れなかった：' + err.message); }
}

function renderScan(j, pid, src = '店頭撮影') {
  const L = latest(), pm = pmap(), prev = pid ? L[pid + '|' + D.store] : null;
  const opts = '<option value="">（新規商品として登録）</option>' + allProducts().map(p => `<option value="${esc(p.id)}" ${p.id === pid ? 'selected' : ''}>${esc(p.n)}</option>`).join('');
  const diff = prev && prev.price != null && j.price != null ? j.price - prev.price : null;
  $('#scanResult').innerHTML = `
  <div class="tag ${j.price_type === '特売' ? 'sale' : ''}" style="margin-top:10px">
    <div class="nm">${esc(j.name || '商品名不明')}</div>
    <div class="pr">${j.price != null ? yen(j.price) + '<small>円（税込）</small>' : `<small>${src === '手入力' ? '下の欄に価格を入力' : '価格を読み取れず。下で入力'}</small>`}</div>
    <div class="ft"><span>${j.regular_price ? '通常 ' + yen(j.regular_price) + '円 ' : ''}${esc(j.unit_price_label || '')}</span><span>${esc(sname(D.store))}${j.period ? '・' + esc(j.period) : ''}</span></div>
  </div>
  <p>${prev ? `この店の前回値：<b>${yen(prev.price)}円</b>（${prev.fy}年度${prev.carried ? '・前年流用' : ''}）${diff != null ? ` → <b style="color:${diff < 0 ? 'var(--ok)' : diff > 0 ? 'var(--red)' : 'inherit'}">${diff > 0 ? '+' : ''}${yen(diff)}円</b>` : ''}` : 'この店の記録なし（新規記録）'}</p>
  <label for="sp">商品</label><select id="sp">${opts}</select>
  <div id="spNewWrap" ${pid ? 'hidden' : ''}><label for="spName">新規商品の名前</label><input id="spName" value="${src === '手入力' ? '' : esc(j.name || '')}" placeholder="例：明治おいしい牛乳 1000ml"></div>
  <div class="row"><div><label for="spPrice">価格（円）</label><input id="spPrice" inputmode="decimal" value="${esc(j.price ?? '')}"></div>
  <div><label for="spType">区分</label><select id="spType">${typeOpts(j.price_type)}</select></div>
  <div><label for="spQty">比較単位数量</label><input id="spQty" inputmode="decimal" value="${esc(autoQty(pm[pid]?.u, j) ?? prev?.qty ?? 1)}"></div></div>
  <div class="row" style="margin-top:12px"><button class="primary" id="spSave">この内容で記録</button></div>`;
  $('#sp').onchange = () => { $('#spNewWrap').hidden = !!$('#sp').value; };
  $('#spSave').onclick = () => {
    const na = $('#spType').value === '取扱なし', price = na ? null : Number($('#spPrice').value);
    if (!na && !price) { flash('#scanStatus', '価格を入力（見当たらない商品は区分を「取扱なし」に）'); return; }
    let id = $('#sp').value;
    if (!id) { const nm = $('#spName').value.trim(); if (!nm) { flash('#scanStatus', '商品を選ぶか、新規商品の名前を入力'); return; } id = 'N' + Date.now(); D.prodx[id] = {n: nm, c: '未分類', u: j.qty_unit || '1個', jan: j.jan || ''}; }
    else if (j.jan && !pm[id].jan) D.prodx[id] = {...(D.prodx[id] || {}), jan: j.jan};
    { const q = Number($('#spQty').value), pv = latest()[id + '|' + D.store]; if (q && q !== (pv?.qty ?? 1)) { D.qty = D.qty || {}; D.qty[id + '|' + D.store] = q; } }
    saveObs({pid: id, sid: D.store, price, type: na ? '' : $('#spType').value, avail: na ? '取扱なし' : '販売', qty: Number($('#spQty').value) || null, src, item: src === '手入力' ? '' : (j.name || ''), note: j.period ? '期間 ' + j.period : ''});
    $('#scanResult').innerHTML = '<p class="pill ok" style="font-size:15px;padding:6px 12px">記録した</p>';
  };
}

function manual(pid) {
  if (!D.store) { flash('#scanStatus', '先に「いまの店」を選択'); scrollTo(0, 0); return; }
  const p = pid ? pmap()[pid] : null;
  document.querySelector('nav button[data-v=shop]').click();
  renderScan({name: p ? p.n : '手入力', price: null, price_type: '通常'}, pid || '', '手入力');
  flash('#scanStatus', '');
  $('#scanResult').scrollIntoView({behavior: 'smooth', block: 'start'});
  setTimeout(() => $('#spPrice')?.focus(), 400);
}
$('#manualBtn').onclick = () => manual('');

// ---------- かざして読み取り
const H = {doneThumb: null, doneJan: null, sid: 0, frames: [], jan: null, janPid: null, lastThumb: null, stableSince: 0, lastEvidence: 0, pending: false, again: false, lastCall: 0, result: null, tag: false, prod: false, autoT: null, bd: null, zx: null, stream: null, timer: null, busy: false};
const normTag = t => String(t || '').normalize('NFKC').replace(/\s+/g, '').toLowerCase();
const cv = document.createElement('canvas'), tv = document.createElement('canvas'); tv.width = 40; tv.height = 30;
const tctx = tv.getContext('2d', {willReadFrequently: true});
function aimRect(v) {
  const vw = v.videoWidth, vh = v.videoHeight; if (!vw) return null;
  const box = $('#hvAim').getBoundingClientRect(), vb = v.getBoundingClientRect();
  const sc = Math.max(vb.width / vw, vb.height / vh), ox = vb.left + (vb.width - vw * sc) / 2, oy = vb.top + (vb.height - vh * sc) / 2;
  const x = Math.max(0, (box.left - ox) / sc), y = Math.max(0, (box.top - oy) / sc);
  return {x, y, w: Math.min(vw - x, box.width / sc), h: Math.min(vh - y, box.height / sc)};
}
function grab(v) {
  const r = aimRect(v); if (!r || r.w < 10 || r.h < 10) return null;
  const k = Math.min(1, D.cfg.res / Math.max(r.w, r.h));
  cv.width = Math.round(r.w * k); cv.height = Math.round(r.h * k);
  cv.getContext('2d').drawImage(v, r.x, r.y, r.w, r.h, 0, 0, cv.width, cv.height);
  tctx.drawImage(cv, 0, 0, 40, 30);
  const d = tctx.getImageData(0, 0, 40, 30).data, g = new Uint8Array(1200);
  for (let i = 0; i < 1200; i++) g[i] = (d[i * 4] * 3 + d[i * 4 + 1] * 6 + d[i * 4 + 2]) / 10;
  return g;
}
const diff = (a, b) => { if (!a || !b) return 255; let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };
async function detectCode() {
  try {
    if (H.bd) { const d = await H.bd.detect(cv); return d[0]?.rawValue || null; }
    if (H.zx) return H.zx.decode(new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(new ZXing.HTMLCanvasElementLuminanceSource(cv)))).getText();
  } catch (e) {}
  return null;
}
const setMsg = t => { $('#hvMsg').textContent = t; };
function chips() {
  $('#cB').classList.toggle('lit', !!H.jan); $('#cT').classList.toggle('lit', H.tag); $('#cP').classList.toggle('lit', H.prod);
}
// 確認中はカメラを止める（電池と発熱の節約・誤取り込み防止）。確定・やり直しで再開
function camOff() {
  if (!H.stream) return;
  clearInterval(H.timer); H.timer = null;
  H.stream.getTracks().forEach(t => t.stop()); H.stream = null; $('#hvVideo').srcObject = null;
  $('#hover').classList.add('confirm');
}
async function startCam() {
  H.stream = await navigator.mediaDevices.getUserMedia({video: {facingMode: 'environment', width: {ideal: 1920}, height: {ideal: 1080}}, audio: false});
  const v = $('#hvVideo'); v.srcObject = H.stream; await v.play();
  $('#hover').classList.remove('confirm');
  H.lastThumb = null; H.stableSince = 0; H.sceneSince = 0;
  clearInterval(H.timer); H.timer = setInterval(tick, 350);
}
function camOn() {
  if (H.stream || !$('#hover').classList.contains('on')) return;
  startCam().catch(e => setMsg('カメラを再開できない：' + e.message));
}
function resetSession(reason) {
  camOn();
  H.sid++; H.calls = 0; H.frames = []; H.jan = null; H.janPid = null; H.result = null; H.tag = H.prod = false; H.lastEvidence = 0; H.stableSince = 0; H.again = false;
  clearTimeout(H.autoT); H.autoT = null;
  $('#hvSheet').innerHTML = ''; chips();
  setMsg((reason ? reason + '。' : '') + '棚札・商品・バーコードを画面の中央に映して止める');
}
async function tick() {
  if (H.busy) return; H.busy = true;
  try {
    const v = $('#hvVideo'), g = grab(v); if (!g) return;
    const now = Date.now();
    // 確定直後は、画面が別の場面に変わるまで同じ棚札を受け付けない（二重記録の防止）
    const same = H.doneThumb && diff(g, H.doneThumb) < 18;
    if (H.doneThumb && !same) { H.doneThumb = null; H.doneJan = null; }
    const code = await detectCode();
    if (code && /^(\d{8}|\d{13})$/.test(code) && code !== H.jan && code !== H.doneJan) {
      if (H.jan || H.result) resetSession('別の商品のバーコード');
      H.jan = code; H.janPid = (allProducts().find(p => p.jan === code) || {}).id || null; H.lastEvidence = now;
      H.codeFresh = true; navigator.vibrate?.(40); chips(); if (!H.result) renderHv();
    }
    const d = diff(g, H.lastThumb); H.lastThumb = g;
    // 手持ちの揺れを許容：差分が小さい状態が0.5秒続けば「静止」
    if (d < 14) { if (!H.stableSince) H.stableSince = now; } else H.stableSince = 0;
    const isNew = H.frames.every(f => diff(f.g, g) > 16);
    if (!H.sceneSince || d >= 30) H.sceneSince = now;
    let why = '';
    if (!same && isNew) {
      if (H.stableSince && now - H.stableSince > D.cfg.still) why = 'still';
      else if (now - H.sceneSince > 1800) why = 'time';          // 揺れが続いても同じ場面を1.8秒映せば取り込む
      else if (H.codeFresh) why = 'code';                         // バーコードを読んだ瞬間の場面も取り込む
    }
    H.codeFresh = false;
    $('#hvState').textContent = same ? '記録済みの場面（次の商品へ）' : why ? '取り込み' : H.stableSince ? '静止を確認中…' : '動きあり';
    if (why && H.calls < 4) await capture(g, now);
    else if (why) $('#hvState').textContent = '自動取り込みの上限。「今すぐAI判定」か「やり直す」';
    if (!H.result && !H.pending && H.lastEvidence && now - H.lastEvidence > 10000) resetSession('10秒間 新しい情報なし');
  } finally { H.busy = false; }
}
async function receiptFromHover(auto) {
  if (H.rcBusy) return; H.rcBusy = true;
  H.sid++; clearInterval(H.timer); H.timer = null;                 // 他の読み取りを止める
  $('#hvAim').classList.add('rc'); $('#hvSheet').innerHTML = '';
  setMsg(auto ? 'レシートを検出。画面全体で読み取ります（全体を映して止める）' : 'レシートとして画面全体で読み取ります（全体を映して止める）');
  $('#hvState').textContent = '';
  await new Promise(r => setTimeout(r, D.cfg.rcWait));
  H.rcBusy = false;
  if (!H.stream) return;
  const v = $('#hvVideo'), vw = v.videoWidth, vh = v.videoHeight;
  const k = Math.min(1, 2400 / Math.max(vw, vh)), c = document.createElement('canvas');
  c.width = Math.round(vw * k); c.height = Math.round(vh * k); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .9)); c.width = c.height = 0;
  closeHover(); readReceipt(blob);
}
async function capture(g, now, force) {
  const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', .85));
  H.frames.push({g, blob}); if (H.frames.length > 3) H.frames.shift();
  H.lastEvidence = now; H.stableSince = 0; H.sceneSince = now; navigator.vibrate?.(20);
  setMsg(`取り込み ${H.frames.length}枚目。AIで確認します`); ask(force);
}
async function ask(force) {
  if (H.pending) { H.again = true; return; }
  H.pending = true; H.again = false;
  const sid = H.sid;
  try {
    const wait = force ? 0 : Math.max(0, H.lastCall + D.cfg.gap - Date.now()); if (wait) await new Promise(r => setTimeout(r, wait));
    if (sid !== H.sid || !H.frames.length) return;
    H.lastCall = Date.now(); H.calls = (H.calls || 0) + 1; setMsg('AIで確認中…');
    const n = H.frames.length;
    const j = await gemini(`画像はスーパーの店頭で、同じ1商品について撮った${n}枚（棚札・商品パッケージ・その両方のいずれか）。次のJSONだけを返す。
{"is_receipt":画像がレシート（購入明細）ならtrue,"same_item":全画像が同じ商品ならtrue（明らかに別の商品が混ざっていればfalse）,"has_price_tag":棚札（値札）が写っていればtrue,"has_product":商品パッケージが写っていればtrue,"tag_name":棚札に印字された商品名をそのまま（なければnull）,"name":商品名,"price":支払う税込価格（棚札から読む。なければnull）,"price_type":"通常"または"特売"(赤POP・特価・本日限り・割引・二重価格表示なら特売),"regular_price":通常価格の表示があれば数値またはnull,"qty":内容量の数値またはnull,"qty_unit":"g","ml","個"など,"period":特売期間またはnull,"candidates":[{"id":下の商品一覧のID,"score":0〜1の一致度}]}
candidatesは一致度の高い順に最大3件。容量違いは別商品として扱う。該当なしなら空配列。
税込と本体価格の併記なら税込。棚札が複数写っていれば画像の中央に最も近いものを使う。${H.jan ? `\nバーコード：${H.jan}${H.janPid ? `（商品一覧の ${H.janPid} に登録済み）` : '（未登録）'}` : ''}
商品一覧:
${allProducts().map(p => `${p.id}:${p.n}`).join('\n')}`, H.frames.map(f => f.blob));
    if (sid !== H.sid) return;
    if (j.is_receipt) { await receiptFromHover(true); return; }
    if (j.same_item === false && H.frames.length > 1) { const last = H.frames[H.frames.length - 1]; resetSession('別の商品を検出'); H.frames = [last]; H.lastEvidence = Date.now(); H.again = true; return; }
    H.tag = H.tag || !!j.has_price_tag; H.prod = H.prod || !!j.has_product; chips();
    if (!j.has_price_tag) {
      if (H.result && H.result.j.price != null) return;                  // 価格が読めている結果は残す
      if (!(j.has_product || (j.candidates || []).length || H.jan)) { setMsg('棚札（値札）も映して止める' + secs()); return; }
      resolveHv(j); setMsg('棚札が見つからない。価格を入力して記録するか、棚札を映す' + secs()); return;
    }
    resolveHv(j);
  } catch (e) { if (sid === H.sid) setMsg('読み取りエラー：' + e.message); }
  finally { H.pending = false; if (H.again && sid === H.sid) ask(); }
}
function resolveHv(j) {
  const pm = pmap(); let pid = H.janPid, how = pid ? 'バーコード' : '';
  const al = (D.alias[D.store] || {})[normTag(j.tag_name)];
  if (!pid && al && pm[al]) { pid = al; how = 'この店の棚札表記'; }
  const cands = (j.candidates || []).filter(c => pm[c.id]).sort((a, b) => b.score - a.score);
  if (!pid && cands[0] && cands[0].score >= .85 && !(cands[1] && cands[1].score >= .75)) { pid = cands[0].id; how = 'AI判定'; }
  const typed = Number($('#hvPrice')?.value); if (j.price == null && typed) j.price = typed;
  H.result = {j, pid, how, cands}; setMsg('内容を確認して確定' + secs());
  renderHv(); maybeAuto();
}
// 比較単位（例 100ml）と読み取った内容量（例 1000ml）から数量（例 10）を求める
function autoQty(u, j) {
  const m = String(u || '').normalize('NFKC').match(/^(\d*\.?\d*)\s*(kg|g|ml|l|個|枚|本|m|ロール|袋|パック)/i); if (!m || !j?.qty || !j?.qty_unit) return null;
  const conv = (n, t) => { t = t.toLowerCase(); return t === 'kg' ? [n * 1000, 'g'] : t === 'l' ? [n * 1000, 'ml'] : [n, t]; };
  const [bn, bu] = conv(Number(m[1] || 1), m[2]), [qn, qu] = conv(Number(j.qty), String(j.qty_unit).normalize('NFKC'));
  return bu === qu && bn > 0 ? Math.round(qn / bn * 100) / 100 : null;
}
function renderHv() {
  const pm = pmap(), r = H.result, j = r?.j || {}, pid = r ? r.pid : H.janPid;
  const prev = pid ? latest()[pid + '|' + D.store] : null, p = pid ? pm[pid] : null;
  const price = j.price ?? null, diffP = prev && prev.price != null && price != null ? price - prev.price : null;
  let h = `<div class="tag ${j.price_type === '特売' ? 'sale' : ''}"><div class="nm">${esc(p ? p.n : (j.name || j.tag_name || (H.jan ? 'バーコードを読み取った商品（未登録）' : '')))}</div>`;
  h += price != null ? `<div class="pr">${yen(price)}<small>円（税込）</small></div>` : `<div class="pr"><small>${r ? '価格を読めず。下で入力' : '棚札を映すと価格を読み取り'}</small></div>`;
  h += `<div class="ft"><span>${prev && prev.price != null ? `前回 ${yen(prev.price)}円（${prev.fy}年度${prev.carried ? '・前年流用' : ''}）` : pid ? 'この店の記録なし' : ''}${diffP ? ` <b style="color:${diffP < 0 ? '#1d6b3a' : '#d7141a'}">${diffP > 0 ? '+' : ''}${yen(diffP)}円</b>` : ''}</span><span>${r?.how ? '特定：' + esc(r.how) : ''}</span></div></div>`;
  if (r && !r.pid) {
    h += `<div class="muted" style="margin:8px 0 4px">商品を選択${j.tag_name ? `（棚札の表記「${esc(j.tag_name)}」はこの店で覚える）` : ''}</div><div class="row">` +
      r.cands.slice(0, 3).map(c => `<button data-cand="${esc(c.id)}">${esc(pm[c.id].n)}</button>`).join('') + `</div>
      <select id="hvSel" style="margin-top:6px"><option value="">（一覧から選ぶ／新規商品）</option>${allProducts().map(x => `<option value="${esc(x.id)}">${esc(x.n)}</option>`).join('')}</select>
      <input id="hvName" style="margin-top:6px" placeholder="新規商品の名前" value="${esc(j.name || j.tag_name || '')}">`;
  }
  if (r) h += `<div class="row" style="margin-top:8px"><div><label for="hvPrice">価格（円）</label><input id="hvPrice" inputmode="decimal" value="${esc(price ?? '')}"></div><div><label for="hvType">区分</label><select id="hvType">${typeOpts(j.price_type)}</select></div></div>`;
  if (r) { const q = autoQty(p?.u, j) ?? prev?.qty ?? 1;
    h += `<div class="row"><div><label for="hvQty">数量（比較単位 ${esc(p?.u || '1個')} あたり）</label><input id="hvQty" inputmode="decimal" value="${esc(q)}"></div><div style="align-self:flex-end">${p ? '<button id="hvUnit">比較単位を変更</button>' : ''}</div></div>`; }
  // 確定ボタンは操作する手の親指側に寄せる（左手：左から 記録→同額→やり直す／右手：その逆）
  const bts = [r ? '<button class="primary big2" id="hvRec">記録</button>' : '<button class="big2" id="hvManual">価格を入力</button>', prev && prev.price != null ? '<button class="big2" id="hvSame">同額で確認</button>' : '', '<button id="hvReset" style="flex:0 1 110px;white-space:nowrap">やり直す</button>'].filter(Boolean);
  if (D.hand === 'right') bts.reverse();
  h += `<div class="row" style="margin-top:10px">${bts.join('')}</div><div id="hvAutoMsg" class="muted"></div>`;
  $('#hvSheet').innerHTML = h;
  if (r) camOff();
  $('#hvSheet').querySelectorAll('[data-cand]').forEach(b => b.onclick = () => { H.result.pid = b.dataset.cand; H.result.how = '選択'; renderHv(); });
  $('#hvSel')?.addEventListener('change', e => { if (e.target.value) { H.result.pid = e.target.value; H.result.how = '選択'; renderHv(); } });
  $('#hvSame')?.addEventListener('click', () => commit(true));
  $('#hvManual')?.addEventListener('click', () => { H.result = {j: {}, pid: H.janPid, how: H.janPid ? 'バーコード' : '', cands: []}; renderHv(); setMsg('価格を入力して記録'); setTimeout(() => $('#hvPrice')?.focus(), 100); });
  $('#hvUnit')?.addEventListener('click', () => openProduct(pid));
  $('#hvRec')?.addEventListener('click', () => commit(false));
  $('#hvReset').onclick = () => { H.doneThumb = null; H.doneJan = null; resetSession(''); };
}
function maybeAuto() {
  const r = H.result; if (!D.autoConfirm || !r?.pid || !['バーコード', 'この店の棚札表記'].includes(r.how)) return;
  const prev = latest()[r.pid + '|' + D.store];
  if (!prev || prev.price == null || r.j.price !== prev.price) return;
  let n = (D.cfg.auto / 1000).toFixed(1); $('#hvAutoMsg').textContent = `前回と同額。${n}秒後に自動で記録（画面に触れると取消）`;
  const cancel = () => { if (!H.autoT) return; clearTimeout(H.autoT); H.autoT = null; const m = $('#hvAutoMsg'); if (m) m.textContent = '自動記録を取り消した'; };
  $('#hover').addEventListener('pointerdown', cancel, {once: true});
  H.autoT = setTimeout(() => { $('#hover').removeEventListener('pointerdown', cancel); commit(true); }, D.cfg.auto);
}
function commit(same) {
  clearTimeout(H.autoT); H.autoT = null;
  const r = H.result, pm = pmap();
  let pid = r ? r.pid : H.janPid;
  if (!pid && r) {
    const nm = ($('#hvName')?.value || '').trim(); if (!nm) { setMsg('商品を選ぶか、新規商品の名前を入力'); return; }
    pid = 'N' + Date.now(); D.prodx[pid] = {n: nm, c: '未分類', u: r.j.qty_unit || '1個', jan: H.jan || ''};
  }
  if (!pid) return;
  if (H.jan && !(pm[pid] || {}).jan) D.prodx[pid] = {...(D.prodx[pid] || {}), jan: H.jan};
  if (r?.j.tag_name) { D.alias[D.store] = D.alias[D.store] || {}; D.alias[D.store][normTag(r.j.tag_name)] = pid; }
  const prev = latest()[pid + '|' + D.store];
  const na = !same && $('#hvType')?.value === '取扱なし';
  const price = na ? null : same ? prev.price : Number($('#hvPrice')?.value);
  if (!na && !price) { setMsg('価格を入力（見当たらない商品は区分を「取扱なし」に）'); return; }
  const qty = Number($('#hvQty')?.value) || prev?.qty || 1;
  if (qty !== (prev?.qty ?? 1)) { D.qty = D.qty || {}; D.qty[pid + '|' + D.store] = qty; }
  saveObs({pid, sid: D.store, price, type: na ? '' : same ? '通常' : $('#hvType').value, avail: na ? '取扱なし' : '販売', qty, src: same ? '同額確認' : 'かざし読取', item: r?.j.name || r?.j.tag_name || '', note: r?.j.period ? '期間 ' + r.j.period : ''});
  H.doneThumb = H.lastThumb; H.doneJan = H.jan;
  navigator.vibrate?.([30, 60, 30]);
  resetSession(`記録した：${(pmap()[pid] || {}).n || ''} ${na ? '取扱なし' : yen(price) + '円'}。次の商品へ`);
}
$('#hoverBtn').onclick = async () => {
  if (!D.store) { flash('#scanStatus', '先に「いまの店」を選択'); scrollTo(0, 0); return; }
  if (!navigator.mediaDevices?.getUserMedia) { flash('#scanStatus', 'このブラウザではカメラを使えない'); return; }
  $('#hvAim').classList.remove('rc'); applyHand(); $('#hover').classList.add('on'); $('#hvStore').textContent = sname(D.store); $('#hvAuto').checked = !!D.autoConfirm;
  setMsg('カメラを起動中…');
  try {
    H.bd = null; H.zx = null;
    try { if ('BarcodeDetector' in window && (await BarcodeDetector.getSupportedFormats()).includes('ean_13')) H.bd = new BarcodeDetector({formats: ['ean_13', 'ean_8']}); } catch (e) {}
    if (!H.bd && window.ZXing) { const hints = new Map(); hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, [ZXing.BarcodeFormat.EAN_13, ZXing.BarcodeFormat.EAN_8]); H.zx = new ZXing.MultiFormatReader(); H.zx.setHints(hints); }
    await startCam(); resetSession('');
  } catch (e) { closeHover(); flash('#scanStatus', 'カメラを起動できない：' + (e.name === 'NotAllowedError' ? 'カメラの使用が許可されていない（ブラウザのサイト設定で許可）' : e.message)); }
};
function closeHover() {
  clearInterval(H.timer); H.timer = null; clearTimeout(H.autoT);
  H.stream?.getTracks().forEach(t => t.stop()); H.stream = null; $('#hvVideo').srcObject = null;
  H.frames = []; H.result = null; H.rcBusy = false; $('#hvAim').classList.remove('rc'); $('#hover').classList.remove('on', 'confirm'); renderAll();
}
$('#hvClose').onclick = closeHover;
// ボタンを長押しすると、好きな位置にドラッグで動かせる（離した位置を保存）
let BTN_MOVED = false;
for (const id of ['hvShot', 'hvRc']) {
  const b = $('#' + id); let t = null, st = null, mv = false;
  b.addEventListener('pointerdown', e => {
    st = {x: e.clientX, y: e.clientY, r: b.getBoundingClientRect()}; mv = false;
    t = setTimeout(() => { mv = true; b.classList.add('moving'); navigator.vibrate?.(30); b.setPointerCapture?.(e.pointerId); }, 450);
  });
  b.addEventListener('pointermove', e => {
    if (!st) return;
    if (!mv) { if (Math.hypot(e.clientX - st.x, e.clientY - st.y) > 10) { clearTimeout(t); st = null; } return; }
    e.preventDefault();
    const x = Math.min(innerWidth - st.r.width, Math.max(0, st.r.left + e.clientX - st.x)), y = Math.min(innerHeight - st.r.height, Math.max(50, st.r.top + e.clientY - st.y));
    Object.assign(b.style, {left: x + 'px', top: y + 'px', right: 'auto', bottom: 'auto'});
  });
  const up = () => {
    clearTimeout(t);
    if (mv) {
      const r = b.getBoundingClientRect();
      D.btnPos = D.btnPos || {};
      for (const k of ['hvShot', 'hvRc']) { const rr = $('#' + k).getBoundingClientRect(); D.btnPos[k] = {x: +(rr.left / innerWidth * 100).toFixed(1), y: +(rr.top / innerHeight * 100).toFixed(1)}; }
      D.hand = 'custom'; $('#handSel').value = 'custom'; save(); applyHand();
      b.classList.remove('moving'); BTN_MOVED = true; setTimeout(() => { BTN_MOVED = false; }, 400); void r;
    }
    st = null; mv = false;
  };
  b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
  b.addEventListener('contextmenu', e => e.preventDefault());
}
$('#hvRc').onclick = () => { if (BTN_MOVED) return; receiptFromHover(false); };
$('#hvShot').onclick = async () => { if (BTN_MOVED) return; const g = grab($('#hvVideo')); if (g) { H.doneThumb = null; H.doneJan = null; H.calls = Math.min(H.calls || 0, 3); await capture(g, Date.now(), true); } };
$('#hvAuto').onchange = e => { D.autoConfirm = e.target.checked; save(); $('#autoSet').checked = D.autoConfirm; };
$('#autoSet').onchange = e => { D.autoConfirm = e.target.checked; save(); };
$('#autoSet').checked = !!D.autoConfirm;
document.addEventListener('visibilitychange', () => { if (document.hidden && H.stream) closeHover(); });



// ---------- レシート取り込み
let RC = null;
const LIST = () => `店舗一覧：${S.map(s => s.n).join('、')}\n商品一覧:\n${allProducts().map(p => `${p.id}:${p.n}`).join('\n')}`;
const RC_SCHEMA = `{"store":店名,"date":"YYYY-MM-DD"（読めなければnull）,"items":[{"line":レシート上の品名そのまま,"item":正式な商品名（略称を補って。例：ロート養潤水α）,"generic":一般的な品目名（例：目薬、牛乳、トイレットペーパー）,"category":カテゴリ（例：医薬品、乳製品、日用品）,"qty":個数（なければ1）,"price":1点あたりの実際の支払額（税込・値引き後の数値）,"discount":値引き額（なければnull）,"match_id":下の商品一覧で同じ商品のID（無ければnull）,"score":一致度0〜1}]}`;
const RC_RULES = `- 値引き・割引・クーポンの行は、直前の品目のdiscountとして反映し、独立した品目にしない。
- 外税表示のレシートは、税率（軽減税率の印がある品目は8%、それ以外は10%）を掛けて税込に直し、1円未満は切り捨て。
- 小計・合計・税・ポイント・支払方法の行は含めない。
- 容量違いは別商品として扱う。
`;
const RC_PROMPT = () => `日本の店舗のレシート画像。次のJSONだけを返す。\n${RC_SCHEMA}\n${RC_RULES}${LIST()}`;
const TAG_SCHEMA = `{"name":商品名,"jan":写っていればJAN13桁またはnull,"price":支払う税込価格(数値。読めなければnull),"price_excl":本体価格またはnull,"regular_price":通常価格の表示があれば数値またはnull,"price_type":"通常"または"特売"(赤POP・特価・本日限り・割引・二重価格表示なら特売),"qty":内容量の数値またはnull,"qty_unit":"g","ml","個","枚","m"など,"unit_price_label":棚札に印字の単位価格またはnull,"period":特売期間またはnull,"pb":PB品ならtrue,"match_id":下の一覧で同じ商品のID(容量違いは別商品。無ければnull)}`;
function applyReceipt(j) {
    const sid = (S.find(s => j.store && (String(j.store).includes(s.n) || s.n.includes(j.store))) || {}).id || D.store || '';
    const pm = pmap();
    const items = (j.items || []).filter(i => i && i.price != null && i.line).map(i => {
      const al = sid && (D.alias[sid] || {})[normTag(i.line)];
      const pid = al && pm[al] ? al : (pm[i.match_id] && (i.score ?? 0) >= .8 ? i.match_id : '');
      let gp = '';
      if (!pid && i.generic) { const g = normTag(i.generic); gp = (allProducts().find(p => normTag(p.n) === g) || {}).id || ''; }
      return {...i, pid: pid || gp, by: al && pm[al] ? '覚えた表記' : pid ? 'AI判定' : gp ? '品目名で一致' : ''};
    });
    RC = {sid, store: j.store || '', date: /^\d{4}-\d{2}-\d{2}$/.test(j.date || '') ? j.date : TODAY, items};
    renderReceipt(); flash('#scanStatus', `${items.length}品目を読み取り。記録する品目を確認` + secs());
}
async function readReceipt(f) {
  document.querySelector('nav button[data-v=shop]').click();
  flash('#scanStatus', 'レシートを読み取り中…（10〜20秒）'); $('#scanResult').innerHTML = '';
  try {
    let {blob} = await shrink(f, 2400);
    const j = await gemini(`${RC_PROMPT()}`, blob, 'deep');
    blob = null;
    applyReceipt(j);
  } catch (err) { flash('#scanStatus', 'レシートを読み取れなかった：' + err.message); }
}
function renderReceipt() {
  const opts = (sel, i) => '<option value="">（記録しない）</option>' + `<option value="new" ${sel === 'new' ? 'selected' : ''}>＋新しい商品として登録${i.generic ? `（${esc(i.generic)}）` : ''}</option>` + allProducts().map(p => `<option value="${esc(p.id)}" ${p.id === sel ? 'selected' : ''}>${esc(p.n)}</option>`).join('');
  const L = latest();
  $('#scanResult').innerHTML = `<div class="card" style="margin-top:10px">
    <b>レシート：${esc(RC.store || '店名不明')}</b>
    <div class="row"><div><label for="rcStore">店舗</label><select id="rcStore"><option value="">（選択）</option>${S.map(s => `<option value="${esc(s.id)}" ${s.id === RC.sid ? 'selected' : ''}>${esc(s.n)}</option>`).join('')}</select></div>
    <div><label for="rcDate">購入日</label><input id="rcDate" type="date" value="${esc(RC.date)}"></div></div>
    <p class="muted">商品を選んだ品目だけを記録。一覧にない品目は「記録しない」のままで可。選んだ品名はこの店の表記として覚える。</p>
    ${RC.items.map((i, k) => { const prev = i.pid && RC.sid ? L[i.pid + '|' + RC.sid] : null; return `<div class="prod" style="display:block">
      <div class="row" style="justify-content:space-between"><span style="flex:1 1 60%">${esc(i.line)}${i.qty > 1 ? ` ×${esc(i.qty)}` : ''}${i.discount ? ' <span class="pill sale">値引</span>' : ''}</span><b style="flex:0 0 auto">${yen(i.price)}円</b></div>
      ${i.item && i.item !== i.line ? `<div class="muted">品名：${esc(i.item)}</div>` : ''}
      <select data-rc="${k}" style="margin-top:4px">${opts(i.pid, i)}</select>
      <div class="row" data-new="${k}" ${i.pid === 'new' ? '' : 'hidden'} style="margin-top:4px"><div><label>商品名（まとめる単位）</label><input data-nn="${k}" value="${esc(i.newName ?? i.generic ?? i.item ?? i.line)}"></div><div><label>カテゴリ</label><input data-nc="${k}" value="${esc(i.newCat ?? i.category ?? '')}"></div></div>
      <div class="muted">${i.by ? '特定：' + esc(i.by) : ''}${prev && prev.price != null ? `　前回 ${yen(prev.price)}円` : ''}</div></div>`; }).join('')}
    <div class="row" style="margin-top:10px"><button class="primary" id="rcSave">選んだ品目を記録</button><button id="rcCancel" style="flex:0 1 110px">取り消し</button></div></div>`;
  $('#scanResult').querySelectorAll('[data-rc]').forEach(s => s.onchange = () => { const k = s.dataset.rc, i = RC.items[k]; i.pid = s.value; i.by = s.value ? '選択' : ''; $(`[data-new="${k}"]`).hidden = s.value !== 'new'; });
  $('#scanResult').querySelectorAll('[data-nn]').forEach(e => e.oninput = () => { RC.items[e.dataset.nn].newName = e.value; });
  $('#scanResult').querySelectorAll('[data-nc]').forEach(e => e.oninput = () => { RC.items[e.dataset.nc].newCat = e.value; });
  $('#rcStore').onchange = e => { RC.sid = e.target.value; };
  $('#rcDate').onchange = e => { RC.date = e.target.value || TODAY; };
  $('#rcCancel').onclick = () => { RC = null; $('#scanResult').innerHTML = ''; flash('#scanStatus', ''); };
  $('#rcSave').onclick = () => {
    if (!RC.sid) { flash('#scanStatus', '店舗を選択'); return; }
    const date = RC.date, fy = fyOf(date);
    const dup = new Set(D.obs.filter(o => o.src === 'レシート').map(o => [o.pid, o.sid, o.date, o.price].join('|')));
    let n = 0, skip = 0;
    for (const i of RC.items) {
      if (!i.pid) continue;
      if (i.pid === 'new') {   // 同じ名前の商品があればまとめ、なければ新規登録
        const nm = (i.newName ?? i.generic ?? i.item ?? i.line).trim(); if (!nm) continue;
        const ex = allProducts().find(p => normTag(p.n) === normTag(nm));
        if (ex) i.pid = ex.id;
        else { i.pid = 'N' + Date.now() + n; D.prodx[i.pid] = {n: nm, c: (i.newCat ?? i.category ?? '').trim() || '未分類', u: '1個', jan: ''}; }
      }
      D.alias[RC.sid] = D.alias[RC.sid] || {}; D.alias[RC.sid][normTag(i.line)] = i.pid;
      const key = [i.pid, RC.sid, date, i.price].join('|'); if (dup.has(key)) { skip++; continue; } dup.add(key);
      const prev = latest()[i.pid + '|' + RC.sid];
      D.obs.push({pid: i.pid, sid: RC.sid, price: Number(i.price), type: i.discount ? '特売' : '通常', qty: prev?.qty ?? 1, src: 'レシート', item: i.item || i.line, note: 'レシート購入価格' + (i.discount ? `（値引${yen(i.discount)}円）` : ''), date, fy, avail: '販売', ts: Date.now() + n});
      n++;
    }
    save(); renderAll(); RC = null;
    $('#scanResult').innerHTML = `<p class="pill ok" style="font-size:15px;padding:6px 12px">${n}品目を記録した${skip ? `（重複${skip}件は除外）` : ''}</p>`;
    flash('#scanStatus', '');
  };
}

// ---------- 簡易確認リスト
function renderQuick() {
  const q = $('#q').value.trim(), L = latest();
  if (!D.store) { $('#quickList').innerHTML = '<div class="muted">先に「いまの店」を選択</div>'; return; }
  const ps = allProducts().filter(p => !q || p.n.includes(q)).map(p => ({p, r: L[p.id + '|' + D.store]})).filter(x => q || x.r)
    .sort((a, b) => (b.r?.carried ? 1 : 0) - (a.r?.carried ? 1 : 0)).slice(0, q ? 40 : 25);
  $('#quickList').innerHTML = ps.length ? ps.map(({p, r}) => `<div class="prod"><div><a href="#" data-p="${esc(p.id)}">${esc(p.n)}</a><div class="muted">${r ? `${r.fy}年度 ${r.carried ? '<span class="pill old">前年流用</span>' : r.date ? `<span class="pill ok">${esc(r.date)}確認</span>` : ''} ${r.type === '特売' ? '<span class="pill sale">特売</span>' : ''}` : 'この店の記録なし'}</div></div><div class="p">${r && r.price != null ? yen(r.price) + '円' : (r ? esc(r.avail) : '—')}<br>${r && r.price != null && !(r.date === TODAY) ? `<button class="primary" data-same="${esc(p.id)}" style="min-height:36px;margin-top:4px;font-size:13px">同額で確認</button>` : ''}<br><button data-man="${esc(p.id)}" style="min-height:36px;margin-top:4px;font-size:13px">価格入力</button></div></div>`).join('') : '<div class="muted">該当なし</div>';
}
$('#q').addEventListener('input', renderQuick);
$('#quickList').addEventListener('click', e => {
  const s = e.target.closest('[data-same]');
  if (s) { const r = latest()[s.dataset.same + '|' + D.store]; saveObs({pid: s.dataset.same, sid: D.store, price: r.price, type: '通常', qty: r.qty, src: '同額確認'}); return; }
  const m = e.target.closest('[data-man]'); if (m) { manual(m.dataset.man); return; }
  const a = e.target.closest('[data-p]'); if (a) { e.preventDefault(); openProduct(a.dataset.p); }
});

// ---------- 一覧
function listOrder() {
  const ps = allProducts(), L = latest(), q = $('#q2').value.trim(), cat = $('#cat').value, mode = D.listSort || 'manual';
  const idx = new Map((D.order || []).map((id, i) => [id, i]));
  const minUnit = p => { let m = null; for (const s of S) { const r = L[p.id + '|' + s.id]; if (r && r.price != null) { const u = r.price / (r.qty || 1); if (m == null || u < m) m = u; } } return m; };
  const lastDate = p => { let d = ''; for (const s of S) { const r = L[p.id + '|' + s.id]; if (r) { const v = r.date || String(r.fy); if (v > d) d = v; } } return d; };
  const cmp = {
    manual: (a, b) => (idx.has(a.id) ? idx.get(a.id) : 1e9) - (idx.has(b.id) ? idx.get(b.id) : 1e9) || a.n.localeCompare(b.n, 'ja'),
    name: (a, b) => a.n.localeCompare(b.n, 'ja'),
    unit: (a, b) => (minUnit(a) ?? 1e12) - (minUnit(b) ?? 1e12),
    recent: (a, b) => lastDate(b).localeCompare(lastDate(a)),
  }[mode];
  const list = ps.filter(p => (!cat || p.c === cat) && (!q || p.n.includes(q))).sort(cmp);
  const allCats = [...new Set(ps.map(p => p.c))];
  const co = new Map((D.catOrder || []).map((c, i) => [c, i]));
  const cats = allCats.sort((a, b) => (co.has(a) ? co.get(a) : 1e9) - (co.has(b) ? co.get(b) : 1e9) || a.localeCompare(b, 'ja'));
  return {list, cats, mode, L};
}
function renderList() {
  const {list, cats, mode, L} = listOrder(), cur = $('#cat').value, group = D.listGroup !== false;
  $('#cat').innerHTML = '<option value="">すべて</option>' + cats.map(c => `<option ${c === cur ? 'selected' : ''}>${esc(c)}</option>`).join('');
  $('#sortSel').value = mode; $('#groupChk').checked = group;
  const drag = mode === 'manual';
  const used = S.filter(s => Object.keys(L).some(k => k.endsWith('|' + s.id)));
  const ncol = used.length + 1 + (drag ? 1 : 0);
  let h = `<thead><tr>${drag ? '<th></th>' : ''}<th>商品</th>${used.map(s => `<th class="num">${esc(s.n)}</th>`).join('')}</tr></thead><tbody>`;
  const row = p => {
    const cells = used.map(s => L[p.id + '|' + s.id]);
    const ups = cells.map(r => r && r.price != null ? r.price / (r.qty || 1) : null).filter(v => v != null);
    const min = ups.length > 1 ? Math.min(...ups) : null;
    return `<tr data-row="p" data-id="${esc(p.id)}" data-cat="${esc(p.c)}">${drag ? `<td class="hd" data-drag="p" aria-label="並べ替え">≡</td>` : ''}<td class="pn"><a href="#" data-p="${esc(p.id)}">${esc(p.n)}</a><div class="muted">${esc(p.u)}</div></td>` + cells.map(r => {
      if (!r) return '<td></td>'; if (r.price == null) return `<td class="num muted">${esc(r.avail)}</td>`;
      const u = r.price / (r.qty || 1);
      return `<td class="num ${u === min ? 'best' : ''} ${r.carried ? 'carried' : ''}">${yen(r.price)}${r.type === '特売' ? ' <span class="pill sale">特</span>' : ''}${r.qty && r.qty !== 1 ? `<div class="muted">@${yen(Math.round(u * 10) / 10)}</div>` : ''}</td>`;
    }).join('') + '</tr>';
  };
  if (group) {
    for (const c of cats) {
      const ps = list.filter(p => p.c === c); if (!ps.length && !drag) continue;
      h += `<tr class="cath" data-row="c" data-cat="${esc(c)}"><th colspan="${ncol}">${drag ? '<span class="hd" data-drag="c" aria-label="カテゴリの並べ替え">≡</span> ' : ''}${esc(c)} <span class="muted">${ps.length}品</span></th></tr>` + ps.map(row).join('');
    }
  } else h += list.map(row).join('');
  $('#grid').innerHTML = h + '</tbody>';
  $('#dragHelp').hidden = !drag;
}
$('#cat').addEventListener('change', renderList); $('#q2').addEventListener('input', renderList);
$('#sortSel').onchange = e => { D.listSort = e.target.value; save(); renderList(); };
$('#groupChk').onchange = e => { D.listGroup = e.target.checked; save(); renderList(); };
$('#grid').addEventListener('click', e => { const a = e.target.closest('[data-p]'); if (a) { e.preventDefault(); openProduct(a.dataset.p); } });

// ドラッグで並べ替え（≡ をつかんで上下に動かす。別カテゴリの位置に落とすとカテゴリも移る）
{
  let dg = null;
  const clearMarks = () => document.querySelectorAll('#grid .drop').forEach(x => x.classList.remove('drop'));
  $('#grid').addEventListener('pointerdown', e => {
    const hd = e.target.closest('[data-drag]'); if (!hd) return;
    e.preventDefault(); const tr = hd.closest('tr');
    dg = {type: hd.dataset.drag, id: tr.dataset.id, cat: tr.dataset.cat, tr, target: null};
    tr.classList.add('dragging'); hd.setPointerCapture?.(e.pointerId);
  });
  $('#grid').addEventListener('pointermove', e => {
    if (!dg) return; e.preventDefault();
    if (e.clientY < 80) scrollBy(0, -12); else if (e.clientY > innerHeight - 110) scrollBy(0, 12);
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('#grid tr[data-row]');
    clearMarks(); dg.target = el && el !== dg.tr ? el : null; if (dg.target) dg.target.classList.add('drop');
  });
  const end = () => {
    if (!dg) return; const t = dg.target; dg.tr.classList.remove('dragging'); clearMarks();
    if (t) {
      if (dg.type === 'p') {
        const {list} = listOrder();
        const ix = new Map((D.order || []).map((id, i) => [id, i]));
        const full = allProducts().sort((a, b) => (ix.has(a.id) ? ix.get(a.id) : 1e9) - (ix.has(b.id) ? ix.get(b.id) : 1e9) || a.n.localeCompare(b.n, 'ja')).map(p => p.id).filter(id => id !== dg.id);
        // 目標の位置：商品行ならその前、カテゴリ見出しならそのカテゴリの先頭
        let before = t.dataset.row === 'p' ? t.dataset.id : (list.find(p => p.c === t.dataset.cat && p.id !== dg.id) || {}).id;
        const at = before ? full.indexOf(before) : full.length;
        full.splice(at < 0 ? full.length : at, 0, dg.id); D.order = full;
        const newCat = t.dataset.cat;
        if (newCat && newCat !== dg.cat) { D.prodx[dg.id] = {...(D.prodx[dg.id] || {}), c: newCat}; flash('#listStatus', `「${pmap()[dg.id].n}」をカテゴリ「${newCat}」に移した`); }
      } else if (dg.type === 'c') {
        const {cats} = listOrder(), arr = cats.filter(c => c !== dg.cat);
        const at = arr.indexOf(t.dataset.cat); arr.splice(at < 0 ? arr.length : at, 0, dg.cat); D.catOrder = arr;
      }
      save(); renderList();
    }
    dg = null;
  };
  $('#grid').addEventListener('pointerup', end); $('#grid').addEventListener('pointercancel', end);
}

// ---------- 特売
$('#flyer').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  flash('#flyerStatus', 'チラシを読み取り中…');
  try {
    let {blob} = await shrink(f, 2400);
    const fs = $('#flyerStore').value;
    const j = await gemini(`スーパーのチラシ画像。下の「ウォッチ商品」に該当する掲載品だけを抽出し、次のJSONだけを返す。容量や銘柄が明らかに違うものは除外。
{"store":${fs ? JSON.stringify(sname(fs)) : 'チラシの店名'},"period":掲載期間の文字列,"date_from":"YYYY-MM-DD"またはnull,"date_to":"YYYY-MM-DD"またはnull,"items":[{"match_id":ID,"name":チラシ上の商品名,"price":税込価格(数値),"note":条件（お一人様1点、会員価格など）}]}
今日は${TODAY}。店舗一覧：${S.map(s => s.n).join('、')}
ウォッチ商品:
${allProducts().map(p => `${p.id}:${p.n}`).join('\n')}`, blob, 'deep');
    blob = null;
    const sid = fs || (S.find(s => j.store && (String(j.store).includes(s.n) || s.n.includes(j.store))) || {}).id || '';
    const doc = {sid, store: j.store || '', period: j.period || '', from: j.date_from || TODAY, to: j.date_to || j.date_from || TODAY, captured: TODAY, items: (j.items || []).filter(i => pmap()[i.match_id] && i.price != null).slice(0, 60)};
    D.flyer = D.flyer.filter(x => x.to >= TODAY); D.flyer.push(doc); save(); renderSale();
    flash('#flyerStatus', `${doc.items.length}件のウォッチ商品を検出（${doc.store}）`);
  } catch (err) { flash('#flyerStatus', '読み取れなかった：' + err.message); }
});
function renderSale() {
  const L = latest(), pm = pmap(), rows = [];
  for (const f of D.flyer.filter(f => f.from <= TODAY && TODAY <= f.to)) for (const i of f.items) rows.push({f, i, r: L[i.match_id + '|' + f.sid]});
  rows.sort((a, b) => ((b.r?.price || 0) - b.i.price) - ((a.r?.price || 0) - a.i.price));
  $('#saleList').innerHTML = rows.length ? rows.map(({f, i, r}) => `<div class="tag sale" style="margin:10px 0"><div class="nm">${esc(pm[i.match_id].n)}</div><div class="pr">${yen(i.price)}<small>円</small></div><div class="ft"><span>${esc(sname(f.sid) || f.store)}・${esc(f.period || f.to + 'まで')}</span><span>${r && r.price != null ? `前回 ${yen(r.price)}円（${r.price - i.price > 0 ? '−' + yen(r.price - i.price) : '+' + yen(i.price - r.price)}円）` : 'この店の記録なし'}${i.note ? '・' + esc(i.note) : ''}</span></div></div>`).join('') : '<div class="card muted">本日有効な特売情報なし。チラシのスクショを読み込むと、ウォッチ商品の特売がここに並ぶ。</div>';
}

// ---------- ネット
// ネット検索：JANコード → 最後に記録した具体的な品名 → 商品名 の順で検索語を選ぶ
const NET_OFF0 = ['加工食品', '冷凍食品', '食肉加工品', '肉', '食料品(その他)'];   // 初期設定でネット比較しないカテゴリ
const netOn = c => !(D.netOff || NET_OFF0).includes(c);
const lastItem = id => (D.obs.filter(o => o.pid === id && o.item).sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.ts || 0) - (a.ts || 0))[0] || {}).item;
const links = p => {
  if (!netOn(p.c)) return `<span class="muted">カテゴリ「${esc(p.c)}」はネット比較の対象外（設定で変更可）</span>`;
  const q = p.jan || lastItem(p.id) || p.n, k = encodeURIComponent(q);
  return `<a class="btn" href="https://www.amazon.co.jp/s?k=${k}" target="_blank" rel="noopener">Amazon</a> <a class="btn" href="https://shopping.yahoo.co.jp/search?p=${k}" target="_blank" rel="noopener">Yahoo!</a><span class="muted" style="flex:1 1 100%">検索語：${esc(p.jan ? 'バーコード' : q)}</span>`;
};
function renderNetCats() {
  const el = $('#netCats'); if (!el) return;
  const cats = [...new Set(allProducts().map(x => x.c))].sort((a, b) => a.localeCompare(b, 'ja'));
  el.innerHTML = cats.map(c => `<label class="hvauto" style="color:var(--ink);font-size:14px;min-height:36px"><input type="checkbox" data-net="${esc(c)}" ${netOn(c) ? 'checked' : ''}>${esc(c)}</label>`).join('');
  el.querySelectorAll('[data-net]').forEach(x => x.onchange = () => { const off = new Set(D.netOff || NET_OFF0); x.checked ? off.delete(x.dataset.net) : off.add(x.dataset.net); D.netOff = [...off]; save(); });
}


// ---------- 商品詳細
function openProduct(id) {
  const p = pmap()[id]; if (!p) return;
  const recs = allRecs().filter(r => r.pid === id).sort((a, b) => b.fy - a.fy || (b.date || '').localeCompare(a.date || ''));
  $('#dlgTitle').textContent = p.n;
  const L = latest(), cats = [...new Set(allProducts().map(x => x.c))], units = ['100g', '100ml', '1個', '1枚', '1本', '1袋', '1ロール', '1m', '1L', '1kg', '10個'];
  const st = S.filter(x => L[id + '|' + x.id]);
  $('#dlgBody').innerHTML = `<p class="muted">${esc(p.c)}・比較単位 ${esc(p.u)}</p><div class="row">${links(p)}</div>
  <details class="card" style="margin-top:10px"><summary><b>商品の設定を変更</b></summary>
    <div class="row"><div><label for="pe_n">商品名</label><input id="pe_n" value="${esc(p.n)}"></div><div><label for="pe_c">カテゴリ</label><input id="pe_c" list="dl_c" value="${esc(p.c)}"></div></div>
    <div class="row"><div><label for="pe_u">比較単位</label><input id="pe_u" list="dl_u" value="${esc(p.u)}"></div><div></div></div>
    <datalist id="dl_c">${cats.map(c => `<option value="${esc(c)}">`).join('')}</datalist><datalist id="dl_u">${units.map(u => `<option value="${u}">`).join('')}</datalist>
    ${st.length ? `<p class="muted" style="margin:10px 0 2px">店ごとの比較単位数量（例：比較単位100gで内容量500gなら5）。単価＝価格÷数量</p>` + st.map(x => `<div class="row"><span style="flex:1 1 40%">${esc(x.n)}</span><input data-q="${esc(x.id)}" inputmode="decimal" style="flex:0 1 120px" value="${esc(L[id + '|' + x.id].qty ?? 1)}"></div>`).join('') : ''}
    <div class="row" style="margin-top:10px"><button class="primary" id="pe_save">変更を保存</button></div>
  </details>
  <details class="card" style="margin-top:10px"><summary><b>非表示・統合・削除</b></summary>
    <p class="muted">重複した商品は「統合」で1つにまとめる（記録はすべて統合先に移る。設定画面から元に戻せる）。</p>
    <div class="row"><select id="pe_mt"><option value="">（統合先を選ぶ）</option>${allProducts().filter(x => x.id !== id).sort((a, b) => (b.c === p.c) - (a.c === p.c) || a.n.localeCompare(b.n, 'ja')).map(x => `<option value="${esc(x.id)}">${x.c === p.c ? '' : '［' + esc(x.c) + '］'}${esc(x.n)}</option>`).join('')}</select><button id="pe_merge" style="flex:0 1 90px">統合</button></div>
    <div class="row" style="margin-top:8px"><button id="pe_hide">この商品を非表示</button>${/^N/.test(id) && !recs.length ? '<button id="pe_del">削除（記録なし）</button>' : ''}</div>
  </details>
  <h2>価格履歴</h2><p class="muted" style="margin:0 0 4px">行の「修正」で価格・区分を直す、または削除。</p><div id="recEdit"></div><div class="scroll"><table><thead><tr><th>年度</th><th>店舗</th><th class="num">価格</th><th>区分</th><th>情報源</th><th></th></tr></thead><tbody>${recs.map(r => `<tr class="${r.carried ? 'carried' : ''}"><td>${r.fy}${r.date ? '<div class="muted">' + esc(r.date) + '</div>' : ''}</td><td>${esc(sname(r.sid))}${r.item ? '<div class="muted">' + esc(r.item) + '</div>' : ''}</td><td class="num">${r.price != null ? yen(r.price) : esc(r.avail)}</td><td>${r.type === '特売' ? '<span class="pill sale">特売</span>' : esc(r.type)}</td><td class="muted">${r.carried ? '前年流用' : esc(r.src)}${r.edited ? '（修正済）' : ''}${r.note ? '<div>' + esc(r.note) + '</div>' : ''}</td><td><button data-ek="${esc(r.key)}" style="min-height:34px;font-size:13px;padding:4px 8px">修正</button></td></tr>`).join('')}</tbody></table></div>`;
  $('#pe_save').onclick = () => {
    const x = {...(D.prodx[id] || {})};
    for (const [k, f] of [['n', 'pe_n'], ['c', 'pe_c'], ['u', 'pe_u']]) { const v = $('#' + f).value.trim(); if (v) x[k] = v; }
    if (!x.n) { x.n = p.n; } D.prodx[id] = x;
    D.qty = D.qty || {};
    $('#dlgBody').querySelectorAll('[data-q]').forEach(e => { const v = Number(e.value); if (v > 0) D.qty[id + '|' + e.dataset.q] = v; });
    save(); renderAll(); $('#dlg').close(); if ($('#hover').classList.contains('on') && (H.result || H.janPid)) renderHv();
  };
  const after = () => { save(); renderAll(); if ($('#hover').classList.contains('on') && (H.result || H.janPid)) renderHv(); };
  $('#pe_merge').onclick = () => {
    const to = $('#pe_mt').value; if (!to) return; const pm = pmap();
    if (!confirm(`「${p.n}」を「${pm[to].n}」に統合する？（記録はすべて統合先に移る）`)) return;
    D.merge[id] = to;
    if (p.jan && !pm[to].jan) D.prodx[to] = {...(D.prodx[to] || {}), jan: p.jan};
    for (const sid in D.alias) for (const t in D.alias[sid]) if (D.alias[sid][t] === id) D.alias[sid][t] = to;
    const qo = D.qty || {}; for (const k of Object.keys(qo)) if (k.startsWith(id + '|')) { const nk = to + k.slice(id.length); if (!(nk in qo)) qo[nk] = qo[k]; }
    $('#dlg').close(); after(); flash('#listStatus', `「${p.n}」を「${pm[to].n}」に統合した`); openProduct(to);
  };
  $('#pe_hide').onclick = () => { if (!confirm(`「${p.n}」を非表示にする？（記録は残る。設定画面から再表示できる）`)) return; D.prodx[id] = {...(D.prodx[id] || {}), hidden: true}; $('#dlg').close(); after(); };
  $('#pe_del')?.addEventListener('click', () => { if (!confirm(`「${p.n}」を削除する？`)) return; delete D.prodx[id]; $('#dlg').close(); after(); });
  $('#dlgBody').querySelectorAll('[data-ek]').forEach(b => b.onclick = () => editRec(b.dataset.ek, id));
  $('#dlg').showModal();
}
// 価格記録の修正・削除（Excel移行分は上書き情報として持ち、元データは変えない）
function editRec(key, pid) {
  const r = allRecs().find(x => x.key === key); if (!r) return;
  const isObs = key[0] === 'o', o = isObs ? D.obs.find(x => 'o' + x.ts === key) : null;
  const t = r.avail === '取扱なし' ? '取扱なし' : r.type;
  $('#recEdit').innerHTML = `<div class="card recx"><b>${esc(sname(r.sid))}・${r.fy}年度${r.date ? '・' + esc(r.date) : ''}</b>
    <div class="row"><div><label for="re_p">価格（円）</label><input id="re_p" inputmode="decimal" value="${esc(r.price ?? '')}"></div><div><label for="re_t">区分</label><select id="re_t">${typeOpts(t)}</select></div></div>
    ${isObs ? `<div class="row"><div><label for="re_d">日付</label><input id="re_d" type="date" value="${esc(r.date)}"></div><div><label for="re_s">店舗</label><select id="re_s">${SALL.map(s => `<option value="${esc(s.id)}" ${s.id === r.sid ? 'selected' : ''}>${esc(s.n)}</option>`).join('')}</select></div></div>` : ''}
    <div class="row" style="margin-top:8px"><button class="primary" id="re_save">修正を保存</button><button id="re_del">この記録を削除</button><button id="re_close" style="flex:0 1 80px">閉じる</button></div></div>`;
  $('#recEdit').scrollIntoView({block: 'nearest'});
  const done = msg => { save(); renderAll(); openProduct(pid); flash('#listStatus', msg); };
  $('#re_close').onclick = () => { $('#recEdit').innerHTML = ''; };
  $('#re_save').onclick = () => {
    const na = $('#re_t').value === '取扱なし', price = na ? null : Number($('#re_p').value);
    if (!na && !price) { alert('価格を入力（見当たらない商品は区分を「取扱なし」に）'); return; }
    const ch = {price, type: na ? '' : $('#re_t').value, avail: na ? '取扱なし' : '販売'};
    if (isObs) { Object.assign(o, ch, {edited: true}); const d = $('#re_d').value; if (d) { o.date = d; o.fy = fyOf(d); } o.sid = $('#re_s').value || o.sid; }
    else D.recx[key] = {...(D.recx[key] || {}), ...ch};
    done('記録を修正した');
  };
  $('#re_del').onclick = () => {
    if (!confirm('この記録を削除する？')) return;
    if (isObs) D.obs.splice(D.obs.indexOf(o), 1); else D.recx[key] = {del: 1};
    done('記録を削除した');
  };
}
function renderHiddenProds() {
  const pm = pmap(), hid = Object.values(pm).filter(p => p.hidden), mg = Object.keys(D.merge).filter(k => pm[k]);
  $('#hiddenProds').innerHTML = (hid.length || mg.length) ? hid.map(p => `<div class="prod" style="align-items:center"><div style="flex:1">${esc(p.n)}<div class="muted">非表示</div></div><button data-pshow="${esc(p.id)}">再表示</button></div>`).join('') +
    mg.map(k => `<div class="prod" style="align-items:center"><div style="flex:1">${esc(pm[k].n)}<div class="muted">→「${esc((pm[mergedTo(k)] || {}).n || '')}」に統合</div></div><button data-unmerge="${esc(k)}">統合を解除</button></div>`).join('') : '<div class="muted">なし</div>';
}
$('#hiddenProds').addEventListener('click', e => {
  const s = e.target.closest('[data-pshow]'); if (s) { D.prodx[s.dataset.pshow].hidden = false; save(); renderAll(); return; }
  const u = e.target.closest('[data-unmerge]'); if (u) { delete D.merge[u.dataset.unmerge]; save(); renderAll(); }
});
$('#dlgClose').onclick = () => $('#dlg').close();

// ---------- 初期データ・バックアップ
const readJSON = f => new Promise((ok, ng) => { const fr = new FileReader(); fr.onload = () => { try { ok(JSON.parse(fr.result)); } catch (e) { ng(e); } }; fr.readAsText(f); });
$('#seedFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try { let d = await readJSON(f);
    if (d.price_records && d.stores && d.products) d = {  // seed_data.zip 版の形式にも対応
      stores: d.stores.map(s => ({id: s.store_id, n: s.name})),
      products: d.products.map(p => ({id: p.product_id, n: p.name, c: p.category || '未分類', u: p.unit_label || '1個'})),
      records: d.price_records.map(r => [r.fiscal_year, r.product_id, r.store_id, r.price_yen, r.price_type || '', r.availability, r.unit_qty, r.status === '前年度値の流用' ? 1 : 0, r.note || ''])};
    if (!d.stores || !d.products || !d.records) throw new Error('形式が違う（価格ウォッチの seed.json を選択）'); D.seed = d; save(); loadSeed(d); renderAll(); }
  catch (err) { $('#seedInfo').textContent = '読み込めない：' + err.message; }
});
$('#exportBtn').onclick = () => {
  const out = {...D, key: undefined, seed: undefined, exported: new Date().toISOString()};
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(out)], {type: 'application/json'}));
  a.download = `price-watch-backup-${TODAY}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  D.lastExport = new Date().toISOString(); D.obsAtExport = D.obs.length; save(); renderNag();
  flash('#bkStatus', `書き出した（店頭記録 ${D.obs.length}件）`);
};
$('#importFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const b = await readJSON(f), seen = new Set(D.obs.map(o => o.ts + o.pid + o.sid));
    const add = (b.obs || []).filter(o => !seen.has(o.ts + o.pid + o.sid));
    D.obs.push(...add); Object.assign(D.prodx, b.prodx || {}); Object.assign(D.geo, b.geo || {}); for (const k in (b.alias || {})) D.alias[k] = {...(D.alias[k] || {}), ...b.alias[k]}; D.flyer.push(...(b.flyer || []));
    for (const s of (b.storeAdd || [])) if (!D.storeAdd.some(x => x.id === s.id)) D.storeAdd.push(s);
    Object.assign(D.storex, b.storex || {}); Object.assign(D.recx, b.recx || {}); Object.assign(D.merge, b.merge || {}); buildStores();
    save(); renderAll(); flash('#bkStatus', `読み込んだ（追加 ${add.length}件）`);
  } catch (err) { flash('#bkStatus', '読み込めない：' + err.message); }
});

// ---------- タブ・起動
document.querySelectorAll('nav button').forEach(b => b.onclick = () => {
  document.querySelectorAll('nav button').forEach(x => x.setAttribute('aria-current', x === b));
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('on', v.id === 'v-' + b.dataset.v)); scrollTo(0, 0);
});
function renderAll() {
  renderStores(); renderQuick(); renderList(); renderSale(); renderNetCats(); renderHiddenProds(); renderNag();
  $('#seedInfo').textContent = P.length ? `読み込み済み：店舗 ${SEED_S.length}・商品 ${P.length}・価格記録 ${R.length}件` : '未読み込み。配布された seed.json を選択';
  $('#state').textContent = `店頭記録 ${D.obs.length}件${D.key ? '' : '・AI未設定'}`;
}
(async () => {
  if (D.seed) loadSeed(D.seed);
  else { try { const r = await fetch('seed.json'); if (r.ok) loadSeed(await r.json()); } catch (e) {} }
  renderAll();
  if (!P.length) document.querySelector('nav button[data-v=set]').click();
  else if (Object.keys(D.geo).length) locate(false);
})();
}
