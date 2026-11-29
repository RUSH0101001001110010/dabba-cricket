// Dabba Cricket: 3D characters built in code from the Assignment 2 character sheets.
// Style match for "Retro Card": flat colour fills, one cel-shade, dark-brown (#2B2B2B) outlines (inverted hull).
// Each character = a skeleton (hips, spine, chest, neck, head, arms, legs) with low-poly parts on the bones,
// so it can be posed and animated from any angle in AR.
const INK = [0x2B / 255, 0x2B / 255, 0x2B / 255];
const hex = h => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];

// ---------- tiny vector / matrix helpers (3x4 affine, row-major [r0 r1 r2] + t) ----------
const v3 = { add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; } };
function rotE(rx, ry, rz) {                     // R = Ry * Rx * Rz
  const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
  const Rx = [1, 0, 0, 0, cx, -sx, 0, sx, cx], Ry = [cy, 0, sy, 0, 1, 0, -sy, 0, cy], Rz = [cz, -sz, 0, sz, cz, 0, 0, 0, 1];
  return m3(Ry, m3(Rx, Rz));
}
function m3(a, b) { const r = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]; return r; }
const mv = (R, v) => [R[0] * v[0] + R[1] * v[1] + R[2] * v[2], R[3] * v[0] + R[4] * v[1] + R[5] * v[2], R[6] * v[0] + R[7] * v[1] + R[8] * v[2]];
// affine: {R, t}
const aff = (R, t) => ({ R, t });
const afMul = (A, B) => ({ R: m3(A.R, B.R), t: v3.add(mv(A.R, B.t), A.t) });
const afPt = (A, p) => v3.add(mv(A.R, p), A.t);
const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

// ---------- primitives: arrays of {p:[a,b,c], n:[na,nb,nc]} in local space ----------
function ellipsoid(rx, ry, rz, seg = 10, rings = 7, y0 = 0, y1 = 1) {      // y0..y1 in 0..1 to cut (e.g. half dome)
  const T = [], P = (i, j) => { const th = (y0 + (y1 - y0) * j / rings) * Math.PI, ph = i / seg * 2 * Math.PI;
    const n = [Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph)]; return { p: [n[0] * rx, n[1] * ry, n[2] * rz], n: v3.norm([n[0] / rx, n[1] / ry, n[2] / rz]) }; };
  for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) { const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1); T.push(tri(a, b, c), tri(a, c, d)); }
  return T;
}
// tapered elliptical tube along +y from 0 to h; radii (rx0,rz0) at bottom -> (rx1,rz1) at top; caps optional
function tube(rx0, rz0, rx1, rz1, h, seg = 10, capB = true, capT = true) {
  const T = [], P = (i, top) => { const a = i / seg * 2 * Math.PI, rx = top ? rx1 : rx0, rz = top ? rz1 : rz0;
    return { p: [Math.sin(a) * rx, top ? h : 0, Math.cos(a) * rz], n: v3.norm([Math.sin(a) / rx, (rx0 - rx1 + rz0 - rz1) / (2 * h) * 0.6, Math.cos(a) / rz]) }; };
  for (let i = 0; i < seg; i++) { const a = P(i, 0), b = P(i + 1, 0), c = P(i + 1, 1), d = P(i, 1); T.push(tri(a, b, c), tri(a, c, d)); }
  const cap = (top) => { const c = { p: [0, top ? h : 0, 0], n: [0, top ? 1 : -1, 0] };
    for (let i = 0; i < seg; i++) { const a = P(i, top), b = P(i + 1, top); T.push(tri(c, { p: a.p, n: c.n }, { p: b.p, n: c.n })); } };
  if (capB) cap(0); if (capT) cap(1);
  return T;
}
function box(w, h, d) {                          // centred on x/z, from y=0 to y=h
  const x = w / 2, z = d / 2, T = [];
  const F = (n, c) => { const q = c.map(p => ({ p, n })); T.push(tri(q[0], q[1], q[2]), tri(q[0], q[2], q[3])); };
  F([0, 0, 1], [[-x, 0, z], [x, 0, z], [x, h, z], [-x, h, z]]); F([0, 0, -1], [[x, 0, -z], [-x, 0, -z], [-x, h, -z], [x, h, -z]]);
  F([1, 0, 0], [[x, 0, z], [x, 0, -z], [x, h, -z], [x, h, z]]); F([-1, 0, 0], [[-x, 0, -z], [-x, 0, z], [-x, h, z], [-x, h, -z]]);
  F([0, 1, 0], [[-x, h, z], [x, h, z], [x, h, -z], [-x, h, -z]]); F([0, -1, 0], [[-x, 0, -z], [x, 0, -z], [x, 0, z], [-x, 0, z]]);
  return T;
}
function ring(r, t, seg = 12, side = 5) {        // torus in the x-y plane (glasses), facing +z
  const T = [], P = (i, j) => { const a = i / seg * 2 * Math.PI, b = j / side * 2 * Math.PI, c = [Math.cos(a), Math.sin(a), 0];
    const n = [Math.cos(b) * c[0], Math.cos(b) * c[1], Math.sin(b)]; return { p: [c[0] * r + n[0] * t, c[1] * r + n[1] * t, n[2] * t], n }; };
  for (let i = 0; i < seg; i++) for (let j = 0; j < side; j++) { const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1); T.push(tri(a, b, c), tri(a, c, d)); }
  return T;
}
function tri(a, b, c) {                          // orient so the winding agrees with the surface normals (outward, CCW)
  const fn = v3.cross(v3.sub(b.p, a.p), v3.sub(c.p, a.p)), an = v3.add(v3.add(a.n, b.n), c.n);
  return v3.dot(fn, an) >= 0 ? { p: [a.p, b.p, c.p], n: [a.n, b.n, c.n] } : { p: [a.p, c.p, b.p], n: [a.n, c.n, b.n] };
}
const xf = (T, R, t) => T.map(q => ({ p: q.p.map(p => v3.add(mv(R, p), t)), n: q.n.map(n => v3.norm(mv(R, n))) }));

