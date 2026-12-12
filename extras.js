// Card condition, sets (completion, master set, binder order, printable checklist), wishlist /
// shopping list and price alerts. Uses helpers from app.js ($, esc, toast, cardTile …).
'use strict';

// ---------- Condition & graded copies ----------
const GRADES = ['10', '9.5', '9', '8.5', '8', '7.5', '7', '6', '5', '4', '3', '2', '1'];
function openCondition(card, fromKey) {
  const dlg = $('#condDlg');
  const [, version] = Collection.parseKey(fromKey || card.id);
  const vName = version ? versionName(card, version) : (hasChoice(card) ? 'Version not set' : '');
  const render = () => {
    const ents = Collection.versionsOf(card.id).filter(v => v.version === version);
    const n = c => ents.find(v => v.cond === c)?.qty || 0;
    const src = Collection.data.qty[fromKey] ? fromKey : ents.sort((a, b) => b.qty - a.qty)[0]?.key;
    const p = Prices.value(Prices.forVersion(card.id, version));
    const graded = ents.filter(v => condInfo(v.cond).graded);
    $('#condBody').innerHTML = `
      <div class="vp-head">${cardImage(card) ? `<img src="${esc(cardImage(card))}" alt="">` : ''}
        <div><h3>${esc(card.name)}</h3><small>${esc(card.setName)} · ${esc(card.localId)}${card.setTotal ? '/' + card.setTotal : ''}${vName ? ' · ' + esc(vName) : ''}</small>
        <p class="hint">What condition are your copies in? Played cards are worth less than the Near Mint market price${p != null ? ` (${Prices.fmt({ usd: p })})` : ''}.</p></div></div>
      <div class="vp-list">${CONDITIONS.map(([code, label, f]) => {
        const k = Collection.keyOf(card.id, version, code), q = n(code);
        return `<div class="vp-row${q ? ' owned' : ''}" data-k="${esc(k)}">
          <div class="vp-name"><b>${esc(label)}</b><small>${p != null ? Prices.fmt({ usd: p * f }) + (f < 1 ? ` <span class="eur">(−${Math.round((1 - f) * 100)}%)</span>` : '') : ''}</small></div>
          ${src && src !== k ? '<button class="vp-move" data-cd="move">Move 1 here</button>' : ''}
          <div class="vp-qty"><button data-cd="dec"${q ? '' : ' disabled'} aria-label="One fewer">−</button><span>${q}</span><button data-cd="inc" aria-label="One more">+</button></div>
        </div>`;
      }).join('')}</div>
      <h3 class="sub">Graded slabs</h3>
      ${graded.length ? `<div class="vp-list">${graded.map(g => `<div class="vp-row owned" data-k="${esc(g.key)}">
          <div class="vp-name"><b>${esc(g.cond)}</b><small>Your value per slab: <input class="cd-value" type="number" min="0" step="0.01" inputmode="decimal" placeholder="${p != null ? p.toFixed(2) : '0.00'}" value="${Collection.valueOf(g.key) ?? ''}" aria-label="Value of one ${esc(g.cond)} slab in dollars"></small></div>
          <div class="vp-qty"><button data-cd="dec" aria-label="One fewer">−</button><span>${g.qty}</span><button data-cd="inc" aria-label="One more">+</button></div>
        </div>`).join('')}</div>` : ''}
      <div class="cd-grade">
        <select id="cdGrader" aria-label="Grading company">${GRADERS.map(g => `<option>${g}</option>`).join('')}</select>
        <select id="cdGrade" aria-label="Grade">${GRADES.map(g => `<option>${g}</option>`).join('')}</select>
        <input id="cdValue" type="number" min="0" step="0.01" inputmode="decimal" placeholder="Value $ (optional)">
        <button class="small primary" data-cd="slab">${src ? 'Move 1 copy into a slab' : 'Add a graded copy'}</button>
      </div>
      <p class="hint">The card database only prices raw cards, so enter what a slab is worth to you (e.g. recent sold prices). Until you do, it counts at the raw Near Mint price (≈).</p>`;
    dlg._src = src;
  };
  render();
  dlg.showModal();
  dlg.onclick = e => {
    if (e.target === dlg) return dlg.close();
    const b = e.target.closest('[data-cd]');
    if (!b) return;
    const row = b.closest('.vp-row'), k = row?.dataset.k;
    if (b.dataset.cd === 'inc') { Collection.data.cards[card.id] = Collection.data.cards[card.id] || card; Collection.setQty(k, (Collection.data.qty[k] || 0) + 1); }
    if (b.dataset.cd === 'dec') Collection.setQty(k, (Collection.data.qty[k] || 0) - 1);
    if (b.dataset.cd === 'move' && dlg._src) Collection.moveKey(dlg._src, k, 1);
    if (b.dataset.cd === 'slab') {
      const cond = `${$('#cdGrader').value === 'Other' ? 'Graded' : $('#cdGrader').value} ${$('#cdGrade').value}`;
      const sk = Collection.keyOf(card.id, version, cond);
      if (dlg._src) Collection.moveKey(dlg._src, sk, 1);
      else { Collection.data.cards[card.id] = Collection.data.cards[card.id] || card; Collection.setQty(sk, (Collection.data.qty[sk] || 0) + 1); }
      const v = parseFloat($('#cdValue').value);
      if (!isNaN(v)) Collection.setValue(sk, v);
    }
    updateCount();
    render();
  };
  dlg.onchange = e => {
    if (!e.target.classList.contains('cd-value')) return;
    const k = e.target.closest('.vp-row').dataset.k, v = parseFloat(e.target.value);
    Collection.setValue(k, isNaN(v) ? null : v);
  };
  return new Promise(res => dlg.addEventListener('close', res, { once: true }));
}

