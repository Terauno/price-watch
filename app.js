'use strict';
{
const APP_VER = 'Rev.0.1b18';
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

// ---------- 税と単位（価格は税抜で持ち、税込は設定の税率で計算して脇に出す）
D.tax = Object.assign({red: 8, std: 10}, D.tax || {});
D.taxCls = D.taxCls || {};
const FOOD_RE = /食|調味|油|飲料|菓子|肉|魚|野菜|果物|米|パン|乳|麺|冷凍|インスタント|惣菜/;
const taxClsOf = c => D.taxCls[c] || (FOOD_RE.test(c || '') && !/酒/.test(c || '') ? 'red' : 'std');
const rateOf = (c, cls) => Number((cls || taxClsOf(c)) === 'red' ? D.tax.red : D.tax.std) || 0;
const inTax = (ex, r) => ex == null || ex === '' ? null : Math.round(Number(ex) * (100 + r)) / 100;
const exFrom = (v, r) => v == null || v === '' ? null : Math.round(Number(v) * 100 / (100 + r));
// AIの読み取り結果から税抜価格を得る（本体価格 → 税込から逆算 → 旧形式の price は税込扱い）
function exOf(j, cat) {
  if (!j) return null;
  if (j.price_ex != null && j.price_ex !== '') return Number(j.price_ex);
  const r = Number(j.tax_rate) || rateOf(cat);
  if (j.price_in != null && j.price_in !== '') return exFrom(j.price_in, r);
  if (j.price != null && j.price !== '') return exFrom(j.price, r);
  return null;
}
const PB_HINT = 'PB品（ストアブランド：トップバリュ、みなさまのお墨付き、セブンプレミアム、くらしモア等）ならtrue';
// 比較単位：ロールは長さが巻き方で変わるため使わない（総長さ m で比べる）
const AMT_U = ['g', 'kg', 'ml', 'L', '個', '枚', '本', 'm', '食', '袋', 'パック'];
function parseU(u) {
  const m = String(u ?? '').normalize('NFKC').trim().match(/^(\d*\.?\d*)\s*(kg|g|ml|l|個|枚|本|m|食|袋|パック|ロール|セット|尾|組)/i); if (!m) return null;
  let n = Number(m[1] || 1), d = m[2].toLowerCase(); if (d === 'kg') { n *= 1000; d = 'g'; } else if (d === 'l') { n *= 1000; d = 'ml'; }
  return n > 0 ? {n, d} : null;
}
const fmtU = ({n, d}) => d === 'g' && n >= 1000 ? n / 1000 + 'kg' : d === 'ml' && n >= 1000 ? n / 1000 + 'L' : n + d;
// 内容量に合わせて切りのいい比較単位を提案（例 1200g→100g、20g→10g、2000g→1kg、400枚→100枚、6食→1食）
function proposeU(total, d) {
  if (!d) return '1個'; if (['個', '食', '袋', 'パック', '本', 'セット', '尾', '組'].includes(d) || !total) return '1' + d;
  const nice = [1, 10, 50, 100, 1000].filter(b => total / b >= 2); return fmtU({n: nice.length ? nice[nice.length - 1] : 1, d});
}
function unitChoices(d, cur) {
  const base = {g: ['10g', '50g', '100g', '1kg'], ml: ['10ml', '100ml', '1L'], 枚: ['1枚', '10枚', '100枚'], m: ['1m', '10m', '100m']}[d] || ['1' + d];
  return [...new Set([cur, ...base].filter(Boolean))];
}
// 内容量（例 1200 g）を比較単位（例 100g）あたりの数量（例 12）に直す。次元が違えば null
function qtyOf(amt, amtU, u) { const a = parseU(String(amt ?? '') + (amtU || '')), t = parseU(u); if (!amt || !a || !t || a.d !== t.d) return null; return Math.round(a.n / t.n * 1e4) / 1e4; }
function convQty(q, fromU, toU) { const f = parseU(fromU), t = parseU(toU); if (!f || !t || f.d !== t.d) return null; return Math.round((q || 1) * f.n / t.n * 1e4) / 1e4; }
const up1 = v => v == null ? null : Math.round(v * 10) / 10;
const idOf = (c, j = {}) => ({maker: c.maker || '', brand: c.brand || '', variant: c.variant || '', form: c.form || '', jan: j.jan || '', tag: j.tag_name || ''});


// ---------- 品の識別（後から「何だったか」で悩まないよう、構造化して残す）
const FORMS = ['', '本体', 'つめかえ', '個包装', 'その他'];
const FORM_RE = /日用|ドラッグ|洗剤|消耗|その他/;
const ID_HINT = '"maker":メーカー名またはnull,"brand":ブランド・シリーズ名（例：アタックZERO、サトウのごはん）またはnull,"variant":種類・味・香り・用途（例：部屋干し、ドラム式専用、中濃、減塩）またはnull,"form":"本体","つめかえ","個包装","その他"のいずれかまたはnull,"jan":棚札や商品に印字されたJAN（13桁か8桁の数字）またはnull';
function fullName(r) {
  const mk = r.maker || '', br = r.brand || '';
  const parts = [br && mk && br.includes(mk) ? '' : mk, br, r.variant || '', r.form && r.form !== '本体' ? (r.form === 'つめかえ' ? 'つめかえ用' : r.form) : '', r.amt ? r.amt + (r.amtU || '') : ''].filter(Boolean);
  return parts.length >= 2 ? parts.join(' ') : (r.item || parts.join(' ') || '');
}
function itemKey(r) {
  if (r.jan) return 'J' + r.jan;
  if ((r.brand || r.maker) && r.amt) return normTag([r.brand || r.maker, r.variant || '', r.form || '', r.amt, r.amtU || ''].join('|'));
  return normTag((r.brand || '') + (r.item || ''));
}
function missingOf(c, cat) {
  const m = []; if (!(c.brand || c.maker)) m.push('ブランド'); if (!c.amt) m.push('内容量'); if (FORM_RE.test(cat || '') && !c.form) m.push('形態'); return m;
}

// ---------- 縮小画像（棚札・商品の確認用。IndexedDB に保存し、品ごとの最新と要確認分だけ残す）
let TDBP = null;
const tdb = () => TDBP ||= new Promise((res, rej) => { const q = indexedDB.open('pw_thumbs', 1); q.onupgradeneeded = () => q.result.createObjectStore('t'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
const tx = async (mode, fn) => { const db = await tdb(); return new Promise((res, rej) => { const t = db.transaction('t', mode), s = t.objectStore('t'), r = fn(s); t.oncomplete = () => res(r?.result); t.onerror = () => rej(t.error); }); };
const tput = (k, v) => tx('readwrite', s => s.put(v, k));
const tget = k => tx('readonly', s => s.get(k));
const tdel = k => tx('readwrite', s => s.delete(k));
const tkeys = () => tx('readonly', s => s.getAllKeys());
async function shrinkThumb(blob, w = 240) {
  const bmp = await createImageBitmap(blob), k = Math.min(1, w / bmp.width), c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close?.();
  const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .6)); c.width = c.height = 0; return b;
}
async function keepThumb(key, blob, w) { if (D.thumbOff || !blob) return null; try { await tput(key, await shrinkThumb(blob, w)); return key; } catch (e) { return null; } }
// 180日を過ぎたもの、品ごとの最新でも要確認でもないもの、参照されていないものを消す
async function pruneThumbs() {
  try {
    const keys = await tkeys(); if (!keys.length) return;
    const lim = new Date(Date.now() - 180 * 864e5).toISOString().slice(0, 10), newest = {}, keep = new Set();
    for (const o of D.obs) if (o.thumb && (o.date || '') >= lim) { const g = o.pid + '|' + itemKey(o); if (!newest[g] || o.ts > newest[g].ts) newest[g] = o; if (o.low) keep.add(o.thumb); }
    for (const g in newest) keep.add(newest[g].thumb);
    for (const k of keys) if (!keep.has(k)) await tdel(k);
  } catch (e) {}
}
async function renderThumbInfo() {
  const el = $('#thumbInfo'); if (!el) return;
  try { const keys = await tkeys(); let n = 0; for (const k of keys) n += (await tget(k))?.size || 0; el.textContent = `保存中の画像：${keys.length}枚・約${Math.round(n / 1024)}KB`; } catch (e) { el.textContent = '画像の保存領域を使えない'; }
}
async function showThumb(k, el) {
  const b = await tget(k).catch(() => null);
  el.innerHTML = b ? `<div class="card recx" style="text-align:center"><img src="${URL.createObjectURL(b)}" style="max-width:100%;border-radius:8px" alt="記録時の棚札・商品"><div class="row" style="margin-top:6px"><button data-thclose>閉じる</button></div></div>` : '<div class="muted">画像は保存されていない（期限切れか削除済み）</div>';
  el.querySelector('[data-thclose]')?.addEventListener('click', () => { el.innerHTML = ''; });
}

// 価格・内容量・比較単位の入力欄（店頭記録・かざして読み取りで共用）
function puBlock(x, j, p, prev) {
  const cat = p?.c, rate = Number(j.tax_rate) || rateOf(cat), ex = exOf(j, cat);
  const amt = j.total_qty ?? prev?.amt ?? '', amtU0 = j.qty_unit || prev?.amtU || '';
  const ad = parseU('1' + amtU0)?.d, pu = parseU(p?.u);
  const u0 = p && pu && (!amt || pu.d === ad) ? p.u : amt && ad ? proposeU(parseU(amt + amtU0)?.n, ad) : (p?.u || '1個');
  const amtU = amtU0 || (pu && ['g', 'ml'].includes(pu.d) ? pu.d : '個');
  const us = AMT_U.includes(amtU) ? AMT_U : [amtU, ...AMT_U];
  const pb = (j.pb ?? prev?.pb) ? 'checked' : '';
  return `<div class="row"><div><label for="${x}Ex">価格（税抜・円）</label><input id="${x}Ex" inputmode="decimal" value="${esc(ex ?? '')}"></div><div><label for="${x}In">税込（${rate}%）</label><input id="${x}In" inputmode="decimal" value="${esc(ex != null ? inTax(ex, rate) : '')}"></div><div><label for="${x}Type">区分</label><select id="${x}Type">${typeOpts(j.price_type)}</select></div></div>
  <div class="row"><div><label for="${x}Amt">内容量（合計）</label><input id="${x}Amt" inputmode="decimal" value="${esc(amt)}" placeholder="例 200g×6 → 1200"></div><div style="flex:0 1 90px"><label for="${x}AmtU">単位</label><select id="${x}AmtU">${us.map(u => `<option ${u === amtU ? 'selected' : ''}>${esc(u)}</option>`).join('')}</select></div><div style="flex:0 1 90px;align-self:flex-end"><label class="hvauto" style="color:var(--ink);font-size:14px;min-height:44px"><input type="checkbox" id="${x}Pb" ${pb}>PB品</label></div></div>
  <div class="row"><div><label for="${x}Mk">メーカー</label><input id="${x}Mk" value="${esc(j.maker || '')}" placeholder="例：花王"></div><div><label for="${x}Br">ブランド・シリーズ</label><input id="${x}Br" value="${esc(j.brand || '')}" placeholder="例：アタックZERO"></div></div>
  <div class="row"><div><label for="${x}Vr">種類・味・香り</label><input id="${x}Vr" value="${esc(j.variant || '')}" placeholder="例：部屋干し、中濃"></div><div style="flex:0 1 120px"><label for="${x}Fm">形態</label><select id="${x}Fm">${FORMS.map(f => `<option value="${f}" ${f === (j.form || '') ? 'selected' : ''}>${f || '—'}</option>`).join('')}</select></div></div>
  <div id="${x}Nm" style="margin-top:4px"></div><div id="${x}Miss"></div>
  <label for="${x}U">比較単位（候補をタップ／直接入力も可）</label><div class="row" id="${x}Uc" style="flex-wrap:wrap;gap:6px">${unitChoices(ad || pu?.d || '個', u0).map(u => `<button type="button" class="chip" data-u="${esc(u)}" aria-pressed="${u === u0}">${esc(u)}</button>`).join('')}<input id="${x}U" value="${esc(u0)}" style="flex:0 1 100px"></div>
  <div id="${x}Up" style="margin-top:4px"></div>`;
}
function bindPU(x, rate, prev, opt = {}) {
  const g = s => $('#' + x + s);
  const upd = () => {
    const c = getPU(x, prev), nm = fullName(c), miss = missingOf(c, opt.cat);
    g('Nm').innerHTML = nm ? `記録名：<b>${esc(nm)}</b>` : '';
    g('Miss').innerHTML = miss.length ? `<div style="border:2px solid var(--red);border-radius:8px;padding:6px 8px;margin-top:6px">未読：<b>${miss.join('・')}</b>。後で「何だったか」とならないよう、ここで埋める${opt.add ? '<div class="row" style="margin-top:6px"><button id="hvAdd">パッケージを映して追加読み取り</button></div>' : ''}</div>` : '';
    const ex = Number(g('Ex').value), u = g('U').value.trim(), q = qtyOf(g('Amt').value, g('AmtU').value, u) ?? prev?.qty ?? 1;
    const up = ex && q ? ex / q : null, pu = prev && prev.price != null ? prev.price / (prev.qty || 1) : null;
    g('Up').innerHTML = up != null ? `単価 <b>${yen(up1(up))}円</b>／${esc(u)}（税抜）${pu != null ? `　前回 ${yen(up1(pu))}円 <b style="color:${up < pu ? 'var(--ok)' : up > pu ? 'var(--red)' : 'inherit'}">${up > pu ? '+' : ''}${yen(up1(up - pu))}</b>` : ''}` : '';
  };
  g('Ex').oninput = () => { const v = g('Ex').value; g('In').value = v ? inTax(v, rate) : ''; upd(); };
  g('In').oninput = () => { const v = g('In').value; g('Ex').value = v ? exFrom(v, rate) : ''; upd(); };
  g('Amt').oninput = upd; g('AmtU').onchange = upd;
  for (const k of ['Mk', 'Br', 'Vr']) g(k).oninput = upd; g('Fm').onchange = upd;
  g('U').oninput = () => { g('Uc').querySelectorAll('[data-u]').forEach(b => b.setAttribute('aria-pressed', b.dataset.u === g('U').value.trim())); upd(); };
  g('Uc').querySelectorAll('[data-u]').forEach(b => b.onclick = () => { g('U').value = b.dataset.u; g('U').oninput(); });
  upd();
}
function getPU(x, prev) {
  const g = s => $('#' + x + s), na = g('Type').value === '取扱なし', u = g('U').value.trim() || '1個';
  const amt = Number(g('Amt').value) || null, amtU = amt ? g('AmtU').value : null;
  return {na, price: na ? null : Number(g('Ex').value) || null, priceIn: na ? null : Number(g('In').value) || null, type: na ? '' : g('Type').value, avail: na ? '取扱なし' : '販売',
    u, amt, amtU, qty: qtyOf(amt, amtU, u) ?? prev?.qty ?? 1, pb: g('Pb').checked,
    maker: g('Mk').value.trim(), brand: g('Br').value.trim(), variant: g('Vr').value.trim(), form: g('Fm').value};
}

function allRecs() {
  const a = [];
  R.forEach((r, i) => { const k = 'r' + i, x = D.recx[k]; if (x?.del) return;
    a.push({key: k, fy: +r[0], pid: r[1], sid: r[2], price: r[3], type: r[4], avail: r[5], qty: r[6], carried: !!r[7], note: r[8], date: '', src: 'Excel移行', ...(x || {}), edited: !!(x && ('price' in x || 'type' in x || 'avail' in x))}); });
  for (const o of D.obs) a.push({...o, key: 'o' + o.ts, carried: false, avail: o.avail || '販売'});
  // 数量は「記録時の比較単位」あたりの数。現在の比較単位に換算する（単位を変えても過去の単価が正しく出る）
  const qo = D.qty || {}, pm = pmap(), P0 = new Map(P.map(p => [p.id, p.u]));
  for (const r of a) {
    const o = r.pid; r.pid = mergedTo(o);
    if (!r.qtyU) { const v = qo[o + '|' + r.sid]; if (v) { r.qty = v; r.qtyU = pm[o]?.u; } else r.qtyU = r.src === 'Excel移行' ? (P0.get(o) || pm[o]?.u) : pm[o]?.u; }
    const c = convQty(r.qty || 1, r.qtyU, pm[r.pid]?.u); if (c != null) r.qty = c;
  }
  return a;
}
function latest() {
  const m = {}, rank = x => x.fy * 1e5 + (x.carried ? 0 : 5e4) + (x.date ? Number(x.date.replace(/-/g, '')) % 1e4 : 0);
  for (const r of allRecs()) { const k = r.pid + '|' + r.sid, o = m[k]; if (!o || rank(r) >= rank(o)) m[k] = r; }
  return m;
}
// メーカー品とPB品を分けた最新値（キー：商品|店|M または PB）
// 同じ店・同じ区分に銘柄が複数あれば、各銘柄の最新値のうち最新年度で単価が最も安いものを代表にする
function latestTier() {
  const it = {}, rank = x => x.fy * 1e5 + (x.carried ? 0 : 5e4) + (x.date ? Number(x.date.replace(/-/g, '')) % 1e4 : 0);
  for (const r of allRecs()) { const k = r.pid + '|' + r.sid + '|' + (r.pb ? 'PB' : 'M') + '|' + itemKey(r), o = it[k]; if (!o || rank(r) >= rank(o)) it[k] = r; }
  // 代表の決め方：最新年度 → 実測があれば前年流用は除外 → 最新の実測から90日以内の銘柄 → その中で単価が最も安いもの
  const m = {}, gs = {}, upr = r => r.price == null ? 1e12 : r.price / (r.qty || 1);
  for (const k in it) { const t = k.split('|').slice(0, 3).join('|'); (gs[t] ||= []).push(it[k]); }
  for (const t in gs) {
    const fy = Math.max(...gs[t].map(r => r.fy)); let c = gs[t].filter(r => r.fy === fy);
    if (c.some(r => !r.carried)) c = c.filter(r => !r.carried);
    const nd = c.map(r => r.date || '').sort().pop();
    if (nd) { const lim = new Date(new Date(nd).getTime() - 90 * 864e5).toISOString().slice(0, 10); c = c.filter(r => !r.date || r.date >= lim); }
    m[t] = c.reduce((a, b) => upr(b) < upr(a) ? b : a);
  }
  return m;
}
function saveObs(o) { if (OK_STORE) OK_T = Date.now(); D.obs.push({avail: '販売', ...o, date: TODAY, fy: CUR_FY, ts: o.ts || Date.now()}); save(); renderAll(); }
let SCAN_BLOB = null;   // 写真から読み取った画像（記録時に縮小して残す）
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

// ---------- 店の選択を先に済ませる（前回の店のまま記録してしまう事故を防ぐ）
// 起動のたびに店は未選択から始まる。選んでから2時間、記録するたびに延長。30分以上アプリを離れたら選び直し
let OK_STORE = null, OK_T = 0, HID_T = 0;
const storeOK = () => !!D.store && OK_STORE === D.store && Date.now() - OK_T < 2 * 36e5;
function okStore(sid) { OK_STORE = sid; OK_T = Date.now(); }
function renderGate() {
  const ok = storeOK();
  $('#inputCard').classList.toggle('locked', !ok);
  $('#lockMsg').innerHTML = ok ? '' : '<b>先に①で「いまの店」を選ぶ。</b>選ぶまで記録・AI読み取りは使えない';
  $('#storeGate').innerHTML = ok ? `選択中：<b>${esc(sname(D.store))}</b>（${hhmm(OK_T)}から）` : '';
}
function needStore() {
  if (storeOK()) return false;
  if (D.store && OK_STORE !== D.store) D.store = null;
  renderStores(); renderGate(); flash('#geoStatus', '先に「いまの店」を選ぶ');
  $('#storeChips').scrollIntoView({behavior: 'smooth', block: 'center'}); return true;
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { HID_T = Date.now(); return; }
  if (HID_T && Date.now() - HID_T > 30 * 60000) { OK_STORE = null; D.store = null; renderStores(); renderQuick(); renderGate(); flash('#geoStatus', '時間が空いたので、店を選び直す'); }
});
setInterval(() => { if (!storeOK() && OK_STORE) { OK_STORE = null; D.store = null; renderStores(); renderQuick(); renderGate(); } }, 60000);

function renderStores(nearIds = storeOK() ? [] : geoSuggest) {   // 未選択の間はGPSの提案（緑枠）を出し続ける
  $('#storeChips').innerHTML = S.map(s => `<button class="chip ${nearIds.includes(s.id) ? 'near' : ''}" data-s="${esc(s.id)}" aria-pressed="${s.id === D.store && storeOK()}">${esc(s.n)}</button>`).join('') + '<button class="chip add" id="addStoreChip">＋新しい店</button>';
  $('#flyerStore').innerHTML = '<option value="">（AIに判定させる）</option>' + S.map(s => `<option value="${esc(s.id)}">${esc(s.n)}</option>`).join('');
  $('#geoList').innerHTML = S.map(s => { const g = D.geo[s.id]; return `<div class="prod" data-sid="${esc(s.id)}" style="align-items:center;flex-wrap:wrap"><span class="hd" data-sdrag aria-label="並べ替え">≡</span><div style="flex:1">${esc(s.n)}<div class="muted">${g ? `位置：登録済み（半径${g.r}m）` : '位置：未登録'}</div></div><div class="row" style="flex:0 1 auto;margin:0"><button data-sren="${esc(s.id)}">名前</button>${g ? `<button data-ungeo="${esc(s.id)}">位置を解除</button>` : ''}<button data-shide="${esc(s.id)}">非表示</button></div></div>`; }).join('');
  const hid = SALL.filter(s => D.storex[s.id]?.hidden);
  $('#hiddenStores').innerHTML = hid.length ? '<p class="muted" style="margin:10px 0 2px">非表示の店</p>' + hid.map(s => `<div class="prod" style="align-items:center"><div style="flex:1">${esc(s.n)}</div><button data-sshow="${esc(s.id)}">再表示</button></div>`).join('') : '';
}
$('#storeChips').addEventListener('click', e => {
  if (e.target.closest('#addStoreChip')) {
    const n = prompt('新しい店の名前（例：西友 大船店）'); const id = addStore(n); if (!id) return;
    D.store = id; okStore(id); const here = geoFresh() ? geoPending : null; geoPending = null; geoSuggest = [];
    save(); renderStores(); renderQuick();
    if (here && confirm(`いまの場所を「${sname(id)}」の位置として登録する？（次回から自動選択）`)) { regGeo(id, here); save(); renderStores(); }
    else if (!here && confirm(`「${sname(id)}」を追加した。いまこの店にいるなら、現在地を店の位置として登録する？`)) {
      navigator.geolocation?.getCurrentPosition(pos => { regGeo(id, {lat: pos.coords.latitude, lng: pos.coords.longitude}); save(); renderStores(); }, () => flash('#geoStatus', '位置情報を取得できない。店は追加済み'), {enableHighAccuracy: true, timeout: 15000});
    } else flash('#geoStatus', `「${sname(id)}」を追加して選択`);
    return;
  }
  const b = e.target.closest('[data-s]'); if (!b) return;
  const sid = b.dataset.s; D.store = sid; okStore(sid);
  if (geoSuggest.length && !geoSuggest.includes(sid)) {
    // GPSの提案と違う店を選んだ：提案と覚えた場所は捨てる（位置は登録しない）
    geoPending = null; geoSuggest = []; flash('#geoStatus', `GPSの提案を取り消し、${sname(sid)}を選択`);
  } else if (geoFresh()) {
    const here = geoPending; geoPending = null;
    if (confirm(`いまの場所を「${sname(sid)}」の位置として登録する？（次回から自動選択）`)) regGeo(sid, here); else flash('#geoStatus', '位置は登録しなかった');
  } else { geoPending = null; geoSuggest = []; flash('#geoStatus', ''); }
  save(); renderStores(); renderQuick(); renderGate();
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
    if (near.length === 1) { renderStores(geoSuggest); flash('#geoStatus', `${near[0].s.n}と判定（約${Math.round(near[0].d)}m、精度±${acc}m）。この店でよければ緑枠の店をタップして開始`); }
    else if (near.length > 1) { renderStores(geoSuggest); flash('#geoStatus', `近くに${near.length}店舗（緑枠）。どちらか選択`); }
    else { geoPending = {...here, t: Date.now()}; renderStores(); flash('#geoStatus', `登録済みの店が近くにない（精度±${acc}m）。いまいる店を選ぶか「＋新しい店」で追加すると、この場所を登録できる（3分以内）`); }
  }, err => flash('#geoStatus', '位置情報を取得できない：' + (err.code === 1 ? '許可が必要（ブラウザの設定で位置情報を許可）' : err.message)), {enableHighAccuracy: true, timeout: 15000, maximumAge: 30000});
}
$('#geoBtn').onclick = () => locate(true);

