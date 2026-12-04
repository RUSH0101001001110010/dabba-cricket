// Dabba Cricket: paper-puppet characters on the AR pitch (cut-outs of the Assignment 2 character art).
// Raju bats, Bunty runs in and bowls, Meera and Pinky field, Dadi pops up as umpire on a wicket.
// v1.6 animation pass, using classic animation principles on flat paper cards:
//  - springs instead of jumps: every position, lean, squash and size eases towards its target (with a little overshoot),
//    so puppets walk back to their places instead of teleporting
//  - anticipation: Raju lifts his bat and crouches as the ball comes; Bunty accelerates, then bounds into his delivery
//  - pose changes are a quick paper "flip" (the card turns edge-on, swaps the drawing, turns back), not a hard cut
//  - follow-through and secondary motion: the swing overshoots and settles; the paper card bends with speed
//  - squash and stretch on landings; a soft shadow under each puppet that shrinks when it jumps
//  - fielders chase the ball and dive for catches; idle puppets breathe and shift their weight
import { P, fielderPos, shotPos } from './scene.js?v=22';

export const PUPPET_NAMES = ['raju_stance', 'raju_drive', 'raju_pull', 'raju_cut', 'raju_loft', 'raju_sweep', 'raju_block',
  'bunty_stance', 'bunty_run', 'bunty_bowl', 'meera', 'meera2', 'pinky', 'pinky2', 'dadi_out'];
export const puppetUrls = () => Object.fromEntries(PUPPET_NAMES.map(n => [n, `img/puppets/${n}.png?v=15`]));

const H = { bat: 0.07, bowl: 0.068, field: 0.056, dadi: 0.075 };        // card heights in metres (stumps are 0.035)
const FIELDERS = ['meera', 'pinky2', 'meera2', 'pinky', 'meera'];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const easeOut = t => 1 - (1 - t) * (1 - t), easeIn = t => t * t, smooth = t => t * t * (3 - 2 * t);
const add = (a, b) => a.map((v, i) => v + b[i]), sub = (a, b) => a.map((v, i) => v - b[i]), mul = (a, k) => a.map(v => v * k);
const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const upk = (F, p) => p[0] * F.up[0] + p[1] * F.up[1] + p[2] * F.up[2];

// ---------- per-puppet animation state (springs) ----------
const mem = {}; let lastNow = 0;
function spring(st, key, target, w, zeta, dt) {           // damped spring; zeta < 1 overshoots a little
  if (st[key] === undefined) { st[key] = target; st[key + 'V'] = 0; return target; }
  const n = 4, h = dt / n;
  for (let i = 0; i < n; i++) { const a = w * w * (target - st[key]) - 2 * zeta * w * st[key + 'V']; st[key + 'V'] += a * h; st[key] += st[key + 'V'] * h; }
  return st[key];
}
function follow(st, key, target, w, dt) {                  // smooth chase of a 3D point, no overshoot
  if (!st[key]) { st[key] = target.slice(); return st[key]; }
  const k = 1 - Math.exp(-w * dt); st[key] = lerp(st[key], target, k); return st[key];
}
// paper flip between drawings: 0..1 of a short turn; returns the drawing to show and the card's x-scale
function flip(st, name, now, ms = 110) {
  if (!st.name) { st.name = name; st.prev = name; st.at = -1e9; }
  if (name !== st.name) { st.prev = st.name; st.name = name; st.at = now; }
  if (now < st.at) st.at = now - ms;   // the clock went backwards (replay rewind): no flip
  const t = Math.min(1, (now - st.at) / ms);
  if (t >= 1) return { name: st.name, sx: 1 };
  return t < 0.5 ? { name: st.prev, sx: Math.max(0.08, 1 - t * 2) } : { name: st.name, sx: Math.max(0.08, (t - 0.5) * 2) };
}

