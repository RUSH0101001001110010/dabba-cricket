// Dabba Cricket: smooth, rig-ready 3D characters (sdfchar.py). One mesh per character, each vertex bound to two joints
// with a weight (linear blend skinning on the GPU), flat region colours (vector style), dark outline shell.
function rotE(rx, ry, rz) {                                  // R = Ry * Rx * Rz
  const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
  return mm([cy, 0, sy, 0, 1, 0, -sy, 0, cy], mm([1, 0, 0, 0, cx, -sx, 0, sx, cx], [cz, -sz, 0, sz, cz, 0, 0, 0, 1]));
}
function mm(a, b) { const r = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]; return r; }
const mv = (R, v) => [R[0] * v[0] + R[1] * v[1] + R[2] * v[2], R[3] * v[0] + R[4] * v[1] + R[5] * v[2], R[6] * v[0] + R[7] * v[1] + R[8] * v[2]];
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

export async function loadSkinChar(url) {
  const J = await (await fetch(url)).json(), base = url.replace(/[^/?]*(\?.*)?$/, '');
  const [vb, ib] = await Promise.all([fetch(base + J.bin).then(r => r.arrayBuffer()), fetch(base + J.idx).then(r => r.arrayBuffer())]);
  const q = new Int16Array(vb), n = J.verts, V = new Float32Array(n * 11);
  for (let i = 0; i < n; i++) { const s = i * 12, o = i * 11;
    V[o] = q[s] / 20000; V[o + 1] = q[s + 1] / 20000; V[o + 2] = q[s + 2] / 20000; V[o + 3] = q[s + 3] / 32000; V[o + 4] = q[s + 4] / 32000; V[o + 5] = q[s + 5] / 32000;
    V[o + 6] = q[s + 6]; V[o + 7] = q[s + 7]; V[o + 8] = q[s + 8] / 32000; }
  const C = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { C[i * 4] = q[i * 12 + 9]; C[i * 4 + 1] = q[i * 12 + 10]; C[i * 4 + 2] = q[i * 12 + 11]; C[i * 4 + 3] = 255; }
  // joints: parents first
  const byName = Object.fromEntries(J.bones.map(b => [b.name, b])), order = [], seen = new Set();
  const visit = b => { if (seen.has(b.name)) return; if (b.parent) visit(byName[b.parent]); seen.add(b.name); order.push(b); };
  J.bones.forEach(visit);
  const fileIdx = Object.fromEntries(J.bones.map((b, i) => [b.name, i])), idx = Object.fromEntries(order.map((b, i) => [b.name, i]));
  const remap = J.bones.map(b => idx[b.name]);
  for (let i = 0; i < n; i++) { V[i * 11 + 6] = remap[V[i * 11 + 6]]; V[i * 11 + 7] = remap[V[i * 11 + 7]]; }
  const bones = order.map(b => ({ name: b.name, parent: b.parent ? idx[b.parent] : -1, head: b.head }));
  for (const b of bones) b.off = b.parent < 0 ? b.head : sub3(b.head, bones[b.parent].head);
  return { name: J.name, bones, V, C, I: new Uint32Array(ib), count: J.tris * 3, tris: J.tris };
}

// pose: { joint: [rx,ry,rz] } (+ rootPos, yaw, lean); place: {origin,right,up,fwd,scale}
// returns skinning matrices: world(joint) * translate(-bindHead)  (column-major, 16 floats per joint)
export function skinMatrices(ch, pose, place) {
  const s = place.scale, B = [place.right[0], place.up[0], place.fwd[0], place.right[1], place.up[1], place.fwd[1], place.right[2], place.up[2], place.fwd[2]];
  const W = [], out = new Float32Array(32 * 16);
  for (let i = 0; i < ch.bones.length; i++) {
    const b = ch.bones[i]; let R, t;
    if (b.parent < 0) { R = mm(B, rotE(pose.pitch || 0, pose.yaw || 0, pose.lean || 0)); t = add3(place.origin, mul3(mv(B, add3(b.head, pose.rootPos || [0, 0, 0])), s)); }
    else { const P = W[b.parent], r = pose[b.name] || [0, 0, 0]; R = mm(P.R, rotE(r[0], r[1], r[2])); t = add3(P.t, mul3(mv(P.R, b.off), s)); }
    W.push({ R, t });
    const h = b.head, tt = sub3(t, mul3(mv(R, h), s));                     // world * T(-head), with uniform scale
    out.set([R[0] * s, R[3] * s, R[6] * s, 0, R[1] * s, R[4] * s, R[7] * s, 0, R[2] * s, R[5] * s, R[8] * s, 0, tt[0], tt[1], tt[2], 1], i * 16);
  }
  out.world = W; return out;
}
export function jointPos(ch, mats, name) { const i = ch.bones.findIndex(b => b.name === name); return i < 0 ? null : mats.world[i].t; }

