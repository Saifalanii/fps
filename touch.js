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
    raised = name !== 'auto' && name !== 'low'; mark(); return choose.call(this, name);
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

  const BUTTONS = [ // id, label, key code (or special)
    ['fire', 'FIRE', 'fire'], ['ads', 'AIM', 'ads'], ['jump', 'JUMP', 'Space'], ['crouch', 'DUCK', 'KeyC'],
    ['reload', 'RELOAD', 'KeyR'], ['frag', 'FRAG', 'KeyG'], ['tac', 'TAC', 'KeyQ'],
    ['use', 'PICK UP', 'KeyF'], ['w0', '', 'w0'], ['w1', '', 'w1'], ['s1', 'RECON', 'Digit3'], ['s2', 'STRIKE', 'Digit4'], ['s3', 'DRONE', 'Digit5'],
    ['auto', 'AUTO', 'auto'], ['score', 'SCORE', 'Tab'], ['pause', 'II', 'pause']
  ];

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
    e.preventDefault(); const i = inp(); if (!i || !i.on) return;
    const hitEl = e.target.closest('[data-b]'), id = hitEl && hitEl.dataset.b, p = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, kind: 'look', id };
    if (id) {
      const code = BUTTONS.find(b => b[0] === id)[2]; hitEl.classList.add('down'); p.kind = 'btn'; p.code = code;
      if (code === 'fire') { fireHeld = true; i.lmb = i.lHit = true; }
      else if (code === 'ads') { i.rmb = !i.rmb; i.rHit = true; }
      else if (code === 'w0' || code === 'w1') { if (BW.G.player.cur !== +code[1]) press(code === 'w0' ? 'Digit1' : 'Digit2'); }
      else if (code === 'auto') { autoFire = !autoFire; try { localStorage.setItem('bw_autofire', autoFire ? '1' : '0'); } catch (er) { /* ignore */ } }
      else if (code === 'pause') { releaseAll(); i.lost(); return; }
      else press(code);
    } else if (e.clientX < innerWidth * 0.42 && ![...ptr.values()].some(o => o.kind === 'move')) {
      p.kind = 'move'; stick.classList.add('held'); stick.style.left = p.x + 'px'; stick.style.top = p.y + 'px'; nub.style.transform = '';
    }
    ptr.set(e.pointerId, p); try { root.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
  }

  function move(e) {
    const p = ptr.get(e.pointerId), i = inp(); if (!p || !i || !i.on) return; e.preventDefault();
    if (p.kind === 'move') {
      const R = 52; let dx = e.clientX - p.x0, dy = e.clientY - p.y0; const l = Math.hypot(dx, dy);
      const sprint = dy < -R * 1.5 && Math.abs(dx) < -dy * 0.7;
      if (l > R) { dx *= R / l; dy *= R / l; }
      nub.style.transform = 'translate(' + dx + 'px,' + dy + 'px)'; stick.classList.toggle('sprint', sprint);
      i.ax = Math.abs(dx) > 8 ? dx / R : 0; i.ay = Math.abs(dy) > 8 ? -dy / R : 0;
      if (sprint) { if (!i.k.ShiftLeft) press('ShiftLeft'); } else lift('ShiftLeft');
    } else if (p.kind === 'look' || p.code === 'fire' || p.code === 'ads') { // dragging from FIRE or AIM also turns
      const P = BW.G.player, slow = P.aimAt === 1 ? 0.6 : 1; // gentle aim assist: slower turn while on an enemy
      i.mx += (e.clientX - p.x) * LOOK * slow; i.my += (e.clientY - p.y) * LOOK * slow;
    }
    p.x = e.clientX; p.y = e.clientY;
  }

  function up(e) {
    const p = ptr.get(e.pointerId); if (!p) return; ptr.delete(e.pointerId); const i = inp(); if (!i) return;
    if (p.kind === 'move') { i.ax = i.ay = 0; lift('ShiftLeft'); restStick(); }
    else if (p.kind === 'btn') {
      if (btn[p.id]) btn[p.id].classList.remove('down');
      if (p.code === 'fire') { fireHeld = [...ptr.values()].some(o => o.code === 'fire'); if (!fireHeld) i.lmb = false; }
      else if (/^(Key|Digit|Space|Tab)/.test(p.code)) lift(p.code);
    }
  }

  function frame() {
    requestAnimationFrame(frame); const hud = BW.hud, G = BW.G; if (!hud || !G || !G.player) return;
    if (fellBack && BW.ready && hud.screen === 'menu') { fellBack = false; hud.notice('That graphics level was too heavy for this phone, so it is back on Auto.'); }
    const game = hud.screen === 'game' && !BW.paused;
    if (game !== wasGame) { wasGame = game; root.classList.toggle('on', game); if (!game) releaseAll(); }
    if (!game) { shown = ''; return; }
    const P = G.player, i = G.inp, S = G.S;
    // the knife swings by itself when an enemy is right in front of you
    if (autoFire && P.alive && G.time > (P._knifeAt || 0) && G.actors.some(a => a.alive && a.team !== P.team && Math.hypot(a.x - P.x, a.z - P.z) < 1.9 && Math.abs(a.y - P.y) < 1.2 && (-(a.x - P.x) * Math.sin(P.yaw) - (a.z - P.z) * Math.cos(P.yaw)) > 0)) { i.hit.KeyV = true; P._knifeAt = G.time + 1; }
    const want = autoFire && P.alive && P.aimAt === 1 && !P.sprinting && !fireHeld;
    if (want) { i.lmb = true; if (!autoOn || P.w.mode !== 'auto' && G.time >= P.nextShot) i.lHit = true; autoOn = true; }
    else if (autoOn) { autoOn = false; if (!fireHeld) i.lmb = false; }
    btn.auto.classList.toggle('lit', autoFire); btn.ads.classList.toggle('lit', !!i.rmb);
    btn.use.style.display = S.prompt ? '' : 'none';
    root.classList.toggle('board', hud.board.classList.contains('on'));
    hudSync(P, S);
  }

  addEventListener('DOMContentLoaded', () => {
    root = document.createElement('div'); root.id = 'touch';
    root.innerHTML = '<div id="stick"><i></i></div><div id="tb-hp"><i></i><span></span></div>' + BUTTONS.map(b => '<button class="tb" data-b="' + b[0] + '" id="tb-' + b[0] + '" aria-label="' + (b[1] || b[0]) + '">' + (ICON[b[0]] || b[1]) + '</button>').join('');
    document.body.appendChild(root); stick = root.querySelector('#stick'); nub = stick.firstChild; hpBar = root.querySelector('#tb-hp');
    root.querySelectorAll('.tb').forEach(b => btn[b.dataset.b] = b);
    const rot = document.createElement('div'); rot.id = 'rotate'; rot.textContent = 'Turn your phone sideways to play'; document.body.appendChild(rot);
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
    requestAnimationFrame(frame);
  });
})(globalThis.BW = globalThis.BW || {});
