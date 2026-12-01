// Wishlist (cards you want, with an optional "tell me when it's this cheap" price) and price
// alerts (big moves on cards you own or want). The wishlist is part of the online backup;
// alert state stays on each device.
'use strict';

const Wishlist = {
  key: 'df.wishlist.v1',
  _items: null,
  items() {
    if (!this._items) { try { this._items = JSON.parse(localStorage.getItem(this.key) || '{}') || {}; } catch (e) { this._items = {}; } }
    return this._items;
  },
  replace(items) { this._items = items || {}; this.write(); },
  write() {
    try { localStorage.setItem(this.key, JSON.stringify(this._items)); } catch (e) { /* storage full */ }
    window.Sync?.markDirty();
    window.onWishlistChange?.();
  },
  keyOf(id, version = '') { return version ? `${id}~${version}` : id; },
  has(id) { return Object.values(this.items()).some(w => w.id === id); },
  list() { return Object.values(this.items()).sort((a, b) => b.addedAt - a.addedAt); },
  count() { return Object.values(this.items()).reduce((a, w) => a + (w.qty || 1), 0); },
  // source: where it came from ('card', 'set', 'upgrade', …)
  add(card, qty = 1, version = '', source = '') {
    const items = this.items(), k = this.keyOf(card.id, version), old = items[k];
    items[k] = { k, id: card.id, version, qty: Math.max(qty, old?.qty || 0), card, addedAt: old?.addedAt || Date.now(), source: old?.source || source, target: old?.target ?? null };
    this.write();
  },
  remove(k) { delete this.items()[k]; this.write(); },
  setQty(k, n) { const w = this.items()[k]; if (!w) return; if (n <= 0) return this.remove(k); w.qty = n; this.write(); },
  setVersion(k, version) {
    const items = this.items(), w = items[k];
    if (!w || w.version === version) return;
    delete items[k];
    const nk = this.keyOf(w.id, version);
    items[nk] = { ...w, k: nk, version, qty: Math.max(w.qty, items[nk]?.qty || 0) };
    this.write();
  },
  setTarget(k, usd) { const w = this.items()[k]; if (!w) return; w.target = usd == null || isNaN(usd) ? null : Math.round(usd * 100) / 100; this.write(); },
  // Price of one wanted copy (Near Mint)
  price(w) { return Prices.value(Prices.forVersion(w.id, w.version)); },
};

const PriceAlerts = {
  key: 'df.alerts.v1',
  _s: null,
  state() {
    if (!this._s) {
      try { this._s = JSON.parse(localStorage.getItem(this.key) || 'null'); } catch (e) { this._s = null; }
      this._s = { threshold: 20, owned: true, wish: true, notify: false, base: {}, active: [], targetHit: {}, lastRefresh: null, ...(this._s || {}) };
    }
    return this._s;
  },
  save() { try { localStorage.setItem(this.key, JSON.stringify(this._s)); } catch (e) { /* ignore */ } },
  // Compare today's prices with the price when you last saw an alert (or first owned/wanted it)
  check() {
    const s = this.state(), th = s.threshold / 100, now = Date.now();
    const seen = new Set(s.active.map(a => a.key));
    const fresh = [];
    const upsert = a => {
      const i = s.active.findIndex(x => x.key === a.key);
      if (i >= 0) s.active[i] = { ...s.active[i], ...a }; else { s.active.unshift(a); if (!seen.has(a.key)) fresh.push(a); }
    };
    const drop = key => { s.active = s.active.filter(a => a.key !== key); };
    const moved = (key, price, info) => {
      if (price == null) return;
      const base = s.base[key];
      if (base == null) { s.base[key] = price; return; }
      const diff = price - base;
      if (base > 0 && Math.abs(diff) / base >= th && Math.abs(diff) >= 0.5) upsert({ key, kind: info.kind, name: info.name, detail: info.detail, from: base, to: price, at: now });
      else drop(key);
    };
    if (s.owned) {
      for (const e of Collection.versionEntries()) {
        if (Collection.valueOf(e.key) != null) continue; // your own value: not a market price
        moved(e.key, entryUnitValue(e), { kind: 'owned', name: e.card.name, detail: [e.card.setName, e.version && versionLabelFor(e.card, e.version), e.cond !== 'NM' && condInfo(e.cond).label].filter(Boolean).join(' · ') });
      }
    }
    if (s.wish) {
      for (const w of Wishlist.list()) {
        const p = Wishlist.price(w), key = 'w:' + w.k;
        const detail = [w.card.setName, w.version && versionLabelFor(w.card, w.version)].filter(Boolean).join(' · ');
        if (w.target != null && p != null && p <= w.target) {
          if (!s.targetHit[w.k]) upsert({ key: 't:' + w.k, kind: 'target', name: w.card.name, detail, from: w.target, to: p, at: now });
        } else { delete s.targetHit[w.k]; drop('t:' + w.k); }
        moved(key, p, { kind: 'wish', name: w.card.name, detail });
      }
    }
    // Forget alerts for cards no longer owned / wanted
    const live = new Set([...Object.keys(Collection.data.qty), ...Object.keys(Wishlist.items()).flatMap(k => ['w:' + k, 't:' + k])]);
    s.active = s.active.filter(a => live.has(a.key));
    this.save();
    return fresh;
  },
  dismiss(key) {
    const s = this.state(), a = s.active.find(x => x.key === key);
    if (!a) return;
    if (a.kind === 'target') s.targetHit[key.slice(2)] = true; else s.base[key] = a.to;
    s.active = s.active.filter(x => x.key !== key);
    this.save();
  },
  dismissAll() { for (const a of [...this.state().active]) this.dismiss(a.key); },
};
// Version label without app.js (versionLabel lives in cards.js)
function versionLabelFor(card, key) { return (card.versions || []).find(v => v.key === key)?.label || key.split('|').filter(Boolean).join(' · '); }