// ---------- AI（Gemini）
const CFG0 = {still: 300, gap: 2500, auto: 2000, rcWait: 1500, res: 1200};
D.cfg = {...CFG0, ...(D.cfg || {})};
if ((D.cfgVer || 0) < 2) { if (D.cfg.still === 500) D.cfg.still = 300; if (D.cfg.res === 1000) D.cfg.res = 1400; D.cfgVer = 2; }   // 既定値の変更を反映
if (D.cfgVer < 3) { if (D.cfg.res === 1400) D.cfg.res = 1200; D.cfgVer = 3; }   // b12：送信量を減らして判定を速く
D.ai = Object.assign({fast: {model: '', think: 'minimal'}, deep: {model: '', think: 'low'}}, D.ai || {});
if (D.model && !D.ai.fast.model) D.ai.fast.model = D.model;   // 旧設定からの引き継ぎ
let LAST_MS = 0, LAST_INFO = null, LAST_USE = null;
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
async function callModel(model, parts, think, signal) {
  const gen = {responseMimeType: 'application/json'};
  if (think && think !== 'auto' && !NOTHINK.has(model)) gen.thinkingConfig = {thinkingLevel: think};
  countUse(model);
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST', headers: {'Content-Type': 'application/json', 'x-goog-api-key': D.key},
    body: JSON.stringify({contents: [{role: 'user', parts}], generationConfig: gen}), signal
  });
  let j = {}; try { j = await res.json(); } catch (e) {}
  if (!res.ok) {
    // 考える量の指定に非対応のモデルは、指定を外してやり直す
    if (res.status === 400 && gen.thinkingConfig && /think/i.test(j.error?.message || '')) { NOTHINK.add(model); return callModel(model, parts, 'auto', signal); }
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
  LAST_USE = j.usageMetadata || null;
  const c = j.candidates?.[0];
  const t = (c?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('');
  if (!t) throw new Error(`応答が空（${c?.finishReason || j.promptFeedback?.blockReason || '理由不明'}）`);
  return t;
}
async function gemini(prompt, blob, kind = 'fast', opt = {}) {
  if (!D.key) throw new Error('設定でGeminiのAPIキーを登録');
  if (!D.ai[kind].model) await pickModel();
  const blobs = (Array.isArray(blob) ? blob : [blob]).filter(Boolean), kb = Math.round(blobs.reduce((a, b) => a + b.size, 0) / 1024);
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
      const t = await callModel(m, parts, m === main ? D.ai[kind].think : 'auto', opt.signal);
      LAST_MS = performance.now() - t0;
      LAST_INFO = {kb, model: m, alt: m !== main, inTok: LAST_USE?.promptTokenCount, outTok: LAST_USE?.candidatesTokenCount, thTok: LAST_USE?.thoughtsTokenCount || 0};
      try { return JSON.parse(t.replace(/^[\s\S]*?(\{[\s\S]*\})[\s\S]*$/, '$1')); }
      catch (e) {
        // 途中で切れた一覧は、読み終わっている品だけ拾う（棚まとめ用）
        if (opt.salvage) { const objs = (t.match(/\{[^{}]*\}/g) || []).map(x => { try { return JSON.parse(x); } catch (e) { return null; } }).filter(Boolean); if (objs.length) return {i: objs, partial: true}; }
        throw new Error('応答を解釈できない：' + t.slice(0, 80));
      }
    } catch (e) {
      if (e.name === 'AbortError') throw e;   // 取り消した問い合わせは別モデルで再試行しない
      last = e; tried.push(m);
      if (!(e.status === 404 || e.status === 429 || e.status === 503 || (e.status === 400 && /model|support|deprecat|not found/i.test(e.body)))) break;
    }
  }
  throw new Error(last.message + (tried.length > 1 ? `（試したモデル：${tried.join('、')}）` : `（モデル：${tried[0]}）`));
}
const secs = () => !LAST_MS ? '' : `（AI応答 ${(LAST_MS / 1000).toFixed(1)}秒${LAST_INFO ? `・送信${LAST_INFO.kb}KB・入力${LAST_INFO.inTok ?? '?'}／出力${LAST_INFO.outTok ?? '?'}${LAST_INFO.thTok ? '／思考' + LAST_INFO.thTok : ''}トークン・${LAST_INFO.alt ? '代替モデル ' : ''}${LAST_INFO.model.replace(/^gemini-/, '')}${LAST_RTT != null ? `・通信往復${(LAST_RTT / 1000).toFixed(1)}秒` : ''}` : ''}）`;
// 読み取り画面を開いた時点で通信路を作っておく（最初の判定の待ち時間を減らす）
let LAST_RTT = null;
function warmUp() { if (!D.key) return; const t0 = performance.now(); fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', {headers: {'x-goog-api-key': D.key}}).then(() => { LAST_RTT = performance.now() - t0; }).catch(() => {}); }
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
$('#photoIn').addEventListener('click', e => { if (needStore()) e.preventDefault(); });
$('#photoIn').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (needStore()) return; readPhoto(f); });
async function readPhoto(f) {
  if (!f) return;
  flash('#scanStatus', '写真を読み取り中…'); $('#scanResult').innerHTML = '';
  try {
    let {blob, code} = await shrink(f, 2400);
    const j = await gemini(`画像は日本の店舗の「レシート」か「棚札・商品」のどちらか。まず判定し、次のJSONだけを返す。
{"type":"receipt"または"tag","receipt":typeがreceiptのとき ${RC_SCHEMA}（それ以外はnull）,"tag":typeがtagのとき ${TAG_SCHEMA}（それ以外はnull）}
レシートの場合の注意：
${RC_RULES}棚札の場合：本体価格（税抜）と税込を両方読む。棚札が複数写っていれば中央に最も近いもの。
${LIST()}`, blob, 'deep');
    if (j.type === 'receipt' && j.receipt) { blob = null; applyReceipt(j.receipt); return; }
    SCAN_BLOB = blob; blob = null;
    const t = j.tag || j; t.jan = code || t.jan || null;
    if (!D.store) { flash('#scanStatus', '棚札として読み取った。「いまの店」を選んでから、もう一度読み込む'); scrollTo(0, 0); return; }
    const pm = pmap(), byJan = code && Object.values(pm).find(p => p.jan === code);
    renderScan(t, byJan?.id || (pm[t.match_id] ? t.match_id : ''));
    flash('#scanStatus', '棚札として読み取り' + (code ? '・バーコード読取済み' : '') + secs());
  } catch (err) { flash('#scanStatus', '読み取れなかった：' + err.message); }
}

