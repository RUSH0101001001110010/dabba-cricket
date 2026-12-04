// Dabba Cricket: the approved three.js characters (Phase 07), animated by the game's puppet logic.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

// ---------- shared materials ----------
const grad = new THREE.DataTexture(new Uint8Array([105, 185, 255]), 3, 1, THREE.RedFormat);
grad.minFilter = grad.magFilter = THREE.NearestFilter; grad.needsUpdate = true;
const INK = new THREE.ShaderMaterial({
  uniforms: { w: { value: 0.00028 } }, side: THREE.BackSide,
  vertexShader: `uniform float w; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); vec3 n = normalize(normalMatrix * normal); mv.xyz += n * w; gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `void main(){ gl_FragColor = vec4(.13, .1, .09, 1.); }`
});
const CLAY = new THREE.MeshToonMaterial({ color: 0xe8e1d5, gradientMap: grad, side: THREE.DoubleSide });
const matCache = {};
const toon = hex => matCache[hex] || (matCache[hex] = new THREE.MeshToonMaterial({ color: hex, gradientMap: grad, side: THREE.DoubleSide }));
const SPH = new THREE.SphereGeometry(1, 32, 20);

// ---------- geometry helpers ----------
function loft(rows, N = 32, caps = true) {          // rows: [y, w, d, cx?, cz?] from top to bottom
  const P = [], I = [];
  rows.forEach(([y, w, d, cx = 0, cz = 0]) => { for (let j = 0; j < N; j++) { const t = j / N * Math.PI * 2; P.push(cx + w * Math.cos(t), y, cz + d * Math.sin(t)); } });
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < N; j++) {
    const a = i * N + j, b = (i + 1) * N + j, c = (i + 1) * N + (j + 1) % N, d = i * N + (j + 1) % N;
    I.push(a, c, b, a, d, c);
  }
  if (caps) {
    const L = rows.length - 1, t0 = P.length / 3; P.push(rows[0][3] || 0, rows[0][0], rows[0][4] || 0); const t1 = t0 + 1; P.push(rows[L][3] || 0, rows[L][0], rows[L][4] || 0);
    for (let j = 0; j < N; j++) { I.push(t0, (j + 1) % N, j); I.push(t1, L * N + j, L * N + (j + 1) % N); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}
function smooth(ctrl, n = 40) {                       // Catmull-Rom through [y, w, d] control rows
  const c = new THREE.CatmullRomCurve3(ctrl.map(r => new THREE.Vector3(r[1], r[0], r[2])), false, 'centripetal');
  return c.getPoints(n).map(p => [p.y, p.x, p.z]);
}
function tube(pts, radii, radial = 14, seg = 40) {   // tapered tube along a curve (ponytail, moustache)
  const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)));
  const F = curve.computeFrenetFrames(seg, false), P = [], I = [];
  const rAt = t => { const x = t * (radii.length - 1), i = Math.min(Math.floor(x), radii.length - 2); return radii[i] + (radii[i + 1] - radii[i]) * (x - i); };
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, c = curve.getPointAt(t), r = Math.max(rAt(t), 0.0015);
    for (let j = 0; j < radial; j++) { const a = j / radial * Math.PI * 2, n = F.normals[i].clone().multiplyScalar(Math.cos(a)).add(F.binormals[i].clone().multiplyScalar(Math.sin(a))); P.push(c.x + n.x * r, c.y + n.y * r, c.z + n.z * r); }
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < radial; j++) { const a = i * radial + j, b = (i + 1) * radial + j, c = (i + 1) * radial + (j + 1) % radial, d = i * radial + (j + 1) % radial; I.push(a, b, c, a, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}
const capsule = (r, len) => new THREE.CapsuleGeometry(r, Math.max(len, 0.001), 8, 18);
const hairCap = (theta, tilt) => new THREE.SphereGeometry(1, 40, 24, 0, Math.PI * 2, 0, theta).rotateX(-tilt);

// ---------- the six characters (proportions measured from the sheets; y up, height 1, facing +z) ----------
const SPEC = {
  raju:   { top: 1.0, chin: .78, W: .088, D: .082, nR: .045, nD: .042, sh: [.118, .70], chestY: .6, waistY: .52, hipY: .46, hemY: .50, thighX: .05, thighY: .42, kneeY: .26, ankleY: .10, chestW: .093, chestD: .066, waistW: .095, waistD: .064, hipW: .097, hipD: .063, ra: .024, rf: .021, Lu: .165, Lf: .115, tR: .045, tD: .042, sR: .038, sD: .037, face: 'smile', hair: 'messy', sleeve: 'short', legs: 'jeans', shoes: 'sneaker', props: ['bat'], apose: .2,
    col: { skin: 0xc9773e, hair: 0x1e1a1a, top: 0xf6c431, sleeve: 0xf6c431, trim: 0xd8484e, pants: 0x2f6cb3, cuff: 0x4f86c4, shoe: 0xf2efe6, sole: 0xc9c2b4, bat: 0xd9a866, grip: 0xc8343a } },
  bunty:  { top: 1.0, chin: .765, W: .108, D: .1, nR: .055, nD: .055, sh: [.15, .63], chestY: .53, waistY: .45, hipY: .37, hemY: .395, thighX: .065, thighY: .31, kneeY: .18, ankleY: .075, chestW: .12, chestD: .09, waistW: .125, waistD: .1, hipW: .124, hipD: .085, ra: .03, rf: .027, Lu: .18, Lf: .105, tR: .056, tD: .053, sR: .033, sD: .033, face: 'smile', hair: 'cap', sleeve: 'short', legs: 'shorts', shortsEnd: .25, shoes: 'slipper', props: ['ballL'], apose: .3, tache: true,
    col: { skin: 0xc46a2c, hair: 0x1e1a1a, cap: 0x2e6bb3, top: 0x2c6cb8, sleeve: 0x2c6cb8, trim: 0x3e9a4a, pants: 0xd2c29c, shoe: 0x2c5fa0, sole: 0x2c5fa0, ball: 0x6fb43a } },
  pinky:  { top: .995, chin: .77, W: .086, D: .086, nR: .042, nD: .042, sh: [.108, .67], chestY: .57, waistY: .49, hipY: .44, hemY: .45, thighX: .05, thighY: .40, kneeY: .24, ankleY: .085, chestW: .083, chestD: .062, waistW: .078, waistD: .06, hipW: .095, hipD: .066, ra: .023, rf: .02, Lu: .15, Lf: .1, tR: .045, tD: .043, sR: .037, sD: .035, face: 'grin', hair: 'pony', sleeve: 'short', legs: 'pants', shoes: 'sneaker', props: ['bat', 'bands'], apose: .2,
    col: { skin: 0xc9773e, hair: 0x1e1a1a, top: 0xe8388e, sleeve: 0xe8388e, trim: 0xf4c431, pants: 0x262626, shoe: 0x2e6cc8, sole: 0xe9e6de, bat: 0xd9a866, grip: 0xf2c028, scrunchie: 0xd8343a, band: 0xe8388e, band2: 0xe87a2e } },
  meera:  { top: .995, chin: .79, W: .083, D: .085, nR: .042, nD: .045, sh: [.115, .71], chestY: .6, waistY: .53, hipY: .45, hemY: .50, thighX: .05, thighY: .40, kneeY: .235, ankleY: .08, chestW: .086, chestD: .068, waistW: .078, waistD: .064, hipW: .1, hipD: .07, ra: .023, rf: .02, Lu: .148, Lf: .12, tR: .046, tD: .045, sR: .037, sD: .036, face: 'small', hair: 'braid', sleeve: 'puff', legs: 'pants', shoes: 'sneaker', props: ['ballR'], apose: .2,
    col: { skin: 0xc9773e, hair: 0x1e1a1a, top: 0x5db043, sleeve: 0x2e9ba6, trim: 0x5db043, pants: 0x273a5a, shoe: 0xf4f1ea, sole: 0xd9d4ca, ball: 0xf2c028, scrunchie: 0xe8388e } },
  chacha: { top: .99, chin: .765, W: .116, D: .1, nR: .058, nD: .058, sh: [.155, .63], chestY: .53, waistY: .45, hipY: .37, hemY: .31, thighX: .06, thighY: .32, kneeY: .17, ankleY: .075, chestW: .125, chestD: .094, waistW: .13, waistD: .11, hipW: .135, hipD: .115, ra: .03, rf: .027, Lu: .18, Lf: .1, face: 'smile', hair: 'chacha', sleeve: 'long', legs: 'dhoti', shoes: 'slipper', props: [], apose: .3, tache: true, glasses: true, kurta: true,
    col: { skin: 0xc46a2c, hair: 0xf4f1ea, top: 0xf6f2ea, sleeve: 0xf6f2ea, trim: 0xf6f2ea, pants: 0x1e4a3a, shoe: 0x2c5fa0, sole: 0x2c5fa0, glass: 0x6a4428 } },
  dadi:   { top: .993, chin: .78, W: .095, D: .09, nR: .05, nD: .05, sh: [.13, .70], chestY: .6, waistY: .52, hipY: .45, hemY: .50, thighX: .05, thighY: .40, kneeY: .23, ankleY: .08, chestW: .118, chestD: .1, waistW: .126, waistD: .11, hipW: .14, hipD: .125, ra: .026, rf: .022, Lu: .18, Lf: .12, face: 'flat', hair: 'bun', sleeve: 'cap', legs: 'saree', shoes: 'none', props: ['finger'], apose: .35, glasses: true,
    col: { skin: 0xa8653a, hair: 0xb9b6b0, top: 0xe87a2e, pallu: 0x33b5c4, sleeve: 0xe87a2e, trim: 0xe8682a, pants: 0x33b5c4, glass: 0x6a4428 } },
};

// ---------- builder ----------
function build(name) {
  const S = { ...SPEC[name] }, C = S.col, parts = [];
  S.chin -= 0.02;
  const bone = (parent, x, y, z = 0) => { const b = new THREE.Group(); b.position.set(x, y, z); parent.add(b); return b; };
  const part = (parent, geo, key, p = [0, 0, 0], s = [1, 1, 1], r = [0, 0, 0], colourOnly = false) => {
    const m = new THREE.Mesh(geo, CLAY); m.position.set(...p); m.scale.set(...s); m.rotation.set(...r);
    m.userData = { col: C[key] ?? { eye: 0x2a1d16, white: 0xffffff, mouth: 0x6b2a22 }[key] ?? 0xff00ff, colourOnly };
    if (!colourOnly) { const ink = new THREE.Mesh(geo, INK); m.add(ink); }
    parent.add(m); parts.push(m); return m;
  };
  const ell = (parent, key, c, r, rot, co) => part(parent, SPH, key, c, r, rot, co);

  // skeleton (plain three.js transform hierarchy: every part is parented to its joint)
  const root = new THREE.Group(); const B = {};
  B.hips = bone(root, 0, S.hipY);
  B.chest = bone(B.hips, 0, S.waistY - S.hipY);
  const neckY = S.sh[1] + 0.03;
  B.neck = bone(B.chest, 0, neckY - S.waistY);
  B.head = bone(B.neck, 0, S.chin - neckY); B.head.scale.setScalar(1.12);
  for (const [sd, sg] of [['L', 1], ['R', -1]]) {
    B['sh' + sd] = bone(B.chest, sg * S.sh[0], S.sh[1] - S.waistY);
    B['el' + sd] = bone(B['sh' + sd], 0, -S.Lu); B['el' + sd].rotation.order = 'YXZ';
    B['wr' + sd] = bone(B['el' + sd], 0, -S.Lf);
    B['hip' + sd] = bone(B.hips, sg * S.thighX, S.thighY - S.hipY);
    B['kn' + sd] = bone(B['hip' + sd], 0, S.kneeY - S.thighY);
    B['an' + sd] = bone(B['kn' + sd], 0, S.ankleY - S.kneeY);
  }

  // torso: neck -> rounded shoulder dome -> chest -> waist -> hem, one smooth surface
  const ys = S.sh[1] + 0.45 * S.ra, shW = S.sh[0] + 0.1 * S.ra, h = 0.05, cD = S.chestD;
  const dome = [0, .2, .4, .6, .8, 1].map(f => { const a = f * Math.PI / 2; return [ys + h * Math.cos(a), S.nR + (shW - S.nR) * Math.sin(a), S.nD + (cD * .95 - S.nD) * Math.sin(a)]; });
  const hemW = S.kurta ? S.hipW * 1.16 : S.hipW * 1.03, hemD = S.kurta ? S.hipD * 1.12 : S.hipD * 1.03;
  const ctrl = [...dome, [S.chestY + 0.02, S.chestW, cD], [S.waistY, S.waistW, S.waistD]];
  if (S.kurta) ctrl.push([S.hipY, S.hipW * 1.04, S.hipD * 1.02]);
  ctrl.push([S.hemY + 0.015, hemW, hemD], [S.hemY, hemW, hemD]);
  const torsoRows = smooth(ctrl, 46);
  const torsoAt = y => { for (let i = 0; i < torsoRows.length - 1; i++) { const a = torsoRows[i], b = torsoRows[i + 1]; if (y <= a[0] && y >= b[0]) { const t = (a[0] - y) / (a[0] - b[0] || 1); return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; } } return [S.waistW, S.waistD]; };
  part(B.chest, loft(torsoRows.map(r => [r[0] - S.waistY, r[1], r[2]])), 'top');
  part(B.neck, capsule(S.nR * 0.7, S.chin - neckY + 0.02), 'skin', [0, (S.chin - neckY) / 2, -0.004]);

  // pelvis + legs
  if (S.legs === 'saree') {
    const sk = smooth([[S.waistY + 0.01, S.waistW * 1.0, S.waistD], [S.hipY - 0.03, S.hipW, S.hipD], [0.25, S.hipW * 0.97, S.hipD * 0.97], [0.06, S.hipW * 1.02, S.hipD], [0.012, S.hipW * 1.08, S.hipD * 1.04]], 30);
    sk.push([0.0, S.hipW * 1.04, S.hipD]);
    part(B.hips, loft(sk.map(r => [r[0] - S.hipY, r[1], r[2]])), 'pants');
  } else {
    const pTop = Math.max(Math.min(S.hemY + 0.004, S.waistY), S.thighY + 0.03) - S.hipY;
    part(B.hips, loft(smooth([[pTop, S.hipW * .94, S.hipD * .94], [S.thighY - S.hipY + 0.01, S.hipW * .97, S.hipD * .97], [S.thighY - S.hipY - 0.035, S.hipW * .78, S.hipD * .85], [S.thighY - S.hipY - 0.05, S.hipW * .35, S.hipD * .45]], 20)), 'pants');
    for (const sd of ['L', 'R']) {
      const hip = B['hip' + sd], kn = B['kn' + sd], an = B['an' + sd], lt = S.thighY - S.kneeY, ls = S.kneeY - S.ankleY;
      if (S.legs === 'shorts') {
        const e = S.thighY - S.shortsEnd;
        part(hip, loft([[0.04, S.tR, S.tD], [-e * 0.5, S.tR * 1.04, S.tD * 1.02], [-e, S.tR * 1.1, S.tD * 1.06]], 28, false), 'pants');
        part(hip, capsule(S.sR * 1.1, lt - 0.02), 'skin', [0, -lt / 2, 0]);
        part(kn, capsule(S.sR, ls - 0.02), 'skin', [0, -ls / 2, 0]);
      } else if (S.legs === 'dhoti') {
        part(hip, loft(smooth([[0.05, .068, .072], [-lt * .5, .08, .088], [-lt, .084, .092]], 14), 28, false), 'pants');
        part(kn, loft(smooth([[0.03, .084, .092], [-ls * .45, .075, .082], [-ls + 0.03, .046, .05], [-ls + 0.015, .036, .04]], 14), 28, false), 'pants');
        part(kn, capsule(0.026, ls * 0.5), 'skin', [0, -ls * 0.75, 0]);
      } else {
        part(hip, loft(smooth([[0.05, S.tR, S.tD], [-lt * .5, S.tR * .95, S.tD * .95], [-lt, S.tR * .86, S.tD * .9]], 14), 28, false), 'pants');
        const shin = [[0.025, S.tR * .87, S.tD * .9], [-ls * .5, S.sR * 1.02, S.sD], [-ls + 0.01, S.sR, S.sD]];
        part(kn, loft(smooth(shin, 14), 28, false), 'pants');
        if (S.legs === 'jeans') part(kn, loft([[0.135 - S.kneeY, S.sR * 1.14, S.sD * 1.12], [0.108 - S.kneeY, S.sR * 1.16, S.sD * 1.14]], 28, false), 'cuff');
        part(an, capsule(S.sR * .7, 0.03), 'skin', [0, 0.01, 0]);
      }
      // footwear (floor at y = 0)
      const fy = -S.ankleY;
      if (S.shoes === 'sneaker') {
        ell(an, 'shoe', [0, fy + 0.036, 0.018], [0.034, 0.032, 0.062]);
        ell(an, 'sole', [0, fy + 0.011, 0.02], [0.037, 0.012, 0.066]);
      } else if (S.shoes === 'slipper') {
        ell(an, 'skin', [0, fy + 0.022, 0.02], [0.027, 0.02, 0.054]);
        ell(an, 'sole', [0, fy + 0.006, 0.022], [0.035, 0.006, 0.066]);
        part(an, new THREE.TorusGeometry(0.024, 0.005, 8, 20, Math.PI), 'sole', [0, fy + 0.02, 0.04], [1, 1, 1], [0, 0, 0]);
        part(an, capsule(0.024, 0.03), 'skin', [0, fy + 0.05, 0]);
      }
    }
  }

  // arms: shoulder ball rounds into the torso dome; sleeve as a real open sleeve; mitten hands
  for (const [sd, sg] of [['L', 1], ['R', -1]]) {
    const sh = B['sh' + sd], el = B['el' + sd], wr = B['wr' + sd], ra = S.ra, rf = S.rf;
    ell(sh, 'sleeve', [0, -0.004, 0], [ra * 1.12, ra * 1.12, ra * 1.12]);
    part(sh, capsule(ra * 0.95, S.Lu - ra), 'skin', [0, -S.Lu / 2, 0]);
    part(el, capsule(rf, S.Lf - rf), 'skin', [0, -S.Lf / 2, 0]);
    const sl = { short: [[ra * .6, ra * 1.18, ra * 1.15], [-S.Lu * .25, ra * 1.42, ra * 1.38], [-S.Lu * .5, ra * 1.55, ra * 1.5]],
                 puff:  [[ra * .6, ra * 1.25, ra * 1.2], [-S.Lu * .14, ra * 1.8, ra * 1.7], [-S.Lu * .32, ra * 1.7, ra * 1.6], [-S.Lu * .42, ra * 1.45, ra * 1.38]],
                 cap:   [[ra * .6, ra * 1.15, ra * 1.12], [-S.Lu * .36, ra * 1.42, ra * 1.38]],
                 long:  [[ra * .6, ra * 1.2, ra * 1.15], [-S.Lu * .5, ra * 1.45, ra * 1.4], [-S.Lu - 0.004, ra * 1.5, ra * 1.45]] }[S.sleeve];
    part(sh, loft(sl.length > 2 ? smooth(sl, 12) : sl, 30, false), 'sleeve');
    if (S.sleeve === 'long') part(el, loft([[0.01, ra * 1.45, ra * 1.4], [-S.Lf * .5, rf * 1.65, rf * 1.6], [-S.Lf * .9, rf * 1.85, rf * 1.8]], 30, false), 'sleeve');
    const hw = Math.max(0.019, rf * 1.02);
    ell(wr, 'skin', [0, -0.032, 0.002], [hw, 0.04, hw * 0.58]);
    part(wr, capsule(0.0085, 0.016), 'skin', [-sg * hw * 0.75, -0.022, 0.012], [1, 1, 1], [0.3, 0, sg * 0.5]);
    if (S.props.includes('bands')) part(wr, new THREE.TorusGeometry(rf * 1.0, 0.006, 8, 22), sd === 'L' ? 'band2' : 'band', [0, 0.006, 0], [1, 1, 1], [Math.PI / 2, 0, 0]);
    if (sd === 'R' && S.props.includes('bat')) {
      part(wr, new THREE.CylinderGeometry(0.011, 0.011, 0.12, 14), 'grip', [0, -0.07, 0.01]).userData.prop = 'bat';
      part(wr, new THREE.BoxGeometry(0.056, 0.29, 0.017), 'bat', [0, -0.27, 0.018], [1, 1, 1], [0.05, 0, 0]).userData.prop = 'bat';
    }
    if (sd === 'R' && S.props.includes('finger')) part(wr, capsule(0.0075, 0.03), 'skin', [0, -0.085, 0.004]);
    if ((sd === 'L' && S.props.includes('ballL')) || (sd === 'R' && S.props.includes('ballR'))) ell(wr, 'ball', [0, -0.05, 0.03], [0.022, 0.022, 0.022]).userData.prop = 'ball';
  }

  // head: skull + jaw + ears + nose, then the character's hair; face details appear in colour view only
  const H = S.top - S.chin, W = S.W, D = S.D, hd = B.head;
  const sk = { c: [0, .53 * H, 0], r: [W * .93, .45 * H, D * .95] }, jw = { c: [0, .3 * H, .01], r: [W * .78, .3 * H, D * .78] };
  const zf = (x, y) => Math.max(...[sk, jw].map(e => { const q = 1 - (x / e.r[0]) ** 2 - ((y - e.c[1]) / e.r[1]) ** 2; return q > 0 ? e.c[2] + e.r[2] * Math.sqrt(q) : -1; }));
  ell(hd, 'skin', sk.c, sk.r); ell(hd, 'skin', jw.c, jw.r);
  for (const sg of [1, -1]) ell(hd, 'skin', [sg * W * .9, .47 * H, -0.006], [0.012, 0.021, 0.012]);
  ell(hd, 'skin', [0, .39 * H, zf(0, .39 * H) - 0.002], [0.011, 0.012, 0.011]);
  const onFace = (x, y, out = 0) => [x, y, zf(x, y) + out];
  const stern = S.face === 'flat' ? -1 : 1;
  for (const sg of [1, -1]) {
    ell(hd, 'eye', onFace(sg * W * .33, .5 * H, -0.002), [0.0105, 0.0145, 0.006], [0, 0, 0], true);
    ell(hd, 'white', onFace(sg * W * .33 + 0.0035, .5 * H + 0.005, 0.003), [0.0032, 0.0032, 0.002], [0, 0, 0], true);
    part(hd, capsule(0.0036, 0.022), 'eye', onFace(sg * W * .35, .61 * H, -0.001), [1, 1, 1], [0, 0, Math.PI / 2 + sg * 0.14 * stern], true);
  }
  const arc = (y0, wd, dip, r) => tube([-1, -.5, 0, .5, 1].map(u => onFace(u * wd, y0 - dip * (1 - u * u), 0.0005)), [r, r, r, r, r], 8, 16);
  if (S.face === 'grin') { ell(hd, 'white', onFace(0, .255 * H, -0.003), [0.03, 0.015, 0.006], [0, 0, 0], true); part(hd, arc(.262 * H, .031, .02, .0032), 'eye', [0, 0, 0], [1, 1, 1], [0, 0, 0], true); part(hd, capsule(0.0028, 0.056), 'eye', onFace(0, .262 * H, 0.001), [1, 1, 1], [0, 0, Math.PI / 2], true); }
  else if (S.face === 'smile') part(hd, arc(.27 * H, .026, .018, .0034), 'eye', [0, 0, 0], [1, 1, 1], [0, 0, 0], true);
  else if (S.face === 'small') part(hd, arc(.26 * H, .017, .008, .0032), 'eye', [0, 0, 0], [1, 1, 1], [0, 0, 0], true);
  else part(hd, capsule(0.0032, 0.026), 'mouth', onFace(0, .25 * H, 0), [1, 1, 1], [0, 0, Math.PI / 2], true);
  const capAt = (theta, tilt, sc, key = 'hair') => part(hd, hairCap(theta, tilt), key, [0, .54 * H, -0.004], [sk.r[0] * sc, sk.r[1] * sc * 1.03, sk.r[2] * sc]);
  if (S.hair === 'messy') {
    capAt(1.78, .62, 1.08);
    [[0, 1.0, .3, .34], [.52, .93, .35, .3], [-.52, .93, .35, .3], [.72, .8, -.15, .3], [-.72, .8, -.15, .3], [0, .96, -.48, .32], [.36, 1.01, -.1, .32], [-.36, 1.01, -.1, .32], [.22, .9, .64, .24], [-.26, .9, .62, .24], [.5, .66, -.55, .26], [-.5, .66, -.55, .26]]
      .forEach(([x, y, z, r]) => ell(hd, 'hair', [x * W, y * H, z * D], [r * W, r * W * .8, r * W]));
  } else if (S.hair === 'cap') {
    capAt(1.95, .95, 1.03);
    capAt(1.5, .22, 1.1, 'cap');
    part(hd, new THREE.CylinderGeometry(1, 1, 1, 36), 'cap', [0, .64 * H, -D * 1.02], [W * .7, 0.009, D * .56], [0.18, 0, 0]);
    ell(hd, 'cap', [0, .53 * H + sk.r[1] * 1.12, -0.01], [0.011, 0.006, 0.011]);
  } else if (S.hair === 'pony') {
    capAt(1.82, .66, 1.05);
    part(hd, new THREE.TorusGeometry(0.02, 0.011, 10, 24), 'scrunchie', [0, .95 * H, -D * .66], [1, 1, 1], [-0.9, 0, 0]);
    part(hd, tube([[0, .95 * H, -D * .7], [0, 1.0 * H, -D - .015], [0, .9 * H, -D - .06], [0, .7 * H, -D - .07], [0, .5 * H, -D - .045]], [.02, .033, .042, .032, .004]), 'hair');
  } else if (S.hair === 'braid') {
    capAt(1.82, .72, 1.05);
  } else if (S.hair === 'chacha') {
    capAt(1.6, .58, 1.09);
    for (const sg of [1, -1]) ell(hd, 'hair', [sg * W * .82, .6 * H, -D * .2], [W * .33, .2 * H, D * .45]);
  } else if (S.hair === 'bun') {
    capAt(1.78, .62, 1.05);
    ell(hd, 'hair', [0, .64 * H, -D * 1.02], [W * .42, .2 * H, D * .32]);
  }
  if (S.tache) for (const sg of [1, -1]) {
    const z0 = zf(0, .33 * H);
    part(hd, tube([[0, .335 * H, z0 + 0.004], [sg * .035, .32 * H, zf(sg * .035, .32 * H) + 0.006], [sg * .068, .335 * H, zf(sg * .068, .335 * H) + 0.003], [sg * .082, .38 * H, zf(sg * .08, .38 * H) - 0.004]], [.013, .014, .009, .003]), 'hair');
  }
  if (S.glasses) {
    for (const sg of [1, -1]) part(hd, new THREE.TorusGeometry(0.026, 0.0042, 8, 28), 'glass', [sg * W * .36, .5 * H, zf(sg * W * .36, .5 * H) + 0.004]);
    part(hd, capsule(0.003, 0.02), 'glass', [0, .52 * H, zf(0, .52 * H) + 0.006], [1, 1, 1], [0, 0, Math.PI / 2]);
  }
  // Meera's braid: from behind her left ear, over the shoulder, lying on the front of the chest
  if (S.hair === 'braid') {
    const pts = [[.05, .86, -0.03], [.075, .8, 0.0], [.085, .755, null], [.082, .71, null], [.078, .665, null], [.074, .62, null], [.07, .578, null]];
    pts.forEach(([x, y, z], i) => {
      const r = .021 - i * .0012; let zz = z;
      if (zz === null) { const [w, d] = torsoAt(y); zz = d * Math.sqrt(Math.max(0, 1 - (x / w) ** 2)) + r * .55; }
      ell(B.chest, 'hair', [x + (i % 2 ? .004 : -.004), y - S.waistY, zz], [r, r * 1.3, r * .85], [0, 0, (i % 2 ? .3 : -.3)]);
    });
    const [w, d] = torsoAt(.55); const zt = d * Math.sqrt(Math.max(0, 1 - (.068 / w) ** 2)) + 0.006;
    ell(B.chest, 'scrunchie', [.068, .552 - S.waistY, zt], [0.011, 0.01, 0.01]);
    part(B.chest, tube([[.068, .545 - S.waistY, zt], [.067, .53 - S.waistY, zt - .001], [.066, .515 - S.waistY, zt - .003]], [.011, .008, .003]), 'hair');
  }
  // collar (polo characters): a soft ring at the neck
  if (S.legs === 'saree') {
    const skirtRows = smooth([[S.waistY + 0.01, S.waistW * 1.0, S.waistD], [S.hipY - 0.03, S.hipW, S.hipD], [0.25, S.hipW * 0.97, S.hipD * 0.97], [0.06, S.hipW * 1.02, S.hipD], [0.012, S.hipW * 1.08, S.hipD * 1.04]], 30);
    const at = (rows, y) => { for (let i = 0; i < rows.length - 1; i++) { const p = rows[i], q = rows[i + 1]; if (y <= p[0] && y >= q[0]) { const t = (p[0] - y) / (p[0] - q[0] || 1); return [p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]; } } return [rows.at(-1)[1], rows.at(-1)[2]]; };
    const bodyAt = y => y > S.hemY - 0.005 ? at(torsoRows, y) : at(skirtRows, y);
    const topY = x => { for (const r of torsoRows) if (r[1] >= Math.abs(x)) return r[0]; return torsoRows[0][0]; };
    const ribbon = (parent, ctrl, width, off, key, base) => {     // a strip of cloth lying on the body surface
      const pts = ctrl.map(([x, y, s]) => { if (s === 0) y = topY(x); const [w, d] = bodyAt(y); return new THREE.Vector3(x, y, s * d * Math.sqrt(Math.max(0, 1 - (x / w) ** 2))); });
      const cv = new THREE.CatmullRomCurve3(pts), P = [], I = [], n = 70;
      for (let i = 0; i <= n; i++) {
        const c = cv.getPointAt(i / n), T = cv.getTangentAt(i / n), [w, d] = bodyAt(c.y), sx = Math.sign(c.z) || 1;
        const x = Math.max(-w, Math.min(w, c.x)), z = sx * d * Math.sqrt(Math.max(0, 1 - (x / w) ** 2));
        const N = new THREE.Vector3(x / (w * w), 0, z / (d * d)).normalize(), sd = new THREE.Vector3().crossVectors(T, N).normalize();
        for (const k of [-1, 1]) P.push(x + sd.x * k * width / 2 + N.x * off, c.y + sd.y * k * width / 2 - base, z + sd.z * k * width / 2 + N.z * off);
      }
      for (let i = 0; i < n; i++) I.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
      return part(parent, g, key);
    };
    const pallu = [[.07, .36, -1], [.078, .5, -1], [.085, .63, -1], [.09, .7, -1], [.095, 0, 0], [.08, .7, 1], [.045, .64, 1], [0, .585, 1], [-.055, .535, 1], [-.1, .49, 1]];
    ribbon(B.chest, pallu, .095, .004, 'trim', S.waistY);
    ribbon(B.chest, pallu, .07, .006, 'pallu', S.waistY);
    ribbon(B.hips, [[-.07, .44, 1], [-.03, .3, 1], [.02, .16, 1], [.06, .03, 1]], .03, .004, 'trim', S.hipY);
    part(B.hips, loft([[0.05 - S.hipY, S.hipW * 1.045 + .003, S.hipD * 1.012 + .003], [0.012 - S.hipY, S.hipW * 1.08 + .003, S.hipD * 1.04 + .003], [0.001 - S.hipY, S.hipW * 1.05 + .003, S.hipD * 1.01 + .003]], 36, false), 'trim');
  }
  if (S.sleeve !== 'cap' && !S.kurta) part(B.chest, new THREE.TorusGeometry(S.nR * 0.98, 0.009, 10, 30), 'trim', [0, ys + h - S.waistY - 0.006, 0.0], [1, S.nD / S.nR, 1], [Math.PI / 2, 0, 0]);
  return { name, S, root, B, parts };
}


// ================= the cast in the game: clips, placement and rendering =================
// The game's puppet logic (puppets.js) still decides WHERE everyone is and WHEN things happen (springs, run-up timing,
// fielders chasing, Dadi's pop-up). This module turns each of those puppets into the approved three.js character and
// plays the matching animation clip on its skeleton.
const R3 = (x = 0, y = 0, z = 0) => [x, y, z];
const sm = t => t * t * (3 - 2 * t), cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const BONES = ['hips', 'chest', 'neck', 'head', 'shL', 'elL', 'wrL', 'shR', 'elR', 'wrR', 'hipL', 'knL', 'anL', 'hipR', 'knR', 'anR'];
function mix(a, b, k) { const o = {}; for (const n of BONES) { const p = a[n] || R3(), q = b[n] || R3(); o[n] = [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k]; } o.drop = (a.drop || 0) + ((b.drop || 0) - (a.drop || 0)) * k; return o; }
function keys(frames, u) {                              // frames: [[u, pose], ...] eased between keys
  if (u <= frames[0][0]) return mix(frames[0][1], frames[0][1], 0);
  for (let i = 0; i < frames.length - 1; i++) { const [u0, a] = frames[i], [u1, b] = frames[i + 1]; if (u <= u1) return mix(a, b, sm((u - u0) / (u1 - u0))); }
  return mix(frames.at(-1)[1], frames.at(-1)[1], 0);
}
function apply(ch, P) {
  for (const n of BONES) { const r = P[n] || R3(); ch.B[n].rotation.set(r[0], r[1], r[2]); }
  ch.B.hips.position.y = ch.S.hipY - (P.drop || 0);
}

// ---------- Raju: side-on stance, six shots, slump when out ----------
const STANCE = { chest: R3(.22), head: R3(-.12, 1.15), shR: R3(-.45, 0, .22), elR: R3(-.35), shL: R3(-.6, 0, -.55), elL: R3(-.45, .4),
  hipL: R3(-.22, 0, .08), knL: R3(.42), anL: R3(-.2), hipR: R3(-.22, 0, -.08), knR: R3(.42), anR: R3(-.2), drop: .02 };
const arms = (x, z, el = -.4, o = {}) => ({ ...STANCE, shR: R3(x, 0, z), elR: R3(el), shL: R3(x - .1, 0, z - .35), elL: R3(el - .1, .4), ...o });
const BACK = arms(.25, -1.75, -1.1, { chest: R3(.15, -.25), head: R3(-.12, 1.3) });
const SHOT = {
  Drive: [[0, STANCE], [.22, BACK], [.42, arms(-.5, .3, -.15)], [.72, arms(-.3, 2.3, -.6, { chest: R3(.1, .55), head: R3(-.1, .7), hipL: R3(-.45, 0, .1), knL: R3(.3) })], [1, arms(-.3, 2.3, -.6, { chest: R3(.1, .55), head: R3(-.1, .7) })]],
  Loft:  [[0, STANCE], [.22, BACK], [.42, arms(-.4, .4, -.15)], [.75, arms(-.2, 2.9, -.4, { chest: R3(-.15, .6), head: R3(-.25, .8) })], [1, arms(-.2, 2.9, -.4, { chest: R3(-.15, .6), head: R3(-.25, .8) })]],
  Block: [[0, STANCE], [.25, arms(-.3, -.45, -.5)], [.5, arms(-.55, .25, -.2, { chest: R3(.3), hipL: R3(-.45, 0, .1), knL: R3(.5) })], [1, arms(-.55, .25, -.2, { chest: R3(.3) })]],
  Pull:  [[0, STANCE], [.22, arms(-1.3, -1.5, -.9, { chest: R3(.1, -.6) })], [.45, arms(-1.4, .1, -.2, { chest: R3(.05, .2) })], [.75, arms(-1.3, 1.3, -.7, { chest: R3(0, 1.2), head: R3(-.1, .3) })], [1, arms(-1.3, 1.3, -.7, { chest: R3(0, 1.2), head: R3(-.1, .3) })]],
  Cut:   [[0, STANCE], [.22, arms(-2.1, -.6, -.9, { chest: R3(.1, -.2) })], [.45, arms(-1.2, .1, -.2, { chest: R3(.2, -.3) })], [.75, arms(-.7, .7, -.5, { chest: R3(.25, -.5) })], [1, arms(-.7, .7, -.5, { chest: R3(.25, -.5) })]],
  Sweep: [[0, STANCE], [.2, arms(-.9, -1.2, -.9, { chest: R3(.3, -.7), hipL: R3(-1.2), knL: R3(1.3), hipR: R3(.35), knR: R3(1.9), drop: .17 })],
          [.45, arms(-1.1, .2, -.2, { chest: R3(.35, .1), hipL: R3(-1.2), knL: R3(1.3), hipR: R3(.35), knR: R3(1.9), drop: .17 })],
          [.75, arms(-1.0, 1.4, -.6, { chest: R3(.3, 1.0), hipL: R3(-1.2), knL: R3(1.3), hipR: R3(.35), knR: R3(1.9), drop: .17 })], [1, arms(-1.0, 1.4, -.6, { chest: R3(.3, 1.0), hipL: R3(-1.2), knL: R3(1.3), hipR: R3(.35), knR: R3(1.9), drop: .17 })]],
};
const SLUMP = { chest: R3(.55), head: R3(.5, .3), shR: R3(.1, 0, -.1), elR: R3(-.2), shL: R3(.1, 0, .1), elL: R3(-.2), hipL: R3(-.1), knL: R3(.2), hipR: R3(-.1), knR: R3(.2), drop: .01 };
const JOY = { chest: R3(-.15), head: R3(-.3), shR: R3(-2.9, 0, -.3), elR: R3(-.3), shL: R3(-2.9, 0, .3), elL: R3(-.3) };

// ---------- run cycle, bowling action, fielding ----------
function run(ph, k, o = {}) {
  const s = Math.sin(ph), c = Math.cos(ph);
  return { chest: R3(.3 * k, .1 * s * k), head: R3(-.2 * k), hipL: R3(-.85 * s * k), hipR: R3(.85 * s * k), knL: R3((.25 + Math.max(0, c) * 1.1) * k), knR: R3((.25 + Math.max(0, -c) * 1.1) * k),
    shL: R3(.9 * s * k, 0, .15), shR: R3(-.9 * s * k, 0, -.15), elL: R3(-1.3 * k), elR: R3(-1.3 * k), drop: .02 * k, ...o };
}
const BOWL = [[0, { shR: R3(.4, 0, -.2), shL: R3(-1.6, 0, .2), elL: R3(-.4), chest: R3(-.15), hipL: R3(-.7), knL: R3(.6), hipR: R3(.3), knR: R3(.5) }],
  [.3, { shR: R3(2.2, 0, -.15), shL: R3(-2.7, 0, .1), chest: R3(-.25), head: R3(-.2), hipL: R3(-.5), knL: R3(.15), hipR: R3(.4), knR: R3(.6) }],
  [.52, { shR: R3(3.4, 0, -.1), shL: R3(-.6, 0, .25), elL: R3(-.8), chest: R3(.3), hipL: R3(-.55), knL: R3(.1), hipR: R3(.6), knR: R3(.9) }],
  [.8, { shR: R3(4.9, 0, .3), shL: R3(.6, 0, .3), elL: R3(-.6), chest: R3(.55, .3), head: R3(.1), hipL: R3(-.6), knL: R3(.35), hipR: R3(.9), knR: R3(1.0), drop: .03 }],
  [1, { shR: R3(5.8, 0, .2), shL: R3(.3, 0, .2), chest: R3(.35, .2), hipL: R3(-.3), knL: R3(.2), hipR: R3(.5), knR: R3(.5), drop: .02 }]];
const READY = { chest: R3(.45), head: R3(-.4), shL: R3(-.7, 0, .15), shR: R3(-.7, 0, -.15), elL: R3(-.25), elR: R3(-.25), hipL: R3(-.45, 0, .12), hipR: R3(-.45, 0, -.12), knL: R3(.75), knR: R3(.75), anL: R3(-.3), anR: R3(-.3), drop: .06 };
const STAND = a => ({ shL: R3(0, 0, a), shR: R3(0, 0, -a), elL: R3(-.15), elR: R3(-.15) });
const CATCH = { chest: R3(-.1), head: R3(-.5), shL: R3(-2.8, 0, .25), shR: R3(-2.8, 0, -.25), elL: R3(-.2), elR: R3(-.2), hipL: R3(-.3), knL: R3(.4), hipR: R3(.4), knR: R3(.5) };

const MODEL = id => id === 'bat' ? 'raju' : id === 'bowl' ? 'bunty' : id === 'dadi' ? 'dadi' : null;
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm3 = a => { const n = Math.hypot(...a) || 1; return a.map(v => v / n); };

// phones: merge every joint's parts into one coloured mesh (+ one outline), ~70 draw calls per character down to ~20
const VCOL = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: grad, side: THREE.DoubleSide });
function mergeParts(ch) {
  const groups = new Map();
  for (const m of ch.parts) {
    const bone = m.parent; m.parent.remove(m);
    if (!m.visible) continue;
    const key = bone.uuid + (m.userData.colourOnly ? ':flat' : ':ink');
    if (!groups.has(key)) groups.set(key, { bone, ink: !m.userData.colourOnly, list: [] });
    m.updateMatrix(); groups.get(key).list.push(m);
  }
  for (const { bone, ink, list } of groups.values()) {
    let nv = 0, ni = 0; for (const m of list) { nv += m.geometry.attributes.position.count; ni += m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count; }
    const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), C = new Float32Array(nv * 3), I = new Uint32Array(ni);
    let ov = 0, oi = 0; const v = new THREE.Vector3(), nm = new THREE.Matrix3(), col = new THREE.Color();
    for (const m of list) {
      const g = m.geometry, pa = g.attributes.position, na = g.attributes.normal; nm.getNormalMatrix(m.matrix); col.setHex(m.userData.col);
      for (let i = 0; i < pa.count; i++) {
        v.fromBufferAttribute(pa, i).applyMatrix4(m.matrix); P.set([v.x, v.y, v.z], (ov + i) * 3);
        v.fromBufferAttribute(na, i).applyMatrix3(nm).normalize(); N.set([v.x, v.y, v.z], (ov + i) * 3);
        C.set([col.r, col.g, col.b], (ov + i) * 3);
      }
      if (g.index) for (let i = 0; i < g.index.count; i++) I[oi++] = g.index.getX(i) + ov; else for (let i = 0; i < pa.count; i++) I[oi++] = ov + i;
      ov += pa.count;
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(N, 3)); geo.setAttribute('color', new THREE.BufferAttribute(C, 3)); geo.setIndex(new THREE.BufferAttribute(I, 1));
    const mesh = new THREE.Mesh(geo, VCOL); bone.add(mesh); if (ink) mesh.add(new THREE.Mesh(geo, INK));
  }
  ch.parts = [];
}

export class Cast {
  constructor() {
    this.scene = new THREE.Scene(); this.pool = {}; this.last = 0;
    this.scene.add(new THREE.AmbientLight(0xffffff, 1.15));
    this.sun = new THREE.DirectionalLight(0xffffff, 2.2); this.scene.add(this.sun); this.scene.add(this.sun.target);
    this.cam = new THREE.PerspectiveCamera(); this.cam.matrixAutoUpdate = false; this.cam.matrixWorldAutoUpdate = false;
  }
  get(id, model) {
    let ch = this.pool[id];
    if (ch && ch.model === model) return ch;
    if (ch) this.scene.remove(ch.root);
    ch = build(model); ch.model = model; ch.st = {};
    ch.parts.forEach(m => { m.visible = !m.userData.prop || (m.userData.prop === 'bat' && model === 'raju'); });
    mergeParts(ch);
    ch.root.matrixAutoUpdate = false; this.scene.add(ch.root); this.pool[id] = ch; return ch;
  }
  // list = puppetList(F, state) from puppets.js; cam = camera position in the same space as F
  update(F, list, now, cam, ball) {
    const dt = Math.min(0.1, Math.max(0.001, (now - (this.last || now)) / 1000)) || 1 / 60; this.last = now;
    for (const c of Object.values(this.pool)) c.root.visible = false;
    const L = F.len / 2, batHome = [F.mid[0] - F.fwd[0] * L, F.mid[1] - F.fwd[1] * L, F.mid[2] - F.fwd[2] * L];
    for (const p of list) {
      const model = MODEL(p.id) || (p.name.startsWith('pinky') ? 'pinky' : 'meera');
      const ch = this.get(p.id, model), st = ch.st; ch.root.visible = true;
      // speed over the ground (drives the run cycle)
      const g = p.ground || p.base, mv = st.g ? Math.hypot(...sub3(g, st.g)) / dt : 0; st.g = g.slice();
      st.speed = (st.speed || 0) + (mv - (st.speed || 0)) * Math.min(1, dt * 10);
      // facing
      let front;
      if (p.id === 'bat') front = cross3(F.fwd, F.up);
      else if (p.id === 'bowl') front = F.fwd.map(v => -v);
      else { const to = sub3(p.id === 'dadi' ? cam : batHome, g), d = dot3(to, F.up); front = norm3(to.map((v, i) => v - F.up[i] * d)); }
      if (p.id !== 'bat' && p.id !== 'bowl' && st.speed > 0.02 && st.mv) front = norm3(st.mv);
      st.mv = st.g0 ? sub3(g, st.g0) : null; if (st.mv && Math.hypot(...st.mv) < 1e-5) st.mv = null; st.g0 = g.slice();
      const X = norm3(cross3(F.up, front)), s = p.h * 0.93;
      ch.root.matrix.makeBasis(new THREE.Vector3(...X).multiplyScalar(s), new THREE.Vector3(...F.up).multiplyScalar(s), new THREE.Vector3(...front).multiplyScalar(s)).setPosition(...p.base);
      // dives and leans: rock the whole body about its feet
      if (p.id !== 'bat' && p.id !== 'bowl' && Math.abs(p.tilt || 0) > 0.05) ch.root.matrix.multiply(new THREE.Matrix4().makeRotationX(p.tilt * 1.4));
      this.animate(ch, p, now, dt);
    }
  }
  animate(ch, p, now, dt) {
    const st = ch.st, t = now / 1000, breathe = R3(.03 * Math.sin(now / 600 + (st.seed ??= Math.random() * 6)));
    if (p.id === 'bat') {
      const shot = p.name !== 'raju_stance' ? p.name.slice(5) : null, key = shot && shot[0].toUpperCase() + shot.slice(1);
      const g = window.__game ? window.__game() : null, a = g && g.anim;
      if (key !== st.shot) { st.shot = key; st.at = now; }
      const anc = a && a.type === 'shot' ? (a.swing ?? a.t0 - 150) : a && a.type === 'delivery' && a.tapAt ? a.tapAt - 180 : st.at;   // swing start
      let P = mix(STANCE, STANCE, 0); P.chest = [STANCE.chest[0] + breathe[0], STANCE.chest[1], 0];
      if (key && SHOT[key]) P = keys(SHOT[key], cl((now - anc) / 650));
      if (a && a.type === 'shot' && a.r) {
        const e = now - a.t0;
        if (a.r.out && e > 650) P = mix(P, SLUMP, sm(cl((e - 650) / 600)));
        else if (a.r.runs >= 4 && e > 900) P = mix(P, JOY, sm(cl((e - 900) / 300)));
      } else if (a && a.type === 'delivery' && !key) { const u = (now - a.t0) / a.D; if (u > 0.4) P = mix(P, BACK, .45 * sm(cl((u - .4) / .5))); }
      apply(ch, P);
    } else if (p.id === 'bowl') {
      if (p.name === 'bunty_bowl') { const g = window.__game ? window.__game() : null, a = g && g.anim; if (!st.bowlAt) st.bowlAt = now; const ba = a && a.type === 'delivery' ? a.t0 : st.bowlAt; apply(ch, keys(BOWL, cl((now - ba) / 560))); return; }
      st.bowlAt = 0;
      const k = cl(st.speed / 0.12);
      st.ph = (st.ph || 0) + st.speed * dt / 0.011 * Math.PI;
      apply(ch, k > 0.05 ? run(st.ph, k) : mix(STAND(.12), STAND(.12), 0));
      if (k <= 0.05) ch.B.chest.rotation.x += breathe[0];
    } else if (p.id === 'dadi') {
      apply(ch, { shL: R3(0, 0, .2), shR: R3(-.2, 0, -.2), elR: R3(-.3, 0, -2.2 + .35 * Math.sin(t * 9)), head: R3(.05, 0, .1 * Math.sin(t * 4.5)), chest: R3(.06) });
    } else {                                                    // fielders
      const g = window.__game ? window.__game() : null, a = g && g.anim, k = cl(st.speed / 0.1);
      st.ph = (st.ph || 0) + st.speed * dt / 0.009 * Math.PI;
      let P = a && a.type === 'delivery' ? READY : STAND(.15);
      if (k > 0.08) P = run(st.ph, k);
      if ((p.lift || 0) > 0.002) P = CATCH;
      apply(ch, P); if (k <= 0.08) ch.B.chest.rotation.x += breathe[0];
    }
  }
  // AR: draw into the WebXR layer that xrar.js has just drawn the pitch into (depth is shared, so stumps and players overlap correctly)
  renderXR(gl, view, layer, vp) {
    if (!this.renderer) {
      this.renderer = new THREE.WebGLRenderer({ canvas: gl.canvas, context: gl, antialias: false });
      this.renderer.autoClear = false;
    }
    const r = this.renderer, w = layer.framebufferWidth, h = layer.framebufferHeight;
    if (!this.rt || this.rt.width !== w || this.rt.height !== h) { this.rt = new THREE.WebGLRenderTarget(w, h); r.setRenderTargetFramebuffer(this.rt, layer.framebuffer); }
    this.rt.viewport.set(vp.x, vp.y, vp.width, vp.height);
    const c = this.cam; c.projectionMatrix.fromArray(view.projectionMatrix); c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    c.matrixWorld.fromArray(view.transform.matrix); c.matrixWorldInverse.fromArray(view.transform.inverse.matrix);
    this.sun.position.set(c.matrixWorld.elements[12] + .4, c.matrixWorld.elements[13] + 1.2, c.matrixWorld.elements[14] + .3);
    this.sun.target.position.set(c.matrixWorld.elements[12], c.matrixWorld.elements[13] - .5, c.matrixWorld.elements[14] - .6);
    r.resetState(); r.setRenderTarget(this.rt); r.render(this.scene, c); r.setRenderTarget(null); r.resetState();
    gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer);
  }
  // no-AR view: same scene drawn with the 2D view's own projection, returned as a canvas to paste into the 2D view
  render2d(W, H, dpr, sc, cx, cy) {
    if (!this.r2) { this.r2 = new THREE.WebGLRenderer({ antialias: true, alpha: true }); this.r2.setClearColor(0, 0); }
    const r = this.r2; r.setPixelRatio(dpr); if (this.w2 !== W || this.h2 !== H) { r.setSize(W, H, false); this.w2 = W; this.h2 = H; }
    const c = this.cam; c.matrixWorld.identity(); c.matrixWorldInverse.identity();
    c.projectionMatrix.set(0, -2 * sc / W, 0, 2 * cx / W - 1, 2 * sc / H, 0, 2.6 * sc / H, 1 - 2 * cy / H, .5, 0, -.3, 0, 0, 0, 0, 1);
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    this.sun.position.set(-.6, .3, 1); this.sun.target.position.set(0, 0, 0);
    r.clear(); r.render(this.scene, c); return r.domElement;
  }
}
