{
const $ = id => document.getElementById(id);
const HEX = { Y: '#ffd60a', W: '#ffffff', G: '#00a651', B: '#1560e0', O: '#ff7a00', R: '#e5162f', '-': '#c9c4b5' };
const FACE_TH = { U: 'บน', D: 'ล่าง', F: 'หน้า', B: 'หลัง', R: 'ขวา', L: 'ซ้าย' };
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const KEY = 'cube-trainer-v1';

/* ---------- saved state ---------- */
let saved = {};
try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) {}
const valid = s => typeof s === 'string' && s.length === 54 && [...'YWGBOR'].every(c => s.split(c).length === 10);
let st = valid(saved.st) ? [...saved.st] : run(SOLVED, scrambleSeq());
let best = saved.best > 0 ? saved.best : 0, count = saved.st ? saved.count | 0 : 0;
let ready = saved.st ? !!saved.ready : true;      // a scramble is waiting to be timed
let elapsed = saved.elapsed > 0 ? +saved.elapsed : 0, t0 = 0;
let history = [], plan = null, letters = saved.letters !== false;
function save() {
  try { localStorage.setItem(KEY, JSON.stringify({ st: st.join(''), best, count, ready, elapsed: now(), letters, speed: $('speed').value })); } catch (e) {}
}

/* ---------- 3D scene: cubies stay home, only their sticker colours change ---------- */
const cv = $('cv'), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(28, 1, .1, 60);
let gl;
try { gl = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true }); }
catch (e) { toast('อุปกรณ์นี้เปิดภาพ 3 มิติไม่ได้ ลองเปิดด้วยเบราว์เซอร์อื่น', 1e6); throw e; }
gl.setPixelRatio(Math.min(devicePixelRatio, 2));
scene.add(new THREE.AmbientLight(0xffffff, .78));
const sun = new THREE.DirectionalLight(0xffffff, .34); scene.add(sun);

const rr = (w, r) => { const s = new THREE.Shape(), h = w / 2; s.moveTo(-h + r, -h); s.lineTo(h - r, -h); s.quadraticCurveTo(h, -h, h, -h + r); s.lineTo(h, h - r); s.quadraticCurveTo(h, h, h - r, h); s.lineTo(-h + r, h); s.quadraticCurveTo(-h, h, -h, h - r); s.lineTo(-h, -h + r); s.quadraticCurveTo(-h, -h, -h + r, -h); return s; };
const bodyGeo = new THREE.ExtrudeGeometry(rr(.88, .1), { depth: .88, bevelThickness: .05, bevelSize: .05, bevelSegments: 3, curveSegments: 4 }).translate(0, 0, -.44);
const bodyMat = new THREE.MeshPhongMaterial({ color: 0x1b1a18, specular: 0x444444, shininess: 40 });
const tileGeo = new THREE.ShapeGeometry(rr(.84, .15), 6);
const tileMat = {}; for (const c in HEX) tileMat[c] = new THREE.MeshPhongMaterial({ color: HEX[c], specular: 0x222222, shininess: 60 });
const world = new THREE.Group(), pivot = new THREE.Group(); scene.add(world); world.add(pivot);
const cubies = [], tiles = [];
const Z = new THREE.Vector3(0, 0, 1);
for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.userData.p = [x, y, z];
  g.add(new THREE.Mesh(bodyGeo, bodyMat)); world.add(g); cubies.push(g);
}
SLOTS.forEach((s, i) => {
  const m = new THREE.Mesh(tileGeo, tileMat[st[i]]), n = new THREE.Vector3(...s.n);
  m.quaternion.setFromUnitVectors(Z, n); m.position.copy(n).multiplyScalar(.496); m.userData = s;
  cubies.find(c => c.userData.p + '' === s.p + '').add(m); tiles.push(m);
});
const paint = () => { tiles.forEach((m, i) => m.material = tileMat[st[i]]); dirty = true; };

const letterG = new THREE.Group(); world.add(letterG);
for (const f in V) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  x.font = '700 92px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#17130a'; x.fillText(f, 64, 70);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(.72, .72), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  m.position.set(...V[f]).multiplyScalar(1.512);
  m.rotation.set(f === 'U' ? -Math.PI / 2 : f === 'D' ? Math.PI / 2 : 0, { R: 1, L: -1, B: 2 }[f] * Math.PI / 2 || 0, 0);
  letterG.add(m);
}
{ // soft ground shadow
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 8, 64, 64, 64);
  g.addColorStop(0, 'rgba(90,60,0,.5)'); g.addColorStop(.5, 'rgba(90,60,0,.22)'); g.addColorStop(1, 'rgba(90,60,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(5, 5), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = -1.95; scene.add(m);
}

