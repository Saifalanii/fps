// Phone and tablet support: on-screen controls that feed the same Input object as the keyboard and mouse.
(function (BW) {
  'use strict';
  const q = location.search;
  const TOUCH = /[?&]touch\b/.test(q) || (matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0);
  BW.touch = TOUCH; if (!TOUCH) return;
  document.documentElement.classList.add('touch');
  const I = BW.Input.prototype;
  // no pointer lock on a phone
  I.capture = function () { this.clear(); this.on = true; this.locked = false; this.free = false; };
  I._ask = function () {};
  // a new phone player starts on the light graphics preset; Auto still adapts from there
  const choose = BW.Renderer.prototype.choose;
  // Safety net: a mark stays in storage while a raised quality is on screen. Leaving the page normally removes it; if it is still there at the next start, the game crashed and goes back to Auto.
  const MARK = 'bw_gfx_mark', ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* storage blocked */ } return null; };
  const toAuto = () => { try { const o = JSON.parse(ls('bw_settings')) || {}; o.quality = 'auto'; ls('bw_settings', JSON.stringify(o)); } catch (e) { /* nothing saved */ } };
  let raised = false, fellBack = false; const mark = () => ls(MARK, raised && !document.hidden ? '1' : null);
  if (ls(MARK)) { toAuto(); ls(MARK, null); fellBack = true; }
  document.addEventListener('visibilitychange', mark); addEventListener('pagehide', () => ls(MARK, null)); addEventListener('pageshow', mark);
  BW.Renderer.prototype.choose = function (name) {
    if (!this._phone) {
      this._phone = true; this.autoQ = 'low';
      this.r.domElement.addEventListener('webglcontextlost', () => { if (raised) toAuto(); ls(MARK, null); const t = +ls('bw_gfx_lost') || 0; if (Date.now() - t > 60000) { ls('bw_gfx_lost', String(Date.now())); location.reload(); } });
    }
    raised = name !== 'auto' && name !== 'low'; mark();
    // the level this phone could really keep up with is remembered until the player picks another one
    const cap = (ls('bw_gfx_cap') || '').split('>'); if (this._asked !== undefined && this._asked !== name) { cap.length = 0; ls('bw_gfx_cap', null); }
    this._asked = name; this.onLevel = n => ls('bw_gfx_cap', n === this._asked || this._asked === 'auto' ? null : this._asked + '>' + n);
    if (raised && cap[0] === name && cap[1]) { this.auto = false; if (this.qName !== cap[1]) this.setQuality(cap[1]); return; }
    return choose.call(this, name);
  };

  const LOOK = 2.4;                 // drag-to-look speed
  let autoFire = true; try { autoFire = localStorage.getItem('bw_autofire') !== '0'; } catch (e) { /* storage blocked */ }
  let hpBar, root, stick, nub, btn = {}, ptr = new Map(), fireHeld = false, autoOn = false, wasGame = false;
  const inp = () => BW.G && BW.G.inp;
  const press = code => { const i = inp(); if (!i || !i.on) return; i.k[code] = true; i.hit[code] = true; };
  const lift = code => { const i = inp(); if (i) i.k[code] = false; };

  const svg = d => '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
  const ICON = {
    fire: svg('<g transform="rotate(-45 24 24)" fill="currentColor" stroke="none"><path d="M18 19c0-8 3-12 6-14 3 2 6 6 6 14z"/><path d="M18 22h12v17H18zM17 41h14v4H17z"/></g>'),
    ads: svg('<circle cx="24" cy="24" r="14"/><path d="M24 4v11M24 33v11M4 24h11M33 24h11"/>'),
    jump: svg('<circle cx="28" cy="9" r="4" fill="currentColor"/><path d="M12 20l10-3 6 6 9-3M26 23l-4 10 9 4-2 8M22 32l-11 6"/>'),
    crouch: svg('<circle cx="27" cy="12" r="4" fill="currentColor"/><path d="M26 18l-7 10h13l-3 14M19 28l-7 14M27 22l11 3"/>'),
    reload: svg('<path d="M38 18A15 15 0 0 0 11 17M10 30a15 15 0 0 0 27 1"/><path d="M39 8v11H28M9 40V29h11"/>'),
    frag: svg('<circle cx="23" cy="29" r="12"/><path d="M19 17v-6h9v6M28 12l8 3v11M11 29h24"/>'),
    tac: svg('<rect x="16" y="15" width="16" height="28" rx="3"/><path d="M20 15V8h10l6 5M16 25h16"/>'),
    s1: svg('<circle cx="24" cy="24" r="18"/><circle cx="24" cy="24" r="9"/><path d="M24 24l12-13"/>'),
    s2: svg('<path d="M24 4l4 15 15 10v5l-15-5-1 9 6 5v3l-9-3-9 3v-3l6-5-1-9-15 5v-5l15-10z" fill="currentColor" stroke="none"/>'),
    s3: svg('<circle cx="11" cy="12" r="7"/><circle cx="37" cy="12" r="7"/><circle cx="11" cy="36" r="7"/><circle cx="37" cy="36" r="7"/><path d="M16 17l16 14M32 17L16 31"/><rect x="19" y="19" width="10" height="10" fill="currentColor"/>'),
    pause: svg('<path d="M17 10v28M31 10v28"/>')
  };

  // id, label, key code (or special). Fire and aim act at once and can be dragged to turn; everything else acts on a clean tap,
  // so a thumb that slides across a button while aiming only turns the view.
  const BUTTONS = [
    ['fire', 'FIRE', 'fire'], ['lfire', 'LEFT FIRE', 'fire'], ['ads', 'AIM', 'ads'], ['jump', 'JUMP', 'Space'], ['crouch', 'DUCK', 'KeyC'],
    ['reload', 'RELOAD', 'KeyR'], ['frag', 'FRAG', 'KeyG'], ['tac', 'TAC', 'KeyQ'],
    ['use', 'PICK UP', 'KeyF'], ['w0', '', 'w0'], ['w1', '', 'w1'], ['s1', 'RECON', 'Digit3'], ['s2', 'STRIKE', 'Digit4'], ['s3', 'DRONE', 'Digit5'],
    ['auto', 'AUTO', 'auto'], ['score', 'SCORE', 'Tab'], ['pause', 'II', 'pause']
  ];

  // ---- options and the player's own layout
  const store = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k)); localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage blocked */ } return null; };
  const opt = Object.assign({ lfire: 'aim', ads: 'tap' }, store('bw_touch')); let lay = store('bw_layout') || {}, edit = null;
  const NAMES = { stick: 'Move stick', hp: 'Health', mm: 'Minimap', feed: 'Kill feed', fire: 'Fire', lfire: 'Left fire', ads: 'Aim', jump: 'Jump', crouch: 'Crouch', reload: 'Reload', frag: 'Frag grenade', tac: 'Flash grenade', w0: 'Weapon 1', w1: 'Weapon 2', s1: 'Recon sweep', s2: 'Airstrike', s3: 'Drone', auto: 'Auto fire', pause: 'Pause' };
  const els = id => id === 'mm' ? [document.querySelector('#ui .mm'), root.querySelector('#ed-mm')] : id === 'feed' ? [document.querySelector('#ui .feed'), root.querySelector('#ed-feed')] : id === 'stick' ? [stick] : id === 'hp' ? [hpBar] : [btn[id]];
  function applyLayout() {
    for (const id in NAMES) { const o = lay[id] || {}; for (const el of els(id)) if (el) {
      if (id === 'stick') { el.style.setProperty('--stx', (o.x || 0) + 'px'); el.style.setProperty('--sty', (o.y || 0) + 'px'); } else el.style.translate = o.x || o.y ? (o.x || 0) + 'px ' + (o.y || 0) + 'px' : '';
      el.style.scale = o.s ? String(o.s) : ''; el.style.setProperty('--op', o.o || 1);
    } }
  }
  // The cutout sits on one side only, and only in the middle of it: the other side and all four corners are free.
  function insets() {
    const h = document.documentElement, p = document.createElement('div'); p.style.cssText = 'position:fixed;visibility:hidden;padding:0 env(safe-area-inset-right,0px) 0 env(safe-area-inset-left,0px)'; document.body.appendChild(p); const c = getComputedStyle(p), l = parseFloat(c.paddingLeft) || 0, r = parseFloat(c.paddingRight) || 0; p.remove();
    const a = window.orientation !== undefined ? window.orientation : screen.orientation ? screen.orientation.angle : 0; h.style.removeProperty('--slx'); h.style.removeProperty('--srx');
    if (l > 40 && r > 40) { if (a === 90) h.style.setProperty('--srx', '18px'); else if (a === -90 || a === 270) h.style.setProperty('--slx', '18px'); }
  }

  // ---- layout editor: drag anything, tap to select, size and visibility for the selected one
  function openEditor(done) {
    if (edit) return; edit = { id: 'fire', done, was: JSON.stringify(lay), p: null }; root.classList.add('on', 'edit'); document.documentElement.classList.add('editing');
    const bar = edit.bar = document.createElement('div'); bar.id = 'ed-bar'; bar.innerHTML = '<div><b></b><span>Drag to move</span></div><div class="r"><label>Size</label><button data-e="s-">\u2212</button><i data-v="s"></i><button data-e="s+">+</button><label>Visibility</label><button data-e="o-">\u2212</button><i data-v="o"></i><button data-e="o+">+</button></div><div class="r"><button data-e="reset">Reset all</button><button data-e="cancel">Cancel</button><button data-e="save" class="ok">Save</button></div>';
    root.appendChild(bar); bar.addEventListener('pointerdown', e => { e.stopPropagation(); const b = e.target.closest('[data-e]'); if (!b) return; const k = b.dataset.e, o = lay[edit.id] || (lay[edit.id] = {});
      if (k === 's-' || k === 's+') o.s = Math.min(1.8, Math.max(0.6, Math.round(((o.s || 1) + (k === 's+' ? 0.1 : -0.1)) * 10) / 10)); else if (k === 'o-' || k === 'o+') o.o = Math.min(1, Math.max(0.2, Math.round(((o.o || 1) + (k === 'o+' ? 0.1 : -0.1)) * 10) / 10));
      else if (k === 'reset') lay = {}; else { if (k === 'cancel') lay = JSON.parse(edit.was); else store('bw_layout', lay); applyLayout(); return closeEditor(); }
      applyLayout(); keepIn(edit.id); pick(edit.id); });
    applyLayout(); for (const id in btn) btn[id].style.display = ''; shown = ''; for (const n of [0, 1]) if (!btn['w' + n].innerHTML) btn['w' + n].innerHTML = '<b>Weapon ' + (n + 1) + '</b>'; pick('fire');
  }
  function closeEditor() { const d = edit.done; edit.bar.remove(); root.querySelectorAll('.sel').forEach(e => e.classList.remove('sel')); edit = null; shown = ''; root.classList.remove('edit', 'on'); wasGame = false; document.documentElement.classList.remove('editing'); if (d) d(); }
  const edEl = id => id === 'mm' ? root.querySelector('#ed-mm') : id === 'feed' ? root.querySelector('#ed-feed') : els(id)[0];
  function pick(id) { edit.id = id; root.querySelectorAll('.sel').forEach(e => e.classList.remove('sel')); edEl(id).classList.add('sel'); const o = lay[id] || {}; edit.bar.querySelector('b').textContent = NAMES[id]; edit.bar.querySelector('[data-v=s]').textContent = Math.round((o.s || 1) * 100) + '%'; edit.bar.querySelector('[data-v=o]').textContent = Math.round((o.o || 1) * 100) + '%'; }
  function keepIn(id) { // never let anything leave the screen
    const b = edEl(id).getBoundingClientRect(), o = lay[id] || (lay[id] = {}), dx = b.left < 2 ? 2 - b.left : b.right > innerWidth - 2 ? innerWidth - 2 - b.right : 0, dy = b.top < 2 ? 2 - b.top : b.bottom > innerHeight - 2 ? innerHeight - 2 - b.bottom : 0; if (dx || dy) { o.x = Math.round((o.x || 0) + dx); o.y = Math.round((o.y || 0) + dy); applyLayout(); }
  }
  function editDown(e) { let best = null, bd = 1e9; for (const id in NAMES) { const b = edEl(id).getBoundingClientRect(); if (e.clientX < b.left - 8 || e.clientX > b.right + 8 || e.clientY < b.top - 8 || e.clientY > b.bottom + 8) continue; const d = b.width * b.height; if (d < bd) { bd = d; best = id; } } if (!best) return; pick(best); const o = lay[best] || {}; edit.p = { id: e.pointerId, x: e.clientX, y: e.clientY, ox: o.x || 0, oy: o.y || 0 }; try { root.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ } }
  function editMove(e) { const p = edit.p; if (!p || p.id !== e.pointerId) return; const o = lay[edit.id] || (lay[edit.id] = {}); o.x = Math.round(p.ox + e.clientX - p.x); o.y = Math.round(p.oy + e.clientY - p.y); applyLayout(); keepIn(edit.id); }

  // what the Controls page shows on a phone
  BW.touchPanel = hud => {
    const el = document.createElement('div'); el.className = 'set tset'; const seg = (label, k, L) => '<div class="row sg"><label>' + label + '</label><div class="seg" data-k="' + k + '">' + L.map(q => '<button data-v="' + q[0] + '">' + q[1] + '</button>').join('') + '</div></div>';
    el.innerHTML = '<div><h3>Buttons</h3><button class="btn" id="ed-open">Move and resize buttons</button><p>Put every button, the minimap and the kill feed where you want them.</p></div><div><h3>Shooting</h3>' + seg('Auto fire on target', 'auto', [['1', 'On'], ['0', 'Off']]) + seg('Left fire button', 'lfire', [['aim', 'When aiming'], ['on', 'Always'], ['off', 'Off']]) + seg('Aim button', 'ads', [['tap', 'Tap'], ['hold', 'Hold']]) + '</div>';
    const show = () => el.querySelectorAll('.seg').forEach(s => { const v = s.dataset.k === 'auto' ? (autoFire ? '1' : '0') : opt[s.dataset.k]; s.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === v)); });
    el.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (BW.A) BW.A.ui('click'); if (b.id === 'ed-open') return openEditor(); const k = b.parentNode.dataset.k; if (!k) return; if (k === 'auto') setAuto(b.dataset.v === '1'); else { opt[k] = b.dataset.v; store('bw_touch', opt); } show(); });
    show(); el.sync = show; return el;
  };
  const setAuto = v => { autoFire = v; try { localStorage.setItem('bw_autofire', v ? '1' : '0'); } catch (er) { /* ignore */ } };

  // ---- airstrike: aimed on a map of the area. Touch the spot, drag to turn the bombing run, let go to call it in.
  BW.strikeMap = {
    on: null,
    open(G, slot) {
      if (this.on) return this.close(); const i = G.inp; i.lmb = i.rmb = false; const W = Math.min(innerHeight - 70, 330), deck = BW.MAP === 'deck', cx = deck ? 0 : G.player.x, cz = deck ? 0 : G.player.z, k = W / (deck ? 34 : 70);
      const el = document.createElement('div'); el.id = 'smap'; el.innerHTML = '<div class="h"><b>HAMMERFALL</b><span>Tap target, drag to turn</span><button>Cancel</button></div><canvas></canvas>'; el.style.width = W + 15 + 'px'; root.appendChild(el); const cv = el.querySelector('canvas'), dpr = Math.min(3, devicePixelRatio || 1); cv.width = cv.height = W * dpr; cv.style.width = cv.style.height = W + 'px';
      this.on = { G, slot, el, c: cv.getContext('2d'), W, k, cx, cz, dpr, t: null }; root.classList.add('mapping');
      const at = e => { const b = cv.getBoundingClientRect(); return [(e.clientX - b.left - W / 2) / k + cx, (e.clientY - b.top - W / 2) / k + cz]; };
      cv.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ } const p = at(e); this.on.t = { x: p[0], z: p[1], a: undefined }; });
      cv.addEventListener('pointermove', e => { const o = this.on; if (!o || !o.t) return; const p = at(e), dx = p[0] - o.t.x, dz = p[1] - o.t.z; if (Math.hypot(dx, dz) * k > 14) o.t.a = Math.atan2(dx, dz); });
      cv.addEventListener('pointerup', () => { const o = this.on; if (!o || !o.t) return; const t = o.t; this.close(); G.useStreak(slot, t); });
      cv.addEventListener('pointercancel', () => { if (this.on) this.on.t = null; }); el.querySelector('button').addEventListener('pointerdown', e => { e.stopPropagation(); this.close(); });
    },
    close() { if (this.on) { this.on.el.remove(); this.on = null; root.classList.remove('mapping'); } },
    draw() {
      const o = this.on, G = o.G, P = G.player; if (!P.alive || G.state !== 'live') return this.close(); P.tablet = 0.45; const c = o.c, W = o.W, X = x => (x - o.cx) * o.k, now = performance.now() / 1000; c.setTransform(o.dpr, 0, 0, o.dpr, 0, 0); c.fillStyle = '#0a1a22'; c.fillRect(0, 0, W, W); c.translate(W / 2, W / 2); BW.mapBase(c, o.cx, o.cz, o.k); const Z = z => (z - o.cz) * o.k;
      c.strokeStyle = 'rgba(110,200,230,.16)'; c.lineWidth = 1; for (let g = -5; g <= 5; g++) { c.beginPath(); c.moveTo(g * W / 10, -W / 2); c.lineTo(g * W / 10, W / 2); c.moveTo(-W / 2, g * W / 10); c.lineTo(W / 2, g * W / 10); c.stroke(); }
      for (const a of G.actors) { if (!a.alive || a.team !== P.team && !(G.uav > 0)) continue; c.fillStyle = a === P ? '#ffb545' : a.team === P.team ? '#4fb4ff' : '#ff4b3a'; c.save(); c.translate(X(a.x), Z(a.z)); if (a.team === P.team) { c.rotate(-a.yaw); c.beginPath(); c.moveTo(0, -8); c.lineTo(6, 6); c.lineTo(0, 3); c.lineTo(-6, 6); c.fill(); } else { c.beginPath(); c.arc(0, 0, 5, 0, 7); c.fill(); } c.restore(); }
      if (o.t) { const sp = (BW.MAP === 'deck' ? 3.4 : 4.6) * 3 + 6, a = o.t.a; c.save(); c.translate(X(o.t.x), Z(o.t.z)); c.strokeStyle = '#ff4b3a'; c.lineWidth = 2; if (a !== undefined) { c.rotate(-a); c.fillStyle = 'rgba(255,75,58,.28)'; c.fillRect(-5.5 * o.k, -sp * o.k, 11 * o.k, sp * 2 * o.k); c.strokeRect(-5.5 * o.k, -sp * o.k, 11 * o.k, sp * 2 * o.k); c.beginPath(); c.moveTo(-10, sp * o.k - 14); c.lineTo(0, sp * o.k - 2); c.lineTo(10, sp * o.k - 14); c.stroke(); } else { c.beginPath(); c.arc(0, 0, 14 + Math.sin(now * 8) * 3, 0, 7); c.moveTo(-22, 0); c.lineTo(22, 0); c.moveTo(0, -22); c.lineTo(0, 22); c.stroke(); } c.restore(); }
    }
  };

  function restStick() { if (!stick) return; stick.classList.remove('held', 'sprint'); stick.style.left = stick.style.top = ''; nub.style.transform = ''; }

  // weapon cards, killstreak tiles, grenade counts and health, refreshed only when something changes
  let shown = '';
  function hudSync(P, S) {
    const sig = [P.cur, P.inv.map(w => w && [w.id, w.ammo, w.res]), S.streaks.map(k => [k.have, k.active]), P.streak, S.frags, S.tacs, Math.ceil(P.hp), P.maxHp].join('|');
    if (sig === shown) return; shown = sig;
    for (let n = 0; n < 2; n++) {
      const w = P.inv[n], el = btn['w' + n]; el.style.display = w ? '' : 'none'; if (!w) continue;
      el.classList.toggle('cur', P.cur === n); el.classList.toggle('empty', !w.ammo);
      el.innerHTML = BW.hud.gun(w.id) + '<b>' + w.ammo + '<small>/' + w.res + '</small></b>';
    }
    S.streaks.forEach((k, n) => {
      const id = 's' + (n + 1), el = btn[id], have = +k.have || 0;
      el.classList.toggle('ready', have > 0 && !k.active); el.classList.toggle('active', !!k.active);
      el.innerHTML = ICON[id] + '<small>' + (k.active ? 'ON' : have ? 'USE' : Math.min(P.streak, k.need) + '/' + k.need) + '</small><i style="height:' + (have || k.active ? 100 : Math.min(100, P.streak / k.need * 100)) + '%"></i>';
    });
    btn.frag.innerHTML = ICON.frag + '<small>' + S.frags + '</small>'; btn.tac.innerHTML = ICON.tac + '<small>' + S.tacs + '</small>';
    const hp = Math.max(0, P.hp / P.maxHp); hpBar.firstChild.style.width = hp * 100 + '%'; hpBar.lastChild.textContent = Math.ceil(P.hp); hpBar.classList.toggle('crit', hp < 0.35);
  }

  function releaseAll() {
    const i = inp(); if (i) { i.k = Object.create(null); i.lmb = i.rmb = false; i.ax = i.ay = 0; }
    ptr.clear(); fireHeld = autoOn = false; restStick();
    for (const id in btn) btn[id].classList.remove('down');
    if (BW.G && BW.G.player) BW.G.player.adsHeld = false;
  }

  function down(e) {
    e.preventDefault(); if (edit) return editDown(e); const i = inp(); if (!i || !i.on) return;
    const hitEl = e.target.closest('[data-b]'), id = hitEl && hitEl.dataset.b, p = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, kind: 'look', id };
    if (id) {
      const code = BUTTONS.find(b => b[0] === id)[2]; hitEl.classList.add('down'); p.kind = 'btn'; p.code = code;
      if (code === 'fire') { fireHeld = true; i.lmb = i.lHit = true; }
      else if (code === 'ads') { i.rmb = opt.ads === 'hold' ? true : !i.rmb; i.rHit = true; }
      else if (id === 'frag' || id === 'tac' || id === 'score') press(code); // held: cook and throw on release, look at the board
      else p.tap = true;
    } else if (e.clientX < innerWidth * 0.42 && ![...ptr.values()].some(o => o.kind === 'move')) {
      p.kind = 'move'; stick.classList.add('held'); stick.style.left = p.x + 'px'; stick.style.top = p.y + 'px'; nub.style.transform = '';
    }
    ptr.set(e.pointerId, p); try { root.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
  }

  function move(e) {
    if (edit) return editMove(e);
    const p = ptr.get(e.pointerId), i = inp(); if (!p || !i || !i.on) return; e.preventDefault();
    if (p.kind === 'btn' && Math.hypot(e.clientX - p.x0, e.clientY - p.y0) > 14 && (p.tap || p.id === 'frag' || p.id === 'tac')) { // slid off: this was a look, not a press
      const P = BW.G.player; if (!p.tap) { if (i.hit[p.code]) i.hit[p.code] = false; else if (P.cook && P.cook.t < 0.45) P.cook = null; else p.keep = true; if (!p.keep) lift(p.code); } if (!p.keep) { p.kind = 'look'; btn[p.id].classList.remove('down'); }
    }
    if (p.kind === 'move') {
      const R = 52 * ((lay.stick || {}).s || 1); let dx = e.clientX - p.x0, dy = e.clientY - p.y0; const l = Math.hypot(dx, dy);
      const sprint = dy < -R * 1.5 && Math.abs(dx) < -dy * 0.7;
      if (l > R) { dx *= R / l; dy *= R / l; }
      nub.style.transform = 'translate(' + dx + 'px,' + dy + 'px)'; stick.classList.toggle('sprint', sprint);
      i.ax = Math.abs(dx) > 8 ? dx / R : 0; i.ay = Math.abs(dy) > 8 ? -dy / R : 0;
      if (sprint) { if (!i.k.ShiftLeft) { if (opt.ads === 'tap') i.rmb = false; press('ShiftLeft'); } } else lift('ShiftLeft');
    } else if (p.kind === 'look' || p.keep || p.code === 'fire' || p.code === 'ads') { // dragging from FIRE or AIM also turns
      const P = BW.G.player, slow = P.aimAt === 1 ? 0.6 : 1; // gentle aim assist: slower turn while on an enemy
      i.mx += (e.clientX - p.x) * LOOK * slow; i.my += (e.clientY - p.y) * LOOK * slow;
    }
    p.x = e.clientX; p.y = e.clientY;
  }

  function tapped(p, i) {
    const code = p.code; if (code === 'w0' || code === 'w1') { if (BW.G.player.cur !== +code[1]) press(code === 'w0' ? 'Digit1' : 'Digit2'); } else if (code === 'auto') setAuto(!autoFire); else if (code === 'pause') { releaseAll(); i.lost(); return; } else press(code);
    setTimeout(() => { lift(code); lift('Digit1'); lift('Digit2'); }, 60);
  }

  function up(e) {
    if (edit) { edit.p = null; return; }
    const p = ptr.get(e.pointerId); if (!p) return; ptr.delete(e.pointerId); const i = inp(); if (!i) return;
    if (p.kind === 'move') { i.ax = i.ay = 0; lift('ShiftLeft'); restStick(); }
    else if (p.kind === 'btn') {
      if (btn[p.id]) btn[p.id].classList.remove('down');
      if (p.code === 'fire') { fireHeld = [...ptr.values()].some(o => o.code === 'fire'); if (!fireHeld) i.lmb = false; }
      else if (p.code === 'ads') { if (opt.ads === 'hold') i.rmb = false; }
      else if (p.tap) { if (e.type !== 'pointercancel') tapped(p, i); }
      else lift(p.code);
    }
  }

  function frame() {
    requestAnimationFrame(frame); const hud = BW.hud, G = BW.G; if (!hud || !G || !G.player) return;
    if (fellBack && BW.ready && hud.screen === 'menu') { fellBack = false; hud.notice('That graphics level was too heavy for this phone, so it is back on Auto.'); }
    if (edit) return;
    const game = hud.screen === 'game' && !BW.paused;
    if (game !== wasGame) { wasGame = game; root.classList.toggle('on', game); if (!game) { releaseAll(); BW.strikeMap.close(); } }
    if (!game) { shown = ''; return; }
    const P = G.player, i = G.inp, S = G.S;
    // the knife swings by itself when an enemy is right in front of you
    if (autoFire && P.alive && G.time > (P._knifeAt || 0) && G.actors.some(a => a.alive && a.team !== P.team && Math.hypot(a.x - P.x, a.z - P.z) < 1.9 && Math.abs(a.y - P.y) < 1.2 && (-(a.x - P.x) * Math.sin(P.yaw) - (a.z - P.z) * Math.cos(P.yaw)) > 0)) { i.hit.KeyV = true; P._knifeAt = G.time + 1; }
    const want = autoFire && P.alive && P.aimAt === 1 && !P.sprinting && !fireHeld;
    if (want) { i.lmb = true; if (!autoOn || P.w.mode !== 'auto' && G.time >= P.nextShot) i.lHit = true; autoOn = true; }
    else if (autoOn) { autoOn = false; if (!fireHeld) i.lmb = false; }
    btn.lfire.style.display = opt.lfire === 'on' || opt.lfire === 'aim' && i.rmb ? '' : 'none'; if (BW.strikeMap.on) BW.strikeMap.draw();
    btn.auto.classList.toggle('lit', autoFire); btn.ads.classList.toggle('lit', !!i.rmb);
    btn.use.style.display = S.prompt ? '' : 'none';
    root.classList.toggle('board', hud.board.classList.contains('on'));
    hudSync(P, S);
  }

  addEventListener('DOMContentLoaded', () => {
    root = document.createElement('div'); root.id = 'touch';
    root.innerHTML = '<div id="stick"><i></i></div><div id="tb-hp"><i></i><span></span></div><div id="ed-mm">Minimap</div><div id="ed-feed">Kill feed</div>' + BUTTONS.map(b => '<button class="tb" data-b="' + b[0] + '" id="tb-' + b[0] + '" aria-label="' + (b[1] || b[0]) + '">' + (ICON[b[0]] || (b[0] === 'lfire' ? ICON.fire : b[1])) + '</button>').join('');
    document.body.appendChild(root); stick = root.querySelector('#stick'); nub = stick.firstChild; hpBar = root.querySelector('#tb-hp');
    root.querySelectorAll('.tb').forEach(b => btn[b.dataset.b] = b);
    const rot = document.createElement('div'); rot.id = 'rotate'; rot.textContent = 'Turn your phone sideways to play'; document.body.appendChild(rot);
    insets(); applyLayout(); addEventListener('orientationchange', () => setTimeout(insets, 300)); addEventListener('resize', insets);
    root.addEventListener('pointerdown', down); root.addEventListener('pointermove', move);
    root.addEventListener('pointerup', up); root.addEventListener('pointercancel', up);
    // stops the browser from also sending fake mouse clicks, scrolling or zooming
    for (const t of ['touchstart', 'touchmove', 'touchend']) root.addEventListener(t, e => e.preventDefault(), { passive: false });
    addEventListener('contextmenu', e => e.preventDefault());
    // iPhone only unlocks sound at the end of a tap
    addEventListener('touchend', () => { if (BW.A) BW.A.init(); }, true);
    // full screen and landscape where the browser allows it (Android); iPhone uses Add to Home Screen
    addEventListener('click', e => {
      if (!e.target.closest || !e.target.closest('#go') || !document.documentElement.requestFullscreen) return;
      document.documentElement.requestFullscreen().then(() => screen.orientation.lock('landscape')).catch(() => {});
    }, true);
    addEventListener('resize', () => { if (innerHeight > innerWidth && BW.G && BW.G.inp.on) { releaseAll(); BW.G.inp.lost(); } });
    requestAnimationFrame(frame); const wait = setInterval(() => { if (document.querySelector('#ui .mm')) { clearInterval(wait); applyLayout(); } }, 200);
  });
})(globalThis.BW = globalThis.BW || {});
