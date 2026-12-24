// Cube model + layer-by-layer teaching solver. No DOM here, so it also runs in Node.
// State: array of 54 colour letters (Y W G B O R), one per sticker slot. Yellow on top, white below.
const V = { U: [0, 1, 0], D: [0, -1, 0], F: [0, 0, 1], B: [0, 0, -1], R: [1, 0, 0], L: [-1, 0, 0] };
const SOLVED_COLOUR = { U: 'Y', D: 'W', F: 'G', B: 'B', R: 'O', L: 'R' };
const FACES = 'UDFBRL';
const SLOTS = [];          // {p:[x,y,z], n:[x,y,z], f:'U'}
const SLOT_AT = {};
for (const f of FACES) {
  const n = V[f], a = n.findIndex(v => v);
  for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) {
    const p = [i, j]; p.splice(a, 0, n[a]);
    SLOT_AT[p + '|' + n] = SLOTS.length;
    SLOTS.push({ p, n, f });
  }
}
const SOLVED = SLOTS.map(s => SOLVED_COLOUR[s.f]);

// name: [axis, layers, quarter turns (right-handed about the + axis)]
const BASE = {
  U: [1, [1], -1], D: [1, [-1], 1], R: [0, [1], -1], L: [0, [-1], 1], F: [2, [1], -1], B: [2, [-1], 1],
  M: [0, [0], 1], E: [1, [0], 1], S: [2, [0], -1],
  x: [0, [-1, 0, 1], -1], y: [1, [-1, 0, 1], -1], z: [2, [-1, 0, 1], -1]
};
const rot = (v, axis, q) => {
  let r = v.slice();
  for (let k = ((q % 4) + 4) % 4; k; k--) {
    const b = (axis + 1) % 3, c = (axis + 2) % 3, t = r[b];
    r[b] = -r[c] || 0; r[c] = t;
  }
  return r;
};
function turnOf(name) {
  const [axis, layers, q] = BASE[name[0]];
  return { name, axis, layers, q: name[1] === "'" ? -q : name[1] === '2' ? q * 2 : q };
}
const permCache = {};
function permOf(name) {
  if (permCache[name]) return permCache[name];
  const t = turnOf(name);
  return permCache[name] = SLOTS.map((s, i) =>
    t.layers.includes(s.p[t.axis]) ? SLOT_AT[rot(s.p, t.axis, t.q) + '|' + rot(s.n, t.axis, t.q)] : i);
}
const move = (st, name) => { const p = permOf(name), o = []; for (let i = 0; i < 54; i++) o[p[i]] = st[i]; return o; };
const parse = s => s.split(' ').filter(Boolean);
const run = (st, seq) => (typeof seq === 'string' ? parse(seq) : seq).reduce(move, st);
const inv = m => m[1] === '2' ? m : m[1] === "'" ? m[0] : m + "'";
const invert = seq => parse(seq).reverse().map(inv);
const nameOf = (axis, layer, q) => {
  q = ((q % 4) + 4) % 4;
  for (const k of 'UDRLFBMES') {
    const [a, l, b] = BASE[k];
    if (a === axis && l[0] === layer) return q === 2 ? k + '2' : ((b + 4) % 4) === q ? k : k + "'";
  }
};
const isSolved = st => FACES.split('').every((f, i) => { for (let k = 1; k < 9; k++) if (st[i * 9 + k] !== st[i * 9]) return false; return true; });
function scrambleSeq(n = 20) {
  const out = []; let a = '', b = '';
  const opp = { U: 'D', D: 'U', F: 'B', B: 'F', R: 'L', L: 'R' };
  while (out.length < n) {
    const f = FACES[Math.random() * 6 | 0];
    if (f === a || (f === b && opp[f] === a)) continue;
    b = a; a = f; out.push(f + ['', "'", '2'][Math.random() * 3 | 0]);
  }
  return out;
}