/* ---------- camera ---------- */
const HOME = [.62, .5]; let yaw = HOME[0], pitch = HOME[1], yawTo = yaw, pitchTo = pitch, dirty = true, back = false;
function look(y, p) { yawTo = y; pitchTo = p; if (calm) { yaw = y; pitch = p; } dirty = true; }
function placeCam() {
  const d = 2.85 / Math.sin(14 * Math.PI / 180) / Math.min(1, cam.aspect);
  cam.position.set(Math.sin(yaw) * Math.cos(pitch) * d, Math.sin(pitch) * d, Math.cos(yaw) * Math.cos(pitch) * d);
  cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
  sun.position.copy(cam.position).add(new THREE.Vector3(-3, 7, 0));
}
const ro = new ResizeObserver(() => {
  const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return;
  gl.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); dirty = true;
}); ro.observe(cv);

/* ---------- turning ---------- */
const AX = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(a => new THREE.Vector3(...a));
let anim = null, queue = [], held = null;
function grab(axis, layers) { drop(); held = axis; cubies.forEach(c => layers.includes(c.userData.p[axis]) && pivot.add(c)); }
function drop() { [...pivot.children].forEach(c => world.add(c)); pivot.rotation.set(0, 0, 0); held = null; dirty = true; }
const ease = t => 1 - (1 - t) ** 3;
function startAnim(job) {
  const t = turnOf(job.name);
  if (job.from === undefined) grab(t.axis, t.layers);
  anim = { ...job, axis: t.axis, a: job.from || 0, b: t.q * Math.PI / 2, s: performance.now(), d: calm ? 1 : job.dur * (job.name[1] === '2' && job.dur > 100 ? 1.4 : 1) };
  showArrow();
}
function endAnim() {
  const j = anim; anim = null; drop();
  st = move(st, j.name); paint();
  if (j.done) j.done();
  if (queue.length) startAnim(queue.shift()); else { showArrow(); if (j.idle) j.idle(); }
}
function flush() { while (anim) endAnim(); }
function turn(name, o = {}) { const j = { name, dur: 190, ...o }; anim ? queue.push(j) : startAnim(j); }

/* ---------- arrow that shows the next move ---------- */
let arrow = null;
const arrowMat = new THREE.MeshBasicMaterial({ color: 0xd6006c });
function showArrow() {
  if (arrow) { scene.remove(arrow); arrow.traverse(m => m.geometry && m.geometry.dispose()); arrow = null; }
  dirty = true;
  const m = plan && !plan.off && plan.moves[plan.i]; if (!m || anim || held !== null) return;
  const t = turnOf(m.m), u = new THREE.Vector3().copy(AX[(t.axis + 1) % 3]), v = AX[(t.axis + 2) % 3], c = cam.position;
  const mid = Math.atan2(c.dot(v), c.dot(u)), dir = Math.sign(t.q), half = Math.abs(t.q) === 2 ? 1.15 : .72, r = 2.28;
  const layer = t.layers.length > 1 ? 0 : t.layers[0], off = AX[t.axis].clone().multiplyScalar(layer);
  const pt = a => u.clone().multiplyScalar(Math.cos(a) * r).addScaledVector(v, Math.sin(a) * r).add(off);
  const pts = []; for (let k = 0; k <= 24; k++) pts.push(pt(mid - dir * half + dir * 2 * half * k / 24));
  arrow = new THREE.Group();
  arrow.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, .085, 10), arrowMat));
  const cone = new THREE.Mesh(new THREE.ConeGeometry(.27, .56, 18), arrowMat), tip = pts[24], fwd = tip.clone().sub(pts[23]).normalize();
  cone.position.copy(tip).addScaledVector(fwd, .2); cone.quaternion.setFromUnitVectors(AX[1], fwd); arrow.add(cone); scene.add(arrow);
}