function renderScan(j, pid, src = '店頭撮影') {
  const L = latest(), pm = pmap(), p = pid ? pm[pid] : null, prev = pid ? L[pid + '|' + D.store] : null;
  const opts = '<option value="">（新規商品として登録）</option>' + allProducts().map(x => `<option value="${esc(x.id)}" ${x.id === pid ? 'selected' : ''}>${esc(x.n)}</option>`).join('');
  const rate = Number(j.tax_rate) || rateOf(p?.c), ex = exOf(j, p?.c);
  $('#scanResult').innerHTML = `
  <div class="tag ${j.price_type === '特売' ? 'sale' : ''}" style="margin-top:10px">
    <div class="nm">${j.pb ? '<span class="pill">PB</span> ' : ''}${esc(j.name || '商品名不明')}</div>
    <div class="pr">${ex != null ? yen(ex) + `<small>円（税抜）　税込 ${yen(inTax(ex, rate))}円</small>` : `<small>${src === '手入力' ? '下の欄に価格を入力' : '価格を読み取れず。下で入力'}</small>`}</div>
    <div class="ft"><span>${j.total_qty ? esc(j.total_qty) + esc(j.qty_unit || '') + ' ' : ''}${esc(j.unit_price_label || '')}</span><span>${esc(sname(D.store))}${j.period ? '・' + esc(j.period) : ''}</span></div>
  </div>
  <p>${prev ? `この店の前回値：<b>${prev.price != null ? yen(prev.price) + '円' : esc(prev.avail)}</b>（税抜・${prev.fy}年度${prev.carried ? '・前年流用' : ''}）` : 'この店の記録なし（新規記録）'}</p>
  <label for="sp">商品（比較グループ）</label><select id="sp">${opts}</select>
  <div id="spNewWrap" ${pid ? 'hidden' : ''}><label for="spName">新規商品の名前（比較グループ名。例：パックごはん）</label><input id="spName" value="${src === '手入力' ? '' : esc(j.generic || j.name || '')}" placeholder="例：牛乳"></div>
  ${puBlock('sp', j, p, prev)}
  <div class="row" style="margin-top:12px"><button class="primary" id="spSave">この内容で記録</button></div>`;
  bindPU('sp', rate, prev, {cat: p?.c});
  $('#sp').onchange = () => {
    const v = $('#sp').value; if (!v) { $('#spNewWrap').hidden = false; return; }
    const c = getPU('sp', prev);
    renderScan({...j, price_ex: c.price, price_in: null, tax_rate: null, total_qty: c.amt, qty_unit: c.amtU || j.qty_unit, pb: c.pb, maker: c.maker, brand: c.brand, variant: c.variant, form: c.form, price_type: c.na ? '取扱なし' : c.type}, v, src);
  };
  $('#spSave').onclick = async () => {
    const c = getPU('sp', prev);
    if (!c.na && !c.price) { flash('#scanStatus', '価格を入力（見当たらない商品は区分を「取扱なし」に）'); return; }
    let id = $('#sp').value;
    if (!id) { const nm = $('#spName').value.trim(); if (!nm) { flash('#scanStatus', '商品を選ぶか、新規商品の名前を入力'); return; } id = 'N' + Date.now(); D.prodx[id] = {n: nm, c: '未分類', u: c.u, jan: j.jan || ''}; }
    else {
      if (j.jan && !pm[id].jan) D.prodx[id] = {...(D.prodx[id] || {}), jan: j.jan};
      if (c.u !== pm[id].u) D.prodx[id] = {...(D.prodx[id] || {}), u: c.u};
    }
    const ts = Date.now(), th = src === '手入力' ? null : await keepThumb('t' + ts, SCAN_BLOB, 320); SCAN_BLOB = null;
    saveObs({pid: id, sid: D.store, price: c.price, priceIn: c.priceIn, type: c.type, avail: c.avail, qty: c.qty, qtyU: c.u, amt: c.amt, amtU: c.amtU, pb: c.pb, ...idOf(c, j), low: missingOf(c, pmap()[id]?.c).length > 0, thumb: th, src, item: src === '手入力' ? '' : (j.name || ''), note: j.period ? '期間 ' + j.period : ''});
    $('#scanResult').innerHTML = '<p class="pill ok" style="font-size:15px;padding:6px 12px">記録した</p>';
  };
}

function manual(pid) {
  if (!D.store) { flash('#scanStatus', '先に「いまの店」を選択'); scrollTo(0, 0); return; }
  const p = pid ? pmap()[pid] : null;
  document.querySelector('nav button[data-v=shop]').click();
  renderScan({name: p ? p.n : '手入力', price_type: '通常'}, pid || '', '手入力');
  flash('#scanStatus', '');
  $('#scanResult').scrollIntoView({behavior: 'smooth', block: 'start'});
  setTimeout(() => $('#spEx')?.focus(), 400);
}
$('#manualBtn').onclick = () => { if (!needStore()) manual(''); };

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
const setMsg = t => { $('#hvMsg').textContent = t; placeSnap(); };
// 送った画像の表示は、案内文のすぐ下に置く（案内文が何行になっても重ならない）
function placeSnap() { const s = $('#hvSnap'); if (!s || s.hidden) return; s.style.top = Math.round($('#hvMsg').getBoundingClientRect().bottom + 8) + 'px'; }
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
// ---------- AIに送った画像を小さく表示（何を送ったか・送れたか・判定中かが分かるように）
const SNAP = {url: null, t: null, t0: 0};
function showSnap(blob, label, run) {
  if (SNAP.url) URL.revokeObjectURL(SNAP.url);
  SNAP.url = URL.createObjectURL(blob); $('#hvSnap img').src = SNAP.url; $('#hvSnap').hidden = false; snapCap(label, run); placeSnap();
}
function snapCap(label, run, cls = '') {
  clearInterval(SNAP.t); SNAP.t0 = Date.now(); const c = $('#hvSnap .cap'); $('#hvSnap').className = cls;
  const f = () => { c.textContent = label + (run ? ` ${Math.round((Date.now() - SNAP.t0) / 1000)}秒` : ''); }; f(); if (run) SNAP.t = setInterval(f, 500);
}
function hideSnap() { clearInterval(SNAP.t); $('#hvSnap').hidden = true; if (SNAP.url) { URL.revokeObjectURL(SNAP.url); SNAP.url = null; } }