// Sticker lookup by piece name, e.g. at(st,'UFR','R')
const slot = (piece, face) => SLOT_AT[[0, 1, 2].map(i => [...piece].reduce((s, c) => s + V[c][i], 0)) + '|' + V[face]];
const at = (st, piece, face) => st[slot(piece, face)];
const cols = (st, piece) => [...piece].map(f => at(st, piece, f));

const ALG = {
  cornerR: "R U R'", cornerF: "F' U' F", cornerU: "R U2 R' U' R U R'",
  midR: "U R U' R' U' F' U F", midL: "U' L' U L U F U' F'",
  cross: "F R U R' U' F'", sune: "R U R' U R U2 R'",
  perm: "R' F R' B2 R F' R' B2 R2",
  edgeA: "F2 U L R' F2 L' R U F2", edgeB: "F2 U' L R' F2 L' R U' F2"
};
const STAGES = ['ดอกเดซี่', 'กากบาทขาว', 'มุมขาว', 'ขอบชั้นกลาง', 'กากบาทเหลือง', 'หน้าเหลือง', 'จัดมุมบน', 'จัดขอบบน'];

function solve(start) {
  let st = start.slice();
  const groups = [];
  const times = (m, k) => [[], [m], [m + '2'], [m + "'"]][((k % 4) + 4) % 4];
  const cost = k => Math.min(k, 4 - k);
  const add = (stage, note, setup, alg = '') => {
    const a = parse(alg), moves = [...setup.map(m => ({ m, setup: true })), ...a.map(m => ({ m }))];
    if (!moves.length) return;
    groups.push({ stage, note, moves }); st = run(st, moves.map(o => o.m));
  };
  const guard = (fn) => { for (let i = 0; i < 30; i++) if (fn()) return; throw Error('solver did not converge'); };
  const ring = ['F', 'R', 'B', 'L'];
  const cPos = ['FR', 'RB', 'BL', 'LF'];
  const centre = f => at(st, f, f);

  // Hold the cube with yellow on top
  const up = { F: 'x', B: "x'", D: 'z2', L: 'z', R: "z'" };
  for (const f in up) if (centre(f) === 'Y') { add(0, 'พลิกทั้งลูกให้กลางสีเหลืองอยู่ด้านบน และถือแบบนี้ไปจนจบ', [up[f]]); break; }

  // 1. Daisy: bring white edges next to the yellow centre, shortest route per piece
  const edges = ['UF', 'UR', 'UB', 'UL', 'DF', 'DR', 'DB', 'DL', 'FR', 'FL', 'BR', 'BL'];
  const topW = new Set(ring.map(f => slot('U' + f, 'U')));
  const faceMoves = []; for (const f of FACES) for (const s of ['', "'", '2']) faceMoves.push(f + s);
  let petals = 0;
  guard(() => {
    const now = ring.map(f => { const c = centre(f); for (const e of edges) { const [a, b] = cols(st, e); if (a === 'W' && b === c) return slot(e, e[0]); if (b === 'W' && a === c) return slot(e, e[1]); } });
    const home = ring.map(f => slot('D' + f, 'D'));
    const good = t => t.reduce((n, v, i) => n + (topW.has(v) || v === home[i]), 0);
    const g0 = good(now); if (g0 === 4) return true;
    const seen = new Set([now + '']); let q = [{ t: now, path: [] }];
    for (; ;) {
      const next = [];
      for (const { t, path } of q) for (const m of faceMoves) {
        if (path.length && path[path.length - 1][0] === m[0]) continue;
        const p = permOf(m), t2 = t.map(v => p[v]), k = t2 + '';
        if (seen.has(k)) continue; seen.add(k);
        const path2 = [...path, m];
        if (good(t2) > g0) { petals = good(t2); add(0, `พาขอบสีขาวขึ้นไปล้อมกลางสีเหลือง (ได้แล้ว ${petals} จาก 4 กลีบ)`, [], path2.join(' ')); return false; }
        next.push({ t: t2, path: path2 });
      }
      q = next;
    }
  });

  // 2. White cross
  guard(() => {
    let best;
    ring.forEach((f, j) => {
      if (at(st, 'U' + f, 'U') !== 'W') return;
      const k = ring.findIndex(g => centre(g) === at(st, 'U' + f, f));
      if (!best || cost(k) < cost(best.k)) best = { j, k };
    });
    if (!best) return true;
    add(1, 'จับคู่สีด้านข้างของกลีบขาวให้ตรงกับสีกลางด้านหน้า แล้วพลิกลงล่างด้วย F2', [...times('y', best.k), ...times('U', best.j - best.k)], 'F2');
  });

  // 3. White corners
  const slotOk = i => at(st, 'D' + cPos[i], 'D') === 'W' && [...cPos[i]].every(f => at(st, 'D' + cPos[i], f) === centre(f));
  guard(() => {
    let best;
    for (let j = 0; j < 4; j++) {
      const c = cols(st, 'U' + cPos[j]); if (!c.includes('W')) continue;
      const k = cPos.findIndex(s => [...s].every(f => c.includes(centre(f))));
      if (!best || cost(k) < cost(best.k)) best = { j, k };
    }
    if (best) {
      const pre = [...times('y', best.k), ...times('U', best.j - best.k)], s2 = run(st, pre);
      const w = at(s2, 'UFR', 'R') === 'W' ? 'R' : at(s2, 'UFR', 'F') === 'W' ? 'F' : 'U';
      add(2, `วางมุมขาวไว้เหนือช่องของมันที่หน้าขวา สีขาวหัน${{ R: 'ไปทางขวา', F: 'มาด้านหน้า', U: 'ขึ้นบน' }[w]} จึงใช้สูตรนี้`, pre, ALG['corner' + w]);
      return;
    }
    const bad = [0, 1, 2, 3].filter(i => !slotOk(i)); if (!bad.length) return true;
    const k = bad.sort((a, b) => cost(a) - cost(b))[0];
    add(2, 'มุมนี้อยู่ชั้นล่างแล้วแต่ผิดช่องหรือผิดทิศ ดึงขึ้นมาข้างบนก่อน', times('y', k), ALG.cornerR);
  });

  // 4. Middle layer edges
  guard(() => {
    let best;
    ring.forEach((f, j) => {
      const [t, s] = cols(st, 'U' + f); if (t === 'Y' || s === 'Y') return;
      const k = ring.findIndex(g => centre(g) === s);
      if (!best || cost(k) < cost(best.k)) best = { j, k };
    });
    if (best) {
      const pre = [...times('y', best.k), ...times('U', best.j - best.k)], s2 = run(st, pre);
      const right = at(s2, 'UF', 'U') === at(s2, 'R', 'R');
      add(3, `ขอบด้านหน้าตรงสีกลางแล้ว สีด้านบนของมันตรงกับฝั่ง${right ? 'ขวา ใช้สูตรลงขวา' : 'ซ้าย ใช้สูตรลงซ้าย'}`, pre, right ? ALG.midR : ALG.midL);
      return;
    }
    const bad = [0, 1, 2, 3].filter(i => [...cPos[i]].some(f => at(st, cPos[i], f) !== centre(f))); if (!bad.length) return true;
    const k = bad.sort((a, b) => cost(a) - cost(b))[0];
    add(3, 'ขอบชั้นกลางชิ้นนี้ผิดช่องหรือกลับด้าน ใช้สูตรลงขวาดันมันออกมาข้างบนก่อน', times('y', k), ALG.midR);
  });

  // 5. Yellow cross
  guard(() => {
    const y = [0, 1, 2, 3].filter(i => at(st, 'U' + ring[i], 'U') === 'Y');
    if (y.length === 4) return true;
    if (!y.length) return add(4, 'ด้านบนมีแค่จุดเหลืองตรงกลาง ทำสูตรได้เลยไม่ต้องจัดทิศ', [], ALG.cross);
    if ((y[1] - y[0]) === 2) return add(4, 'ได้เส้นตรงเหลือง วางให้เป็นแนวนอน แล้วทำสูตร', times('U', y[0] === 0 ? 1 : 0), ALG.cross);
    add(4, 'ได้รูปตัว L วางให้ขาชี้ไปด้านหลังกับด้านซ้าย แล้วทำสูตร', times('U', (y[0] === 0 && y[1] === 3 ? 3 : y[0]) - 2), ALG.cross);
  });

  // 6. Yellow face
  guard(() => {
    const y = [0, 1, 2, 3].filter(i => at(st, 'U' + cPos[i], 'U') === 'Y');
    if (y.length === 4) return true;
    if (y.length === 1) return add(5, 'มีมุมเหลืองหงายอยู่ 1 มุม วางไว้หน้าซ้าย แล้วทำสูตร', times('U', y[0] - 3), ALG.sune);
    const f = y.length ? 'F' : 'L';
    for (let k = 0; k < 4; k++) if (at(run(st, times('U', k)), 'UFL', f) === 'Y')
      return add(5, y.length ? 'มีมุมเหลืองหงาย 2 มุม หมุนบนจนสีเหลืองของมุมหน้าซ้ายหันมาด้านหน้า แล้วทำสูตร' : 'ยังไม่มีมุมเหลืองหงาย หมุนบนจนสีเหลืองของมุมหน้าซ้ายหันไปทางซ้าย แล้วทำสูตร', times('U', k), ALG.sune);
  });

  // 7. Permute last-layer corners
  const ends = i => { const f = ring[i], l = ring[(i + 3) % 4], r = ring[(i + 1) % 4]; return [at(st, 'U' + l + f, f), at(st, 'U' + f + r, f)]; };
  guard(() => {
    const h = [0, 1, 2, 3].filter(i => { const [a, b] = ends(i); return a === b; });
    if (h.length === 4) return true;
    if (h.length) add(6, 'เจอด้านที่มุมสองข้างสีเดียวกัน (ไฟหน้า) วางไว้ด้านหลัง แล้วทำสูตร', times('U', h[0] - 2), ALG.perm);
    else add(6, 'ไม่มีด้านไหนที่มุมสองข้างสีเดียวกัน ทำสูตรหนึ่งรอบก่อน', [], ALG.perm);
  });

  // 8. Permute last-layer edges
  const doneSides = s => [0, 1, 2, 3].filter(i => at(s, 'U' + ring[i], ring[i]) === at(s, 'U' + ring[i] + ring[(i + 1) % 4], ring[i]));
  guard(() => {
    const d = doneSides(st);
    if (d.length === 4) return true;
    if (!d.length) return add(7, 'ยังไม่มีด้านไหนเสร็จ ทำสูตรหนึ่งรอบ แล้วจะได้ด้านที่เสร็จ 1 ด้าน', [], ALG.edgeA);
    const pre = times('U', d[0] - 2), a = doneSides(run(run(st, pre), ALG.edgeA)).length === 4;
    add(7, `วางด้านที่เสร็จแล้วไว้ข้างหลัง ขอบอีก 3 ชิ้นต้องวน${a ? 'ตามเข็ม' : 'ทวนเข็ม'}`, pre, a ? ALG.edgeA : ALG.edgeB);
  });
  const k = ring.findIndex(f => centre(f) === at(st, 'UF', 'F'));
  add(7, 'หมุนชั้นบนให้สีตรงกับกลางทุกด้าน เสร็จแล้ว', times('U', -k));
  return groups;
}
if (typeof module !== 'undefined') module.exports = { SLOTS, SOLVED, ALG, move, run, inv, invert, parse, solve, isSolved, scrambleSeq, at, permOf, turnOf, nameOf };