let lastYaw = 9;
function frame(ts) {
  requestAnimationFrame(frame);
  if (yaw !== yawTo || pitch !== pitchTo) {
    yaw += (yawTo - yaw) * .2; pitch += (pitchTo - pitch) * .2;
    if (Math.abs(yaw - yawTo) + Math.abs(pitch - pitchTo) < .002) { yaw = yawTo; pitch = pitchTo; } dirty = true;
  }
  if (anim) {
    const k = Math.min(1, (performance.now() - anim.s) / anim.d);
    pivot.rotation.set(0, 0, 0); pivot.rotation['xyz'[anim.axis]] = anim.a + (anim.b - anim.a) * ease(k); dirty = true;
    if (k === 1) endAnim();
  }
  if (t0) $('time').textContent = fmt(now());
  if (dirty) {
    dirty = false; placeCam();
    if (arrow && Math.abs(yaw - lastYaw) > .02) { lastYaw = yaw; showArrow(); }
    letterG.visible = letters; gl.render(scene, cam);
  }
}

/* ---------- timer, counters ---------- */
function now() { return elapsed + (t0 ? performance.now() - t0 : 0); }
const fmt = ms => { const s = Math.floor(ms / 100) / 10; return Math.floor(s / 60) + ':' + (s % 60).toFixed(1).padStart(4, '0'); };
function stats() { $('time').textContent = fmt(now()); $('count').textContent = count; $('best').textContent = best ? fmt(best) : 'ยังไม่มี'; $('undo').disabled = !history.length; }
function stopClock(zero) { elapsed = zero ? 0 : now(); t0 = 0; }
let toastT; function toast(s, ms = 3200) { const t = $('toast'); t.textContent = s; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, ms); }

/* ---------- what the player does ---------- */
function commitUser(name, o = {}) {           // a hand turn: swipe, pad or key
  stopPlay();
  turn(name, { ...o, done: () => afterHand(name) });
}
function afterHand(name) {
  history.push({ name }); count++;
  if (ready && !t0) t0 = performance.now();
  if (isSolved(st)) {
    if (ready) {
      stopClock(); ready = false;
      const t = elapsed, rec = !best || t < best; if (rec) best = t;
      toast(`สำเร็จ! ${fmt(t)} หมุน ${count} ครั้ง${rec ? ' เป็นสถิติใหม่' : ''}`, 6000);
    } else if (!plan) toast('ครบทุกด้านแล้ว เก่งมาก');
  }
  if (plan) follow();
  stats(); save();
}
function begin(state, msg) { flush(); queue = []; closePlan(); st = state; paint(); history = []; count = 0; ready = false; stopClock(true); stats(); save(); if (msg) toast(msg); }

$('scramble').onclick = () => {
  begin(st); ready = false;
  const seq = scrambleSeq();
  seq.forEach((m, i) => turn(m, { dur: 65, done: i === seq.length - 1 ? () => { ready = true; stats(); save(); toast('เวลาเริ่มเดินเมื่อหมุนครั้งแรก'); } : null }));
};
$('reset').onclick = () => { begin(SOLVED.slice(), 'เรียงครบทุกด้านแล้ว กดสุ่มเพื่อเริ่มใหม่'); back = false; $('flip').setAttribute('aria-pressed', false); look(...HOME); };
$('undo').onclick = undo;
function undo() {
  stopPlay(); flush(); const h = history.pop(); if (!h) return;
  turn(inv(h.name), { done: () => { count = Math.max(0, count - 1); if (plan) follow(true); stats(); save(); } }); stats();
}
$('letters').onclick = e => { letters = !letters; e.target.setAttribute('aria-pressed', letters); dirty = true; save(); };
$('letters').setAttribute('aria-pressed', letters);
$('flip').onclick = () => { back = !back; $('flip').setAttribute('aria-pressed', back); back ? look(HOME[0] + Math.PI, -HOME[1]) : look(...HOME); };
$('pad').innerHTML = [...'URFLDB'].map(f => `<button data-m="${f}" aria-label="${say(f)}">${f}</button><button data-m="${f}'" aria-label="${say(f + "'")}">${f}'</button>`).join('');
$('pad').onclick = e => { const m = e.target.dataset.m; if (m) commitUser(m); };