function resetSession(reason) {
  camOn(); hideSnap();
  H.sid++; H.calls = 0; H.frames = []; H.shelfRes = null; H.adding = false; H.acc = null; H.jan = null; H.janPid = null; H.result = null; H.tag = H.prod = false; H.lastEvidence = 0; H.stableSince = 0; H.again = false;
  clearTimeout(H.autoT); H.autoT = null;
  $('#hvSheet').innerHTML = ''; chips();
  setMsg((reason ? reason + '。' : '') + (H.shelf ? '棚まとめ：比べたい棚の段全体を映して止める' : '棚札・商品・バーコードを画面の中央に映して止める'));
}
async function tick() {
  if (H.busy) return; H.busy = true;
  try {
    const v = $('#hvVideo');
    // AI判定中は映像を流したまま解析を止める（余分な取り込み・AI呼び出しを防ぎ、発熱を抑える）。
    // バーコードだけは、端末内蔵の読み取り機能があれば軽いので続ける（判定中に商品が決まれば早く確定できる）
    if (H.pending && !H.shelf && !H.adding) {
      $('#hvState').textContent = 'AI判定中…';
      if (H.bd && !H.jan && grab(v)) { const code = await detectCode(); if (code && /^(\d{8}|\d{13})$/.test(code) && code !== H.doneJan) { H.jan = code; H.janPid = (allProducts().find(p => p.jan === code) || {}).id || null; navigator.vibrate?.(40); chips(); } }
      return;
    }
    const g = grab(v); if (!g) return;
    const now = Date.now();
    if (H.shelf) { shelfTick(g, now); return; }
    if (H.adding) { addTick(g, now); return; }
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
  const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', .75));
  H.frames.push({g, blob}); if (H.frames.length > 3) H.frames.shift();
  H.lastEvidence = now; H.stableSince = 0; H.sceneSince = now; navigator.vibrate?.(20);
  setMsg(`取り込み ${H.frames.length}枚目。AIで確認します`); ask(force);
}
// 短い項目名で答えさせ（AIが書く量を減らす）、アプリ側で元の名前に戻す
const HV_KEYS = {rc: 'is_receipt', tg: 'has_price_tag', pd: 'has_product', t: 'tag_name', n: 'name', g: 'generic', mk: 'maker', br: 'brand', v: 'variant', f: 'form', j: 'jan', pb: 'pb', px: 'price_ex', pi: 'price_in', tr: 'tax_rate', pt: 'price_type', q: 'total_qty', u: 'qty_unit', pe: 'period'};
const HV_PROMPT = `画像はスーパーの店頭で写した1枚（棚札・商品パッケージ・レシートのいずれか）。次のJSONだけを返す。キーは下の短縮名のまま。分からない値はnull。
{"rc":レシート（購入明細）ならtrue,"tg":棚札（値札）が写っていればtrue,"pd":商品パッケージが写っていればtrue,"t":棚札の商品名（印字のまま）,"n":商品名（銘柄・容量を含む）,"g":一般的な品目名（例：パックごはん、牛乳）,"mk":メーカー,"br":ブランド・シリーズ（例：アタックZERO）,"v":種類・味・香り・用途（例：部屋干し、中濃）,"f":"本体","つめかえ","個包装","その他"のいずれか,"j":印字されたJAN（数字）,"pb":PB品（トップバリュ、みなさまのお墨付き、セブンプレミアム等のストアブランド）ならtrue,"px":本体価格（税抜）,"pi":税込価格,"tr":税率（8か10）,"pt":"通常"か"特売"（赤POP・特価・本日限り・割引・二重価格表示なら特売）,"q":総内容量の数値（200g×6なら1200。増量分も含める）,"u":"g","ml","個","枚","m","食"など（トイレットペーパー等はロール数でなく総長さm）,"pe":特売期間}
棚札が複数写っていれば画像の中央に最も近いもの。`;
const expandHv = r => { const o = {}; for (const k in HV_KEYS) if (r[k] !== undefined && r[k] !== '') o[HV_KEYS[k]] = r[k]; return o; };
// 文字の近さ（2文字ずつの一致度。0〜1）
function dice(a, b) {
  a = normTag(a); b = normTag(b); if (!a || !b) return 0; if (a === b) return 1;
  const bg = s => { const m = new Map(); for (let i = 0; i < s.length - 1; i++) { const k = s.slice(i, i + 2); m.set(k, (m.get(k) || 0) + 1); } return m; };
  const A = bg(a), B = bg(b); let x = 0; for (const [k, c] of A) x += Math.min(c, B.get(k) || 0);
  return 2 * x / Math.max(1, (a.length - 1) + (b.length - 1));
}
// 商品の候補をアプリ側で出す：過去の記録（JAN・同じ品）＞品目名の一致＞名前の近さ
function localCands(j) {
  const pm = pmap(), out = {}, put = (id, sc) => { id = mergedTo(id); if (pm[id] && !pm[id].hidden && (out[id] || 0) < sc) out[id] = sc; };
  const ik = itemKey(j), jan = j.jan && String(j.jan).replace(/\D/g, '');
  for (const r of allRecs()) { if (jan && r.jan === jan) put(r.pid, 1); else if ((j.brand || j.maker) && j.total_qty && itemKey(r) === ik) put(r.pid, .97); }
  const nm = normTag(j.name), gn = normTag(j.generic);
  for (const p of allProducts()) {
    const pn = normTag(p.n); let sc = Math.max(dice(p.n, j.generic), dice(p.n, j.name) * .9);
    if (gn && pn === gn) sc = Math.max(sc, .95); else if (pn.length >= 2 && (nm.includes(pn) || gn.includes(pn))) sc = Math.max(sc, .88);
    if (sc >= .45) put(p.id, Math.min(.96, Math.round(sc * 100) / 100));   // 名前だけの一致は「過去の記録」(.97以上)より下
  }
  return Object.entries(out).map(([id, score]) => ({id, score})).sort((a, b) => b.score - a.score).slice(0, 3);
}
// 1枚ずつ読んだ結果を、同じ商品の情報として積み上げる（価格は棚札が写った最新の結果を優先）
function conflictHv(a, b) {
  if (a.jan && b.jan && String(a.jan) !== String(b.jan)) return true;
  if (a.tag_name && b.tag_name && dice(a.tag_name, b.tag_name) < .4) return true;
  if (a.brand && b.brand && dice(a.brand, b.brand) < .3) return true;
  return false;
}
function mergeHv(a, b) {
  const o = {...a};
  for (const k in b) { if (b[k] == null) continue; if (o[k] == null || o[k] === false) o[k] = b[k]; }
  if (b.has_price_tag) for (const k of ['price_ex', 'price_in', 'tax_rate', 'price_type', 'period', 'tag_name']) if (b[k] != null) o[k] = b[k];
  return o;
}
async function ask(force) {
  if (H.pending) { H.again = true; return; }
  H.pending = true; H.again = false;
  const sid = H.sid, my = H.askId = (H.askId || 0) + 1;
  H.ctrl = new AbortController();
  try {
    const wait = force ? 0 : Math.max(0, H.lastCall + D.cfg.gap - Date.now()); if (wait) await new Promise(r => setTimeout(r, wait));
    if (sid !== H.sid || !H.frames.length) return;
    H.lastCall = Date.now(); H.calls = (H.calls || 0) + 1; setMsg('AIで確認中…');
    const fr = H.frames[H.frames.length - 1];
    showSnap(fr.blob, `AIに送信・判定中（${Math.round(fr.blob.size / 1024)}KB）`, true);
    const j = expandHv(await gemini(HV_PROMPT, fr.blob, 'fast', {signal: H.ctrl.signal}));
    if (sid !== H.sid) return;
    if (j.is_receipt) { await receiptFromHover(true); return; }
    if (H.acc && conflictHv(H.acc, j)) { resetSession('別の商品を検出'); H.frames = [fr]; H.acc = j; H.lastEvidence = Date.now(); }
    else H.acc = H.acc ? mergeHv(H.acc, j) : j;
    const a = {...H.acc}; if (H.jan && !a.jan) a.jan = H.jan;
    a.candidates = localCands(a);
    H.tag = H.tag || !!j.has_price_tag; H.prod = H.prod || !!j.has_product; chips();
    if (!a.has_price_tag) {
      if (H.result && exOf(H.result.j) != null) return;                  // 価格が読めている結果は残す
      if (!(a.has_product || a.candidates.length || H.jan)) { snapCap('この画像では読めず。撮り直して再度押す', false, 'ng'); setMsg('棚札（値札）も映して止める' + secs()); return; }
      resolveHv(a); snapCap('判定済み（棚札なし）', false); setMsg('棚札が見つからない。価格を入力して記録するか、棚札を映す' + secs()); return;
    }
    resolveHv(a); snapCap('判定済み：この画像で読んだ', false, 'ok');
  } catch (e) { if (e.name !== 'AbortError' && sid === H.sid) { snapCap('送信・判定に失敗。再度押す', false, 'ng'); setMsg('読み取りエラー：' + e.message); } }
  finally { if (my === H.askId) { H.pending = false; if (H.again && sid === H.sid) ask(); } }   // 取り消された古い問い合わせは後始末しない
}
function resolveHv(j) {
  const pm = pmap(); let pid = H.janPid, how = pid ? 'バーコード' : '';
  const al = (D.alias[D.store] || {})[normTag(j.tag_name)];
  if (!pid && al && pm[al]) { pid = mergedTo(al); how = 'この店の棚札表記'; }
  const cands = (j.candidates || []).filter(c => pm[c.id]).sort((a, b) => b.score - a.score);
  if (!pid && cands[0] && cands[0].score >= .85 && !(cands[1] && cands[1].score >= .75)) { pid = cands[0].id; how = cands[0].score >= .97 ? '過去の記録' : '名前の一致'; }
  const typed = Number($('#hvEx')?.value); if (exOf(j) == null && typed) j.price_ex = typed;
  H.result = {j, pid, how, cands}; setMsg('内容を確認して確定' + secs());
  renderHv(); maybeAuto();
}
// 入力中の値を残したまま画面を描き直す
function keepHv() {
  if (!H.result || !$('#hvEx')) return;
  const c = getPU('hv'); Object.assign(H.result.j, {price_ex: c.price, price_in: null, tax_rate: null, total_qty: c.amt, qty_unit: c.amtU || H.result.j.qty_unit, pb: c.pb, maker: c.maker, brand: c.brand, variant: c.variant, form: c.form, price_type: c.na ? '取扱なし' : c.type});
}
function renderHv() {
  const pm = pmap(), r = H.result, j = r?.j || {}, pid = r ? r.pid : H.janPid;
  const prev = pid ? latest()[pid + '|' + D.store] : null, p = pid ? pm[pid] : null;
  const rate = Number(j.tax_rate) || rateOf(p?.c), ex = exOf(j, p?.c);
  const diffP = prev && prev.price != null && ex != null ? ex - prev.price : null;
  let h = `<div class="tag ${j.price_type === '特売' ? 'sale' : ''}"><div class="nm">${j.pb ? '<span class="pill">PB</span> ' : ''}${esc(p ? p.n : (j.name || j.tag_name || (H.jan ? 'バーコードを読み取った商品（未登録）' : '')))}${p && j.name && j.name !== p.n ? `<div class="muted" style="font-size:13px">${esc(j.name)}</div>` : ''}</div>`;
  h += ex != null ? `<div class="pr">${yen(ex)}<small>円（税抜）　税込 ${yen(inTax(ex, rate))}円</small></div>` : `<div class="pr"><small>${r ? '価格を読めず。下で入力' : '棚札を映すと価格を読み取り'}</small></div>`;
  h += `<div class="ft"><span>${prev && prev.price != null ? `前回 ${yen(prev.price)}円（${prev.fy}年度${prev.carried ? '・前年流用' : ''}）` : pid ? 'この店の記録なし' : ''}${diffP ? ` <b style="color:${diffP < 0 ? '#1d6b3a' : '#d7141a'}">${diffP > 0 ? '+' : ''}${yen(diffP)}円</b>` : ''}</span><span>${r?.how ? '特定：' + esc(r.how) : ''}</span></div></div>`;
  if (r && !r.pid) {
    h += `<div class="muted" style="margin:8px 0 4px">商品（比較グループ）を選択${j.tag_name ? `（棚札の表記「${esc(j.tag_name)}」はこの店で覚える）` : ''}</div><div class="row">` +
      r.cands.slice(0, 3).map(c => `<button data-cand="${esc(c.id)}">${esc(pm[c.id].n)}</button>`).join('') + `</div>
      <select id="hvSel" style="margin-top:6px"><option value="">（一覧から選ぶ／新規商品）</option>${allProducts().map(x => `<option value="${esc(x.id)}">${esc(x.n)}</option>`).join('')}</select>
      <input id="hvName" style="margin-top:6px" placeholder="新規商品の名前（比較グループ名）" value="${esc(j.generic || j.name || j.tag_name || '')}">`;
  }
  if (r) h += puBlock('hv', j, p, prev);
  // 確定ボタンは操作する手の親指側に寄せる（左手：左から 記録→同額→やり直す／右手：その逆）
  const bts = [r ? '<button class="primary big2" id="hvRec">記録</button>' : '<button class="big2" id="hvManual">価格を入力</button>', prev && prev.price != null ? '<button class="big2" id="hvSame">同額で確認</button>' : '', '<button id="hvReset" style="flex:0 1 110px;white-space:nowrap">やり直す</button>'].filter(Boolean);
  if (D.hand === 'right') bts.reverse();
  h += `<div class="row" style="margin-top:10px">${bts.join('')}</div><div id="hvAutoMsg" class="muted"></div>`;
  $('#hvSheet').innerHTML = h;
  if (r) { camOff(); bindPU('hv', rate, prev, {cat: p?.c, add: true}); }
  $('#hvSheet').querySelectorAll('[data-cand]').forEach(b => b.onclick = () => { keepHv(); H.result.pid = b.dataset.cand; H.result.how = '選択'; renderHv(); });
  $('#hvSel')?.addEventListener('change', e => { if (e.target.value) { keepHv(); H.result.pid = e.target.value; H.result.how = '選択'; renderHv(); } });
  $('#hvSame')?.addEventListener('click', () => commit(true));
  $('#hvManual')?.addEventListener('click', () => { H.result = {j: {}, pid: H.janPid, how: H.janPid ? 'バーコード' : '', cands: []}; renderHv(); setMsg('価格を入力して記録'); setTimeout(() => $('#hvEx')?.focus(), 100); });
  $('#hvRec')?.addEventListener('click', () => commit(false));
  $('#hvReset').onclick = () => { H.doneThumb = null; H.doneJan = null; resetSession(''); };
}
function maybeAuto() {
  const r = H.result; if (!D.autoConfirm || !r?.pid || !['バーコード', 'この店の棚札表記', '過去の記録'].includes(r.how)) return;
  const prev = latest()[r.pid + '|' + D.store];
  if (!prev || prev.price == null || exOf(r.j, pmap()[r.pid]?.c) !== prev.price) return;
  let n = (D.cfg.auto / 1000).toFixed(1); $('#hvAutoMsg').textContent = `前回と同額。${n}秒後に自動で記録（画面に触れると取消）`;
  const cancel = () => { if (!H.autoT) return; clearTimeout(H.autoT); H.autoT = null; const m = $('#hvAutoMsg'); if (m) m.textContent = '自動記録を取り消した'; };
  $('#hover').addEventListener('pointerdown', cancel, {once: true});
  H.autoT = setTimeout(() => { $('#hover').removeEventListener('pointerdown', cancel); commit(true); }, D.cfg.auto);
}
function commit(same) {
  clearTimeout(H.autoT); H.autoT = null;
  const r = H.result, pm = pmap();
  let pid = r ? r.pid : H.janPid;
  const prev0 = pid ? latest()[pid + '|' + D.store] : null;
  const c = !same && $('#hvEx') ? getPU('hv', prev0) : null;
  if (c && !c.na && !c.price) { setMsg('価格を入力（見当たらない商品は区分を「取扱なし」に）'); return; }
  if (!pid && r) {
    const nm = ($('#hvName')?.value || '').trim(); if (!nm) { setMsg('商品を選ぶか、新規商品の名前を入力'); return; }
    const ex = allProducts().find(x => normTag(x.n) === normTag(nm));
    if (ex) pid = ex.id; else { pid = 'N' + Date.now(); D.prodx[pid] = {n: nm, c: '未分類', u: c?.u || '1個', jan: H.jan || ''}; }
  }
  if (!pid) return;
  if (H.jan && !(pm[pid] || {}).jan) D.prodx[pid] = {...(D.prodx[pid] || {}), jan: H.jan};
  if (r?.j.tag_name) { D.alias[D.store] = D.alias[D.store] || {}; D.alias[D.store][normTag(r.j.tag_name)] = pid; }
  const prev = latest()[pid + '|' + D.store];
  let o;
  if (same || !c) {
    if (!prev || prev.price == null) { setMsg('価格を入力'); return; }
    o = {price: prev.price, priceIn: null, type: '通常', avail: '販売', qty: prev.qty, qtyU: pmap()[pid]?.u, amt: prev.amt ?? null, amtU: prev.amtU ?? null, pb: !!prev.pb,
      maker: prev.maker || '', brand: prev.brand || '', variant: prev.variant || '', form: prev.form || '', jan: prev.jan || H.jan || '', tag: r?.j.tag_name || prev.tag || ''};
  } else {
    if (pmap()[pid] && c.u !== pmap()[pid].u) D.prodx[pid] = {...(D.prodx[pid] || {}), u: c.u};
    o = {price: c.price, priceIn: c.priceIn, type: c.type, avail: c.avail, qty: c.qty, qtyU: c.u, amt: c.amt, amtU: c.amtU, pb: c.pb, ...idOf(c, {...(r?.j || {}), jan: r?.j.jan || H.jan}),
      low: missingOf(c, pmap()[pid]?.c).length > 0 || (prev && prev.price && c.price && Math.abs(c.price / (c.qty || 1) - prev.price / (prev.qty || 1)) / (prev.price / (prev.qty || 1)) > .3)};
  }
  const ts = Date.now(), fr = H.frames[H.frames.length - 1]?.blob;
  keepThumb('t' + ts, fr, 320).then(k => { if (k) { const x = D.obs.find(z => z.ts === ts); if (x) { x.thumb = k; save(); } } });
  saveObs({pid, sid: D.store, ts, ...o, src: same ? '同額確認' : 'かざし読取', item: r?.j.name || r?.j.tag_name || '', note: r?.j.period ? '期間 ' + r.j.period : ''});
  H.doneThumb = H.lastThumb; H.doneJan = H.jan;
  navigator.vibrate?.([30, 60, 30]);
  resetSession(`記録した：${(pmap()[pid] || {}).n || ''} ${o.avail === '取扱なし' ? '取扱なし' : yen(o.price) + '円（税抜）'}。次の商品へ`);
}

// ---------- 追加読み取り（確認画面で足りない項目を、パッケージを映して埋める）
document.addEventListener('click', e => { if (e.target.id === 'hvAdd') startAdd(); });
async function startAdd() {
  if (!H.result) return; keepHv(); H.adding = true;
  $('#hvSheet').innerHTML = '<div class="row"><button id="hvAddCancel">追加読み取りをやめる</button></div>';
  $('#hvAddCancel').onclick = () => { H.adding = false; renderHv(); };
  try { await startCam(); } catch (e) { setMsg('カメラを再開できない：' + e.message); H.adding = false; renderHv(); return; }
  H.stableSince = 0; H.sceneSince = Date.now();
  setMsg('パッケージの内容量・種類が見える面を映して止める');
}
function addTick(g, now) {
  if (H.pending) return;
  const d = diff(g, H.lastThumb); H.lastThumb = g;
  if (d < 14) { if (!H.stableSince) H.stableSince = now; } else H.stableSince = 0;
  if (!H.sceneSince || d >= 30) H.sceneSince = now;
  const ready = (H.stableSince && now - H.stableSince > D.cfg.still) || now - H.sceneSince > 2500;
  $('#hvState').textContent = ready ? '取り込み' : H.stableSince ? '静止を確認中…' : '動きあり';
  if (ready) addRead();
}
async function addRead() {
  if (H.pending || !H.result) return; H.pending = true; const sid = H.sid;
  try {
    const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', .85));
    navigator.vibrate?.(20); camOff(); setMsg('パッケージを読み取り中…');
    const code = await detectCode().catch(() => null);
    const j = await gemini(`画像は商品パッケージ。次のJSONだけを返す。
{"name":商品名,${ID_HINT},"pb":${PB_HINT},"total_qty":総内容量の数値（例：200g×6なら1200。増量分も含める）,"qty_unit":"g","ml","個","枚","m","食"など（トイレットペーパー等はロール数でなく総長さm）}`, blob, 'fast');
    if (sid !== H.sid || !H.result) return;
    const t = H.result.j, filled = [];
    if (code && !t.jan) t.jan = code;
    for (const [k, lab] of [['maker', 'メーカー'], ['brand', 'ブランド'], ['variant', '種類'], ['form', '形態'], ['jan', 'JAN']]) if (!t[k] && j[k]) { t[k] = j[k]; filled.push(lab); }
    if (!t.total_qty && j.total_qty) { t.total_qty = j.total_qty; t.qty_unit = j.qty_unit; filled.push('内容量'); }
    if (t.pb == null && j.pb != null) t.pb = j.pb;
    if (!H.frames.length) H.frames.push({g: null, blob});
    H.adding = false; renderHv(); setMsg(filled.length ? `追加で読めた：${filled.join('・')}` + secs() : '追加で読めた項目なし。手で入力するか、別の面を映す' + secs());
  } catch (e) { if (sid === H.sid) { H.adding = false; renderHv(); setMsg('追加読み取りエラー：' + e.message); } }
  finally { H.pending = false; }
}

// ---------- 棚まとめ比較（棚の段を写し、値札をまとめて読んで税抜単価の安い順に並べる）
const SHELF_PROMPT = `画像はスーパーの陳列棚。写っている値札（棚札）を左上から順にすべて読み、次のJSONだけを返す。キーは下の短縮名のまま。分からない値はnull。
{"i":[{"t":棚札の商品名（印字のまま）,"g":一般的な品目名（例：パックごはん、カレールウ）,"mk":メーカー,"br":ブランド・シリーズ,"v":種類・味・辛さ,"f":"本体","つめかえ","個包装","その他"のいずれか,"pb":PB品（ストアブランド）ならtrue,"q":総内容量の数値（200g×6なら1200）,"u":"g","ml","個","枚","m","食"など（トイレットペーパー等は総長さm）,"px":本体価格（税抜）,"pi":税込価格,"pt":"通常"か"特売"}]}
読めない値札は含めない。同じ値札を重複させない。`;
function shelfTick(g, now) {
  if (H.pending || H.shelfRes) return;
  const d = diff(g, H.lastThumb); H.lastThumb = g;
  if (d < 14) { if (!H.stableSince) H.stableSince = now; } else H.stableSince = 0;
  if (!H.sceneSince || d >= 30) H.sceneSince = now;
  const ready = (H.stableSince && now - H.stableSince > Math.max(D.cfg.still, 600)) || now - H.sceneSince > 2500;
  $('#hvState').textContent = ready ? '取り込み' : H.stableSince ? '静止を確認中…' : '動きあり';
  if (ready) shelfRead();
}
async function shelfRead() {
  if (H.pending || !H.stream) return; H.pending = true; const sid = H.sid;
  H.ctrl = new AbortController(); const ctrl = H.ctrl, t0 = Date.now();
  const timeout = setTimeout(() => ctrl.abort(), 45000);
  let tick = null;
  try {
    // 送信量を抑える：1,600ピクセル・画質0.8（文字が読める範囲）
    const v = $('#hvVideo'), vw = v.videoWidth, vh = v.videoHeight, k = Math.min(1, 1600 / Math.max(vw, vh)), c = document.createElement('canvas');
    c.width = Math.round(vw * k); c.height = Math.round(vh * k); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
    let blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .8)); c.width = c.height = 0;
    navigator.vibrate?.(20); camOff(); H.shelfBlob = blob;
    // 待っている間は、写した画像と経過秒数を出す（固まって見えないように）。取り消しもできる
    const url = URL.createObjectURL(blob);
    $('#hvSheet').innerHTML = `<img src="${url}" alt="読み取り中の棚" style="width:100%;max-height:30vh;object-fit:contain;border-radius:8px"><div class="row" style="margin-top:8px"><button id="shCancel">取り消して撮り直す</button></div>`;
    $('#shCancel').onclick = () => { ctrl.abort(); resetSession('取り消した'); };
    const show = () => setMsg(`棚の値札をまとめて読み取り中…${Math.round((Date.now() - t0) / 1000)}秒（${Math.round(blob.size / 1024)}KB）`);
    show(); tick = setInterval(show, 1000);
    const raw = await gemini(SHELF_PROMPT, blob, 'fast', {signal: ctrl.signal, salvage: true}); blob = null;
    if (sid !== H.sid) return;
    const items = (raw.i || raw.items || []).map(expandHv);
    H.shelfRes = buildShelf({items}); renderShelf();
    setMsg(`${H.shelfRes.rows.length}品を読み取り${raw.partial ? '（応答が途中で切れたため、読めた分だけ）' : ''}。記録する品にチェック` + secs());
  } catch (e) {
    if (sid !== H.sid) return;
    const msg = e.name === 'AbortError' ? (Date.now() - t0 >= 44000 ? '45秒たっても応答がないので中止した。電波の良い場所で撮り直すか、棚を半分ずつ写す' : '取り消した') : '読み取りエラー：' + e.message;
    setMsg(msg); $('#hvSheet').innerHTML = '<div class="row"><button id="hvReset">撮り直す</button></div>'; $('#hvReset').onclick = () => resetSession('');
  } finally { clearTimeout(timeout); clearInterval(tick); H.pending = false; }
}
function buildShelf(j) {
  const pm = pmap(), al = D.alias[D.store] || {};
  const rows = (j.items || []).filter(i => i && (i.price_ex != null || i.price_in != null)).map(i => {
    i.name = i.name || i.tag_name;
    let pid = al[normTag(i.tag_name)];
    if (pid && pm[pid]) pid = mergedTo(pid);
    else { const c = localCands(i); pid = c[0] && c[0].score >= .85 && !(c[1] && c[1].score >= .75) ? c[0].id : ''; }   // 商品一覧はAIに送らず、アプリ側で照合
    const a = i.total_qty && i.qty_unit ? parseU(i.total_qty + String(i.qty_unit)) : null;
    return {...i, pid, ex: exOf(i, pid ? pm[pid].c : ''), d: a?.d || null, n: a?.n || null, on: !!pid};
  });
  const units = {};
  for (const dm of new Set(rows.map(r => r.d).filter(Boolean))) {
    const rs = rows.filter(r => r.d === dm), pu = rs.map(r => r.pid && parseU(pm[r.pid].u)).find(u => u && u.d === dm);
    const ns = rs.map(r => r.n).sort((a, b) => a - b);
    units[dm] = pu ? fmtU(pu) : proposeU(ns[Math.floor(ns.length / 2)], dm);
  }
  for (const r of rows) { r.u = r.d ? units[r.d] : null; r.q = r.d ? r.n / parseU(r.u).n : 1; r.up = r.ex != null ? r.ex / r.q : null; }
  rows.sort((a, b) => (a.d || '~').localeCompare(b.d || '~') || (a.up ?? 1e12) - (b.up ?? 1e12));
  return {rows};
}
function renderShelf() {
  const {rows} = H.shelfRes, pm = pmap(), L = latest();
  const opts = (sel, g) => `<option value="">（新しい比較グループ${g ? '：' + esc(g) : ''}）</option>` + allProducts().map(p => `<option value="${esc(p.id)}" ${p.id === sel ? 'selected' : ''}>${esc(p.n)}</option>`).join('');
  let h = '<div class="muted">税抜単価の安い順（内容量の種類ごと）。チェックした品を記録</div><div style="max-height:44vh;overflow:auto">', lastD = 0;
  rows.forEach((r, k) => {
    if (r.d !== lastD) { h += `<div style="margin-top:8px"><b>${r.d ? esc(r.u) + 'あたり（税抜）' : '内容量不明（単価なし）'}</b></div>`; lastD = r.d; }
    const prev = r.pid ? L[r.pid + '|' + D.store] : null;
    let pup = null; if (prev && prev.price != null && r.d) { const c = convQty(1, r.u, pm[r.pid].u); if (c) pup = prev.price / (prev.qty || 1) * c; }
    h += `<div class="prod" style="display:block;padding:6px 0"><label style="display:flex;gap:8px;align-items:flex-start;font-size:15px"><input type="checkbox" data-sk="${k}" ${r.on ? 'checked' : ''} style="width:22px;height:22px;flex:none;margin-top:2px"><span style="flex:1">${r.pb ? '<span class="pill">PB</span> ' : ''}${esc(r.name || r.tag_name)}${r.price_type === '特売' ? ' <span class="pill sale">特売</span>' : ''}<div class="muted">${r.total_qty ? esc(r.total_qty) + esc(r.qty_unit || '') + '・' : ''}税抜 ${yen(r.ex)}円${pup != null ? `・前回の比較グループ単価 ${yen(up1(pup))}円` : ''}</div></span><b style="flex:none;font-size:17px">${r.d && r.up != null ? yen(up1(r.up)) + '円' : ''}</b></label>
      <select data-sp="${k}" style="margin-top:2px">${opts(r.pid, r.generic)}</select></div>`;
  });
  const bts = ['<button class="primary big2" id="shRec">チェックした品を記録</button>', '<button id="hvReset" style="flex:0 1 110px;white-space:nowrap">やり直す</button>'];
  if (D.hand === 'right') bts.reverse();
  $('#hvSheet').innerHTML = h + `</div><div class="row" style="margin-top:8px">${bts.join('')}</div>`;
  $('#hvSheet').querySelectorAll('[data-sp]').forEach(s => s.onchange = () => { $(`[data-sk="${s.dataset.sp}"]`).checked = true; });
  $('#hvReset').onclick = () => resetSession('');
  $('#shRec').onclick = () => {
    let n = 0;
    rows.forEach((r, k) => {
      if (!$(`[data-sk="${k}"]`).checked || r.ex == null) return;
      let pid = $(`[data-sp="${k}"]`).value;
      if (!pid) {
        const nm = String(r.generic || r.name || r.tag_name || '').trim(); if (!nm) return;
        const ex = allProducts().find(p => normTag(p.n) === normTag(nm));
        pid = ex ? ex.id : 'N' + Date.now() + k; if (!ex) D.prodx[pid] = {n: nm, c: '未分類', u: r.u || '1個', jan: ''};
      }
      const u = pmap()[pid].u;
      if (r.tag_name) { D.alias[D.store] = D.alias[D.store] || {}; D.alias[D.store][normTag(r.tag_name)] = pid; }
      D.obs.push({pid, sid: D.store, price: r.ex, priceIn: r.price_in ?? null, type: r.price_type === '特売' ? '特売' : '通常', avail: '販売', qty: qtyOf(r.total_qty, r.qty_unit, u) ?? 1, qtyU: u, amt: Number(r.total_qty) || null, amtU: r.total_qty ? r.qty_unit : null, pb: !!r.pb, maker: r.maker || '', brand: r.brand || '', variant: r.variant || '', form: r.form || '', jan: r.jan || '', tag: r.tag_name || '', src: '棚まとめ', item: r.name || r.tag_name || '', note: r.period ? '期間 ' + r.period : '', date: TODAY, fy: CUR_FY, ts: Date.now() + k});
      n++;
    });
    save(); navigator.vibrate?.([30, 60, 30]);
    if (n && H.shelfBlob) { const sk = 's' + Date.now(), recs = D.obs.slice(-n); keepThumb(sk, H.shelfBlob, 640).then(k => { if (k) { recs.forEach(x => x.thumb = k); save(); } }); }
    H.shelfBlob = null; resetSession(`${n}品を記録した。次の棚へ`);
  };
}
$('#hoverBtn').onclick = async () => {
  if (needStore()) return;
  if (!D.store) { flash('#scanStatus', '先に「いまの店」を選択'); scrollTo(0, 0); return; }
  if (!navigator.mediaDevices?.getUserMedia) { flash('#scanStatus', 'このブラウザではカメラを使えない'); return; }
  $('#hvAim').classList.remove('rc'); applyHand(); $('#hover').classList.add('on'); $('#hvStore').textContent = sname(D.store); $('#hvAuto').checked = !!D.autoConfirm;
  setMsg('カメラを起動中…');
  try {
    H.bd = null; H.zx = null;
    try { if ('BarcodeDetector' in window && (await BarcodeDetector.getSupportedFormats()).includes('ean_13')) H.bd = new BarcodeDetector({formats: ['ean_13', 'ean_8']}); } catch (e) {}
    if (!H.bd && window.ZXing) { const hints = new Map(); hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, [ZXing.BarcodeFormat.EAN_13, ZXing.BarcodeFormat.EAN_8]); H.zx = new ZXing.MultiFormatReader(); H.zx.setHints(hints); }
    warmUp(); await startCam(); resetSession('');
  } catch (e) { closeHover(); flash('#scanStatus', 'カメラを起動できない：' + (e.name === 'NotAllowedError' ? 'カメラの使用が許可されていない（ブラウザのサイト設定で許可）' : e.message)); }
};
function closeHover() {
  clearInterval(H.timer); H.timer = null; clearTimeout(H.autoT);
  H.stream?.getTracks().forEach(t => t.stop()); H.stream = null; $('#hvVideo').srcObject = null;
  H.ctrl?.abort(); hideSnap(); H.frames = []; H.result = null; H.rcBusy = false; $('#hvAim').classList.remove('rc'); $('#hover').classList.remove('on', 'confirm'); renderAll();
}
$('#hvClose').onclick = closeHover;
$('#hvShelfBtn').onclick = () => { H.shelf = !H.shelf; $('#hover').classList.toggle('shelf', H.shelf); $('#hvShelfBtn').setAttribute('aria-pressed', H.shelf); H.doneThumb = null; H.doneJan = null; resetSession(''); };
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
// 「今すぐAI判定」：押した瞬間の映像1枚だけで、待ち時間なしに判定する（判定中・取り込み済みの分は捨てる）
async function shootNow() {
  const g = grab($('#hvVideo')); if (!g) return;
  const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', .75));
  H.ctrl?.abort(); H.askId = (H.askId || 0) + 1;   // 判定中の古い問い合わせは通信ごと取り消す（同時に2本走らせない）
  H.sid++; H.pending = false; H.again = false; H.acc = null; H.result = null; H.doneThumb = null; H.doneJan = null; clearTimeout(H.autoT);
  H.frames = [{g, blob}]; H.calls = 0; H.lastCall = 0; H.lastThumb = g; H.stableSince = 0; H.sceneSince = Date.now(); H.lastEvidence = Date.now();
  navigator.vibrate?.(30); renderHv(); showSnap(blob, 'この画像をAIに送信中…', true); setMsg('押した瞬間の画像でAI判定中…'); ask(true);
}
$('#hvShot').onclick = () => { if (BTN_MOVED) return; if (H.shelf) { shelfRead(); return; } shootNow(); };
$('#hvAuto').onchange = e => { D.autoConfirm = e.target.checked; save(); $('#autoSet').checked = D.autoConfirm; };
$('#autoSet').onchange = e => { D.autoConfirm = e.target.checked; save(); };
$('#autoSet').checked = !!D.autoConfirm;
document.addEventListener('visibilitychange', () => { if (document.hidden && H.stream) closeHover(); });



