// Dabba Cricket: measured, textured 3D characters (built by build3d.py from the character sheets).
// Each model: joints measured from the drawing + body parts lofted from the front/side silhouettes,
// painted with the sheet itself (front, back and side drawings projected onto the surfaces).
// Rendering: the mesh is uploaded once; the joints are posed on the GPU (one matrix per joint), so it stays fast on phones.
const OUTLINE = 0.0045;
function rotE(rx, ry, rz) {                                  // R = Ry * Rx * Rz
  const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
  return mm([cy, 0, sy, 0, 1, 0, -sy, 0, cy], mm([1, 0, 0, 0, cx, -sx, 0, sx, cx], [cz, -sz, 0, sz, cz, 0, 0, 0, 1]));
}
function mm(a, b) { const r = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]; return r; }
const mv = (R, v) => [R[0] * v[0] + R[1] * v[1] + R[2] * v[2], R[3] * v[0] + R[4] * v[1] + R[5] * v[2], R[6] * v[0] + R[7] * v[1] + R[8] * v[2]];
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

export const BONE_NAMES = ['root', 'hips', 'spine', 'chest', 'neck', 'head', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'];

export async function loadTexChar(url) {
  const J = await (await fetch(url)).json(), base = url.replace(/[^/?]*(\?.*)?$/, '');
  const img = new Image(); img.src = base + J.tex; await img.decode();
  const byName = Object.fromEntries(J.bones.map(b => [b.name, b])), order = [], seen = new Set();
  const visit = b => { if (seen.has(b.name)) return; if (b.parent) visit(byName[b.parent]); seen.add(b.name); order.push(b); };
  J.bones.forEach(visit);
  const idx = Object.fromEntries(order.map((b, i) => [b.name, i]));
  const bones = order.map(b => ({ name: b.name, parent: b.parent ? idx[b.parent] : -1, head: b.head }));
  for (const b of bones) b.off = b.parent < 0 ? b.head : b.head.map((v, i) => v - bones[b.parent].head[i]);
  // vertex data (int16 binary: position, normal, uv) -> local position (relative to its joint), normal, uv, joint index
  const raw = new Int16Array(await (await fetch(base + J.bin)).arrayBuffer()), [sp, sn, st] = J.scale;
  let n = 0; for (const p of J.parts) n += p.count;
  const lit = new Float32Array(n * 9), ink = new Float32Array(n * 4); let o = 0, q = 0;
  for (const p of J.parts) {
    const m = p.count, v = new Float32Array(m * 8);
    for (let i = 0; i < m * 8; i++) { const k = i % 8, r = raw[p.start * 8 + i]; v[i] = r / (k < 3 ? sp : k < 6 ? sn : st); }
    const bi = idx[p.bone], h = bones[bi].head;
    for (let i = 0; i < m; i++) { const s = i * 8;
      lit[o++] = v[s] - h[0]; lit[o++] = v[s + 1] - h[1]; lit[o++] = v[s + 2] - h[2]; lit[o++] = v[s + 3]; lit[o++] = v[s + 4]; lit[o++] = v[s + 5]; lit[o++] = v[s + 6]; lit[o++] = v[s + 7]; lit[o++] = bi; }
    for (let t = 0; t < m; t += 3) for (const k of [0, 2, 1]) { const s = (t + k) * 8;      // outline shell: pushed out along normals, reversed winding
      ink[q++] = v[s] - h[0] + v[s + 3] * OUTLINE; ink[q++] = v[s + 1] - h[1] + v[s + 4] * OUTLINE; ink[q++] = v[s + 2] - h[2] + v[s + 5] * OUTLINE; ink[q++] = bi; }
  }
  return { name: J.name, bones, img, lit, ink, count: n, tris: n / 3 };
}

// pose: { joint: [rx,ry,rz] } (+ rootPos, yaw, lean) ; place: { origin, right, up, fwd, scale } -> 16 floats per joint (column-major mat4)
export function boneMatrices(ch, pose, place) {
  const s = place.scale, B = [place.right[0], place.up[0], place.fwd[0], place.right[1], place.up[1], place.fwd[1], place.right[2], place.up[2], place.fwd[2]];
  const W = [], out = new Float32Array(32 * 16);
  for (let i = 0; i < ch.bones.length; i++) {
    const b = ch.bones[i]; let R, t;
    if (b.parent < 0) { R = mm(B, rotE(0, pose.yaw || 0, pose.lean || 0)); t = add3(place.origin, mul3(mv(B, add3(b.head, pose.rootPos || [0, 0, 0])), s)); }
    else { const P = W[b.parent], r = pose[b.name] || [0, 0, 0]; R = mm(P.R, rotE(r[0], r[1], r[2])); t = add3(P.t, mul3(mv(P.R, b.off), s)); }
    W.push({ R, t });
    out.set([R[0] * s, R[3] * s, R[6] * s, 0, R[1] * s, R[4] * s, R[7] * s, 0, R[2] * s, R[5] * s, R[8] * s, 0, t[0], t[1], t[2], 1], i * 16);
  }
  return out;
}
// where a joint is in the world (e.g. the hand, to attach the ball)
export function jointWorld(ch, mats, name, local = [0, 0, 0]) {
  const o = ch.bones.findIndex(b => b.name === name) * 16, m = mats;
  return [m[o] * local[0] + m[o + 4] * local[1] + m[o + 8] * local[2] + m[o + 12], m[o + 1] * local[0] + m[o + 5] * local[1] + m[o + 9] * local[2] + m[o + 13], m[o + 2] * local[0] + m[o + 6] * local[1] + m[o + 10] * local[2] + m[o + 14]];
}

export function makeTexCharRenderer(gl) {
  const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const prog = (vs, fs) => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); return p; };
  const lit = prog(`#version 300 es
    in vec3 p; in vec3 n; in vec2 t; in float b; uniform mat4 P, V, J[32]; uniform vec3 L; out vec2 uv; out float sh; out float lam;
    void main(){ mat4 M = J[int(b + .5)]; vec3 w = normalize(mat3(M) * n); float d = dot(w, L); float u = clamp((d + .3) / .4, 0., 1.);
      sh = .84 + .16 * u * u * (3. - 2. * u); lam = d; uv = t; gl_Position = P * V * M * vec4(p, 1.); }`,
    `#version 300 es
    precision mediump float; in vec2 uv; in float sh; in float lam; uniform sampler2D tex; uniform float clay; out vec4 o;
    void main(){ if (clay > .5) { float l = .42 + .58 * clamp(lam * .5 + .5, 0., 1.); o = vec4(vec3(.9, .88, .85) * l, 1.); return; }
      o = vec4(texture(tex, uv).rgb * sh, 1.); }`);
  const ink = prog(`#version 300 es
    in vec3 p; in float b; uniform mat4 P, V, J[32]; void main(){ gl_Position = P * V * J[int(b + .5)] * vec4(p, 1.); }`,
    `#version 300 es
    precision mediump float; out vec4 o; void main(){ o = vec4(.169, .169, .169, 1.); }`);
  const U = (p, n) => gl.getUniformLocation(p, n), A = (p, n) => gl.getAttribLocation(p, n);
  const cache = new Map();
  function res(ch) {
    let r = cache.get(ch); if (r) return r;
    r = { lit: gl.createBuffer(), ink: gl.createBuffer(), tex: gl.createTexture() };
    gl.bindBuffer(gl.ARRAY_BUFFER, r.lit); gl.bufferData(gl.ARRAY_BUFFER, ch.lit, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, r.ink); gl.bufferData(gl.ARRAY_BUFFER, ch.ink, gl.STATIC_DRAW);
    gl.bindTexture(gl.TEXTURE_2D, r.tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, ch.img); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    cache.set(ch, r); return r;
  }
  return function draw(Pm, Vm, items, light = [0.35, 0.85, 0.4]) {          // items: [{ch, mats, light?}]
    if (!items.length) return;
    const l = Math.hypot(...light), Ld = light.map(v => v / l);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.disable(gl.BLEND);
    for (const it of items) {
      const r = res(it.ch);
      gl.useProgram(lit); gl.uniformMatrix4fv(U(lit, 'P'), false, Pm); gl.uniformMatrix4fv(U(lit, 'V'), false, Vm); gl.uniformMatrix4fv(U(lit, 'J'), false, it.mats);
      gl.uniform3fv(U(lit, 'L'), it.light || Ld); gl.uniform1f(U(lit, 'clay'), it.clay ? 1 : 0); gl.uniform1i(U(lit, 'tex'), 0); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, r.tex);
      gl.bindBuffer(gl.ARRAY_BUFFER, r.lit);
      const ap = A(lit, 'p'), an = A(lit, 'n'), at = A(lit, 't'), ab = A(lit, 'b');
      for (const a of [ap, an, at, ab]) gl.enableVertexAttribArray(a);
      gl.vertexAttribPointer(ap, 3, gl.FLOAT, false, 36, 0); gl.vertexAttribPointer(an, 3, gl.FLOAT, false, 36, 12); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 36, 24); gl.vertexAttribPointer(ab, 1, gl.FLOAT, false, 36, 32);
      gl.drawArrays(gl.TRIANGLES, 0, it.ch.count);
      for (const a of [ap, an, at, ab]) gl.disableVertexAttribArray(a);
      gl.useProgram(ink); gl.uniformMatrix4fv(U(ink, 'P'), false, Pm); gl.uniformMatrix4fv(U(ink, 'V'), false, Vm); gl.uniformMatrix4fv(U(ink, 'J'), false, it.mats);
      gl.bindBuffer(gl.ARRAY_BUFFER, r.ink); const bp = A(ink, 'p'), bb = A(ink, 'b');
      gl.enableVertexAttribArray(bp); gl.enableVertexAttribArray(bb);
      gl.vertexAttribPointer(bp, 3, gl.FLOAT, false, 16, 0); gl.vertexAttribPointer(bb, 1, gl.FLOAT, false, 16, 12);
      gl.drawArrays(gl.TRIANGLES, 0, it.ch.count);
      gl.disableVertexAttribArray(bp); gl.disableVertexAttribArray(bb);
    }
    gl.disable(gl.CULL_FACE);
  };
}