function say(m) {
  const how = m[1] === '2' ? 'ครึ่งรอบ (2 ครั้ง)' : m[1] === "'" ? 'ทวนเข็มนาฬิกา' : 'ตามเข็มนาฬิกา';
  if (FACE_TH[m[0]]) return `หมุนด้าน${FACE_TH[m[0]]} ${how}`;
  if (m[0] === 'y') return m[1] === '2' ? 'หันทั้งลูก ให้ด้านหลังมาอยู่ข้างหน้า' : `หันทั้งลูก ให้ด้าน${m[1] ? 'ซ้าย' : 'ขวา'}มาอยู่ข้างหน้า`;
  return 'พลิกทั้งลูกตามลูกศร ให้สีเหลืองขึ้นบน';
}

/* ---------- swipe a layer, or orbit ---------- */
const ray = new THREE.Raycaster(), ptrs = new Map(); let sw = null, orb = null;
const xy = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
const toScreen = v => { const p = v.clone().project(cam); return [p.x * cv.clientWidth / 2, -p.y * cv.clientHeight / 2]; };
cv.addEventListener('pointerdown', e => {
  try { cv.setPointerCapture(e.pointerId); } catch (_) {}
  const p = xy(e); ptrs.set(e.pointerId, p);
  if (ptrs.size > 1) { if (sw && sw.t) release(true); sw = null; orb = { p, id: e.pointerId }; return; }
  ray.setFromCamera({ x: p[0] / cv.clientWidth * 2 - 1, y: 1 - p[1] / cv.clientHeight * 2 }, cam);
  const hit = ray.intersectObjects(cubies, true)[0];
  if (!hit) { orb = { p, id: e.pointerId }; return; }
  // Work out the sticker from where the ray lands on the 3x3x3 block, so gaps between stickers count too
  const q = hit.point.toArray(), a = q.map(Math.abs).reduce((b, v, i, l) => v > l[b] ? i : b, 0);
  const n = [0, 0, 0]; n[a] = Math.sign(q[a]);
  sw = { p, n, c: q.map((v, i) => i === a ? n[a] : Math.max(-1, Math.min(1, Math.round(v)))), at: hit.point.clone(), id: e.pointerId };
});
cv.addEventListener('pointermove', e => {
  if (!ptrs.has(e.pointerId)) return; const p = xy(e); ptrs.set(e.pointerId, p);
  if (orb && orb.id === e.pointerId) {
    yaw = yawTo = yaw - (p[0] - orb.p[0]) * .009; pitch = pitchTo = Math.max(-1.35, Math.min(1.35, pitch + (p[1] - orb.p[1]) * .009));
    orb.p = p; dirty = true; return;
  }
  if (!sw || sw.id !== e.pointerId) return;
  const d = [p[0] - sw.p[0], p[1] - sw.p[1]];
  if (!sw.t) {
    if (Math.hypot(...d) < 9) return;
    stopPlay(); flush();
    let bestDot = 0; const o = toScreen(sw.at);
    for (let i = 0; i < 3; i++) if (!sw.n[i]) for (const s of [1, -1]) {
      const v = [0, 0, 0]; v[i] = s; const e2 = toScreen(sw.at.clone().add(new THREE.Vector3(...v))), w = [e2[0] - o[0], e2[1] - o[1]], l = Math.hypot(...w), k = (d[0] * w[0] + d[1] * w[1]) / l;
      if (k > bestDot) { bestDot = k; sw.t = v; sw.w = [w[0] / l, w[1] / l]; sw.l = l; }
    }
    const n = sw.n, t = sw.t, ax = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]];
    sw.axis = ax.findIndex(Boolean); sw.sgn = ax[sw.axis]; sw.layer = sw.c[sw.axis]; sw.time = performance.now();
    grab(sw.axis, [sw.layer]); showArrow();
  }
  sw.ang = Math.max(-3.3, Math.min(3.3, (d[0] * sw.w[0] + d[1] * sw.w[1]) / sw.l / 1.6));
  pivot.rotation.set(0, 0, 0); pivot.rotation['xyz'[sw.axis]] = sw.ang * sw.sgn; dirty = true;
});
function release(cancel) {
  const s = sw; sw = null; if (!s || !s.t) return;
  let q = Math.round(s.ang / (Math.PI / 2));
  if (!q && (s.ang > .35 || (s.ang > .12 && performance.now() - s.time < 260))) q = 1;
  if (cancel || !q) { drop(); showArrow(); return; }
  const name = nameOf(s.axis, s.layer, q * s.sgn), t = turnOf(name); let from = s.ang * s.sgn;
  if (Math.abs(t.q) === 2 && Math.sign(t.q) !== Math.sign(from)) from += Math.sign(t.q) * Math.PI * 2;
  commitUser(name, { from, dur: 120 });
}
const lift = e => { if (!ptrs.delete(e.pointerId)) return; if (sw && sw.id === e.pointerId) release(e.type === 'pointercancel'); if (orb && orb.id === e.pointerId) orb = null; };
cv.addEventListener('pointerup', lift); cv.addEventListener('pointercancel', lift);

addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || /SELECT|INPUT/.test(e.target.tagName)) return;
  const f = e.code.replace('Key', '');
  if (/^[UDLRFB]$/.test(f)) { if (!e.repeat) commitUser(f + (e.shiftKey ? "'" : '')); }
  else if (e.key === 'Backspace') { e.preventDefault(); undo(); }
  else if (plan && e.key === 'ArrowRight') { e.preventDefault(); step(1); }
  else if (plan && e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
});

/* ---------- solution player ---------- */
function openPlan(groups, title) {
  const moves = groups.flatMap((g, gi) => g.moves.map(m => ({ ...m, g: gi }))), states = [st];
  moves.forEach(m => states.push(move(states[states.length - 1], m.m)));
  plan = { groups, moves, states, i: 0, off: false, playing: false, title };
  $('plan').hidden = false; back = false; $('flip').setAttribute('aria-pressed', false); look(...HOME); drawPlan(); showArrow();
}
function closePlan() { if (!plan) return; plan = null; $('plan').hidden = true; showArrow(); }
function solveNow() {
  queue = []; flush();
  if (isSolved(st)) { closePlan(); toast('ครบทุกด้านอยู่แล้ว กดสุ่มก่อน'); return; }
  if (ready) { ready = false; stopClock(); }
  $('toast').hidden = true; openPlan(solve(st)); stats(); save();
}
$('solve').onclick = $('pAgain').onclick = solveNow;
$('pClose').onclick = () => { stopPlay(); closePlan(); };
function drawPlan() {
  const P = plan; if (!P) return;
  const end = P.i === P.moves.length, m = P.moves[Math.min(P.i, P.moves.length - 1)], g = P.groups[m.g];
  $('pTitle').textContent = end ? (isSolved(st) ? 'ครบทุกด้านแล้ว' : 'จบท่านี้แล้ว') : P.title || `ขั้น ${g.stage + 1} ${STAGES[g.stage]}`;
  $('pBar').innerHTML = STAGES.map((_, i) => `<i class="${end || i < g.stage ? 'on' : i === g.stage ? 'now' : ''}"></i>`).join(''); $('pBar').hidden = !!P.title;
  $('pNote').textContent = end ? (P.title ? 'กดถอยเพื่อดูซ้ำ หรือปิดแล้วลองทำเอง' : 'กดสุ่มเพื่อลองแก้เอง หรือกดถอยเพื่อดูซ้ำ') : g.note;
  $('pMove').textContent = end ? '' : m.m; $('pSay').textContent = end ? '' : say(m.m);
  $('pMove').parentNode.hidden = end;
  const base = P.moves.findIndex(x => x.g === m.g);
  $('pChips').innerHTML = g.moves.map((x, k) => `<span class="${x.setup ? 'set ' : ''}${base + k < P.i ? 'done' : base + k === P.i ? 'now' : ''}">${x.m}</span>`).join('');
  $('pWarn').hidden = !P.off;
  $('pNext').disabled = end || P.off; $('pPlay').disabled = end || P.off; $('pPrev').disabled = !P.i || P.off;
  $('pPlay').textContent = P.playing ? 'หยุด' : 'เล่นอัตโนมัติ';
  $('pLeft').textContent = end ? '' : `เหลืออีก ${P.moves.length - P.i} ท่า`;
}
function stopPlay() { if (plan && plan.playing) { plan.playing = false; drawPlan(); } }
function step(d) {
  if (!plan || plan.off) return;
  if (anim) { flush(); if (!plan) return; }
  const P = plan, m = P.moves[d > 0 ? P.i : P.i - 1]; if (!m) return;
  if (d < 0) P.playing = false;
  turn(d > 0 ? m.m : inv(m.m), {
    dur: Math.min(420, +$('speed').value * .6), done: () => {
      if (plan !== P) return; P.i += d; history = []; if (P.i === P.moves.length) P.playing = false; drawPlan(); stats(); save();
      if (P.playing) setTimeout(() => P === plan && P.playing && !anim && step(1), +$('speed').value * .4 + (P.moves[P.i].g !== P.moves[P.i - 1].g ? +$('speed').value : 0));
    }
  });
}
$('pNext').onclick = () => { stopPlay(); step(1); };
$('pPrev').onclick = () => step(-1);
$('pPlay').onclick = () => { if (!plan) return; plan.playing = !plan.playing; drawPlan(); if (plan.playing && !anim) step(1); };
function follow(undoing) {                    // the player turned by hand while a solution is open
  const P = plan, s = st + ''; const same = i => P.states[i] && P.states[i] + '' === s;
  if (!undoing && same(P.i + 1)) { P.i++; P.off = false; }
  else if (undoing && same(P.i - 1)) { P.i--; P.off = false; }
  else if (same(P.i)) P.off = false;
  else { const m = P.moves[P.i]; P.off = !(m && m.m[1] === '2' && [m.m[0], m.m[0] + "'"].some(x => move(P.states[P.i], x) + '' === s)); if (!P.off) { drawPlan(); return; } }
  drawPlan(); showArrow();
  const n = P.moves[P.i]; if (!P.off && !undoing && n && /[xyz]/.test(n.m)) setTimeout(() => plan === P && !anim && !P.playing && P.moves[P.i] === n && step(1), 350);
}