// ---------- レシート取り込み
let RC = null;
const LIST = () => `店舗一覧：${S.map(s => s.n).join('、')}\n商品一覧:\n${allProducts().map(p => `${p.id}:${p.n}`).join('\n')}`;
const RC_SCHEMA = `{"store":店名,"date":"YYYY-MM-DD"（読めなければnull）,"items":[{"line":レシート上の品名そのまま,"item":正式な商品名（略称を補って。例：ロート養潤水α）,"generic":一般的な品目名（例：目薬、牛乳、トイレットペーパー）,"category":カテゴリ（例：医薬品、乳製品、日用品）,"qty":個数（なければ1）,"price":1点あたりの実際の支払額（税込・値引き後の数値）,"reduced":軽減税率の対象（※・★などの印。食品）ならtrue、標準税率ならfalse,"pb":${PB_HINT},"maker":メーカー・ブランド名またはnull,"discount":値引き額（なければnull）,"match_id":下の商品一覧で同じ商品のID（無ければnull）,"score":一致度0〜1}]}`;
const RC_RULES = `- 値引き・割引・クーポンの行は、直前の品目のdiscountとして反映し、独立した品目にしない。
- 外税表示のレシートは、税率（軽減税率の印がある品目は8%、それ以外は10%）を掛けて税込に直し、1円未満は切り捨て。
- 小計・合計・税・ポイント・支払方法の行は含めない。
- 商品一覧は比較グループ（品目）。容量・銘柄・PB違いでも同じ品目なら同じIDを選ぶ。
`;
const RC_PROMPT = () => `日本の店舗のレシート画像。次のJSONだけを返す。\n${RC_SCHEMA}\n${RC_RULES}${LIST()}`;
const TAG_SCHEMA = `{"name":商品名（銘柄・容量を含む）,"generic":一般的な品目名（例：パックごはん、牛乳）,"price_ex":本体価格（税抜。なければnull）,"price_in":税込価格（なければnull）,"tax_rate":8か10（分かれば。不明ならnull）,"regular_price":通常価格の表示があれば数値またはnull,"price_type":"通常"または"特売"(赤POP・特価・本日限り・割引・二重価格表示なら特売),"total_qty":総内容量の数値（例：200g×6なら1200。増量分も含める）,"qty_unit":"g","ml","個","枚","m","食"など（トイレットペーパー等はロール数でなく総長さm）,"unit_price_label":棚札に印字の単位価格またはnull,"period":特売期間またはnull,${ID_HINT},"pb":${PB_HINT},"match_id":下の一覧（比較グループ）で同じ品目のID（容量・銘柄・PB違いでも同じ品目なら同じID。無ければnull）}`;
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
      <div class="row" style="justify-content:space-between"><span style="flex:1 1 60%">${i.pb ? '<span class="pill">PB</span> ' : ''}${esc(i.line)}${i.qty > 1 ? ` ×${esc(i.qty)}` : ''}${i.discount ? ' <span class="pill sale">値引</span>' : ''}</span><b style="flex:0 0 auto">${yen(i.price)}円<small class="muted">（税込）</small></b></div>
      ${i.item && i.item !== i.line ? `<div class="muted">品名：${esc(i.item)}</div>` : ''}
      <select data-rc="${k}" style="margin-top:4px">${opts(i.pid, i)}</select>
      <div class="row" data-new="${k}" ${i.pid === 'new' ? '' : 'hidden'} style="margin-top:4px"><div><label>商品名（まとめる単位）</label><input data-nn="${k}" value="${esc(i.newName ?? i.generic ?? i.item ?? i.line)}"></div><div><label>カテゴリ</label><input data-nc="${k}" value="${esc(i.newCat ?? i.category ?? '')}"></div></div>
      <div class="muted">${i.by ? '特定：' + esc(i.by) : ''}${prev && prev.price != null ? `　前回 ${yen(prev.price)}円（税抜）` : ''}</div></div>`; }).join('')}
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
    const dup = new Set(D.obs.filter(o => o.src === 'レシート').map(o => [o.pid, o.sid, o.date, o.priceIn ?? o.price].join('|')));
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
      const prev = latest()[i.pid + '|' + RC.sid], cat = pmap()[i.pid]?.c;
      const rt = i.reduced === true ? Number(D.tax.red) : i.reduced === false ? Number(D.tax.std) : rateOf(cat);
      D.obs.push({pid: i.pid, sid: RC.sid, price: exFrom(i.price, rt), priceIn: Number(i.price), type: i.discount ? '特売' : '通常', qty: prev?.qty ?? 1, qtyU: pmap()[i.pid]?.u, amt: prev?.amt ?? null, amtU: prev?.amtU ?? null, pb: !!i.pb, brand: i.maker || '', src: 'レシート', item: i.item || i.line, note: 'レシート購入価格' + (i.discount ? `（値引${yen(i.discount)}円）` : ''), date, fy, avail: '販売', ts: Date.now() + n});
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
  if (!storeOK()) { $('#quickList').innerHTML = '<div class="muted">先に①で「いまの店」を選ぶ</div>'; return; }
  const ps = allProducts().filter(p => !q || p.n.includes(q)).map(p => ({p, r: L[p.id + '|' + D.store]})).filter(x => q || x.r)
    .sort((a, b) => (b.r?.carried ? 1 : 0) - (a.r?.carried ? 1 : 0)).slice(0, q ? 40 : 25);
  $('#quickList').innerHTML = ps.length ? ps.map(({p, r}) => `<div class="prod"><div><a href="#" data-p="${esc(p.id)}">${esc(p.n)}</a><div class="muted">${r ? `${r.fy}年度 ${r.carried ? '<span class="pill old">前年流用</span>' : r.date ? `<span class="pill ok">${esc(r.date)}確認</span>` : ''} ${r.type === '特売' ? '<span class="pill sale">特売</span>' : ''}` : 'この店の記録なし'}</div></div><div class="p">${r && r.price != null ? yen(r.price) + '円<small class="muted">税抜</small>' + (r.qty && r.qty !== 1 ? `<div class="muted" style="font-size:12px">@${yen(up1(r.price / r.qty))}/${esc(p.u)}</div>` : '') : (r ? esc(r.avail) : '—')}<br>${r && r.price != null && !(r.date === TODAY) ? `<button class="primary" data-same="${esc(p.id)}" style="min-height:36px;margin-top:4px;font-size:13px">同額で確認</button>` : ''}<br><button data-man="${esc(p.id)}" style="min-height:36px;margin-top:4px;font-size:13px">価格入力</button></div></div>`).join('') : '<div class="muted">該当なし</div>';
}
$('#q').addEventListener('input', renderQuick);
$('#quickList').addEventListener('click', e => {
  if (e.target.closest('[data-same],[data-rec],button') && needStore()) return;
  const s = e.target.closest('[data-same]');
  if (s) { const id = s.dataset.same, r = latest()[id + '|' + D.store]; saveObs({pid: id, sid: D.store, price: r.price, type: '通常', qty: r.qty, qtyU: pmap()[id]?.u, amt: r.amt ?? null, amtU: r.amtU ?? null, pb: !!r.pb, brand: r.brand || '', item: r.item || '', src: '同額確認'}); return; }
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
  const T = latestTier();
  let h = `<thead><tr>${drag ? '<th class="hdh"></th>' : ''}<th class="pnh">商品<div class="muted" style="font-weight:400">税抜・@単価</div></th>${used.map(s => `<th class="num">${esc(s.n)}</th>`).join('')}</tr></thead><tbody>`;
  const cell = (r, min, lab) => {
    const tag = lab ? `<span class="muted" style="font-size:11px">${lab} </span>` : '';
    if (!r) return lab ? `<div class="muted" style="font-size:12px">${tag}—</div>` : '';
    if (r.price == null) return `<div class="muted">${tag}${esc(r.avail)}</div>`;
    const u = r.price / (r.qty || 1);
    const bn = r.brand || '';
    return `<div class="${u === min ? 'best' : ''} ${r.carried ? 'carried' : ''}">${bn ? `<div class="muted" style="font-size:10px;line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:6em;margin-left:auto">${esc(bn)}</div>` : ''}${tag}${yen(r.price)}${r.type === '特売' ? ' <span class="pill sale">特</span>' : ''}${r.qty && r.qty !== 1 ? `<div class="muted">@${yen(up1(u))}</div>` : ''}</div>`;
  };
  const row = p => {
    const hasPB = used.some(s => T[p.id + '|' + s.id + '|PB']);
    const tiers = hasPB ? ['M', 'PB'] : [null], get = (s, t) => t ? T[p.id + '|' + s.id + '|' + t] : (T[p.id + '|' + s.id + '|M'] || L[p.id + '|' + s.id]);
    const mins = {}, best = {};
    for (const t of tiers) { const ups = used.map(s => get(s, t)).map(r => r && r.price != null ? r.price / (r.qty || 1) : null).filter(v => v != null); best[t] = ups.length ? Math.min(...ups) : null; mins[t] = ups.length > 1 ? best[t] : null; }
    const gap = hasPB && best.M != null && best.PB != null ? best.PB - best.M : null;
    return `<tr data-row="p" data-id="${esc(p.id)}" data-cat="${esc(p.c)}">${drag ? `<td class="hd" data-drag="p" aria-label="並べ替え">≡</td>` : ''}<td class="pn"><a href="#" data-p="${esc(p.id)}">${esc(p.n)}</a><div class="muted">${esc(p.u)}あたり</div>${gap != null ? `<div class="muted" style="font-size:12px">PBで ${gap <= 0 ? '−' + yen(up1(-gap)) : '+' + yen(up1(gap))}円/${esc(p.u)}</div>` : ''}</td>` +
      used.map(s => `<td class="num">${tiers.some(t => get(s, t)) ? tiers.map(t => cell(get(s, t), mins[t], t === 'M' ? 'メ' : t)).join('') : ''}</td>`).join('') + '</tr>';
  };
  if (group) {
    for (const c of cats) {
      const ps = list.filter(p => p.c === c); if (!ps.length && !drag) continue;
      h += `<tr class="cath" data-row="c" data-cat="${esc(c)}"><th colspan="${ncol}"><span class="cl">${drag ? '<span class="hd" data-drag="c" aria-label="カテゴリの並べ替え">≡</span> ' : ''}${esc(c)} <span class="muted">${ps.length}品</span></span></th></tr>` + ps.map(row).join('');
    }
  } else h += list.map(row).join('');
  $('#grid').innerHTML = h + '</tbody>'; $('#grid').classList.toggle('drag', drag);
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
    const gw = $('#gridWrap'), gr = gw.getBoundingClientRect();   // 一覧の枠の中もスクロールさせる
    if (e.clientY < gr.top + 70) gw.scrollBy(0, -12); else if (e.clientY > gr.bottom - 40) gw.scrollBy(0, 12);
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
{"store":${fs ? JSON.stringify(sname(fs)) : 'チラシの店名'},"period":掲載期間の文字列,"date_from":"YYYY-MM-DD"またはnull,"date_to":"YYYY-MM-DD"またはnull,"items":[{"match_id":ID,"name":チラシ上の商品名,"price_ex":本体価格（税抜。なければnull）,"price_in":税込価格（なければnull）,"note":条件（お一人様1点、会員価格など）}]}
今日は${TODAY}。店舗一覧：${S.map(s => s.n).join('、')}
ウォッチ商品:
${allProducts().map(p => `${p.id}:${p.n}`).join('\n')}`, blob, 'deep');
    blob = null;
    const sid = fs || (S.find(s => j.store && (String(j.store).includes(s.n) || s.n.includes(j.store))) || {}).id || '';
    const doc = {sid, store: j.store || '', period: j.period || '', from: j.date_from || TODAY, to: j.date_to || j.date_from || TODAY, captured: TODAY, items: (j.items || []).map(i => ({...i, priceIn: i.price_in ?? null, price: exOf(i, pmap()[i.match_id]?.c)})).filter(i => pmap()[i.match_id] && i.price != null).slice(0, 60)};
    D.flyer = D.flyer.filter(x => x.to >= TODAY); D.flyer.push(doc); save(); renderSale();
    flash('#flyerStatus', `${doc.items.length}件のウォッチ商品を検出（${doc.store}）`);
  } catch (err) { flash('#flyerStatus', '読み取れなかった：' + err.message); }
});
function renderSale() {
  const L = latest(), pm = pmap(), rows = [];
  for (const f of D.flyer.filter(f => f.from <= TODAY && TODAY <= f.to)) for (const i of f.items) rows.push({f, i, r: L[i.match_id + '|' + f.sid]});
  rows.sort((a, b) => ((b.r?.price || 0) - b.i.price) - ((a.r?.price || 0) - a.i.price));
  $('#saleList').innerHTML = rows.length ? rows.map(({f, i, r}) => `<div class="tag sale" style="margin:10px 0"><div class="nm">${esc(pm[i.match_id].n)}</div><div class="pr">${yen(i.price)}<small>円（税抜）</small></div><div class="ft"><span>${esc(sname(f.sid) || f.store)}・${esc(f.period || f.to + 'まで')}</span><span>${r && r.price != null ? `前回 ${yen(r.price)}円（${r.price - i.price > 0 ? '−' + yen(r.price - i.price) : '+' + yen(i.price - r.price)}円）` : 'この店の記録なし'}${i.note ? '・' + esc(i.note) : ''}</span></div></div>`).join('') : '<div class="card muted">本日有効な特売情報なし。チラシのスクショを読み込むと、ウォッチ商品の特売がここに並ぶ。</div>';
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
  const L = latest(), cats = [...new Set(allProducts().map(x => x.c))], units = ['10g', '50g', '100g', '1kg', '10ml', '100ml', '1L', '1個', '1枚', '10枚', '100枚', '1本', '1m', '10m', '100m', '1食', '1袋', '1パック'];
  const st = S.filter(x => L[id + '|' + x.id]);
  $('#dlgBody').innerHTML = `<p class="muted">${esc(p.c)}・比較単位 ${esc(p.u)}</p><div class="row">${links(p)}</div>
  <details class="card" style="margin-top:10px"><summary><b>商品の設定を変更</b></summary>
    <div class="row"><div><label for="pe_n">商品名</label><input id="pe_n" value="${esc(p.n)}"></div><div><label for="pe_c">カテゴリ</label><input id="pe_c" list="dl_c" value="${esc(p.c)}"></div></div>
    <div class="row"><div><label for="pe_u">比較単位</label><input id="pe_u" list="dl_u" value="${esc(p.u)}"></div><div></div></div>
    <datalist id="dl_c">${cats.map(c => `<option value="${esc(c)}">`).join('')}</datalist><datalist id="dl_u">${units.map(u => `<option value="${u}">`).join('')}</datalist>
    ${st.length ? `<p class="muted" style="margin:10px 0 2px">内容量が記録されていない過去データ用：店ごとの数量（例：比較単位100gで内容量500gなら5）</p>` + st.map(x => `<div class="row"><span style="flex:1 1 40%">${esc(x.n)}</span><input data-q="${esc(x.id)}" inputmode="decimal" style="flex:0 1 120px" value="${esc(L[id + '|' + x.id].qty ?? 1)}"></div>`).join('') : ''}
    <div class="row" style="margin-top:10px"><button class="primary" id="pe_save">変更を保存</button></div>
  </details>
  <details class="card" style="margin-top:10px"><summary><b>非表示・統合・削除</b></summary>
    <p class="muted">重複した商品は「統合」で1つにまとめる（記録はすべて統合先に移る。設定画面から元に戻せる）。</p>
    <div class="row"><select id="pe_mt"><option value="">（統合先を選ぶ）</option>${allProducts().filter(x => x.id !== id).sort((a, b) => (b.c === p.c) - (a.c === p.c) || a.n.localeCompare(b.n, 'ja')).map(x => `<option value="${esc(x.id)}">${x.c === p.c ? '' : '［' + esc(x.c) + '］'}${esc(x.n)}</option>`).join('')}</select><button id="pe_merge" style="flex:0 1 90px">統合</button></div>
    <div class="row" style="margin-top:8px"><button id="pe_hide">この商品を非表示</button>${/^N/.test(id) && !recs.length ? '<button id="pe_del">削除（記録なし）</button>' : ''}</div>
  </details>
  <h2>価格履歴</h2><p class="muted" style="margin:0 0 4px">行の「修正」で価格・区分を直す、または削除。</p><div id="recEdit"></div><div class="scroll"><table><thead><tr><th>年度</th><th>店舗</th><th class="num">税抜</th><th>区分</th><th>情報源</th><th></th></tr></thead><tbody>${(() => {
    const gs = new Map(); for (const r of recs) { const k = itemKey(r); if (!gs.has(k)) gs.set(k, []); gs.get(k).push(r); }
    return [...gs.values()].map(g => (gs.size > 1 || fullName(g[0]) ? `<tr><td colspan="6" style="background:var(--bg)"><b>${esc(fullName(g[0]) || '（品名の記録なし）')}</b>${g[0].pb ? ' <span class="pill">PB</span>' : ''}${g[0].jan ? ' <span class="muted">JAN ' + esc(g[0].jan) + '</span>' : ''}</td></tr>` : '') + g.map(r => `<tr class="${r.carried ? 'carried' : ''}"><td>${r.fy}${r.date ? '<div class="muted">' + esc(r.date) + '</div>' : ''}</td><td>${esc(sname(r.sid))}${r.tag ? '<div class="muted">棚札：' + esc(r.tag) + '</div>' : ''}${r.low ? '<div><span class="pill sale">要確認</span></div>' : ''}</td><td class="num">${r.price != null ? yen(r.price) : esc(r.avail)}${r.price != null ? `<div class="muted">@${yen(up1(r.price / (r.qty || 1)))}</div>` : ''}</td><td>${r.type === '特売' ? '<span class="pill sale">特売</span>' : esc(r.type)}</td><td class="muted">${r.carried ? '前年流用' : esc(r.src)}${r.edited ? '（修正済）' : ''}${r.note ? '<div>' + esc(r.note) + '</div>' : ''}</td><td>${r.thumb ? `<button data-th="${esc(r.thumb)}" style="min-height:34px;font-size:13px;padding:4px 8px;margin-bottom:4px">画像</button>` : ''}<button data-ek="${esc(r.key)}" style="min-height:34px;font-size:13px;padding:4px 8px">修正</button></td></tr>`).join('')).join('');
  })()}</tbody></table></div>`;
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
  $('#dlgBody').querySelectorAll('[data-th]').forEach(b => b.onclick = () => showThumb(b.dataset.th, $('#recEdit')));
  $('#dlg').showModal();
}
// 価格記録の修正・削除（Excel移行分は上書き情報として持ち、元データは変えない）
function editRec(key, pid) {
  const r = allRecs().find(x => x.key === key); if (!r) return;
  const isObs = key[0] === 'o', o = isObs ? D.obs.find(x => 'o' + x.ts === key) : null;
  const t = r.avail === '取扱なし' ? '取扱なし' : r.type;
  $('#recEdit').innerHTML = `<div class="card recx"><b>${esc(sname(r.sid))}・${r.fy}年度${r.date ? '・' + esc(r.date) : ''}</b>
    <div class="row"><div><label for="re_p">価格（税抜・円）</label><input id="re_p" inputmode="decimal" value="${esc(r.price ?? '')}"></div><div><label for="re_t">区分</label><select id="re_t">${typeOpts(t)}</select></div></div>
    <div class="row"><div><label for="re_mk">メーカー</label><input id="re_mk" value="${esc(r.maker || '')}"></div><div><label for="re_b">ブランド・シリーズ</label><input id="re_b" value="${esc(r.brand || '')}"></div></div>
    <div class="row"><div><label for="re_v">種類・味・香り</label><input id="re_v" value="${esc(r.variant || '')}"></div><div style="flex:0 1 110px"><label for="re_f">形態</label><select id="re_f">${FORMS.map(f => `<option value="${f}" ${f === (r.form || '') ? 'selected' : ''}>${f || '—'}</option>`).join('')}</select></div></div>
    <div class="row"><div><label for="re_a">内容量</label><input id="re_a" inputmode="decimal" value="${esc(r.amt ?? '')}"></div><div style="flex:0 1 90px"><label for="re_au">単位</label><select id="re_au">${['', ...AMT_U].map(u => `<option ${u === (r.amtU || '') ? 'selected' : ''}>${u}</option>`).join('')}</select></div><div style="flex:0 1 90px;align-self:flex-end"><label class="hvauto" style="color:var(--ink);font-size:14px;min-height:44px"><input type="checkbox" id="re_pb" ${r.pb ? 'checked' : ''}>PB品</label></div></div>
    ${isObs ? `<div class="row"><div><label for="re_d">日付</label><input id="re_d" type="date" value="${esc(r.date)}"></div><div><label for="re_s">店舗</label><select id="re_s">${SALL.map(s => `<option value="${esc(s.id)}" ${s.id === r.sid ? 'selected' : ''}>${esc(s.n)}</option>`).join('')}</select></div></div>` : ''}
    <div class="row" style="margin-top:8px"><button class="primary" id="re_save">修正を保存</button><button id="re_del">この記録を削除</button><button id="re_close" style="flex:0 1 80px">閉じる</button></div></div>`;
  $('#recEdit').scrollIntoView({block: 'nearest'});
  const done = msg => { save(); renderAll(); openProduct(pid); flash('#listStatus', msg); };
  $('#re_close').onclick = () => { $('#recEdit').innerHTML = ''; };
  $('#re_save').onclick = () => {
    const na = $('#re_t').value === '取扱なし', price = na ? null : Number($('#re_p').value);
    if (!na && !price) { alert('価格を入力（見当たらない商品は区分を「取扱なし」に）'); return; }
    const ch = {price, type: na ? '' : $('#re_t').value, avail: na ? '取扱なし' : '販売', brand: $('#re_b').value.trim(), pb: $('#re_pb').checked,
      maker: $('#re_mk').value.trim(), variant: $('#re_v').value.trim(), form: $('#re_f').value, low: false};
    const a = Number($('#re_a').value) || null, au = $('#re_au').value || null;
    if (a !== (r.amt ?? null) || au !== (r.amtU ?? null)) { const u = pmap()[pid]?.u, q = qtyOf(a, au, u); Object.assign(ch, {amt: a, amtU: a ? au : null}, q ? {qty: q, qtyU: u} : {}); }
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
    if (!d.stores || !d.products || !d.records) throw new Error('形式が違う（価格ウォッチの seed.json を選択）'); D.seed = d; save(); loadSeed(d); migrate9(); renderAll(); }
  catch (err) { $('#seedInfo').textContent = '読み込めない：' + err.message; }
});
$('#exportBtn').onclick = async () => {
  const out = {...D, key: undefined, seed: undefined, rgUndo: undefined, exported: new Date().toISOString()};
  if ($('#bkThumbs')?.checked) {
    out.thumbs = {};
    for (const k of new Set(D.obs.map(o => o.thumb).filter(Boolean))) { const b = await tget(k).catch(() => null); if (b) out.thumbs[k] = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); }); }
  }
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
    if ((b.dataVer || 0) < 9) toEx(add);   // b8以前のバックアップは税込で記録されている
    D.obs.push(...add); Object.assign(D.prodx, b.prodx || {}); Object.assign(D.geo, b.geo || {}); for (const k in (b.alias || {})) D.alias[k] = {...(D.alias[k] || {}), ...b.alias[k]}; D.flyer.push(...(b.flyer || []));
    for (const s of (b.storeAdd || [])) if (!D.storeAdd.some(x => x.id === s.id)) D.storeAdd.push(s);
    Object.assign(D.storex, b.storex || {}); Object.assign(D.recx, b.recx || {}); Object.assign(D.merge, b.merge || {}); buildStores();
    for (const k in (b.thumbs || {})) { try { await tput(k, await (await fetch(b.thumbs[k])).blob()); } catch (e) {} }
    save(); renderAll(); flash('#bkStatus', `読み込んだ（追加 ${add.length}件）`);
  } catch (err) { flash('#bkStatus', '読み込めない：' + err.message); }
});