// ---------- Sub-panels on the Cards tab (stats / sets / wishlist: one open at a time) ----------
function showPanel(id) {
  for (const p of ['statsPanel', 'setsPanel', 'wishPanel']) $('#' + p).hidden = p !== id ? true : !$('#' + p).hidden;
  for (const [b, p] of [['statsBtn', 'statsPanel'], ['setsBtn', 'setsPanel'], ['wishBtn', 'wishPanel']]) $('#' + b).classList.toggle('on', !$('#' + p).hidden);
  if (!$('#statsPanel').hidden) renderStats();
  if (!$('#setsPanel').hidden) renderSetList();
  if (!$('#wishPanel').hidden) renderWishlist();
}
// Replace the stats button's own toggle with the shared one
{
  const old = $('#statsBtn'), btn = old.cloneNode(true);
  old.replaceWith(btn);
  btn.addEventListener('click', () => showPanel('statsPanel'));
}
$('#setsBtn').addEventListener('click', () => showPanel('setsPanel'));
$('#wishBtn').addEventListener('click', () => showPanel('wishPanel'));
$('#statsPanel').addEventListener('click', e => { const r = e.target.closest('[data-set]'); if (r) openSetView(r.dataset.set); });

// ---------- Sets ----------
const setCardCache = new Map();
// Every card of a set, in number order (full card details, including versions)
function loadSetCards(setId) {
  if (setCardCache.has(setId)) return setCardCache.get(setId);
  const p = (async () => {
    const out = [];
    for (let page = 1; page <= 8; page++) {
      const d = await gql(`query($f: ID!, $p: Int!) { cards(filters: { id: $f }, pagination: { page: $p, count: 100 }) { ${CARD_FIELDS} } }`, { f: setId + '-', p: page });
      const got = (d.cards || []).filter(c => c && c.set?.id === setId && !isPocketCard(c));
      out.push(...got.map(normalizeCard));
      if ((d.cards || []).length < 100) break;
    }
    const num = c => /^\d+$/.test(c.localId) ? [0, +c.localId, ''] : [1, parseInt(c.localId.replace(/\D/g, '')) || 0, c.localId];
    out.sort((a, b) => { const x = num(a), y = num(b); return x[0] - y[0] || x[1] - y[1] || x[2].localeCompare(y[2]); });
    return out;
  })();
  p.catch(() => setCardCache.delete(setId));
  setCardCache.set(setId, p);
  return p;
}
// Which versions of a card you own (any condition). Copies with no version set count as one.
function ownedVersions(card) {
  const vs = Collection.versionsOf(card.id);
  const keys = new Set(vs.filter(v => v.version).map(v => v.version));
  const unset = vs.some(v => !v.version);
  return { keys, unset, any: vs.length > 0, qty: vs.reduce((a, v) => a + v.qty, 0) };
}
function versionsFor(card) { return card.versions?.length ? card.versions : [{ key: 'normal||||', label: 'Normal' }]; }
function masterCount(cards) {
  let have = 0, all = 0;
  for (const c of cards) {
    const vs = versionsFor(c), o = ownedVersions(c);
    all += vs.length;
    let h = vs.filter(v => o.keys.has(v.key)).length;
    if (o.unset && h < vs.length) h++;
    have += h;
  }
  return { have, all };
}
let setView = { id: null, mode: 'set', show: 'all', layout: 'grid', sort: 'progress' };
function renderSetList() {
  if (setView.id) return renderSetDetail();
  const p = $('#setsPanel');
  const by = new Map();
  for (const e of Collection.versionEntries()) {
    const s = by.get(e.card.setId) || { id: e.card.setId, name: e.card.setName, total: e.card.setTotal || 0, nums: new Set(), copies: 0 };
    s.nums.add(e.card.localId); s.copies += e.qty;
    by.set(e.card.setId, s);
  }
  const info = id => (CardDB.sets || []).find(s => s.id === id) || {};
  let rows = [...by.values()].map(s => ({ ...s, release: info(s.id).releaseDate || '', inSet: [...s.nums].filter(n => /^\d+$/.test(n) && +n <= s.total).length }));
  rows.forEach(r => { r.pct = r.total ? r.inSet / r.total : 0; });
  rows.sort((a, b) => setView.sort === 'release' ? b.release.localeCompare(a.release) : setView.sort === 'name' ? a.name.localeCompare(b.name) : b.pct - a.pct);
  p.innerHTML = `<div class="panel">
    <div class="vt-head"><h3 class="sub">Your sets</h3>
      <div class="seg">${[['progress', 'Most complete'], ['release', 'Newest'], ['name', 'A–Z']].map(([k, l]) => `<button data-ss="${k}" class="${setView.sort === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
    <form id="setOpen" class="row set-open"><input id="setOpenInput" list="setNames" placeholder="Open any set: name or code, e.g. Obsidian Flames or OBF" autocomplete="off"><button class="small">Open</button>
      <datalist id="setNames">${(CardDB.sets || []).slice().sort((a, b) => (b.releaseDate || '').localeCompare(a.releaseDate || '')).map(s => `<option value="${esc(s.name)}">`).join('')}</datalist></form>
    ${rows.length ? `<div class="set-rows">${rows.map(r => `<button class="set-row" data-open="${esc(r.id)}">
        <span class="sr-n"><b>${esc(r.name)}</b><small>${esc(CardDB.setCode(r.id))}${r.release ? ' · ' + r.release.slice(0, 4) : ''} · ${r.copies} card${r.copies === 1 ? '' : 's'}</small></span>
        <span class="simbar"><i style="width:${Math.max(2, Math.round(r.pct * 100))}%"></i></span>
        <span class="sr-p"><b>${Math.round(r.pct * 100)}%</b><small>${r.inSet}/${r.total || '?'}</small></span></button>`).join('')}</div>`
      : '<p class="hint">Add some cards and your sets show up here.</p>'}
    <p class="hint">Percent = different card numbers you own out of the set’s printed size. Open a set for secret rares, the master set (every version) and binder pages.</p></div>`;
}
async function openSetView(setId) {
  setView = { ...setView, id: setId, show: 'all' };
  if ($('#setsPanel').hidden) { if (!$('#tab-collection').classList.contains('active')) showTab('collection'); showPanel('setsPanel'); }
  else renderSetDetail();
  $('#setsPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
async function renderSetDetail() {
  const p = $('#setsPanel'), id = setView.id;
  const info = (CardDB.sets || []).find(s => s.id === id) || { id, name: id };
  p.innerHTML = `<div class="panel"><p class="hint">${spin(`Loading ${info.name}…`)}</p></div>`;
  let cards;
  try { cards = await loadSetCards(id); } catch (e) { p.innerHTML = `<div class="panel"><button class="small" data-sv="back">← All sets</button><p class="hint err">Couldn’t load the set: ${esc(e.message)}</p></div>`; return; }
  if (setView.id !== id) return;
  const official = info.cardCount?.official || cards.length;
  const isMain = c => /^\d+$/.test(c.localId) && +c.localId <= official;
  const main = cards.filter(isMain), secret = cards.filter(c => !isMain(c));
  const have = c => ownedVersions(c).any;
  const mc = masterCount(cards);
  const owned = cards.filter(have);
  const missing = cards.filter(c => !have(c));
  let list = setView.mode === 'set' ? cards : cards;
  if (setView.show === 'missing') list = setView.mode === 'master' ? cards.filter(c => { const o = ownedVersions(c); return versionsFor(c).some(v => !o.keys.has(v.key)) && !(o.unset && versionsFor(c).length === 1); }) : missing;
  if (setView.show === 'owned') list = owned;
  const missingCost = missing.reduce((a, c) => a + (Prices.value(Prices.get(c.id)) || 0), 0);
  const priced = missing.filter(c => Prices.get(c.id)).length;
  const bar = (a, b) => `<span class="simbar"><i style="width:${b ? Math.max(1, Math.round(a / b * 100)) : 0}%"></i></span>`;
  const tile = c => {
    const o = ownedVersions(c), vs = versionsFor(c);
    const img = cardImage(c);
    const wish = Wishlist.has(c.id);
    return `<div class="set-card${o.any ? ' have' : ''}" data-id="${esc(c.id)}">
      <div class="sc-img" data-sv="zoom">${img ? `<img loading="lazy" src="${esc(img)}" alt="${esc(c.name)}">` : `<span class="sh-noimg"></span>`}${o.any ? `<span class="sc-qty">×${o.qty}</span>` : ''}</div>
      <div class="sc-meta"><b>${esc(c.localId)}</b> <span>${esc(c.name)}</span></div>
      ${setView.mode === 'master' ? `<div class="sc-vers">${vs.map(v => `<span class="${o.keys.has(v.key) || (o.unset && vs.length === 1) ? 'on' : ''}" title="${esc(v.label)}">${esc(shortVersion(v.label))}</span>`).join('')}</div>` : ''}
      <div class="sc-act"><button class="small" data-sv="add" title="Add to collection">+</button>${o.any && setView.mode === 'set' ? '' : `<button class="small${wish ? ' on' : ''}" data-sv="wish" title="${wish ? 'On your wishlist' : 'Add to wishlist'}"><svg class="i"><use href="#i-bookmark"/></svg></button>`}</div>
    </div>`;
  };
  const grid = setView.layout === 'binder'
    ? Array.from({ length: Math.ceil(list.length / 9) }, (_, i) => `<div class="binder-page"><div class="bp-head">Page ${i + 1} · ${esc(list[i * 9].localId)}–${esc(list[Math.min(list.length, i * 9 + 9) - 1].localId)}</div><div class="bp-grid">${list.slice(i * 9, i * 9 + 9).map(tile).join('')}</div></div>`).join('')
    : `<div class="set-grid">${list.map(tile).join('')}</div>`;
  p.innerHTML = `<div class="panel set-detail">
    <div class="sd-head"><button class="small" data-sv="back">← All sets</button>
      <div><h2>${esc(info.name)} <small>${esc(CardDB.setCode(id))}${info.releaseDate ? ' · ' + esc(info.releaseDate) : ''}</small></h2></div></div>
    <div class="sd-progress">
      <div><span>Set (1–${official})</span>${bar(main.filter(have).length, main.length)}<b>${main.filter(have).length}/${main.length}</b></div>
      ${secret.length ? `<div><span>Secret rares &amp; extras</span>${bar(secret.filter(have).length, secret.length)}<b>${secret.filter(have).length}/${secret.length}</b></div>` : ''}
      <div><span>Master set (every version)</span>${bar(mc.have, mc.all)}<b>${mc.have}/${mc.all}</b></div>
    </div>
    <div class="sd-controls">
      <div class="seg">${[['set', 'Cards'], ['master', 'Master set']].map(([k, l]) => `<button data-mode="${k}" class="${setView.mode === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="seg">${[['all', 'All'], ['missing', 'Missing'], ['owned', 'Owned']].map(([k, l]) => `<button data-show="${k}" class="${setView.show === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="seg">${[['grid', 'Grid'], ['binder', 'Binder pages']].map(([k, l]) => `<button data-layout="${k}" class="${setView.layout === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    </div>
    <div class="row sd-actions">
      ${missing.length ? `<button class="small" data-sv="price">${priced === missing.length ? `Missing cards: about ${Prices.fmt({ usd: missingCost })}` : `Price the ${missing.length} missing cards`}</button>
      <button class="small" data-sv="wishall"><svg class="i"><use href="#i-bookmark"/></svg>Add missing to wishlist</button>` : '<span class="ok-text"><b>Complete!</b></span>'}
      <button class="small" data-sv="print"><svg class="i"><use href="#i-print"/></svg>Print checklist</button>
    </div>
    ${list.length ? grid : '<p class="hint">Nothing to show here.</p>'}
  </div>`;
}
const shortVersion = label => label.replace(/Reverse Holo/i, 'Rev').replace(/1st Edition/i, '1st').replace(/Normal/i, 'N').replace(/Holo/i, 'H').replace(/ · /g, ' ').slice(0, 10);
$('#setsPanel').addEventListener('click', async e => {
  const t = e.target.closest('[data-ss],[data-open],[data-sv],[data-mode],[data-show],[data-layout]');
  if (!t) return;
  if (t.dataset.ss) { setView.sort = t.dataset.ss; return renderSetList(); }
  if (t.dataset.open) return openSetView(t.dataset.open);
  if (t.dataset.mode) { setView.mode = t.dataset.mode; return renderSetDetail(); }
  if (t.dataset.show) { setView.show = t.dataset.show; return renderSetDetail(); }
  if (t.dataset.layout) { setView.layout = t.dataset.layout; return renderSetDetail(); }
  const act = t.dataset.sv;
  if (act === 'back') { setView.id = null; return renderSetList(); }
  const cards = await loadSetCards(setView.id);
  const card = cards.find(c => c.id === t.closest('.set-card')?.dataset.id);
  if (act === 'zoom' && card) return openCard(card);
  if (act === 'add' && card) {
    if (hasChoice(card)) await openVersionPicker(card); else { Collection.add(card, 1, card.versions?.[0]?.key || ''); toast(`Added ${card.name}`); }
    updateCount(); return renderSetDetail();
  }
  if (act === 'wish' && card) {
    if (Wishlist.has(card.id)) { for (const w of Wishlist.list().filter(w => w.id === card.id)) Wishlist.remove(w.k); toast(`Removed ${card.name} from your wishlist`); }
    else { Wishlist.add(card, 1, '', 'set'); toast(`${card.name} added to your wishlist`); }
    return renderSetDetail();
  }
  if (act === 'wishall') {
    const miss = cards.filter(c => !ownedVersions(c).any && !Wishlist.has(c.id));
    if (!miss.length) return toast('They’re already all on your wishlist');
    if (!confirm(`Add ${miss.length} missing cards from this set to your wishlist?`)) return;
    for (const c of miss) Wishlist.items()[Wishlist.keyOf(c.id)] = { k: c.id, id: c.id, version: '', qty: 1, card: c, addedAt: Date.now(), source: 'set', target: null };
    Wishlist.write();
    toast(`Added ${miss.length} cards to your wishlist`);
    return renderSetDetail();
  }
  if (act === 'price') {
    const miss = cards.filter(c => !ownedVersions(c).any);
    t.disabled = true;
    await loadPrices(miss.map(c => c.id), (n, tot) => { t.textContent = `Pricing… ${n}/${tot}`; });
    return renderSetDetail();
  }
  if (act === 'print') return printChecklist(cards);
});
$('#setsPanel').addEventListener('submit', e => {
  e.preventDefault();
  const q = $('#setOpenInput').value.trim();
  if (!q) return;
  const s = (CardDB.sets || []).find(x => x.name.toLowerCase() === q.toLowerCase()) || CardDB.findSet(q);
  if (!s) return toast(`No set found for “${q}”`);
  openSetView(s.id);
});
// A plain list to print and tick off (or keep next to your binder)
function printChecklist(cards) {
  const info = (CardDB.sets || []).find(s => s.id === setView.id) || { name: setView.id };
  const master = setView.mode === 'master';
  $('#printArea').innerHTML = `<h1>${esc(info.name)} <small>${esc(CardDB.setCode(setView.id))}</small></h1>
    <p>${master ? 'Master set checklist (every version)' : 'Checklist'} · printed ${new Date().toLocaleDateString()} · ☑ = in your collection</p>
    <table><thead><tr><th></th><th>#</th><th>Card</th><th>Rarity</th>${master ? '<th>Versions</th>' : ''}<th>Binder</th></tr></thead><tbody>
    ${cards.map((c, i) => { const o = ownedVersions(c); return `<tr><td>${o.any ? '☑' : '☐'}</td><td>${esc(c.localId)}</td><td>${esc(c.name)}</td><td>${esc(c.rarity || '')}</td>${master ? `<td>${versionsFor(c).map(v => `${o.keys.has(v.key) ? '☑' : '☐'} ${esc(v.label)}`).join('<br>')}</td>` : ''}<td>p${Math.floor(i / 9) + 1}·${i % 9 + 1}</td></tr>`; }).join('')}
    </tbody></table>`;
  window.print();
}

// ---------- Wishlist / shopping list ----------
function renderWishCount() {
  const n = Wishlist.count(), el = $('#wishCount');
  el.hidden = !n; el.textContent = n;
}
window.onWishlistChange = () => { renderWishCount(); if (!$('#wishPanel').hidden) renderWishlist(); };
let wishPricing = false;
async function renderWishlist() {
  const p = $('#wishPanel'), list = Wishlist.list();
  if (!list.length) {
    p.innerHTML = `<div class="panel"><h3 class="sub">Wishlist</h3><p class="hint">Nothing here yet. Add cards from a card’s details (“Add to wishlist”), from missing cards in <b>Sets</b>, or from a deck’s upgrade list. Set a price on any card to get an alert when it drops that low.</p></div>`;
    return;
  }
  const need = list.filter(w => !Prices.get(w.id)).map(w => w.id);
  if (need.length && !wishPricing) {
    wishPricing = true;
    loadPrices(need).finally(() => { wishPricing = false; if (!$('#wishPanel').hidden) renderWishlist(); });
  }
  const total = list.reduce((a, w) => a + (Wishlist.price(w) || 0) * w.qty, 0);
  const unpriced = list.filter(w => Wishlist.price(w) == null).length;
  p.innerHTML = `<div class="panel wish">
    <div class="vt-head"><h3 class="sub">Wishlist · ${Wishlist.count()} card${Wishlist.count() === 1 ? '' : 's'}</h3>
      <div class="row"><button class="small" data-w="copy"><svg class="i"><use href="#i-copy"/></svg>Copy shopping list</button></div></div>
    <div class="vt-summary"><b>${Prices.fmt({ usd: total })}</b><small>for everything (Near Mint market prices)${unpriced ? ` · ${wishPricing ? 'loading prices…' : unpriced + ' without a price'}` : ''}</small></div>
    <ul class="wish-list">${list.map(w => {
      const c = w.card, pr = Wishlist.price(w);
      const hit = w.target != null && pr != null && pr <= w.target;
      return `<li data-k="${esc(w.k)}">
        ${cardImage(c) ? `<img src="${esc(cardImage(c))}" alt="" loading="lazy" data-w="zoom">` : '<span class="sh-noimg"></span>'}
        <div class="wl-main">
          <b>${esc(c.name)}</b><small>${esc(c.setName)} · ${esc(c.localId)}${c.setTotal ? '/' + c.setTotal : ''}</small>
          ${hasChoice(c) ? `<select data-w="version" aria-label="Version">${['', ...c.versions.map(v => v.key)].map(k => `<option value="${esc(k)}"${k === w.version ? ' selected' : ''}>${k ? esc(versionName(c, k)) : 'Any version'}</option>`).join('')}</select>` : ''}
          <label class="wl-target">Alert at ≤ $<input data-w="target" type="number" min="0" step="0.01" inputmode="decimal" value="${w.target ?? ''}" placeholder="—"></label>
        </div>
        <div class="wl-side">
          <span class="price${hit ? ' up' : ''}">${pr != null ? Prices.fmt({ usd: pr }) : '—'}${w.qty > 1 && pr != null ? ` <small>× ${w.qty} = ${Prices.fmt({ usd: pr * w.qty })}</small>` : ''}</span>
          <div class="vp-qty"><button data-w="dec" aria-label="One fewer">−</button><span>${w.qty}</span><button data-w="inc" aria-label="One more">+</button></div>
          <div class="row"><button class="small primary" data-w="got" title="Add it to your collection">Got it</button><button class="small ghost" data-w="remove" aria-label="Remove from wishlist"><svg class="i"><use href="#i-x"/></svg></button></div>
        </div></li>`;
    }).join('')}</ul></div>`;
}
$('#wishPanel').addEventListener('click', async e => {
  const b = e.target.closest('[data-w]');
  if (!b || b.tagName === 'SELECT' || b.tagName === 'INPUT') return;
  if (b.dataset.w === 'copy') {
    const lines = Wishlist.list().map(w => { const pr = Wishlist.price(w); return `${w.qty}× ${w.card.name} — ${w.card.setName} (${CardDB.setCode(w.card.setId)}) ${w.card.localId}${w.card.setTotal ? '/' + w.card.setTotal : ''}${w.version ? ', ' + versionName(w.card, w.version) : ''}${pr != null ? ` — ${Prices.fmt({ usd: pr })}` : ''}`; });
    const text = `Pokémon cards I’m looking for:\n${lines.join('\n')}`;
    try { await navigator.clipboard.writeText(text); toast(`Copied ${lines.length} cards`); }
    catch (err) { prompt('Copy your shopping list:', text); }
    return;
  }
  const k = b.closest('li')?.dataset.k, w = Wishlist.items()[k];
  if (!w) return;
  if (b.dataset.w === 'zoom') return openCard(w.card);
  if (b.dataset.w === 'inc') Wishlist.setQty(k, w.qty + 1);
  if (b.dataset.w === 'dec') Wishlist.setQty(k, w.qty - 1);
  if (b.dataset.w === 'remove') Wishlist.remove(k);
  if (b.dataset.w === 'got') {
    // You choose the version (and it goes in your collection); one fewer wanted
    const before = Collection.count(w.id);
    if (w.version) Collection.add(w.card, 1, w.version);
    else if (hasChoice(w.card)) await openVersionPicker(w.card);
    else Collection.add(w.card, 1, w.card.versions?.[0]?.key || '');
    if (Collection.count(w.id) > before) { Wishlist.setQty(k, w.qty - 1); toast(`${w.card.name} added to your collection`); }
    updateCount();
  }
});
$('#wishPanel').addEventListener('change', e => {
  const k = e.target.closest('li')?.dataset.k;
  if (!k) return;
  if (e.target.dataset.w === 'version') Wishlist.setVersion(k, e.target.value);
  if (e.target.dataset.w === 'target') { const v = parseFloat(e.target.value); Wishlist.setTarget(k, isNaN(v) ? null : v); PriceAlerts.check(); renderAlertsBadge(); }
});

// ---------- Price alerts ----------
function renderAlertsBadge() {
  const n = PriceAlerts.state().active.length, el = $('#alertsCount');
  el.hidden = !n; el.textContent = n > 9 ? '9+' : n;
  $('#alertsBtn').title = n ? `${n} price alert${n === 1 ? '' : 's'}` : 'Price alerts';
}
function renderAlerts() {
  const s = PriceAlerts.state();
  const pct = a => a.from ? Math.round((a.to - a.from) / a.from * 100) : 0;
  $('#alertsBody').innerHTML = `<h2>Price alerts</h2>
    ${s.active.length ? `<ul class="alert-list">${s.active.map(a => `<li data-key="${esc(a.key)}">
        <span class="al-icon ${a.kind === 'target' || a.to < a.from ? (a.kind === 'owned' ? 'down' : 'up') : (a.kind === 'owned' ? 'up' : 'down')}">${a.kind === 'target' ? '🎯' : a.to > a.from ? '▲' : '▼'}</span>
        <span class="al-text"><b>${esc(a.name)}</b><small>${esc(a.detail)}${a.kind === 'owned' ? ' · you own it' : ' · on your wishlist'}</small>
          <span>${a.kind === 'target' ? `Now ${Prices.fmt({ usd: a.to })} — at or below your ${Prices.fmt({ usd: a.from })}` : `${Prices.fmt({ usd: a.from })} → <b>${Prices.fmt({ usd: a.to })}</b> (${pct(a) > 0 ? '+' : ''}${pct(a)}%)`}</span></span>
        <button class="small" data-al="dismiss">OK</button></li>`).join('')}</ul>
      <button class="small" data-al="all">Dismiss all</button>`
    : '<p class="hint">No alerts right now.</p>'}
    <h3 class="sub">Settings</h3>
    <div class="al-settings">
      <label>Alert when a price moves by <select data-al="threshold">${[10, 20, 30, 50].map(t => `<option value="${t}"${t === s.threshold ? ' selected' : ''}>${t}%</option>`).join('')}</select> or more</label>
      <label class="check"><input type="checkbox" data-al="owned"${s.owned ? ' checked' : ''}> Cards I own</label>
      <label class="check"><input type="checkbox" data-al="wish"${s.wish ? ' checked' : ''}> Cards on my wishlist (plus the “alert at” prices you set there)</label>
      <label class="check"><input type="checkbox" data-al="notify"${s.notify && typeof Notification !== 'undefined' && Notification.permission === 'granted' ? ' checked' : ''}${typeof Notification === 'undefined' ? ' disabled' : ''}> Also show a phone notification</label>
    </div>
    <p class="hint">Prices are checked once a day when you open the app (changes under $0.50 are ignored). Phones can’t be alerted while the app is closed. ${s.lastRefresh ? `Last checked ${esc(s.lastRefresh)}.` : ''}</p>
    <button class="small" data-al="check"><svg class="i"><use href="#i-refresh"/></svg>Check prices now</button> <span id="alStatus" class="hint"></span>`;
}
$('#alertsBtn').addEventListener('click', () => { renderAlerts(); $('#alertsDlg').showModal(); });
$('#alertsDlg').addEventListener('click', async e => {
  if (e.target.id === 'alertsDlg') return $('#alertsDlg').close();
  const b = e.target.closest('[data-al]');
  if (!b || b.tagName === 'INPUT' || b.tagName === 'SELECT') return;
  if (b.dataset.al === 'dismiss') PriceAlerts.dismiss(b.closest('li').dataset.key);
  if (b.dataset.al === 'all') PriceAlerts.dismissAll();
  if (b.dataset.al === 'check') { b.disabled = true; await refreshPrices({ force: true, onProgress: (n, t) => { const el = $('#alStatus'); if (el) el.textContent = `Checking ${n}/${t}…`; } }); }
  renderAlerts(); renderAlertsBadge();
});
$('#alertsDlg').addEventListener('change', async e => {
  const s = PriceAlerts.state(), a = e.target.dataset.al;
  if (a === 'threshold') s.threshold = +e.target.value;
  if (a === 'owned' || a === 'wish') s[a] = e.target.checked;
  if (a === 'notify') {
    if (e.target.checked && Notification.permission !== 'granted') {
      const r = await Notification.requestPermission();
      if (r !== 'granted') { e.target.checked = false; toast('Notifications are blocked for this site in your browser settings'); }
    }
    s.notify = e.target.checked;
  }
  PriceAlerts.save();
  PriceAlerts.check(); renderAlerts(); renderAlertsBadge();
});
async function notifyAlerts(fresh) {
  const s = PriceAlerts.state();
  if (!fresh.length || !s.notify || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  const body = fresh.slice(0, 3).map(a => `${a.name}: ${Prices.fmt({ usd: a.from })} → ${Prices.fmt({ usd: a.to })}`).join('\n') + (fresh.length > 3 ? `\n+${fresh.length - 3} more` : '');
  const title = `${fresh.length} price alert${fresh.length === 1 ? '' : 's'}`;
  try { const reg = await navigator.serviceWorker?.getRegistration(); if (reg) reg.showNotification(title, { body, icon: 'icons/icon-192.png', tag: 'df-prices' }); else new Notification(title, { body }); } catch (e) { /* ignore */ }
}
// Once a day: refresh prices of cards you own or want (a few at a time, in the background),
// save today's value point and check for alerts.
async function refreshPrices({ force = false, onProgress } = {}) {
  const s = PriceAlerts.state(), day = typeof today === 'function' ? today() : new Date().toISOString().slice(0, 10);
  if (!force && s.lastRefresh === day) { notifyAlerts(PriceAlerts.check()); renderAlertsBadge(); return; }
  if (!force && navigator.connection?.saveData) return;
  const ids = [...new Set([...Collection.entries().filter(e => !e.card.virtual).map(e => e.card.id), ...Wishlist.list().map(w => w.id)])];
  const all = Prices.load();
  const stale = ids.filter(id => !all[id] || Date.now() - all[id].at > 20 * 3600e3 || force);
  let done = 0;
  await mapLimitC(stale, force ? 4 : 2, async id => {
    // Stay out of the way: a scan's own price lookups go first
    while (!force && (window.__priceHold || 0) > Date.now()) await new Promise(r => setTimeout(r, 400));
    if (Prices.get(id) && Date.now() - Prices.load()[id].at < 20 * 3600e3 && !force) { onProgress?.(++done, stale.length); return; }
    fullCardCache.delete(id); await fetchCardFull(id); onProgress?.(++done, stale.length); if (done % 25 === 0) Prices.save();
  });
  Prices.save();
  s.lastRefresh = day; PriceAlerts.save();
  try { ValueHistory.record(Collection.versionEntries()); } catch (e) { /* ignore */ }
  notifyAlerts(PriceAlerts.check());
  renderAlertsBadge();
}

renderWishCount();
renderAlertsBadge();
setTimeout(() => refreshPrices().catch(() => {}), 6000);