// s = { now, anim, field: [zones], fielders: bool, dadiAt }
export function puppetList(F, s) {
  const L = F.len / 2, out = [], now = s.now, a = s.anim;
  let dt = (now - lastNow) / 1000; if (!(dt > 0) || dt > 0.25) dt = 1 / 60; lastNow = now;
  const put = (id, o) => out.push({ id, ...o });

  // ===== Raju, the batsman =====
  {
    const st = mem.bat = mem.bat || {};
    // real stance: at the popping crease, side-on, standing in front of his stumps so the bat is grounded on the stump line
    // where the ball arrives; the body is half a step to the leg side (behind the bat), chest towards the off side
    const chest = [F.fwd[1] * F.up[2] - F.fwd[2] * F.up[1], F.fwd[2] * F.up[0] - F.fwd[0] * F.up[2], F.fwd[0] * F.up[1] - F.fwd[1] * F.up[0]];
    const home = add(P(F, -L + 0.027, 0, 0), mul(chest, -0.016));
    let pose = 'raju_stance', tiltT = Math.sin(now / 1300) * 0.02, syT = 1 + 0.012 * Math.sin(now / 600), lift = 0, bend = 0.0015 * Math.sin(now / 900);
    if (a && a.type === 'delivery') {
      const u = (now - a.t0) / a.D;
      st.swingAt = a.tapAt && now >= a.tapAt - 180 ? a.tapAt - 180 : 0;
      if (st.swingAt && a.shot) { pose = 'raju_' + a.shot.toLowerCase(); }
      else if (u > 0.45) { const k = smooth(clamp((u - 0.45) / 0.5, 0, 1)); tiltT = -0.13 * k; syT = 1 - 0.035 * k; }   // backlift + crouch
    } else if (a && a.type === 'shot' && a.r) {
      const r = a.r; pose = 'raju_' + r.shot.toLowerCase();
      st.swingAt = a.swing ?? a.t0;
      const e = now - a.t0;
      if (r.out && e > 650) { const k = smooth(clamp((e - 650) / 700, 0, 1)); tiltT = 0.42 * k; syT = 1 - 0.06 * k; }   // out: slumps
      if (r.runs >= 4 && e > 850) { const ph = (e - 850) / 170; lift = 0.007 * Math.abs(Math.sin(ph)); syT = 1 + 0.04 * Math.sin(ph * 2); }  // boundary: hops
    } else st.swingAt = 0;
    // the swing itself: fast arc from backlift to follow-through, then a springy settle
    if (st.swingAt) {
      const e = now - st.swingAt, k = (a && a.r && a.r.shot === 'Block') || (a && a.shot === 'Block') ? 0.35 : 1;
      if (e < 160) { tiltT = k * (-0.32 + 0.6 * easeOut(e / 160)); st.tiltV = 0; st.tilt = tiltT; }
      else if (e < 900 && !(a && a.r && a.r.out && e > 650)) tiltT = k * 0.28 * Math.exp(-(e - 160) / 260) * Math.cos((e - 160) / 95);
    }
    const tilt = spring(st, 'tilt', tiltT, 22, 0.55, dt), sy = spring(st, 'sy', syT, 26, 0.45, dt);
    const f = flip(st, pose, now, 90);
    put('bat', { name: f.name, base: home, lift, h: H.bat, tilt, sx: f.sx, sy, bend: bend - 0.004 * clamp(st.tiltV || 0, -4, 4) });
  }

  // ===== Bunty, the bowler =====
  {
    const st = mem.bowl = mem.bowl || {};
    const top = P(F, L + 0.11, 0.016, 0), side = P(F, L - 0.01, 0.04, 0);
    let pose = 'bunty_stance', target = top, exact = null, tiltT = Math.sin(now / 1100 + 1) * 0.02, syT = 1 + 0.01 * Math.sin(now / 650 + 2), lift = 0, bend = 0;
    if (a && a.type === 'delivery') {
      const rs = a.runStart ?? a.t0 - 800, run = Math.max(1, a.t0 - rs);
      if (now < a.t0) {
        const k = clamp((now - rs) / run, 0, 1), dist = 0.095 * Math.pow(k, 1.45);       // accelerating run-up
        exact = P(F, L + 0.11 - dist, 0.016, 0); pose = k > 0.03 ? 'bunty_run' : 'bunty_stance';
        const speed = 1.45 * Math.pow(k, 0.45);
        if (k < 0.8) { const ph = dist / 0.018 * Math.PI; lift = 0.0045 * Math.abs(Math.sin(ph)) * speed; syT = 1 - 0.05 * Math.abs(Math.cos(ph)) * speed; tiltT = -0.07 * speed + Math.sin(ph) * 0.03; }
        else { const b = (k - 0.8) / 0.2; lift = 0.013 * Math.sin(Math.PI * b); tiltT = -0.12 + 0.05 * b; syT = 1 + 0.05 * Math.sin(Math.PI * b); }   // the bound
        bend = 0.006 * speed;
      } else {
        const e = now - a.t0;
        if (e < 520) {                                                                       // arm over, then follow-through skid
          pose = 'bunty_bowl'; const k = e / 520;
          exact = lerp(P(F, L + 0.015, 0.016, 0), P(F, L - 0.012, 0.03, 0), easeOut(k));
          tiltT = -0.28 + 0.65 * easeOut(Math.min(1, e / 220)) - 0.3 * smooth(clamp((e - 220) / 300, 0, 1));
          if (e < 60) { st.syV = -1.6; }                                                     // landing squash
          bend = -0.006 * (1 - k);
        } else target = side;
      }
    } else if (a && a.type === 'shot') {
      target = side;
      if (a.r && a.r.out) { const e = now - a.t0; if (e > 500) lift = 0.009 * Math.abs(Math.sin((e - 500) / 140)) * Math.max(0, 1 - (e - 500) / 1600); }  // celebrates
    }
    const pos = exact ? (st.pos = exact.slice()) : follow(st, 'pos', target, 5, dt);
    if (!exact && st.prevPos) {                                                           // walking back: little steps
      const sp = Math.hypot(...sub(pos, st.prevPos)) / dt;
      if (sp > 0.01) { st.walk = (st.walk || 0) + sp * dt / 0.012 * Math.PI; lift += 0.003 * Math.abs(Math.sin(st.walk)); tiltT += Math.sin(st.walk) * 0.04; }
    }
    st.prevPos = pos.slice();
    const tilt = spring(st, 'tilt', tiltT, 18, 0.6, dt), sy = spring(st, 'sy', syT, 24, 0.4, dt);
    const f = flip(st, pose, now, 100);
    put('bowl', { name: f.name, base: pos, lift, h: H.bowl, tilt, sx: f.sx, sy, bend });
  }

  // ===== fielders =====
  if (s.fielders) s.field.forEach((z, i) => {
    const st = mem['f' + i] = mem['f' + i] || {};
    const home = fielderPos(F, z); let target = home, lift = 0, tiltT = Math.sin(now / 1000 + i * 1.7) * 0.025, syT = 1 + 0.01 * Math.sin(now / 700 + i), bend = 0;
    if (st.zone !== z) { st.zone = z; if (!st.pos) st.pos = home.slice(); }
    if (a && a.type === 'shot' && a.r && a.r.zone === z && !(a.r.how === 'bowled' || a.r.how === 'lbw')) {
      const e = (now - a.t0) / a.D, ball = shotPos(F, a.r, clamp(e, 0, 1));
      const g = sub(ball, mul(F.up, upk(F, ball) - upk(F, home)));                          // ball's spot on the ground
      const d = sub(g, home), n = Math.hypot(...d), reach = Math.min(n, 0.07);
      target = n > 1e-6 ? add(home, mul(d, reach / n)) : home;
      if (a.r.out && a.r.how === 'caught') { const k = clamp(e / 1.1, 0, 1); lift = 0.016 * Math.sin(Math.PI * Math.min(1, k * 1.05)); tiltT = 0.35 * Math.sin(Math.PI * k); syT = 1 + 0.06 * Math.sin(Math.PI * k); }  // dives up for the catch
      else tiltT = -0.12;
    }
    const pos = follow(st, 'pos', target, a && a.type === 'shot' ? 7 : 3, dt);
    if (st.prevPos) { const sp = Math.hypot(...sub(pos, st.prevPos)) / dt; if (sp > 0.008) { st.walk = (st.walk || 0) + sp * dt / 0.01 * Math.PI; lift += 0.0035 * Math.abs(Math.sin(st.walk)); bend = 0.004 * clamp(sp / 0.15, 0, 1); } }
    st.prevPos = pos.slice();
    const tilt = spring(st, 'tilt', tiltT, 16, 0.55, dt), sy = spring(st, 'sy', syT, 22, 0.45, dt);
    put('f' + i, { name: FIELDERS[i % FIELDERS.length], base: pos, lift, h: H.field, tilt, sx: 1, sy, bend, flip: i % 2 === 1 });
  });

  // ===== Dadi, umpire: springs up beside the bowler's stumps with her finger raised =====
  {
    const st = mem.dadi = mem.dadi || {};
    const on = s.dadiAt && now >= s.dadiAt;
    if (!on) { st.sc = 0; st.scV = 0; }
    else {
      const sc = spring(st, 'sc', 1, 16, 0.38, dt);
      const e = now - s.dadiAt;
      put('dadi', { name: 'dadi_out', base: P(F, L + 0.035, -0.04, 0), lift: 0, h: H.dadi * Math.max(0.01, sc), tilt: Math.sin(e / 110) * 0.06 * Math.max(0, 1 - e / 1300), sx: 1, sy: 1, bend: 0 });
    }
  }
  // final base includes the jump height
  for (const p of out) p.ground = p.base, p.base = add(p.base, mul(F.up, p.lift || 0));
  return out;
}

// soft shadow on the ground under a puppet (smaller and lighter when it is in the air)
export function addPuppetShadow(b, F, p) {
  const g = add(p.ground, mul(F.up, 0.0009)), lift = p.lift || 0, r = p.h * 0.28 * (1 - Math.min(0.5, lift / 0.03)), al = 0.28 * (1 - Math.min(0.6, lift / 0.025));
  const col = [0, 0, 0, al], n = 10, pts = [];
  for (let i = 0; i < n; i++) { const t = i / n * Math.PI * 2; pts.push(add(g, add(mul(F.side, Math.cos(t) * r), mul(F.fwd, Math.sin(t) * r * 0.55)))); }
  for (let i = 0; i < n; i++) b.tri(g, pts[i], pts[(i + 1) % n], col);
}