// ---------- 比較グループへの組み替え（銘柄名の商品を品目名にまとめ、旧商品名は記録の銘柄に残す）
let RG = null;
$('#rgAsk').onclick = async () => {
  const ps = allProducts(); if (!ps.length) return;
  flash('#rgStatus', `AIで組み替え案を作成中…（${ps.length}品・20〜40秒）`); $('#rgBox').innerHTML = '';
  try {
    const j = await gemini(`日本の家計の価格比較アプリの商品一覧。各商品を「比較グループ（品目）」と「銘柄」に分ける案を作り、次のJSONだけを返す。
{"items":[{"id":ID,"group":比較グループ名,"brand":銘柄（メーカー・ブランド・シリーズ名。品目名だけの商品はnull）,"amount":商品名に書かれた内容量の数値（書かれていなければnull。推測しない）,"amount_unit":"g","ml","個","枚","m","食"などまたはnull}]}
比較グループの決め方：
- 銘柄・メーカー・PB違いは同じグループ（例：ブルドック中濃ソースとデリシャス中濃ソース → 中濃ソース）。
- 種類・味・用途が違えば別グループ（例：中濃ソースとウスターソースは別。袋麺は味噌・醤油・塩で分ける）。
- 内容量違いは同じグループ（単価で比べる）。
- すでに品目名の商品（牛乳、豆乳など）はそのままの名前をgroupに、brandはnull。
- グループ名は短い一般名詞（例：醤油、キャノーラ油、カップ麺（味噌）、トイレ用洗浄剤）。
商品一覧（ID:名前｜カテゴリ）:
${ps.map(p => `${p.id}:${p.n}｜${p.c}`).join('\n')}`, null, 'deep');
    const pm = pmap();
    RG = (j.items || []).filter(i => pm[i.id] && i.group).map(i => {
      const p = pm[i.id], g = String(i.group).trim(), br = i.brand ? String(i.brand).trim() : '';
      return {id: i.id, old: p.n, group: g, brand: br, amt: Number(i.amount) || '', amtU: i.amount_unit || '', on: normTag(g) !== normTag(p.n) || !!br};
    }).sort((a, b) => a.group.localeCompare(b.group, 'ja'));
    renderRG(); flash('#rgStatus', `${RG.length}品の案。グループ名・銘柄・内容量を確認し、チェックした行を適用` + secs());
  } catch (e) { flash('#rgStatus', '組み替え案を作れなかった：' + e.message); }
};
function renderRG() {
  if (!RG) { $('#rgBox').innerHTML = ''; return; }
  const groups = [...new Set(RG.map(r => r.group))], n = {}; for (const r of RG) n[r.group] = (n[r.group] || 0) + 1;
  $('#rgBox').innerHTML = `<datalist id="rgGroups">${groups.map(g => `<option value="${esc(g)}">`).join('')}</datalist>
    <div class="row" style="margin:6px 0"><button id="rgAll" style="flex:0 1 auto">すべてチェック</button><button id="rgNone" style="flex:0 1 auto">すべて外す</button></div>` +
    RG.map((r, k) => `<div class="prod" style="display:block;padding:8px 0${r.on ? '' : ';opacity:.6'}">
      <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" data-rgk="${k}" ${r.on ? 'checked' : ''} style="width:22px;height:22px;flex:none"><span style="flex:1"><span class="muted">${esc(r.old)}</span> → <b>${esc(r.group)}</b>${n[r.group] > 1 ? ` <span class="pill">${n[r.group]}品を統合</span>` : ''}</span></label>
      <div class="row"><div><label>比較グループ</label><input data-rgg="${k}" list="rgGroups" value="${esc(r.group)}"></div><div><label>銘柄</label><input data-rgb="${k}" value="${esc(r.brand)}" placeholder="（なし）"></div></div>
      <div class="row"><div><label>内容量（商品名から）</label><input data-rga="${k}" inputmode="decimal" value="${esc(r.amt)}"></div><div style="flex:0 1 90px"><label>単位</label><select data-rgu="${k}"><option value=""></option>${AMT_U.map(u => `<option ${u === r.amtU ? 'selected' : ''}>${esc(u)}</option>`).join('')}</select></div></div></div>`).join('') +
    `<div class="row" style="margin-top:10px"><button class="primary" id="rgApply">チェックした行を適用</button><button id="rgCancel" style="flex:0 1 100px">やめる</button></div>`;
  const box = $('#rgBox');
  box.querySelectorAll('[data-rgk]').forEach(e => e.onchange = () => { RG[e.dataset.rgk].on = e.checked; e.closest('.prod').style.opacity = e.checked ? '' : .6; });
  box.querySelectorAll('[data-rgg]').forEach(e => e.onchange = () => { RG[e.dataset.rgg].group = e.value.trim(); RG[e.dataset.rgg].on = true; renderRG(); });
  box.querySelectorAll('[data-rgb]').forEach(e => e.oninput = () => { RG[e.dataset.rgb].brand = e.value.trim(); });
  box.querySelectorAll('[data-rga]').forEach(e => e.oninput = () => { RG[e.dataset.rga].amt = Number(e.value) || ''; });
  box.querySelectorAll('[data-rgu]').forEach(e => e.onchange = () => { RG[e.dataset.rgu].amtU = e.value; });
  $('#rgAll').onclick = () => { RG.forEach(r => r.on = true); renderRG(); };
  $('#rgNone').onclick = () => { RG.forEach(r => r.on = false); renderRG(); };
  $('#rgCancel').onclick = () => { RG = null; renderRG(); flash('#rgStatus', ''); };
  $('#rgApply').onclick = applyRG;
}
function applyRG() {
  const rows = RG.filter(r => r.on && r.group); if (!rows.length) return;
  if (!confirm(`${rows.length}品を組み替える？（「元に戻す」で取り消せる）`)) return;
  D.rgUndoAt = Date.now(); D.rgUndo = JSON.stringify({prodx: D.prodx, merge: D.merge, recx: D.recx, obs: D.obs, alias: D.alias, qty: D.qty || {}, order: D.order || []});
  const recs = allRecs(), heads = {};
  // 既存の品目名の商品（今回の対象外）があれば、そこへまとめる
  const act = new Set(rows.map(r => r.id));
  for (const p of allProducts()) if (!act.has(p.id)) heads[normTag(p.n)] = heads[normTag(p.n)] || p.id;
  let renamed = 0, merged = 0;
  for (const r of rows) {
    const pm = pmap(), p = pm[r.id]; if (!p) continue;
    const a = r.amt && r.amtU ? parseU(r.amt + r.amtU) : null;
    // 1) この商品の記録に銘柄・品名・内容量を書き込む（すでに入っていれば上書きしない）
    for (const x of recs.filter(x => x.pid === r.id || mergedTo(x.pid) === r.id)) {
      const ch = {};
      if (r.brand && !x.brand) ch.brand = r.brand;
      if (!x.item) ch.item = r.old;
      const xd = parseU(x.qtyU)?.d;
      if (a && !x.amt && (!xd || xd !== a.d)) { ch.amt = Number(r.amt); ch.amtU = r.amtU; }
      else if (a && !x.amt && xd === a.d && (x.qty || 1) === 1) {   // 重さ・容量の単位なのに数量が未記録 → 内容量から補う
        const q = qtyOf(r.amt, r.amtU, p.u); if (q && q !== 1) Object.assign(ch, {amt: Number(r.amt), amtU: r.amtU, qty: q, qtyU: p.u});
      }
      if (!Object.keys(ch).length) continue;
      if (x.key[0] === 'o') Object.assign(D.obs.find(o => 'o' + o.ts === x.key), ch);
      else D.recx[x.key] = {...(D.recx[x.key] || {}), ...ch};
    }
    // 2) 内容量が分かり、比較単位が個数のままなら、比較単位を重さ・容量に切り替えて数量を直す
    if (a && parseU(p.u)?.d !== a.d) {
      const nu = proposeU(a.n, a.d);
      for (const x of allRecs().filter(x => x.pid === r.id && x.amt)) {
        const q = qtyOf(x.amt, x.amtU, nu); if (q == null) continue;
        if (x.key[0] === 'o') Object.assign(D.obs.find(o => 'o' + o.ts === x.key), {qty: q, qtyU: nu});
        else D.recx[x.key] = {...(D.recx[x.key] || {}), qty: q, qtyU: nu};
      }
      D.prodx[r.id] = {...(D.prodx[r.id] || {}), u: nu};
    }
    // 3) 同じグループの先頭があれば統合、なければ自分を改名して先頭にする
    const g = normTag(r.group), head = heads[g];
    if (head && head !== r.id) {
      D.merge[r.id] = head;
      for (const sid in D.alias) for (const t in D.alias[sid]) if (D.alias[sid][t] === r.id) D.alias[sid][t] = head;
      if (p.jan && !pmap()[head]?.jan) D.prodx[head] = {...(D.prodx[head] || {}), jan: p.jan};
      merged++;
    } else {
      heads[g] = r.id;
      if (r.group !== p.n) { D.prodx[r.id] = {...(D.prodx[r.id] || {}), n: r.group}; renamed++; }
    }
  }
  RG = null; save(); renderAll();
  flash('#rgStatus', `組み替えた：改名 ${renamed}品・統合 ${merged}品。旧商品名は各記録の銘柄・品名に残した`);
}
$('#rgUndo').onclick = () => {
  if (!D.rgUndo || !confirm('直前の組み替えを元に戻す？（組み替え後に取った記録は残す）')) return;
  const later = D.obs.filter(o => (o.ts || 0) > (D.rgUndoAt || 0));
  Object.assign(D, JSON.parse(D.rgUndo)); D.obs.push(...later); D.rgUndo = null; save(); renderAll(); flash('#rgStatus', '組み替えを元に戻した');
};