// ---------- skeleton ----------
const BONES = ['root', 'hips', 'spine', 'chest', 'neck', 'head', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'];
const PARENT = { hips: 'root', spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', armL: 'chest', foreL: 'armL', handL: 'foreL', armR: 'chest', foreR: 'armR', handR: 'foreR',
  thighL: 'hips', shinL: 'thighL', footL: 'shinL', thighR: 'hips', shinR: 'thighR', footR: 'shinR' };

// body proportions (character units; a 1.0 tall teenager). L = character's left = +x, faces +z.
function skeleton(b) {
  const legT = b.leg * 0.5, foot = 0.035, hipY = foot + b.leg;
  return { hipY, legT, off: {
    root: [0, 0, 0], hips: [0, hipY, 0], spine: [0, 0, 0], chest: [0, b.spine, 0], neck: [0, b.chest, 0], head: [0, b.neck, 0],
    armL: [b.sh, b.chest - 0.025, 0], foreL: [0, -b.upper, 0], handL: [0, -b.fore, 0],
    armR: [-b.sh, b.chest - 0.025, 0], foreR: [0, -b.upper, 0], handR: [0, -b.fore, 0],
    thighL: [b.hip, 0, 0], shinL: [0, -legT, 0], footL: [0, -legT, 0], thighR: [-b.hip, 0, 0], shinR: [0, -legT, 0], footR: [0, -legT, 0] } };
}

// ---------- character builder ----------
// parts: {bone, geo, col, ol (outline on/off)}
function Builder(b) {
  const S = skeleton(b), parts = [];
  const add = (bone, geo, col, ol = true) => { parts.push({ bone, geo, col: typeof col === 'string' ? hex(col) : col, ol }); };
  const at = (geo, x, y, z, rx = 0, ry = 0, rz = 0) => xf(geo, rotE(rx, ry, rz), [x, y, z]);
  return { S, parts, add, at, b };
}

// shared body: skin parts, head features
function body(B, o) {
  const { add, at, b, S } = B, skin = o.skin;
  // head
  add('head', at(ellipsoid(b.head * 0.86, b.head, b.head * 0.92, 12, 8), 0, b.head * 0.95, 0.004), skin);
  add('head', at(ellipsoid(0.012, 0.018, 0.009, 6, 4), b.head * 0.86, b.head * 0.92, -0.002), skin);        // ears
  add('head', at(ellipsoid(0.012, 0.018, 0.009, 6, 4), -b.head * 0.86, b.head * 0.92, -0.002), skin);
  add('head', at(ellipsoid(0.008, 0.011, 0.01, 6, 4), 0, b.head * 0.86, b.head * 0.9), skin);                // nose
  const ey = b.head * 1.0, ez = b.head * 0.86, ex = b.head * 0.36;
  for (const s of [1, -1]) {
    add('head', at(ellipsoid(0.009, 0.0125, 0.005, 6, 4), s * ex, ey, ez), INK, false);                        // eyes
    add('head', at(box(0.028, 0.0065, 0.007), s * ex, ey + 0.023, ez - 0.002, 0, 0, s * (o.brow || 0.12)), INK, false);  // eyebrows
  }
  if (o.mouth === 'grin') add('head', at(box(0.034, 0.011, 0.006), 0, b.head * 0.6, ez - 0.004), [1, 1, 1], false);
  add('head', at(box(o.mouth === 'grin' ? 0.036 : 0.022, 0.0035, 0.006), 0, b.head * (o.mouth === 'grin' ? 0.585 : 0.64), ez - 0.003), INK, false);
  // neck
  add('neck', at(tube(0.024, 0.022, 0.022, 0.02, b.neck + 0.02, 8, false, false), 0, -0.01, 0), skin);
  // hands
  for (const s of ['L', 'R']) add('hand' + s, at(ellipsoid(0.02, 0.03, 0.016, 8, 5), 0, -0.022, 0.004), skin);
}
// hair: back-and-sides shell behind the face + a top cap whose rim makes the hairline above the eyebrows
function hair(B, col, o = {}) {
  const { add, at, b } = B, h = b.head;
  add('head', at(ellipsoid(h * 0.97, h * (o.long ? 1.05 : 0.92), h * 0.9, 12, 7, 0, o.long ? 0.85 : 0.7), 0, h * 1.02, -0.02), col);
  add('head', at(ellipsoid(h * 0.94, h * 0.5, h * 0.98, 12, 6, 0, 0.6), 0, h * (1.5 + (o.high || 0)), -0.003), col);
}
// a limb segment along -y of a bone
const limb = (B, bone, len, r0, r1, col, y0 = 0, ol = true) => B.add(bone, B.at(tube(r1, r1 * 0.95, r0, r0 * 0.95, len, 9), 0, -len - y0, 0), col, ol);

function shirt(B, o) {   // polo / tee: torso + short sleeves + collar + placket
  const { add, at, b } = B, c = o.col;
  add('spine', at(tube(b.waist * 1.06, b.waist * 0.78, b.chestW * 0.96, b.chestW * 0.7, b.spine + 0.055, 12, true, false), 0, -0.035, 0), c);
  add('chest', at(tube(b.chestW * 0.97, b.chestW * 0.71, b.chestW * 0.9, b.chestW * 0.6, b.chest - 0.004, 12, false, false), 0, -0.02, 0), c);
  add('chest', at(ellipsoid(b.sh + 0.012, 0.04, b.chestW * 0.62, 14, 6, 0, 0.5), 0, b.chest - 0.03, 0), c);        // rounded shoulders
  for (const s of ['L', 'R']) {
    B.add('arm' + s, B.at(tube(o.longSleeve ? 0.032 : 0.04, o.longSleeve ? 0.03 : 0.036, 0.034, 0.032, b.upper * (o.longSleeve ? 1 : 0.55) + 0.02, 10), 0, -b.upper * (o.longSleeve ? 1 : 0.55), 0), o.sleeve || c);
    if (o.hem) B.add('arm' + s, B.at(tube(0.042, 0.038, 0.041, 0.037, 0.016, 10, true, false), 0, -b.upper * 0.55 - 0.002, 0), o.hem);
  }
  if (o.collar) { add('chest', at(tube(0.046, 0.04, 0.036, 0.031, 0.03, 12, false, false), 0, b.chest + 0.002, 0.004, -0.15, 0, 0), o.collar);
    add('chest', at(box(0.012, 0.05, 0.006), 0, b.chest - 0.062, b.chestW * 0.6 - 0.006), o.placket || o.collar); }
  if (o.yoke) for (const s of [1, -1]) add('chest', at(box(0.05, 0.03, 0.012), s * 0.045, b.chest - 0.04, b.chestW * 0.56), o.yoke, false);
}
function pants(B, o) {   // long pants / shorts: hips block + thighs + shins
  const { add, at, b, S } = B, c = o.col;
  add('hips', at(tube(b.waist * 1.02, b.waist * 0.74, b.waist * 1.02, b.waist * 0.74, 0.075, 12, true, true), 0, -0.06, 0), c);
  for (const s of ['L', 'R']) {
    const tr = o.baggy ? 0.06 : 0.045;
    limb(B, 'thigh' + s, S.legT + 0.035, tr, o.baggy ? 0.05 : 0.036, c, -0.02);
    if (o.shorts) limb(B, 'shin' + s, S.legT + 0.012, 0.03, 0.022, o.skin, -0.012);
    else { limb(B, 'shin' + s, S.legT + 0.012, o.baggy ? 0.05 : 0.036, o.baggy ? 0.03 : 0.031, c, -0.012);
      if (o.cuff) limb(B, 'shin' + s, 0.028, 0.034, 0.034, o.cuff, S.legT - 0.03); }
    if (o.shorts) B.add('thigh' + s, B.at(tube(0.046, 0.044, 0.046, 0.044, S.legT * 0.55, 9), 0, -S.legT * 0.55, 0), c);
  }
}
function shoes(B, o) {
  const { add, at } = B;
  for (const s of ['L', 'R']) {
    if (o.type === 'slipper') { add('foot' + s, at(box(0.042, 0.008, 0.085), 0, -0.035, 0.02), o.col);
      add('foot' + s, at(ellipsoid(0.02, 0.016, 0.04, 8, 5), 0, -0.022, 0.024), o.skin);
      add('foot' + s, at(box(0.044, 0.01, 0.014), 0, -0.024, 0.03), o.col); }
    else { add('foot' + s, at(ellipsoid(0.04, 0.03, 0.072, 10, 6), 0, -0.01, 0.03), o.col);
      add('foot' + s, at(box(0.076, 0.012, 0.148), 0, -0.035, 0.03), o.sole || '#E8E2D6'); }
  }
}
function glasses(B, z) { const { add, at, b } = B; for (const s of [1, -1]) add('head', at(ring(0.02, 0.003, 12, 4), s * b.head * 0.36, b.head * 1.0, z), INK, false);
  add('head', at(box(0.02, 0.003, 0.003), 0, b.head * 1.02, z), INK, false); }

// ---------- the six characters (from the sheets in assets/01_characters) ----------
const BODY = {
  teen: { leg: 0.44, spine: 0.11, chest: 0.15, neck: 0.025, head: 0.085, sh: 0.09, hip: 0.045, upper: 0.15, fore: 0.135, waist: 0.07, chestW: 0.085 },
};
const CHARS = {
  raju: () => { // C1: lean, messy black hair, thin moustache, yellow polo with truck-art collar/sleeve hems, blue jeans rolled, white sneakers, bat with red tape
    const B = Builder({ ...BODY.teen }), skin = '#B8733A', { add, at, b } = B;
    body(B, { skin, brow: 0.15 });
    hair(B, '#1E1A18', { high: 0.08 });
    for (const [x, y, z, r, rx] of [[0.03, 0.172, 0.05, 0.026, 0.5], [-0.03, 0.17, 0.052, 0.024, 0.6], [0.0, 0.18, 0.03, 0.03, 0.3], [0.058, 0.155, 0.0, 0.022, 0], [-0.06, 0.152, 0.0, 0.022, 0], [0.02, 0.172, -0.045, 0.03, -0.3], [-0.03, 0.165, -0.05, 0.028, -0.3]])
      add('head', at(ellipsoid(r, r * 0.7, r * 1.25, 7, 5), x, y, z, rx, 0, 0), '#1E1A18');                                                 // messy tufts
    add('head', at(box(0.03, 0.006, 0.008), 0, b.head * 0.71, b.head * 0.83), '#2A1E18', false);                                         // thin moustache
    shirt(B, { col: '#F7C51E', collar: '#E8338B', placket: '#F7C51E', hem: '#F2711C' });
    pants(B, { col: '#1F5FAE', cuff: '#5B8FD0', skin });
    shoes(B, { col: '#F4F1EA' });
    for (const s of ['L', 'R']) limb(B, 'arm' + s, b.upper * 0.5, 0.026, 0.024, skin, b.upper * 0.48), limb(B, 'fore' + s, b.fore, 0.024, 0.02, skin);
    // bat in the right hand: red taped handle + willow blade
    add('handR', at(tube(0.011, 0.011, 0.011, 0.011, 0.13, 8), 0, -0.1, 0.0), '#D62828');
    add('handR', at(box(0.06, 0.3, 0.018), 0, -0.4, 0.0), '#D9A66A');
    add('handR', at(box(0.02, 0.3, 0.01), 0, -0.4, -0.012), '#C08A50');
    return B;
  },
  bunty: () => { // C3: stocky, backwards blue cap, big black moustache + grin, blue polo green/yellow collar, khaki shorts, slippers, green ball
    const B = Builder({ ...BODY.teen, leg: 0.42, waist: 0.085, chestW: 0.1, sh: 0.1, hip: 0.05, head: 0.09 }), skin = '#BF6A2A', { add, at, b } = B;
    body(B, { skin, mouth: 'grin', brow: 0.1 });
    add('head', at(ellipsoid(b.head * 0.95, b.head * 0.7, b.head * 0.98, 12, 6, 0, 0.5), 0, b.head * 1.3, -0.004), '#1F6FB2');               // cap dome
    add('head', at(box(0.1, 0.008, 0.07), 0, b.head * 1.3, -b.head * 1.05), '#1F6FB2');                                                     // brim (backwards)
    add('head', at(ellipsoid(0.008, 0.006, 0.008, 6, 3), 0, b.head * 2.0, 0), '#1F6FB2');
    add('head', at(ellipsoid(b.head * 0.96, b.head * 0.7, b.head * 0.9, 12, 6, 0, 0.75), 0, b.head * 1.05, -0.02), '#1E1A18');
    add('head', at(ellipsoid(0.03, 0.02, 0.02, 7, 4), 0.0, b.head * 1.38, b.head * 0.8), '#1E1A18');                                       // hair tuft at front
    for (const s of [1, -1]) add('head', at(ellipsoid(0.03, 0.012, 0.012, 8, 4), s * 0.024, b.head * 0.7, b.head * 0.86, 0, 0, s * -0.35), '#1E1A18');  // handlebar moustache
    shirt(B, { col: '#1F6FB2', collar: '#5DB33B', placket: '#5DB33B', yoke: null });
    add('chest', at(box(0.05, 0.012, 0.01), 0, b.chest - 0.02, b.chestW * 0.62), '#F7C51E', false);                                        // yellow on the collar
    pants(B, { col: '#BDB08C', shorts: true, skin });
    shoes(B, { type: 'slipper', col: '#2F6B5E', skin });
    for (const s of ['L', 'R']) limb(B, 'arm' + s, b.upper * 0.5, 0.03, 0.027, skin, b.upper * 0.48), limb(B, 'fore' + s, b.fore, 0.028, 0.023, skin);
    add('handR', at(ellipsoid(0.022, 0.022, 0.022, 8, 6), 0, -0.04, 0.022), '#7CC242');                                                    // green tennis ball
    return B;
  },
  pinky: () => { // C2: high ponytail + red scrunchie, grin, pink polo with yellow collar + yellow block-print yoke, black pants, blue sneakers, wristbands, yellow-taped bat
    const B = Builder({ ...BODY.teen, leg: 0.43, chestW: 0.08, sh: 0.085, head: 0.084 }), skin = '#B5703C', { add, at, b } = B;
    body(B, { skin, mouth: 'grin', brow: 0.2 });
    hair(B, '#1E1A18');
    add('head', at(ellipsoid(0.03, 0.024, 0.03, 8, 5), 0, b.head * 1.95, -0.035), '#D62828');                                               // scrunchie
    add('head', at(ellipsoid(0.03, 0.07, 0.03, 8, 6), 0, b.head * 1.6, -0.09, -0.6, 0, 0), '#1E1A18');                                      // ponytail
    add('head', at(ellipsoid(0.022, 0.05, 0.022, 7, 5), 0, b.head * 1.1, -0.12, -0.15, 0, 0), '#1E1A18');
    shirt(B, { col: '#E8338B', collar: '#F7C51E', placket: '#F7C51E', yoke: '#F7C51E' });
    pants(B, { col: '#1C1C1E', skin });
    shoes(B, { col: '#2E6FC9', sole: '#E8E2D6' });
    for (const s of ['L', 'R']) limb(B, 'arm' + s, b.upper * 0.5, 0.025, 0.023, skin, b.upper * 0.48), limb(B, 'fore' + s, b.fore, 0.023, 0.019, skin);
    limb(B, 'foreL', 0.02, 0.024, 0.024, '#F2711C', b.fore - 0.026); limb(B, 'foreR', 0.02, 0.024, 0.024, '#E8338B', b.fore - 0.026);   // wristbands
    add('handR', at(tube(0.011, 0.011, 0.011, 0.011, 0.13, 8), 0, -0.1, 0.0), '#F7C51E');
    add('handR', at(box(0.06, 0.3, 0.018), 0, -0.4, 0.0), '#D9A66A');
    return B;
  },
  meera: () => { // C4: tall, long single braid over the shoulder, green polo with teal Kalamkari sleeves, navy pants, white sneakers
    const B = Builder({ ...BODY.teen, leg: 0.46, chestW: 0.08, sh: 0.085, head: 0.083 }), skin = '#B06A34', { add, at, b } = B;
    body(B, { skin, brow: 0.18 });
    hair(B, '#1E1A18', { long: true });
    for (let i = 0; i < 6; i++) add('head', at(ellipsoid(0.017 - i * 0.0012, 0.022, 0.017 - i * 0.0012, 7, 5), -0.055 - i * 0.002, b.head * 0.55 - i * 0.034, 0.03 + i * 0.006), '#1E1A18');  // braid
    add('head', at(ellipsoid(0.008, 0.01, 0.008, 6, 4), -0.067, b.head * 0.55 - 6 * 0.034 + 0.01, 0.066), '#E8338B');                       // pink tie
    shirt(B, { col: '#5DB33B', sleeve: '#3EC1C9', collar: '#5DB33B', placket: '#4A9A2E' });
    for (const s of ['L', 'R']) add('arm' + s, at(ellipsoid(0.02, 0.02, 0.02, 6, 4), 0, -0.04, 0.03), '#1E8C93', false);                    // Kalamkari flower hint
    pants(B, { col: '#263852', skin });
    shoes(B, { col: '#F4F1EA' });
    for (const s of ['L', 'R']) limb(B, 'arm' + s, b.upper * 0.5, 0.025, 0.023, skin, b.upper * 0.48), limb(B, 'fore' + s, b.fore, 0.023, 0.019, skin);
    return B;
  },
  chacha: () => { // C5: 60-year-old uncle, white side hair, round glasses, big white curled moustache, white kurta, dark green dhoti, blue slippers
    const B = Builder({ ...BODY.teen, leg: 0.41, waist: 0.09, chestW: 0.095, sh: 0.095, hip: 0.05, head: 0.09 }), skin = '#C3863F', { add, at, b } = B;
    body(B, { skin, brow: -0.05 });
    add('head', at(ellipsoid(b.head * 0.9, b.head * 0.55, b.head * 0.9, 12, 5, 0, 0.45), 0, b.head * 1.4, -0.01), '#F4F1EA');               // white hair
    for (const s of [1, -1]) add('head', at(ellipsoid(0.025, 0.04, 0.045, 7, 5), s * b.head * 0.85, b.head * 1.05, -0.015), '#F4F1EA');
    for (const s of [1, -1]) { add('head', at(ellipsoid(0.034, 0.014, 0.014, 8, 4), s * 0.03, b.head * 0.68, b.head * 0.86, 0, 0, s * -0.25), '#F7F4EE');   // big moustache
      add('head', at(ellipsoid(0.012, 0.012, 0.012, 6, 4), s * 0.064, b.head * 0.74, b.head * 0.76), '#F7F4EE'); }                         // curls
    glasses(B, b.head * 0.9);
    shirt(B, { col: '#F7F4EE', longSleeve: true, collar: '#F7F4EE' });
    add('hips', at(tube(0.15, 0.12, b.waist * 1.08, b.waist * 0.82, 0.17, 14, true, false), 0, -0.15, 0), '#F7F4EE');   // kurta skirt
    pants(B, { col: '#0F3D33', baggy: true, skin });
    shoes(B, { type: 'slipper', col: '#1F6FB2', skin });
    for (const s of ['L', 'R']) limb(B, 'fore' + s, b.fore, 0.03, 0.028, '#F7F4EE');
    return B;
  },
  dadi: () => { // C6: 70-year-old grandmother, grey bun, round glasses, teal saree with orange border, orange blouse, finger raised
    const B = Builder({ ...BODY.teen, leg: 0.4, waist: 0.085, chestW: 0.085, sh: 0.085, hip: 0.045, head: 0.085 }), skin = '#9C6440', { add, at, b, S } = B;
    body(B, { skin, brow: -0.15 });
    hair(B, '#A9A9A6');
    add('head', at(ellipsoid(0.034, 0.03, 0.03, 8, 5), 0, b.head * 1.05, -b.head * 0.95), '#A9A9A6');                                     // bun
    glasses(B, b.head * 0.9);
    shirt(B, { col: '#F2711C' });
    add('hips', at(tube(0.14, 0.12, b.waist * 1.05, b.waist * 0.8, S.hipY + 0.005, 14, true, true), 0, -S.hipY + 0.012, 0), '#3EB8C0');     // saree skirt
    add('hips', at(tube(0.142, 0.122, 0.138, 0.118, 0.04, 14, false, false), 0, -S.hipY + 0.012, 0), '#F2711C');                          // border
    add('chest', at(box(0.06, 0.26, 0.014), 0.0, -0.1, b.chestW * 0.74, 0, 0, 0.6), '#F2711C', true);                                    // pallu across the chest
    add('chest', at(box(0.075, 0.3, 0.012), b.sh * 0.9, -0.18, -b.chestW * 0.55), '#3EB8C0');                                              // drape down the back
    for (const s of ['L', 'R']) limb(B, 'arm' + s, b.upper * 0.5, 0.025, 0.023, skin, b.upper * 0.48), limb(B, 'fore' + s, b.fore, 0.023, 0.019, skin);
    add('handR', at(tube(0.006, 0.006, 0.0055, 0.0055, 0.04, 6), 0, -0.02, 0.012, Math.PI, 0, 0), skin);                                   // raised finger (pointing along the hand)
    shoes(B, { type: 'slipper', col: '#3A2A20', skin });
    return B;
  },
};

// ---------- compile a character: per-bone vertex arrays (lit + outline) ----------
export function makeCharacter(name, outline = 0.0055) {
  const B = CHARS[name](), S = B.S, per = {};
  for (const bn of BONES) per[bn] = { lit: [], ink: [] };
  for (const part of B.parts) {
    const P = per[part.bone];
    for (const q of part.geo) {
      for (let k = 0; k < 3; k++) P.lit.push(...q.p[k]);
      for (let k = 0; k < 3; k++) P.lit.push(...q.n[k]);
      P.lit.push(...part.col);
      if (part.ol) for (const k of [0, 2, 1]) P.ink.push(...v3.add(q.p[k], v3.mul(q.n[k], outline)));
    }
  }
  const bones = BONES.map(bn => ({ name: bn, parent: PARENT[bn] ? BONES.indexOf(PARENT[bn]) : -1, off: S.off[bn], lit: new Float32Array(per[bn].lit), ink: new Float32Array(per[bn].ink) }));
  const tris = bones.reduce((n, b) => n + b.lit.length / 21 + b.ink.length / 9, 0);
  return { name, bones, hipY: S.hipY, legT: S.legT, tris };
}

// ---------- pose + draw ----------
// pose: { boneName: [rx, ry, rz] (radians) }, plus pose.rootPos [x,y,z] (character units) and pose.yaw
// place: { origin:[3] world, right:[3], up:[3], fwd:[3] (unit vectors), scale (metres per character unit) }
// out: {push(x,y,z,r,g,b,a)} via a growable Float32Array writer
export function drawCharacter(ch, pose, place, out, light) {
  const W = new Array(ch.bones.length);
  const basis = [place.right[0], place.up[0], place.fwd[0], place.right[1], place.up[1], place.fwd[1], place.right[2], place.up[2], place.fwd[2]].map(v => v * place.scale);
  const P0 = aff(basis, place.origin);
  const sc = place.scale;
  const L = light || v3.norm(v3.add(v3.add(v3.mul(place.up, 0.85), v3.mul(place.right, -0.35)), v3.mul(place.fwd, 0.4)));
  for (let i = 0; i < ch.bones.length; i++) {
    const b = ch.bones[i], r = pose[b.name] || [0, 0, 0];
    let local = aff(rotE(r[0], r[1], r[2]), b.off);
    if (b.name === 'root') local = aff(rotE(0, pose.yaw || 0, pose.lean || 0), v3.add(b.off, pose.rootPos || [0, 0, 0]));
    W[i] = b.parent < 0 ? afMul(P0, local) : afMul(W[b.parent], local);
  }
  for (let i = 0; i < ch.bones.length; i++) {
    const M = W[i], R = M.R, t = M.t, A = ch.bones[i].lit, K = ch.bones[i].ink;
    for (let j = 0; j < A.length; j += 21) {
      const cr = A[j + 18], cg = A[j + 19], cb = A[j + 20];
      for (let k = 0; k < 3; k++) {
        const x = A[j + k * 3], y = A[j + k * 3 + 1], z = A[j + k * 3 + 2], nx = A[j + 9 + k * 3], ny = A[j + 10 + k * 3], nz = A[j + 11 + k * 3];
        // flat colour with one soft cel-shade on the side away from the light (normals are rotated; the uniform scale doesn't matter)
        const d = ((R[0] * nx + R[1] * ny + R[2] * nz) * L[0] + (R[3] * nx + R[4] * ny + R[5] * nz) * L[1] + (R[6] * nx + R[7] * ny + R[8] * nz) * L[2]) / sc;
        const u = Math.min(1, Math.max(0, (d + 0.3) / 0.35)), sh = 0.8 + 0.2 * u * u * (3 - 2 * u);
        out.push(R[0] * x + R[1] * y + R[2] * z + t[0], R[3] * x + R[4] * y + R[5] * z + t[1], R[6] * x + R[7] * y + R[8] * z + t[2], cr * sh, cg * sh, cb * sh, 1);
      }
    }
    for (let j = 0; j < K.length; j += 3) {
      const x = K[j], y = K[j + 1], z = K[j + 2];
      out.push(R[0] * x + R[1] * y + R[2] * z + t[0], R[3] * x + R[4] * y + R[5] * z + t[1], R[6] * x + R[7] * y + R[8] * z + t[2], INK[0], INK[1], INK[2], 1);
    }
  }
}
export function writer(cap = 200000) {
  let a = new Float32Array(cap), n = 0;
  return { push(...v) { if (n + v.length > a.length) { const b = new Float32Array(a.length * 2); b.set(a); a = b; } for (let i = 0; i < v.length; i++) a[n++] = v[i]; },
    reset() { n = 0; }, get data() { return a.subarray(0, n); }, get count() { return n / 7; } };
}
export const CHARACTER_NAMES = Object.keys(CHARS);

// ---------- base poses ----------
export const POSES = {
  rest: { armL: [0, 0, 0.12], armR: [0, 0, -0.12], foreL: [-0.1, 0, 0], foreR: [-0.1, 0, 0] },
  holdBat: { armL: [0, 0, 0.1], armR: [-0.05, 0, -0.1], foreL: [-0.1, 0, 0], foreR: [-0.15, 0, 0], handR: [0, 0, 0] },
  holdBall: { armL: [0, 0, 0.12], armR: [-0.15, 0, -0.1], foreL: [-0.1, 0, 0], foreR: [-0.35, 0, 0] },
  umpire: { armL: [0, 0, 0.1], armR: [-0.25, 0, -0.75], foreR: [0, 0, -2.45], handR: [0, 0, 0.1], foreL: [-0.1, 0, 0] },
  meera: { armL: [-0.35, 0, 0.15], armR: [-0.35, 0, -0.15], foreL: [-1.2, 0, -0.5], foreR: [-1.2, 0, 0.5] },
};