/* ---------- lesson pictures ---------- */
const pieceOf = p => SLOTS.map((s, i) => s.p + '' === p + '' ? i : -1).filter(i => i >= 0);
const poly = (pts, c) => `<polygon points="${pts.map(p => p.map(v => v.toFixed(1)).join()).join(' ')}" fill="${HEX[c]}"/>`;
function iso(s, show) {
  const P = ([x, y, z]) => [56 + (x - z) * .866 * 20, 61 + ((x + z) * .5 - y) * 20]; let o = '';
  const hull = [[1.5, 1.5, -1.5], [-1.5, 1.5, -1.5], [-1.5, 1.5, 1.5], [-1.5, -1.5, 1.5], [1.5, -1.5, 1.5], [1.5, -1.5, -1.5]];
  o = `<polygon points="${hull.map(P).join(' ')}" fill="#17130a" stroke="#17130a" stroke-width="4" stroke-linejoin="round"/>`;
  SLOTS.forEach((q, i) => {
    if (!'UFR'.includes(q.f)) return; const a = q.n.findIndex(Boolean), c = q.p.map((v, k) => v + q.n[k] * .5);
    const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(e => { const r = c.slice(); r[(a + 1) % 3] += e[0] * .43; r[(a + 2) % 3] += e[1] * .43; return P(r); });
    o += poly(pts, show(q, pieceOf(q.p).map(k => s[k]), s[i]) ? s[i] : '-');
  });
  return `<svg viewBox="-4 -4 120 130" role="img" aria-hidden="true">${o}</svg>`;
}
function topView(s, show) {
  let o = '<rect x="14" y="14" width="92" height="92" rx="6" fill="#17130a"/>';
  SLOTS.forEach((q, i) => {
    if (q.p[1] !== 1 || q.f === 'D') return; const x = 47 + q.p[0] * 30, y = 47 + q.p[2] * 30, c = show(q, pieceOf(q.p).map(k => s[k]), s[i]) ? s[i] : '-';
    const r = q.f === 'U' ? [x, y, 26, 26] : q.f === 'F' ? [x, 109, 26, 8] : q.f === 'B' ? [x, 3, 26, 8] : q.f === 'R' ? [109, y, 8, 26] : [3, y, 8, 26];
    o += `<rect x="${r[0]}" y="${r[1]}" width="${r[2]}" height="${r[3]}" rx="3" fill="${HEX[c]}"${c === 'W' ? ' stroke="#999"' : ''}/>`;
  });
  return `<svg viewBox="0 0 120 134" role="img" aria-hidden="true">${o}<text x="60" y="131" text-anchor="middle" font-size="12" fill="#5a4f33">หน้า</text></svg>`;
}