// ---------- 縮小画像の設定
$('#thumbOn').onchange = e => { D.thumbOff = !e.target.checked; save(); };
$('#thumbClear').onclick = async () => {
  if (!confirm('保存している画像をすべて削除する？（記録そのものは残る）')) return;
  try { for (const k of await tkeys()) await tdel(k); } catch (e) {}
  for (const o of D.obs) delete o.thumb; save(); renderThumbInfo(); flash('#thumbStatus', '画像をすべて削除した');
};

// ---------- 既存の記録に識別項目を補う（品名の文字列からAIが推定。元の情報が無い項目は空のまま）
$('#idFill').onclick = async () => {
  const pm = pmap(), recs = allRecs().filter(r => (r.item || r.tag) && !(r.brand && r.amt));
  const names = [...new Set(recs.map(r => r.item || r.tag))].slice(0, 300);
  if (!names.length) { flash('#idStatus', '補う対象の記録がない'); return; }
  flash('#idStatus', `${names.length}種類の品名から識別項目を推定中…`);
  try {
    const j = await gemini(`買い物の記録に残った品名の一覧。各品名から識別項目を推定し、次のJSONだけを返す。品名に書かれていない項目はnull（推測で埋めない）。
{"items":[{"i":番号,${ID_HINT},"amount":内容量の数値またはnull,"amount_unit":"g","ml","個","枚","m","食"などまたはnull}]}
品名:
${names.map((n, i) => `${i}:${n}`).join('\n')}`, null, 'deep');
    D.rgUndoAt = Date.now(); D.rgUndo = JSON.stringify({prodx: D.prodx, merge: D.merge, recx: D.recx, obs: D.obs, alias: D.alias, qty: D.qty || {}, order: D.order || []});
    const by = {}; for (const i of (j.items || [])) if (names[i.i] != null) by[names[i.i]] = i;
    let n = 0;
    for (const r of recs) {
      const x = by[r.item || r.tag]; if (!x) continue; const ch = {};
      for (const k of ['maker', 'brand', 'variant', 'form']) if (!r[k] && x[k]) ch[k] = String(x[k]);
      if (!r.jan && /^\d{8}(\d{5})?$/.test(x.jan || '')) ch.jan = x.jan;
      if (!r.amt && x.amount && x.amount_unit) { ch.amt = Number(x.amount); ch.amtU = x.amount_unit; const u = pm[r.pid]?.u, q = qtyOf(ch.amt, ch.amtU, u); if (q && (r.qty || 1) === 1) Object.assign(ch, {qty: q, qtyU: u}); }
      if (!Object.keys(ch).length) continue;
      if (r.key[0] === 'o') Object.assign(D.obs.find(o => 'o' + o.ts === r.key), ch); else D.recx[r.key] = {...(D.recx[r.key] || {}), ...ch};
      n++;
    }
    save(); renderAll(); flash('#idStatus', `${n}件の記録に識別項目を補った（「元に戻す」は組み替え欄のボタン）` + secs());
  } catch (e) { flash('#idStatus', '推定できなかった：' + e.message); }
};