export function makeSkinRenderer(gl) {
  const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const prog = (vs, fs) => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); return p; };
  const SKIN = `in vec3 p; in vec3 n; in vec2 bi; in float w; uniform mat4 P, V, J[32];
    mat4 skin(){ return J[int(bi.x + .5)] * w + J[int(bi.y + .5)] * (1. - w); }`;
  const lit = prog(`#version 300 es
    ${SKIN} in vec4 col; uniform vec3 L; out vec3 c; out float lam;
    void main(){ mat4 M = skin(); vec3 nw = normalize(mat3(M) * n); lam = dot(nw, L); c = col.rgb; gl_Position = P * V * M * vec4(p, 1.); }`,
    `#version 300 es
    precision mediump float; in vec3 c; in float lam; uniform float clay; out vec4 o;
    void main(){ if (clay > .5) { float l = .22 + .78 * clamp(lam * .62 + .38, 0., 1.); o = vec4(mix(vec3(.45, .42, .46), vec3(.95, .92, .86), l), 1.); return; }
      float u = clamp((lam + .25) / .35, 0., 1.); o = vec4(c * (.8 + .2 * u * u * (3. - 2. * u)), 1.); }`);
  const ink = prog(`#version 300 es
    ${SKIN} uniform float ow; void main(){ mat4 M = skin(); vec3 nw = normalize(mat3(M) * n); vec4 wp = M * vec4(p, 1.); wp.xyz += nw * ow; gl_Position = P * V * wp; }`,
    `#version 300 es
    precision mediump float; out vec4 o; void main(){ o = vec4(.169, .169, .169, 1.); }`);
  const U = (p, n) => gl.getUniformLocation(p, n), A = (p, n) => gl.getAttribLocation(p, n);
  const cache = new Map();
  function res(ch) {
    let r = cache.get(ch); if (r) return r;
    r = { v: gl.createBuffer(), c: gl.createBuffer(), i: gl.createBuffer() };
    gl.bindBuffer(gl.ARRAY_BUFFER, r.v); gl.bufferData(gl.ARRAY_BUFFER, ch.V, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, r.c); gl.bufferData(gl.ARRAY_BUFFER, ch.C, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, r.i); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ch.I, gl.STATIC_DRAW);
    cache.set(ch, r); return r;
  }
  function bind(p, r, withCol) {
    gl.bindBuffer(gl.ARRAY_BUFFER, r.v); const L = [];
    const at = (nm, sz, off) => { const a = A(p, nm); if (a < 0) return; gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, sz, gl.FLOAT, false, 44, off); L.push(a); };
    at('p', 3, 0); at('n', 3, 12); at('bi', 2, 24); at('w', 1, 32);
    if (withCol) { const a = A(p, 'col'); gl.bindBuffer(gl.ARRAY_BUFFER, r.c); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 4, gl.UNSIGNED_BYTE, true, 4, 0); L.push(a); }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, r.i); return L;
  }
  return function draw(Pm, Vm, items, light = [0.35, 0.85, 0.4]) {          // items: [{ch, mats, clay?, outline?}]
    if (!items.length) return;
    const l = Math.hypot(...light), Ld = light.map(v => v / l);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.disable(gl.BLEND);
    for (const it of items) {
      const r = res(it.ch);
      gl.cullFace(gl.BACK); gl.useProgram(lit);
      gl.uniformMatrix4fv(U(lit, 'P'), false, Pm); gl.uniformMatrix4fv(U(lit, 'V'), false, Vm); gl.uniformMatrix4fv(U(lit, 'J'), false, it.mats);
      gl.uniform3fv(U(lit, 'L'), it.light || Ld); gl.uniform1f(U(lit, 'clay'), it.clay ? 1 : 0);
      let L = bind(lit, r, true); gl.drawElements(gl.TRIANGLES, it.ch.count, gl.UNSIGNED_INT, 0); L.forEach(a => gl.disableVertexAttribArray(a));
      // outline: the same mesh pushed out along its normals, front faces culled
      gl.cullFace(gl.FRONT); gl.useProgram(ink);
      gl.uniformMatrix4fv(U(ink, 'P'), false, Pm); gl.uniformMatrix4fv(U(ink, 'V'), false, Vm); gl.uniformMatrix4fv(U(ink, 'J'), false, it.mats);
      gl.uniform1f(U(ink, 'ow'), (it.outline ?? 0.0045) * (it.scale || 1));
      L = bind(ink, r, false); gl.drawElements(gl.TRIANGLES, it.ch.count, gl.UNSIGNED_INT, 0); L.forEach(a => gl.disableVertexAttribArray(a));
    }
    gl.cullFace(gl.BACK); gl.disable(gl.CULL_FACE);
  };
}