/* ---------- lessons ---------- */
const wEdge = (q, p) => p.length === 1 || (p.length === 2 && p.includes('W'));
const bottom = (q, p) => p.length === 1 || p.includes('W');
const two = (q, p) => p.length === 1 || !p.includes('Y');
const DAISY = 'F2 R2 B2 L2';
const LESSONS = [
  { goal: 'เอาขอบสีขาว 4 ชิ้นมาล้อมกลางสีเหลือง จะเห็นเป็นดอกเดซี่ ขั้นนี้ไม่มีสูตรตายตัว ก่อนหมุนให้เช็กว่าช่องข้างบนว่างหรือยัง ถ้ามีกลีบอยู่แล้วให้หมุน U หลบก่อน', show: wEdge, start: DAISY,
    cases: [['ขาวอยู่ชั้นกลาง', 'หมุนด้านที่ชิ้นนั้นติดอยู่ให้มันขึ้นบนครั้งเดียว', 'R'], ['ขาวอยู่ข้างบนแต่หันข้าง', 'ดันลงมาชั้นกลาง แล้วค่อยส่งขึ้นทางขวา', "F U' R"], ['ขาวหันลงพื้น', 'หมุนด้านนั้นสองครั้ง ชิ้นจะขึ้นมาหงายพอดี', 'F2']] },
  { goal: 'ส่งกลีบขาวลงไปล่างทีละชิ้น หมุน U จนสีด้านข้างของกลีบตรงกับสีกลางด้านหน้า แล้วค่อย F2 ถ้าข้ามการจับคู่สี ขั้นต่อไปจะแก้ไม่ได้', show: wEdge,
    cases: [['สีข้างตรงกับกลางแล้ว', 'F2 แล้วหันทั้งลูกไปทำด้านถัดไปจนครบ 4 ด้าน', 'F2 y F2 y F2 y F2']] },
  { goal: 'หามุมที่มีสีขาวในชั้นบน หมุน U ให้มันอยู่เหนือช่องที่สีกลางสองข้างตรงกับอีกสองสีของมุม ถือช่องนั้นไว้หน้าขวา แล้วดูว่าสีขาวหันไปทางไหน ถ้ามุมขาวติดอยู่ชั้นล่างผิดที่ ใช้ R U R\' ดึงขึ้นมาก่อน', show: bottom,
    cases: [['ขาวหันไปทางขวา', 'กรณีพื้นฐาน เปิดช่อง วางชิ้น ปิดช่อง', ALG.cornerR], ['ขาวหันมาด้านหน้า', 'เหมือนกรณีแรกแต่กลับข้าง', ALG.cornerF], ['ขาวหงายขึ้นบน', 'พลิกให้ขาวหันขวาก่อน แล้วจบแบบกรณีแรก', ALG.cornerU]] },
  { goal: 'หาขอบชั้นบนที่ไม่มีสีเหลือง หมุน U ให้สีด้านหน้าตรงกับสีกลาง แล้วดูสีด้านบนของชิ้นว่าตรงกับกลางฝั่งไหน ถ้าไม่มีชิ้นให้ใช้เลย ทำสูตรไหนก็ได้ที่ช่องที่ผิดเพื่อดันชิ้นออกมา', show: two,
    cases: [['ชิ้นต้องลงขวา', 'เริ่มด้วยการหมุนบนหนีไปทางซ้าย', ALG.midR], ['ชิ้นต้องลงซ้าย', 'สูตรเดียวกันแบบกระจกเงา', ALG.midL]] },
  { goal: 'ทำกากบาทเหลืองข้างบนด้วยสูตรเดียว สนใจแค่ขอบ ยังไม่ต้องดูมุม ถ้าเห็นแค่จุดเหลือง ให้ทำสูตรหนึ่งครั้งก่อน จะกลายเป็นตัว L', top: 1, show: (q, p, c) => p.length < 3 && c === 'Y',
    cases: [['เส้นตรง', 'วางเส้นเป็นแนวนอน ทำสูตรครั้งเดียวจบ', ALG.cross], ['ตัว L', 'ขาชี้ไปด้านหลังกับซ้าย ทำสูตรสองครั้งติดกัน', ALG.cross + ' ' + ALG.cross]] },
  { goal: 'ทำด้านบนให้เหลืองทั้งหน้า สูตรนี้ชื่อ Sune ทำไม่เกิน 3 รอบ ก่อนเริ่มแต่ละรอบให้จัดทิศใหม่ ถ้าไม่มีมุมเหลืองหงาย ให้เหลืองของมุมหน้าซ้ายหันไปทางซ้าย ถ้าหงาย 2 มุม ให้มันหันมาด้านหน้า', top: 1, show: (q, p, c) => c === 'Y',
    cases: [['หงาย 1 มุม (รูปปลา)', 'วางมุมที่หงายไว้หน้าซ้าย แล้วทำสูตร', ALG.sune]] },
  { goal: 'ดูด้านข้างของมุมทั้งสี่ หาด้านที่มุมสองข้างเป็นสีเดียวกัน เรียกว่าไฟหน้า ถ้าไม่มีเลย ทำสูตรหนึ่งครั้งก่อนแล้วจะเจอ', top: 1, show: (q, p, c) => c === 'Y' || p.length === 3,
    cases: [['เจอไฟหน้าหนึ่งด้าน', 'หมุน U ให้ไฟหน้าไปอยู่ด้านหลัง แล้วทำสูตร', ALG.perm]] },
  { goal: 'เหลือขอบ 3 ชิ้นที่ต้องสลับกันเป็นวง วางด้านที่เสร็จแล้วไว้ข้างหลัง ถ้ายังไม่มีด้านไหนเสร็จ ทำสูตรไหนก็ได้หนึ่งครั้ง สุดท้ายหมุน U ให้สีตรงกับกลาง', top: 1, show: () => true,
    cases: [['วนตามเข็ม', 'สีของขอบหน้าต้องไปอยู่ทางซ้าย', ALG.edgeA], ['วนทวนเข็ม', 'สีของขอบหน้าต้องไปอยู่ทางขวา', ALG.edgeB]] }
];
const caseState = (l, alg) => { const end = run(SOLVED, l.start || ''); return run(end, invert(alg)); };
$('jump').innerHTML = STAGES.map((s, i) => `<a href="#step-${i + 1}">${i + 1} ${s}</a>`).join('');
$('lessons').innerHTML = LESSONS.map((l, i) => `<article class="lesson" id="step-${i + 1}"><div class="h"><h3>${i + 1}. ${STAGES[i]}</h3><button class="dark" data-drill="${i}">สุ่มโจทย์ขั้นนี้</button></div><p>${l.goal}</p><div class="cases">${l.cases.map(([t, d, a], k) => `<div class="case">${(l.top ? topView : iso)(caseState(l, a), l.show)}<div><h4>${t}</h4><p>${d}</p></div><code>${a}</code><button data-l="${i}" data-c="${k}">ดูบนลูกบิก</button></div>`).join('')}</div></article>`).join('');
$('notes').innerHTML = [...'URFDLB'].map(f => { const a = V[f].findIndex(Boolean); return `<div>${iso(SOLVED, q => q.p[a] === V[f][a])}<h3>${f} ด้าน${FACE_TH[f]}</h3><span class="two"><button data-n="${f}" aria-label="${say(f)}">${f}</button><button data-n="${f}'" aria-label="${say(f + "'")}">${f}'</button></span></div>`; }).join('');
const toTop = () => scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' });
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const { l, c, drill, n } = b.dataset;
  if (n) { toTop(); setTimeout(() => commitUser(n, { dur: 500 }), calm ? 0 : 600); }
  if (l) {
    const L = LESSONS[l], [t, d, a] = L.cases[c];
    begin(caseState(L, a)); openPlan([{ stage: +l, note: d, moves: parse(a).map(m => ({ m })) }], `${STAGES[l]}: ${t}`); toTop();
  }
  if (drill) {
    let s, g; do { s = run(SOLVED, scrambleSeq()); g = solve(s); } while (!g.some(x => x.stage === +drill));
    for (const x of g) { if (x.stage >= drill) break; s = run(s, x.moves.map(m => m.m)); }
    begin(s, `โจทย์ขั้น ${+drill + 1} ${STAGES[drill]} ติดตรงไหนกดเฉลย`); look(...HOME); toTop();
  }
});

/* ---------- go ---------- */
$('speed').value = ['900', '480', '200'].includes(saved.speed) ? saved.speed : '480';
$('speed').onchange = save;
addEventListener('pagehide', save);
paint(); placeCam(); stats(); save(); requestAnimationFrame(frame);
if (!saved.st) toast('ปัดที่ลูกบิกได้เลย เวลาเริ่มเมื่อหมุนครั้งแรก', 5000);
window.cubeTrainer = { get state() { return st.join(''); }, get plan() { return plan; }, get busy() { return !!anim; } };
}