// ---------- 消費税率の設定
function renderTax() {
  $('#taxRed').value = D.tax.red; $('#taxStd').value = D.tax.std;
  const cats = [...new Set(allProducts().map(x => x.c))].sort((a, b) => a.localeCompare(b, 'ja'));
  $('#taxCats').innerHTML = cats.map(c => `<div class="row" style="align-items:center;margin:2px 0"><span style="flex:1">${esc(c)}</span><select data-tc="${esc(c)}" style="flex:0 1 150px"><option value="red" ${taxClsOf(c) === 'red' ? 'selected' : ''}>軽減（${D.tax.red}%）</option><option value="std" ${taxClsOf(c) === 'std' ? 'selected' : ''}>標準（${D.tax.std}%）</option></select></div>`).join('');
  $('#taxCats').querySelectorAll('[data-tc]').forEach(x => x.onchange = () => { D.taxCls[x.dataset.tc] = x.value; save(); });
}
for (const [id, k] of [['#taxRed', 'red'], ['#taxStd', 'std']]) $(id).onchange = e => { const v = Number(e.target.value); if (v >= 0 && v < 100) { D.tax[k] = v; save(); renderAll(); } else e.target.value = D.tax[k]; };

// ---------- b9への移行：これまでの店頭記録（税込で記録）を税抜に換算
const TAXIN_SRC = ['店頭撮影', 'かざし読取', 'レシート', '手入力'];
function toEx(list) {
  const pm = pmap(); let n = 0;
  for (const o of list) if (o.price != null && TAXIN_SRC.includes(o.src) && o.priceIn == null) { o.priceIn = o.price; o.price = exFrom(o.price, rateOf(pm[mergedTo(o.pid)]?.c)); n++; }
  return n;
}
function migrate9() {
  if ((D.dataVer || 0) >= 9 || !P.length) return;
  const n = toEx(D.obs), pm = pmap();
  for (const f of D.flyer) for (const i of (f.items || [])) if (i.price != null && i.priceIn == null) { i.priceIn = i.price; i.price = exFrom(i.price, rateOf(pm[i.match_id]?.c)); }
  D.dataVer = 9; save();
  if (n) setTimeout(() => flash('#scanStatus', `Rev.0.1b9：これまでの店頭記録 ${n}件を税込から税抜に換算した（違っていれば商品の画面の価格履歴で修正）`), 0);
}

// ---------- タブ・起動
document.querySelectorAll('nav button').forEach(b => b.onclick = () => {
  document.querySelectorAll('nav button').forEach(x => x.setAttribute('aria-current', x === b));
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('on', v.id === 'v-' + b.dataset.v)); scrollTo(0, 0);
});
function renderAll() {
  renderStores(); renderQuick(); renderList(); renderSale(); renderNetCats(); renderHiddenProds(); renderNag(); renderTax(); renderGate(); $('#rgUndo').hidden = !D.rgUndo; $('#thumbOn').checked = !D.thumbOff; renderThumbInfo();
  $('#seedInfo').textContent = P.length ? `読み込み済み：店舗 ${SEED_S.length}・商品 ${P.length}・価格記録 ${R.length}件` : '未読み込み。配布された seed.json を選択';
  $('#state').textContent = `店頭記録 ${D.obs.length}件${D.key ? '' : '・AI未設定'}`;
}
(async () => {
  if (D.seed) loadSeed(D.seed);
  else { try { const r = await fetch('seed.json'); if (r.ok) loadSeed(await r.json()); } catch (e) {} }
  if (!D.dataVer && !D.obs.length) D.dataVer = 9;   // 新規利用は換算不要
  D.lastStore = D.store || D.lastStore; D.store = null;   // 起動時は店を未選択にする
  migrate9(); renderAll(); setTimeout(() => pruneThumbs().then(renderThumbInfo), 3000);
  if (!P.length) document.querySelector('nav button[data-v=set]').click();
  else if (Object.keys(D.geo).length) locate(false);
})();
}
