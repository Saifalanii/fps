// Phone and tablet support: on-screen controls that feed the same Input object as the keyboard and mouse.
(function (BW) {
  'use strict';
  const q = location.search;
  const TOUCH = /[?&]touch\b/.test(q) || (matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0);
  BW.touch = TOUCH; if (!TOUCH) return;
  document.documentElement.classList.add('touch');
  // weapon hold for wide phone screens: [x, y, z (m), fov, left elbow x, y, z, pitch, yaw, roll (deg)]
  BW.PHONE_POSE = [0.025, 0.018, -0.065, 2, -0.22, 0, 0.04, 1, 11, 2];
  const I = BW.Input.prototype;
  // no pointer lock on a phone
  I.capture = function () { this.clear(); this.on = true; this.locked = false; this.free = false; };
  I._ask = function () {};
  // a new phone player starts on the light graphics preset; Auto still adapts from there
  const choose = BW.Renderer.prototype.choose;
  BW.Renderer.prototype.choose = function (name) { if (!this._phone) { this._phone = true; this.autoQ = 'low'; } return choose.call(this, name); };

  const LOOK = 2.4;                 // drag-to-look speed
  let autoFire = true; try { autoFire = localStorage.getItem('bw_autofire') !== '0'; } catch (e) { /* storage blocked */ }
  let root, stick, nub, btn = {}, ptr = new Map(), fireHeld = false, autoOn = false, wasGame = false;
  const inp = () => BW.G && BW.G.inp;
  const press = code => { const i = inp(); if (!i || !i.on) return; i.k[code] = true; i.hit[code] = true; };
  const lift = code => { const i = inp(); if (i) i.k[code] = false; };

  const BUTTONS = [ // id, label, key code (or special)
    ['fire', 'FIRE', 'fire'], ['ads', 'AIM', 'ads'], ['jump', 'JUMP', 'Space'], ['crouch', 'DUCK', 'KeyC'],
    ['reload', 'RELOAD', 'KeyR'], ['swap', 'SWAP', 'swap'], ['frag', 'FRAG', 'KeyG'], ['tac', 'TAC', 'KeyQ'],
    ['use', 'PICK UP', 'KeyF'], ['s1', 'RECON', 'Digit3'], ['s2', 'STRIKE', 'Digit4'], ['s3', 'DRONE', 'Digit5'],
    ['auto', 'AUTO', 'auto'], ['score', 'SCORE', 'Tab'], ['pause', 'II', 'pause']
  ];

  function releaseAll() {
    const i = inp(); if (i) { i.k = Object.create(null); i.lmb = i.rmb = false; i.ax = i.ay = 0; }
    ptr.clear(); fireHeld = autoOn = false; if (stick) stick.style.display = 'none';
    for (const id in btn) btn[id].classList.remove('down');
    if (BW.G && BW.G.player) BW.G.player.adsHeld = false;
  }

  function down(e) {
    e.preventDefault(); const i = inp(); if (!i || !i.on) return;
    const id = e.target.dataset.b, p = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, kind: 'look', id };
    if (id) {
      const code = BUTTONS.find(b => b[0] === id)[2]; e.target.classList.add('down'); p.kind = 'btn'; p.code = code;
      if (code === 'fire') { fireHeld = true; i.lmb = i.lHit = true; }
      else if (code === 'ads') { i.rmb = !i.rmb; i.rHit = true; }
      else if (code === 'swap') i.wheel += 1;
      else if (code === 'auto') { autoFire = !autoFire; try { localStorage.setItem('bw_autofire', autoFire ? '1' : '0'); } catch (er) { /* ignore */ } }
      else if (code === 'pause') { releaseAll(); i.lost(); return; }
      else press(code);
    } else if (e.clientX < innerWidth * 0.42 && ![...ptr.values()].some(o => o.kind === 'move')) {
      p.kind = 'move'; stick.style.display = 'block'; stick.style.left = p.x + 'px'; stick.style.top = p.y + 'px'; nub.style.transform = '';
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
    if (p.kind === 'move') { i.ax = i.ay = 0; lift('ShiftLeft'); stick.style.display = 'none'; }
    else if (p.kind === 'btn') {
      if (btn[p.id]) btn[p.id].classList.remove('down');
      if (p.code === 'fire') { fireHeld = [...ptr.values()].some(o => o.code === 'fire'); if (!fireHeld) i.lmb = false; }
      else if (/^(Key|Digit|Space|Tab)/.test(p.code)) lift(p.code);
    }
  }

  function frame() {
    requestAnimationFrame(frame); const hud = BW.hud, G = BW.G; if (!hud || !G || !G.player) return;
    const game = hud.screen === 'game' && !BW.paused;
    if (game !== wasGame) { wasGame = game; root.classList.toggle('on', game); if (!game) releaseAll(); }
    if (!game) return;
    const P = G.player, i = G.inp, S = G.S;
    // the knife swings by itself when an enemy is right in front of you
    if (autoFire && P.alive && G.time > (P._knifeAt || 0) && G.actors.some(a => a.alive && a.team !== P.team && Math.hypot(a.x - P.x, a.z - P.z) < 1.9 && Math.abs(a.y - P.y) < 1.2 && (-(a.x - P.x) * Math.sin(P.yaw) - (a.z - P.z) * Math.cos(P.yaw)) > 0)) { i.hit.KeyV = true; P._knifeAt = G.time + 1; }
    const want = autoFire && P.alive && P.aimAt === 1 && !P.sprinting && !fireHeld;
    if (want) { i.lmb = true; if (!autoOn || P.w.mode !== 'auto' && G.time >= P.nextShot) i.lHit = true; autoOn = true; }
    else if (autoOn) { autoOn = false; if (!fireHeld) i.lmb = false; }
    btn.auto.classList.toggle('lit', autoFire); btn.ads.classList.toggle('lit', !!i.rmb);
    btn.use.style.display = S.prompt ? '' : 'none';
    S.streaks.forEach((s, n) => { btn['s' + (n + 1)].style.display = s.have > 0 || s.have === true ? '' : 'none'; });
  }

  addEventListener('DOMContentLoaded', () => {
    root = document.createElement('div'); root.id = 'touch';
    root.innerHTML = '<div id="stick"><i></i></div>' + BUTTONS.map(b => '<button class="tb" data-b="' + b[0] + '" id="tb-' + b[0] + '">' + b[1] + '</button>').join('');
    document.body.appendChild(root); stick = root.querySelector('#stick'); nub = stick.firstChild;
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
