// Dabba Cricket: game controller (match flow, UI, AR scene, timing tap, sound + effects)
import { XRDabba, xrSupported, FACE_NAMES } from './xrar.js?v=20';
import { Match, SHOTS, DELS, ZONES, MATRIX, VERDICT, COUNTERS, SHOT_ZONES, timingWindows, classifyTap, smartField, randomField, aiDelivery } from './rules.js?v=22';
import { P as PP, deliveryPos, deliveryTime, shotPos, addBall, addFielder, addShadow, addTrail, addFallingStumps, ZONE_ANGLE, ease } from './scene.js?v=22';
import { line } from './commentary.js?v=20';
import { puppetList, puppetUrls, PUPPET_NAMES, addPuppetShadow } from './puppets.js?v=23';
import { initAudio, sfx, voice, setMuted, isMuted, ambience } from './sfx.js?v=23';

const $ = s => document.querySelector(s);
const show = (sel, on = true) => { for (const s of sel.split(',')) $(s.trim()).hidden = !on; };
const hideAll = () => show('#aim,#pass,#catchzone,#reviewCard,#replayBtn,#reviewBtn,#reveal,#help,#toss,#conds,#field,#rollPanel,#faces,#chips,#tapzone,#callout,#perfectTag,#comm,#resultBtns,#overlay,#hint,#vs,#count,#sticker,#crack,#lvl,#replayTag', false);
const wait = ms => new Promise(r => setTimeout(r, ms));
const opts = { mode: 'vs', lang: 'ro', easy: false, luck: false };
const DNAME = d => d === 'Wide line' ? 'Wide' : d;   // the face says WIDE
let aiBowl = -1;   // solo modes: the computer's secret delivery for this ball
// ---------- v2.1/v2.2 state: powers (once per innings), streaks, bowler aim, catches, AR screen projection ----------
let pw = { inn: -1 }, aimS = null, ballW = null, ball2d = null, lastPV = null, aimMul = 1, aimGrade = '';
function powers() {
  if (pw.inn !== match.innings.length) pw = { inn: match.innings.length, power: 1, crusher: 1, review: 1, usePower: false, useCrusher: false, fire: 0, dots: 0 };
  return pw;
}
function mat4vec(m, v) { const o = [0, 0, 0, 0]; for (let r = 0; r < 4; r++) o[r] = m[r] * v[0] + m[4 + r] * v[1] + m[8 + r] * v[2] + m[12 + r] * v[3]; return o; }
function ballScreen() {          // where the ball is on screen, in CSS pixels
  if (ar && lastPV && ballW) { const c = mat4vec(lastPV.P, mat4vec(lastPV.V, [...ballW, 1])); if (c[3] <= 0) return null;
    return [(c[0] / c[3] + 1) / 2 * innerWidth, (1 - c[1] / c[3]) / 2 * innerHeight]; }
  return ball2d;
}
// bowler's aim: the target band for each ball, as a fraction of the pitch from the bowler's end
const AIM_BAND = { Yorker: [0.9, 1.0], Bouncer: [0.38, 0.52], Spin: [0.62, 0.76], Slower: [0.64, 0.78], 'Wide line': [0.68, 0.82], 'Good length': [0.68, 0.82] };
const aimU = t => 0.3 + 0.7 * (0.5 - 0.5 * Math.cos(2 * Math.PI * t / 1300));
let match = null, ar = null, faces = null, anim = null, showField = false, view2d = false, phase = 'home', autoTimer = null, dadiAt = 0;
// the approved three.js characters replace the paper puppets once three.js has loaded (puppets stay as the fallback)
let cast = null, castList = null, castF = null;
import('./chars3js.js?v=23').then(m => { cast = new m.Cast(); }).catch(e => console.warn('3D characters unavailable, using paper puppets', e));
const pupImg = {}; for (const [n, u] of Object.entries(puppetUrls())) { const i = new Image(); i.src = u; pupImg[n] = i; }
// v2.3 scene clock: normally real time; during a replay it runs slow (or backwards for the rewind), characters included
let vclock = null;
const tNow = () => vclock ? vclock.t0 + (performance.now() - vclock.r0) * vclock.k : performance.now();
const pstate = () => ({ now: tNow(), anim, field: match && match.inn ? [...match.inn.field] : [], fielders: !!match && match.inn && (showField || (match.mode !== 'vs' && phase !== 'field')), dadiAt });
// ---------- Gully Challenge: best score (kept on this phone) ----------
const ch = { best: { runs: 0, balls: 0, name: '' }, beat: false, streak: 0, bestStreak: 0, lastBall: null, hot: [] };
try { const b = JSON.parse(localStorage.getItem('dabba_best') || 'null'); if (b && b.runs >= 0) ch.best = b; } catch (e) {}
function saveBest() { try { localStorage.setItem('dabba_best', JSON.stringify(ch.best)); } catch (e) {} }
function bestLine() { $('#bestLine').innerHTML = opts.mode === 'challenge' ? (ch.best.runs ? `YOUR BEST: <b>${ch.best.runs}</b> off ${ch.best.balls} balls` : 'Bat till you\'re out. Set your first best!') : ''; }
const isCh = () => match && match.mode === 'challenge';

// ---------- home ----------
for (const b of document.querySelectorAll('#segMode button')) b.onclick = () => {
  document.querySelectorAll('#segMode button').forEach(x => x.classList.toggle('on', x === b)); opts.mode = b.dataset.v; $('#n2wrap').hidden = opts.mode !== 'vs'; bestLine(); };
$('#startAR').onclick = async () => {
  initAudio();
  if (!(await xrSupported())) { $('#homeMsg').textContent = 'AR is not available in this browser. Use Chrome on an ARCore phone (update "Google Play Services for AR"), or tap PLAY WITHOUT AR.'; return; }
  try { ar = new XRDabba($('#gl'), $('#ui')); ar.loadSprites(puppetUrls()); wireAR(); ar.paused = true; await ar.start(); startGame(); }
  catch (e) { $('#homeMsg').textContent = 'AR could not start: ' + e.message; ar = null; }
};
$('#startNoAR').onclick = () => { initAudio(); ar = null; view2d = true; $('#view2d').hidden = false; requestAnimationFrame(draw2d); startGame(); };
let menuArmed = 0;
$('#menuBtn').onclick = () => { if (performance.now() - menuArmed < 2500) { goHome(); return; } menuArmed = performance.now(); $('#menuBtn').textContent = 'TAP AGAIN TO EXIT'; setTimeout(() => $('#menuBtn').textContent = 'MENU', 2500); };
$('#muteBtn').onclick = () => { setMuted(!isMuted()); $('#muteBtn').textContent = isMuted() ? '🔇' : '🔊'; };
function goHome() { clearTimeout(autoTimer); if (ar) { try { ar.end(); } catch (e) {} ar = null; } view2d = false; $('#view2d').hidden = true; hideAll(); show('#score,#menuBtn,#muteBtn', false); ambience(false); show('#home'); phase = 'home'; bestLine(); }

// ---------- AR wiring ----------
function wireAR() {
  ar.scene = (F, b) => {
    const now = tNow();
    if (anim && anim.type === 'delivery' && now >= anim.t0) { const p = deliveryPos(F, anim.del, ease(anim.del, (now - anim.t0) / anim.D)); addShadow(b, F, p); addBall(b, p, F); }
    if (aimS) drawAimAR(b, F, now);
    if (anim && anim.type === 'shot') {
      const s = shotProgress(now), at = x => shotPos(F, anim.r, x), p = at(s); ballW = p;
      if (anim.r.runs >= 4 || anim.r.out) addTrail(b, F, at, s);
      addShadow(b, F, p); addBall(b, p, F);
      if (anim.r.how === 'bowled' || anim.r.how === 'lbw') addFallingStumps(b, F, Math.min(1, (now - anim.t0) / 700));
    }
    const ps = pstate();
    if (ps.fielders && !ar.tex.meera) for (const z of match.inn.field) addFielder(b, F, z);   // plain fielders until the cut-outs load
    castList = puppetList(F, ps); castF = F;
    for (const p of castList) { addPuppetShadow(b, F, p); if (!cast) b.sprite(p.name, p.base, p.h, p); }
  };
  ar.afterDraw = (gl, v, layer, vp) => {
    lastPV = { P: v.projectionMatrix, V: v.transform.inverse.matrix };
    if (!cast || !castList) return;
    try { cast.update(castF, castList, tNow(), ar.camPos || castF.mid); cast.renderXR(gl, v, layer, vp); }
    catch (e) { console.warn('3D characters failed in AR, back to paper puppets', e); cast = null; gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer); }
  };
  ar.on(e => {
    if (e.type === 'read' && phase === 'roll') { chip('#cBat', e.bat); chip('#cBowl', e.bowl); $('#hint').hidden = e.markers > 0; focusCoach(e); }
    else if (e.type === 'locked' && phase === 'roll') onLocked(e.locked.bat, e.locked.bowl - 6);
    else if (e.type === 'waiting' && phase === 'roll') { setChipText('#cBat', e.rolled.bat ? 'ROLLED ✓' : 'ROLL…'); setChipText('#cBowl', e.rolled.bowl ? 'ROLLED ✓' : 'ROLL…'); }
    else if (e.type === 'ended') goHome();
  });
}
// slow-motion for perfect hits: the first part of the flight plays at half speed
function aimGeom(F) { const L = F.len / 2, st = L - 0.01, en = -L + 0.03; return u => st + (en - st) * u; }
function drawAimAR(b, F, now) {
  const at = aimGeom(F), [a, c] = aimS.band, w = 0.03, h = 0.0016, q = (u0, u1, col, ww = w) => b.quad([PP(F, at(u0), -ww, h), PP(F, at(u0), ww, h), PP(F, at(u1), ww, h), PP(F, at(u1), -ww, h)], col);
  q(a, c, [0.97, 0.77, 0.12, 0.55]);
  const u = aimS.stopped != null ? aimS.stopped : aimU(now - aimS.t0); q(u - 0.012, u + 0.012, [0.84, 0.16, 0.16, 0.95], 0.036);
}
function shotProgress(now) { const u = Math.min(1, (now - anim.t0) / anim.D); return anim.slow ? (u < 0.5 ? u * 0.5 : 0.25 + (u - 0.5) * 1.5) : u; }
function chip(sel, v) {
  const el = $(sel), s = el.querySelector('span'); el.classList.remove('ok', 'lock');
  if (!v) { s.textContent = '—'; return; }
  s.textContent = v.moving ? 'ROLLING…' : v.top < 0 ? (v.low ? 'TILT PHONE' : '—') : FACE_NAMES[v.top] + (v.settled ? ' ✓' : '…');
  if (v.settled) el.classList.add('ok');
}
function setChipText(sel, t, lock) { const el = $(sel); el.querySelector('span').textContent = t; el.classList.toggle('lock', !!lock); el.classList.remove('ok'); }

// ---------- commentary ----------
function say(key, append = false) {
  const l = line(key, opts.lang); if (!l) return;
  const html = `<div><b>${l.who.toUpperCase()}:</b> ${escapeHtml(l.text)}</div>`;
  $('#comm').innerHTML = append ? $('#comm').innerHTML + html : html; show('#comm'); voice(l.id);
}
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
// a card that waits for a tap or a timeout, whichever comes first
// ---------- the toss: the second player calls, the first taps to flip, the winner chooses ----------
function doToss(names) {
  return new Promise(res => {
    const btns = $('#tossBtns'), coin = $('#coin');
    const set = (html, buttons) => { $('#tossTxt').innerHTML = html; btns.innerHTML = ''; buttons.forEach(([label, fn, cls]) => { const b = document.createElement('button'); b.textContent = label; if (cls) b.className = cls; b.onclick = e => { e.stopPropagation(); sfx.pop(); fn(); }; btns.appendChild(b); }); };
    phase = 'toss'; coin.hidden = false; coin.textContent = '🪙'; coin.classList.remove('spin'); show('#toss');
    set(`TOSS TIME!<br><small>${escapeHtml(names[1].toUpperCase())}, CALL IT</small>`, [['HEADS', () => flipCoin('H')], ['TAILS', () => flipCoin('T'), 'blue']]);
    function flipCoin(call) {
      set(`${escapeHtml(names[1].toUpperCase())} CALLED ${call === 'H' ? 'HEADS' : 'TAILS'}<br><small>${escapeHtml(names[0].toUpperCase())}, TAP TO TOSS THE COIN</small>`, [['TOSS!', go]]);
      const tapCoin = () => go(); coin.addEventListener('pointerdown', tapCoin, { once: true });
      async function go() {
        coin.removeEventListener('pointerdown', tapCoin); btns.innerHTML = ''; $('#tossTxt').innerHTML = 'IN THE AIR…';
        coin.classList.add('spin'); sfx.whoosh(); sfx.drumroll(1.0); await wait(1300); coin.classList.remove('spin');
        const side = Math.random() < 0.5 ? 'H' : 'T', win = side === call ? 1 : 0; coin.textContent = side === 'H' ? '👑' : '🏏'; sfx.slam();
        set(`${side === 'H' ? 'HEADS' : 'TAILS'}!<br>${escapeHtml(names[win].toUpperCase())} WINS THE TOSS<br><small>WHAT WILL YOU DO?</small>`,
          [['BAT FIRST', () => res(win)], ['BOWL FIRST', () => res(1 - win), 'blue']]);
      }
    }
  });
}
// ---------- camera focus coaching: in AR mode Chrome keeps the camera on fixed focus, so guide the distance ----------
let noSee = 0, lastCoach = 0;
function focusCoach(e) {
  const now = performance.now(); if (now - lastCoach < 400) return; lastCoach = now;
  const el = $('#rollSub'); let msg = 'Point the phone at both cubes.', bad = false;
  if (e.markers === 0) { noSee = noSee || now; if (now - noSee > 1500) { bad = true; msg = e.sharp != null && e.sharp < 0.5 ? 'Picture looks blurry: move the phone back to about 35 cm and hold still.' : 'Can\'t see the dabbas: hold the phone 30–50 cm away, cubes fully in view, good light.'; } }
  else { noSee = 0; if (e.dist) { const cm = Math.round(e.dist * 100);
    if (e.dist < 0.22) { bad = true; msg = `Too close (${cm} cm): the AR camera can't focus this near. Move back to about 35 cm.`; }
    else if (e.dist > 0.8) { bad = true; msg = `Too far (${cm} cm): come a little closer.`; }
    else msg = `Distance ${cm} cm ✓ hold steady…`; } }
  el.textContent = msg; el.style.color = bad ? '#b3261e' : '';
}
function tapOrWait(el, ms) { return new Promise(res => { let done = false; const fin = () => { if (done) return; done = true; el.removeEventListener('pointerdown', fin); res(); }; el.addEventListener('pointerdown', fin); if (Number.isFinite(ms)) setTimeout(fin, ms); }); }

// ---------- match start ----------
async function startGame() {
  clearTimeout(autoTimer);
  opts.lang = $('#lang').value; opts.easy = $('#easy').checked; opts.luck = $('#luck').checked;
  const names = [$('#n1').value.trim() || 'Player 1', opts.mode !== 'vs' ? 'Computer' : ($('#n2').value.trim() || 'Player 2')];
  match = opts.mode === 'challenge' ? new Match({ mode: 'challenge', names, overs: Infinity, wickets: 1 }) : new Match({ mode: opts.mode, names }); firstBall = true;
  Object.assign(ch, { beat: false, streak: 0, bestStreak: 0, lastBall: null, hot: [] });
  show('#home', false); hideAll(); show('#score,#menuBtn,#muteBtn'); updateScore(); ambience(true);
  phase = 'toss';
  let bat = 0;
  if (opts.mode === 'challenge') {
    $('#lvlSmall').textContent = 'SOLO · ONE WICKET'; $('#lvlTxt').textContent = 'GULLY CHALLENGE';
    $('#lvlEff').textContent = (ch.best.runs ? `Your best: ${ch.best.runs}. ` : '') + (opts.luck ? 'Roll both dabbas every ball: one is your shot, the other is the computer\'s ball.' : 'Every ball, secretly turn your BAT dabba to the shot you want. The computer picks its ball in secret and learns your habits.') + ' Every over gets harder, and the computer captain moves fielders to where you score.';
    $('#lvl .skip').textContent = 'tap to start'; show('#lvl'); sfx.drumroll(0.8); await tapOrWait($('#lvl'), Infinity); show('#lvl', false); $('#lvl .skip').textContent = 'tap to continue';
  }
  if (opts.mode === 'vs') {
    bat = await doToss(names); show('#toss', false);
  }
  match.toss(bat);
  const c = match.cond, eff = { Dusty: 'The ball will turn. Spin and slower balls are harder to time.', Green: 'Help for the fast bowlers. Pace balls are harder to time.', Flat: 'A batting track. Easier timing on every ball.' }[c.pitch];
  $('#condTxt').textContent = `${PITCH_NAME[c.pitch]} · ${c.light === 'Floodlights' ? 'DAY-NIGHT' : 'DAY MATCH'}`;
  $('#condEff').textContent = eff + (c.light === 'Floodlights' ? ' Under the lights, perfect timing is a bit harder.' : '');
  phase = 'conds'; show('#conds'); sfx.slam(); say('CONDITIONS_' + c.pitch.toUpperCase());
  await tapOrWait($('#conds'), Infinity); show('#conds', false);
  say('MATCH_START'); beginOver();
}

let firstBall = true;
async function beginOver() {
  hideAll(); updateScore();
  if (match.mode === 'challenge') { await levelUp(); beginBall(); return; }
  if (match.mode === 'practice') { match.autoField(); beginBall(); return; }
  phase = 'field'; buildField(); show('#field');
  $('#fieldTitle').textContent = `${match.names[match.inn.bowl].toUpperCase()}: SET YOUR FIELD`;
}
// challenge: each new over the computer captain sets a field from your scoring shots, and timing gets tighter
async function levelUp() {
  const o = match.over, n = match.fielders, sf = smartField(n, match.inn.log); match.setField(sf.field); ch.hot = sf.hot;
  if (o === 0) return;
  phase = 'level';
  $('#lvlSmall').textContent = `OVER ${o + 1} · LEVEL ${o + 1}`; $('#lvlTxt').textContent = 'LEVEL UP!';
  $('#lvlEff').textContent = `${n} fielders · timing ${Math.round((1 - lvlScale()) * 100)}% tighter.` + (sf.hot.length ? ` Computer captain put fielders at ${sf.hot.join(', ')}.` : '');
  show('#lvl'); sfx.slam(); sfx.drumroll(0.6); await tapOrWait($('#lvl'), 3200); show('#lvl', false);
}
const lvlScale = () => isCh() ? Math.max(0.55, Math.pow(0.92, match.over)) : 1;
let chosen = new Set();
function buildField() {
  const g = $('#field .ground'); g.querySelectorAll('.z').forEach(n => n.remove()); chosen = new Set();
  $('#fieldN').textContent = match.fielders; $('#fieldOk').disabled = true; $('#fieldAuto').textContent = 'RANDOM';
  for (const z of ZONES) {
    const da = { 'Long-on': 30, 'Long-off': -30 }[z] ?? ZONE_ANGLE[z], a = da * Math.PI / 180, r = 40, x = 50 + Math.sin(a) * r, y = 62 - Math.cos(a) * r;
    const b = document.createElement('button'); b.className = 'z'; b.textContent = z; b.style.left = x + '%'; b.style.top = y + '%';
    b.onclick = () => { sfx.pop(); if (chosen.has(z)) chosen.delete(z); else if (chosen.size < match.fielders) chosen.add(z); b.classList.toggle('on', chosen.has(z));
      $('#fieldOk').disabled = chosen.size !== match.fielders; };
    g.appendChild(b);
  }
}
$('#fieldAuto').onclick = () => {           // RANDOM only fills in a field; the bowler can change it, shuffle again, or tap DONE
  sfx.pop(); chosen = new Set(randomField(match.fielders));
  $('#field .ground').querySelectorAll('.z').forEach(b => b.classList.toggle('on', chosen.has(b.textContent)));
  $('#fieldOk').disabled = chosen.size !== match.fielders; $('#fieldAuto').textContent = 'SHUFFLE';
};
$('#fieldOk').onclick = () => { match.setField(chosen); say('FIELD_SET'); beginBall(); };

// ---------- roll + read ----------
const solo = () => match.mode !== 'vs';
// ---------- DABBA REVEAL (v2.0): both players secretly set a face under their hand, then lift together ----------
function beginBall() {
  faces = null; showField = false; anim = null; if (ar) { ar.hideBatStumps = false; ar.paused = true; }
  aiBowl = solo() && !opts.luck ? aiDelivery(match.inn.log, match.over) : -1;
  if (opts.luck) { powers(); pw.usePower = false; pw.useCrusher = false; aimMul = 1; aimGrade = ''; startRead(); return; }
  phase = 'pick'; hideAll(); updateScore(); show('#reveal'); powers(); pw.usePower = false; pw.useCrusher = solo() && pw.crusher > 0 && Math.random() < 0.18;
  aimMul = 1; aimGrade = '';
  const pb = $('#pwBat'), pc = $('#pwBowl');
  const paint = () => { pb.textContent = `⚡ POWER SHOT ×${pw.power}`; pb.classList.toggle('on', pw.usePower); pb.disabled = !pw.power;
    pc.textContent = `🔥 TOE-CRUSHER ×${pw.crusher}`; pc.classList.toggle('on', pw.useCrusher); pc.disabled = !pw.crusher; };
  pb.onclick = e => { e.stopPropagation(); if (!pw.power) return; pw.usePower = !pw.usePower; sfx.pop(); paint(); };
  pc.onclick = e => { e.stopPropagation(); if (!pw.crusher) return; pw.useCrusher = !pw.useCrusher; sfx.pop(); paint(); };
  pc.hidden = solo(); paint();
  const bat = match.names[match.inn.bat].toUpperCase(), bowl = match.names[match.inn.bowl].toUpperCase();
  $('#revTitle').textContent = solo() ? 'PICK YOUR SHOT' : 'DABBA REVEAL';
  $('#revSub').innerHTML = solo() ? `Secretly turn your <b>BAT</b> dabba to the shot you want and cover it with your hand. The computer has already picked its ball…`
    : `<b>${escapeHtml(bat)}</b> (bat) and <b>${escapeHtml(bowl)}</b> (bowl): secretly turn your dabba to the face you want and cover it with your hand. No peeking!`;
  sfx.drumroll(0.5);
}
$('#revGo').onclick = async e => {
  e.stopPropagation(); if (phase !== 'pick') return; phase = 'countdown'; sfx.pop(); show('#reveal', false); say('REVEAL');
  show('#count'); sfx.heartbeat(3, 0.45);
  for (const n of ['3', '2', '1']) { $('#count').textContent = n; $('#count').classList.remove('go'); await wait(550); }
  $('#count').textContent = 'DABBA!'; $('#count').classList.add('go'); sfx.slam(); if (navigator.vibrate) navigator.vibrate(80); await wait(650);
  show('#count', false); startRead(true);
};
$('#helpBtn').onclick = e => { e.stopPropagation(); sfx.pop(); show('#help', $('#help').hidden); };
$('#help').onclick = () => show('#help', false);
function startRead(revealed = false) {
  phase = 'roll';
  hideAll(); updateScore(); show('#rollPanel,#chips'); show('#manualBtn', !!ar);
  $('#rollTitle').textContent = revealed ? 'LIFT YOUR HANDS!' : `${match.names[match.inn.bat].toUpperCase()} vs ${match.names[match.inn.bowl].toUpperCase()}: ROLL!`;
  $('#rollSub').textContent = revealed ? (ar ? 'Show both dabbas to the phone.' : 'Tap the faces you chose.') : ar ? 'Roll both dabbas, then point the phone at them.' : 'Roll both dabbas, then tap the faces on top.';
  setChipText('#cBat', '—'); setChipText('#cBowl', aiBowl >= 0 ? 'COMPUTER: ???' : '—');
  if (ar) { ar.paused = false; if (firstBall || revealed) ar.readNow(); else ar.newRoll(); firstBall = false; show('#hint'); $('#hint').textContent = 'Keep both dabbas in view · about a ruler apart'; sfx.drumroll(0.6); }
  else openFaces();
}
async function onLocked(batFace, bowlFace) {
  if (phase !== 'roll') return;
  if (aiBowl >= 0) bowlFace = aiBowl;   // solo pick mode: the bowl cube only marks the pitch, the computer bowls
  phase = 'reveal'; faces = { bat: batFace, bowl: bowlFace }; if (ar) ar.paused = true;
  hideAll(); show('#chips');
  setChipText('#cBat', '🔒 ' + SHOTS[batFace].toUpperCase(), true); setChipText('#cBowl', '🔒 ' + DNAME(DELS[bowlFace]).toUpperCase(), true);
  if (navigator.vibrate) navigator.vibrate(60);
  // VS reveal card
  $('#vsBat').src = `img/faces/F${String(batFace + 1).padStart(2, '0')}.jpg`; $('#vsBowl').src = `img/faces/F${String(bowlFace + 7).padStart(2, '0')}.jpg`;
  $('#vsBatTxt').textContent = SHOTS[batFace].toUpperCase(); $('#vsBowlTxt').textContent = DNAME(DELS[bowlFace]).toUpperCase();
  const cell = MATRIX[SHOTS[batFace]][bowlFace], [vt, vside] = opts.luck ? ['', ''] : VERDICT[cell[0]];
  $('#vsVerdict').textContent = vt; $('#vsVerdict').className = vside; $('#vsVerdict').hidden = !vt;
  show('#vs'); sfx.slam();
  if (!opts.luck) { if (vside === 'bat') { say('READ_BAT'); sfx.crowd(0.6); } else if (vside === 'bowl') { say('READ_BOWL'); sfx.groan(); } }
  await tapOrWait($('#vs'), opts.luck ? 1500 : 2200); show('#vs', false); show('#comm', false);
  if (!solo()) { await bowlerAim(DELS[bowlFace]); await passPhone(match.names[match.inn.bat]); }
  // 3-2-1, bowler running in
  show('#count'); sfx.heartbeat(3, 0.5);
  for (const n of ['3', '2', '1']) { $('#count').textContent = n; $('#count').classList.remove('go'); await wait(500); }
  show('#count', false);
  startDelivery();
}
// ---------- v2.1 bowler's aim: a marker slides along the AR pitch, the bowler taps when it's in the target band ----------
function bowlerAim(del) {
  return new Promise(res => {
    phase = 'aim'; hideAll(); show('#aim'); aimS = { band: AIM_BAND[del], t0: performance.now(), stopped: null };
    $('#aimTxt').innerHTML = `${escapeHtml(match.names[match.inn.bowl].toUpperCase())}: AIM YOUR ${escapeHtml(DNAME(del).toUpperCase())}!<small>Tap when the red marker is inside the yellow zone on the pitch</small>`;
    const zone = $('#aim'), LIMIT = 8000; let done = false, lastSec = 9;   // v2.3: 8 seconds (was 5), with a TIME LEFT bar
    const bar = $('#aimBar i'), lbl = $('#aimBarTxt'); bar.style.width = '100%'; $('#aimBar').classList.remove('hurry');
    (function tick() { if (done) return; const left = Math.max(0, LIMIT - (performance.now() - aimS.t0)), sec = Math.ceil(left / 1000);
      bar.style.width = (left / LIMIT * 100) + '%'; lbl.textContent = `TIME LEFT ${sec}s`;
      if (sec !== lastSec) { lastSec = sec; if (sec <= 3 && sec > 0) { sfx.tick(sec === 1); $('#aimBar').classList.add('hurry'); if (navigator.vibrate) navigator.vibrate(25); } }
      if (left <= 0) fin(true); else requestAnimationFrame(tick); })();
    const fin = async (timedOut = false) => {
      if (done) return; done = true; zone.removeEventListener('pointerdown', onTap);
      const u = aimU(performance.now() - aimS.t0); aimS.stopped = u; const [a, c] = aimS.band, mid = (a + c) / 2, half = (c - a) / 2, d = Math.abs(u - mid);
      if (timedOut === true) { aimMul = 1.3; aimGrade = 'TIME UP! LOOSE BALL'; }
      else if (d <= half * 0.45) { aimMul = 0.75; aimGrade = 'ON THE SPOT!'; sfx.slam(); } else if (d <= half) { aimMul = 0.9; aimGrade = 'GOOD AREA'; sfx.pop(); } else { aimMul = 1.3; aimGrade = 'LOOSE BALL!'; sfx.groan(); }
      sfx.timeUp(); if (navigator.vibrate) navigator.vibrate([60, 40, 60]);   // sharp signal: bowler is done, batter takes the phone
      $('#aimTxt').innerHTML = `${aimGrade}<small>${aimMul < 1 ? 'Harder to time for the batter' : 'Easier to time for the batter'}</small>`;
      await wait(1100); aimS = null; show('#aim', false); res();
    };
    const onTap = () => fin(false); zone.addEventListener('pointerdown', onTap);
  });
}
function passPhone(name) {
  phase = 'pass'; hideAll(); $('#passTxt').innerHTML = `PASS THE PHONE!<small>${escapeHtml(name.toUpperCase())}, GET READY TO BAT${pw.useCrusher ? ' · 🔥 TOE-CRUSHER COMING!' : ''}</small>`;
  show('#pass'); sfx.whoosh(); if (navigator.vibrate) navigator.vibrate([40, 40, 40]);
  return tapOrWait($('#pass'), 2600).then(() => show('#pass', false));
}
function openFaces() {
  const sel = { bat: -1, bowl: -1 };
  const mk = (id, names, key) => { const g = $(id); g.innerHTML = ''; names.forEach((n, i) => { const b = document.createElement('button'); b.textContent = n.toUpperCase(); b.className = 'alt';
    b.onclick = () => { sfx.pop(); sel[key] = i; g.querySelectorAll('button').forEach((x, j) => x.classList.toggle('on', j === i)); $('#facesOk').disabled = sel.bat < 0 || sel.bowl < 0; }; g.appendChild(b); }); };
  mk('#gBat', SHOTS, 'bat'); mk('#gBowl', DELS.map(DNAME), 'bowl'); $('#facesOk').disabled = true;
  const noBowl = aiBowl >= 0; $('#gBowl').hidden = noBowl; $('#gBowlLbl').hidden = noBowl; if (noBowl) sel.bowl = aiBowl;
  $('#facesOk').onclick = () => { phase = 'roll'; onLocked(sel.bat, sel.bowl); };
  show('#faces'); show('#rollPanel', false);
}
$('#manualBtn').onclick = () => { if (ar) ar.paused = true; openFaces(); };

// ---------- delivery + timing tap ----------
function startDelivery() {
  phase = 'bowl'; hideAll(); show('#tapzone');
  const del = DELS[faces.bowl], shot = SHOTS[faces.bat];
  powers(); const fire = pw.fire >= 3, pressure = pw.dots >= 3, crush = pw.useCrusher;
  const D = deliveryTime(del) * 1000 * (0.8 + Math.random() * 0.45) * (crush ? 0.82 : 1);          // every ball a different speed
  const t0 = performance.now() + 400 + Math.random() * 900;                     // the run-up isn't always the same length
  anim = { type: 'delivery', del, shot, D, t0, runStart: performance.now(), arrive: t0 + D, tapped: null, done: false, bounced: false };
  anim.win = timingWindows(del, match.cond, opts.easy, shot);
  const k = lvlScale() * aimMul * (crush ? 0.55 : 1) * (fire ? 1.25 : 1) * (pressure ? 0.85 : 1); anim.win.perfect *= k; anim.win.good *= k;
  const tags = [crush && '🔥 TOE-CRUSHER', pw.usePower && '⚡ POWER SHOT', fire && '🔥 ON FIRE', pressure && '😰 PRESSURE', aimGrade && aimGrade !== 'GOOD AREA' && aimGrade].filter(Boolean);
  if (tags.length) { $('#perfectTag').textContent = tags.join(' · '); show('#perfectTag'); }
  if (crush) { pw.crusher--; sfx.drumroll(0.5); }
  anim.side = null; anim.down = null;
  $('#meter').hidden = !opts.easy;                                              // v2.0: no bar by default, watch the ball itself
  $('#swipeHelp').textContent = SHOTS[faces.bat] === 'Block' ? 'TAP AS THE BALL ARRIVES' : `SWIPE UP: ${SHOT_ZONES[shot][0].toUpperCase()}  ·  SIDEWAYS: ${SHOT_ZONES[shot][1].toUpperCase()}`;
  anim.target = 55 + Math.random() * 35;                                        // the bat sits somewhere different on the bar each ball
  const bat = $('#meter .bat') || Object.assign(document.createElement('div'), { className: 'bat' }); bat.style.left = anim.target + '%'; $('#meter').appendChild(bat);
  $('#meter .good').style.width = '0'; $('#meter .perf').style.width = '0';
  setTimeout(() => sfx.whoosh(), Math.max(0, t0 - performance.now()));
  meterLoop();
}
function meterLoop() {
  if (!anim || anim.type !== 'delivery') return;
  const now = performance.now(), el = $('#meter .dot');
  const u = (now - anim.t0) / anim.D, prog = u <= 1 ? ease(anim.del, u) : 1 + (u - 1);
  el.style.left = Math.max(0, Math.min(100, prog * anim.target)) + '%'; el.style.opacity = now < anim.t0 ? 0.25 : 1;
  if (!anim.bounced && u > 0.72) { anim.bounced = true; sfx.bounce(); }
  if (!anim.done && now > anim.arrive + anim.win.good + 120 && anim.tapped == null) finishDelivery(null);
  else if (!anim.done && anim.tapped != null && now >= Math.max(anim.arrive, anim.tapAt)) finishDelivery(anim.tapped);
  if (anim && anim.type === 'delivery') requestAnimationFrame(meterLoop);
}
// v2.0 swipe batting: the moment the finger goes down is the timing; the swipe direction picks the gap
$('#tapzone').addEventListener('pointerdown', e => {
  if (!anim || anim.type !== 'delivery' || anim.tapped != null) return;
  const now = performance.now(); anim.down = [e.clientX, e.clientY]; anim.tapAt = now + 180;   // give the swipe a moment to show its direction
  if (now < anim.t0) { anim.tapped = -9999; return; }
  anim.tapped = now - anim.arrive;
});
function swipeDir(e) {
  if (!anim || anim.type !== 'delivery' || !anim.down || anim.side != null) return;
  const dx = e.clientX - anim.down[0], dy = e.clientY - anim.down[1];
  if (Math.hypot(dx, dy) > 24) anim.side = Math.abs(dx) > Math.abs(dy) * 0.8 ? 1 : 0;
}
$('#tapzone').addEventListener('pointermove', swipeDir);
$('#tapzone').addEventListener('pointerup', e => { swipeDir(e); if (anim && anim.type === 'delivery' && anim.down && anim.side == null) anim.side = 0; });
function finishDelivery(dt) {
  anim.done = true;
  let timing = classifyTap(dt, anim.win);
  if (pw.usePower) { pw.power--; timing = timing === 'Good' ? 'Perfect' : timing === 'Perfect' ? 'Perfect' : 'Good'; }   // power shot: one grade better
  pw.usePower = false; pw.useCrusher = false; show('#perfectTag', false);
  const r = match.ball(faces.bat, faces.bowl, timing, anim.side ?? 0); r.dt = dt;
  const contact = timing === 'Perfect' || timing === 'Good' || (r.runs > 0 && !r.out);
  if (contact) sfx.bat(timing === 'Perfect'); else if (r.how === 'bowled' || r.how === 'lbw') sfx.stumps(); else sfx.whoosh();
  const dAnim = { ...anim, done: true, tapped: anim.tapped ?? 0 }, swing = anim.tapAt ? anim.tapAt - 180 : null;
  ch.lastBall = { del: anim.del, D: anim.D, r, dAnim };
  const slow = timing === 'Perfect' && r.runs >= 4;
  const disp = r.extra ? { ...r, runs: 0 } : r.chance ? { ...r, runs: 2, cell: 'A' } : r;
  anim = { type: 'shot', r: disp, t0: performance.now(), D: r.chance ? 1900 : (r.runs >= 4 ? 1400 : 1000) * (slow ? 1.6 : 1), slow };
  if (swing) anim.swing = Math.max(swing, anim.t0 - 400);
  ch.lastBall.disp = disp; ch.lastBall.shotD = anim.D; ch.lastBall.sAnim = { ...anim };
  show('#tapzone', false);
  if (slow) { $('#perfectTag').textContent = 'PERFECT TIMING!'; show('#perfectTag'); flash(); }
  if (r.how === 'bowled' || r.how === 'lbw') { if (ar) ar.hideBatStumps = true; }
  if (r.chance) { catchGame(r).then(caught => { match.settleCatch(r, caught); ch.lastBall.disp = { ...r }; ch.lastBall.sAnim.r = { ...r }; commitShow(r, 300); }); return; }
  commitShow(r, anim.D * 0.85);
}
function commitShow(r, delay) {
  match.commit(r); powers();
  if (!r.extra) { if (r.out) { pw.fire = 0; pw.dots = 0; } else if (r.runs > 0) { pw.fire++; pw.dots = 0; } else { pw.dots++; pw.fire = 0; } }
  setTimeout(() => showResult(r), delay);
}
// ---------- v2.1 find the catch: the fielding player has to tap the ball in the air ----------
function catchGame(r) {
  return new Promise(res => {
    phase = 'catch'; const t0 = performance.now(), D = anim.D * 0.92, fielder = match.names[match.inn.bowl];
    const ring = $('#catchRing'), txt = $('#catchTxt'); show('#catchzone');
    txt.innerHTML = solo() ? `CATCH CHANCE AT ${escapeHtml(r.zone.toUpperCase())}!` : `${escapeHtml(fielder.toUpperCase())}: CATCH IT!<small>Tap the ball before it lands</small>`;
    sfx.drumroll(0.9); let done = false;
    const end = caught => { if (done) return; done = true; $('#catchzone').removeEventListener('pointerdown', tap); show('#catchzone', false);
      $('#perfectTag').textContent = caught ? 'TAKEN!' : 'DROPPED!'; show('#perfectTag'); if (caught) sfx.slam(); else sfx.groan(); res(caught); };
    const tap = e => { const b = ballScreen(); const near = !b || Math.hypot(e.clientX - b[0], e.clientY - b[1]) < 95; if (near) end(true); else { ring.classList.remove('miss'); void ring.offsetWidth; ring.classList.add('miss'); } };
    if (!solo()) $('#catchzone').addEventListener('pointerdown', tap);
    else setTimeout(() => end(Math.random() < Math.min(0.85, 0.6 + 0.05 * match.over)), D * (0.55 + Math.random() * 0.35));
    (function loop() { if (done) return; const b = ballScreen(), k = (performance.now() - t0) / D;
      if (b) { ring.style.left = b[0] + 'px'; ring.style.top = b[1] + 'px'; ring.style.transform = `translate(-50%,-50%) scale(${1.6 - k * 0.9})`; }
      if (k >= 1) end(false); else requestAnimationFrame(loop); })();
  });
}
// ---------- result + effects ----------
function flash() { const f = $('#flash'); f.hidden = true; void f.offsetWidth; f.hidden = false; setTimeout(() => f.hidden = true, 400); }
function shake() { const u = $('#ui'); u.classList.remove('shake'); void u.offsetWidth; u.classList.add('shake'); setTimeout(() => u.classList.remove('shake'), 600); }
function petals(n = 40) {
  const fx = $('#fx'), cols = ['#F7C51E', '#F2711C', '#D62828', '#E8338B', '#FAF4E6'];
  for (let i = 0; i < n; i++) { const p = document.createElement('i'); p.style.left = '50%'; p.style.top = '32%'; p.style.background = cols[i % cols.length];
    p.style.setProperty('--dx', (Math.random() - 0.5) * 110 + 'vw'); p.style.setProperty('--dy', (Math.random() * 70 - 15) + 'vh'); p.style.setProperty('--r', (Math.random() * 720 - 360) + 'deg');
    p.style.animationDelay = Math.random() * 0.15 + 's'; fx.appendChild(p); setTimeout(() => p.remove(), 2200); }
}
function crack() { // cracked glass across the screen, from where the ball hit
  const svg = $('#crack'), cx = 30 + Math.random() * 40, cy = 25 + Math.random() * 30; let d = '';
  for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2 + Math.random() * 0.3; let x = cx, y = cy; d += `M${cx},${cy} `;
    for (let k = 0; k < 4; k++) { x += Math.cos(a + (Math.random() - 0.5) * 0.6) * (6 + Math.random() * 10); y += Math.sin(a + (Math.random() - 0.5) * 0.6) * (6 + Math.random() * 10); d += `L${x.toFixed(1)},${y.toFixed(1)} `; } }
  for (const r of [4, 9]) d += `M${cx + r},${cy} A${r},${r} 0 1,1 ${cx + r - 0.1},${cy} `;
  svg.innerHTML = `<path d="${d}" fill="none" stroke="#fff" stroke-width="0.35" opacity=".95"/><path d="${d}" fill="none" stroke="#000" stroke-width="0.12" opacity=".5"/>`;
  show('#crack');
}
function showResult(r) {
  phase = 'result'; showField = true; updateScore(); show('#perfectTag', false); $('#perfectTag').textContent = 'PERFECT TIMING!';
  const C = CALL[opts.lang] || CALL.ro;
  const big = r.out ? (r.how === 'window' ? C.window : r.how === 'bowled' ? C.bowled : r.how === 'lbw' ? C.lbw : C.catch)
            : r.extra ? C.wide : r.dropped ? C.drop : r.runs === 6 ? C.six : r.runs === 4 ? C.four : r.runs === 0 ? C.dot : C.run(r.runs);
  const c = $('#callout'); c.textContent = big; c.classList.toggle('out', r.out); c.hidden = true; void c.offsetWidth; c.hidden = false;
  // feel
  if (r.runs === 6) { petals(36); sfx.six(); sfx.crowd(1.4); flash(); }
  else if (r.runs === 4) { petals(18); sfx.four(); sfx.crowd(1); }
  else if (r.out) { dadiAt = performance.now() + 150; shake(); show('#sticker'); if (r.how === 'window') { crack(); sfx.glass(); setTimeout(() => sfx.groan(), 500); } else sfx.groan(); }
  else if (r.runs === 0) sfx.thud(); else sfx.pop();
  if (navigator.vibrate) navigator.vibrate(r.out ? [90, 60, 90] : r.runs >= 4 ? 150 : 30);
  say(r.key);
  if (r.out) say('OUT_CALL', true);
  if (isCh()) {
    const R = match.inn.runs; ch.streak = r.runs > 0 ? ch.streak + 1 : 0; ch.bestStreak = Math.max(ch.bestStreak, ch.streak); updateScore();
    if (!ch.beat && ch.best.runs > 0 && R > ch.best.runs) { ch.beat = true; $('#perfectTag').textContent = 'NEW BEST!'; show('#perfectTag'); sfx.fanfare(); petals(30); }
    else if ([25, 50, 100].some(m => R >= m && R - r.runs < m)) { $('#perfectTag').textContent = R >= 100 ? 'HUNDRED!' : R >= 50 ? 'FIFTY!' : '25 UP!'; show('#perfectTag'); sfx.fanfare(); }
  }
  $('#comm').innerHTML += `<div style="font:12px Bungee;color:#F7C51E;margin-top:3px">${r.shot.toUpperCase()} vs ${DNAME(r.delivery).toUpperCase()} · ${r.extra ? 'WIDE, BOWL AGAIN' : r.timing.toUpperCase()}${r.dt != null && Math.abs(r.dt) < 2000 ? ` (${r.dt > 0 ? '+' : ''}${Math.round(r.dt)} ms)` : r.dt == null ? ' (NO SHOT)' : ''}${r.fielded ? ' · FIELDER AT ' + r.zone.toUpperCase() : ''}</div>`;
  if (pw.fire === 3 && r.runs > 0 && !r.extra) { $('#perfectTag').textContent = '🔥 ON FIRE! TIMING GETS EASIER'; show('#perfectTag'); sfx.fanfare(); }
  else if (pw.dots === 3 && !r.out) { $('#perfectTag').textContent = '😰 PRESSURE! TIMING GETS HARDER'; show('#perfectTag'); }
  lastResult = r; resultButtons(r);
}
let lastResult = null;
function resultButtons(r) {
  const canReview = r.out && r.how !== 'window' && !r.overturned && pw.review > 0;
  show('#reviewBtn', canReview); if (canReview) $('#reviewBtn').textContent = `☝️ DADI REVIEW ×${pw.review}`;
  show('#replayBtn', !!(r.runs >= 4 || r.out || r.caughtTry || r.overturned));
  show('#resultBtns');
  clearTimeout(autoTimer); autoTimer = setTimeout(next, canReview ? 7000 : r.out || r.runs >= 4 ? 4200 : 2800);   // move on automatically (tap anywhere to go now)
}
// ---------- v2.2 Dadi's review: once per innings the batting side can challenge an out ----------
$('#reviewBtn').onclick = async e => {
  e.stopPropagation(); const r = lastResult; if (!r || phase !== 'result' || !pw.review) return;
  clearTimeout(autoTimer); pw.review--; phase = 'review'; show('#resultBtns,#callout,#sticker,#comm', false);
  $('#reviewTxt').innerHTML = 'DADI IS CHECKING…<small>☝️ the umpire\'s final word</small>'; show('#reviewCard'); sfx.drumroll(1.6); sfx.heartbeat(3, 0.5);
  await wait(2000);
  const p = r.how === 'caught' ? 0.3 : r.timing === 'Early' || Math.abs(r.dt || 999) < 200 ? 0.5 : 0.4, ok = Math.random() < p;
  if (ok) { match.overturn(r); $('#reviewTxt').innerHTML = 'NOT OUT!<small>Dadi has spoken. Keep batting!</small>'; sfx.crowd(1.3); petals(24); say('NOT_OUT'); if (ar) ar.hideBatStumps = false; dadiAt = 0; }
  else { $('#reviewTxt').innerHTML = 'OUT STANDS!<small>Chalo, bahar!</small>'; sfx.groan(); say('OUT_CALL'); }
  updateScore(); await wait(1600); show('#reviewCard', false);
  phase = 'result'; resultButtons({ ...r, overturned: true });
};
// ---------- v2.2 slow-motion replay you can walk around in AR ----------
$('#replayBtn').onclick = async e => {
  e.stopPropagation(); if (phase !== 'result' || !ch.lastBall) return; clearTimeout(autoTimer);
  $('#replayTag').innerHTML = ar ? '<i></i>REPLAY · WALK AROUND THE TABLE' : '<i></i>REPLAY · SLOW-MO';
  const keep = [...document.querySelectorAll('#callout,#comm,#sticker,#crack,#perfectTag')].filter(n => !n.hidden);
  await replay(2.4); keep.forEach(n => n.hidden = false); phase = 'result'; resultButtons(lastResult);
};
function next() {
  if (phase !== 'result') return; clearTimeout(autoTimer);
  anim = null; showField = false; dadiAt = 0; show('#callout,#comm,#resultBtns,#sticker,#crack,#perfectTag', false); if (ar) ar.hideBatStumps = false;
  if (match.phase === 'roll') beginBall();
  else if (match.phase === 'field') beginOver();
  else if (match.phase === 'inningsBreak') overlay('INNINGS BREAK', `${match.names[match.inn.bat]} scored ${match.scoreText()}. ${match.names[match.inn.bowl]} needs ${match.inn.runs + 1} to win. Pass the phone!`, 'START CHASE', () => { match.startNextInnings(); beginOver(); });
  else if (match.phase === 'superOver') { say('SUPER_OVER'); sfx.drumroll(1.2); sfx.cooker(); overlay('SUPER OVER!', 'Scores are level. One over, one wicket each.', 'PLAY SUPER OVER', () => { match.startNextInnings(); beginOver(); }); }
  else if (match.phase === 'matchEnd') endMatch();
}
$('#nextBtn').onclick = next;
$('#ui').addEventListener('pointerdown', e => { if (phase === 'result' && !e.target.closest('button')) next(); });
function overlay(title, txt, btn, fn, home = false, html = false) {
  phase = 'overlay'; $('#ovTitle').textContent = title; $('#ovTxt')[html ? 'innerHTML' : 'textContent'] = txt; $('#ovBtn').textContent = btn; show('#ovHome', home); show('#ovShare', html && isCh());
  $('#ovBtn').onclick = () => { show('#overlay', false); fn(); }; show('#overlay');
}
$('#ovHome').onclick = () => goHome();
function endMatch() {
  if (isCh()) { challengeEnd(); return; }
  const w = match.winner, n = match.innings.length, a = match.innings[n - 2], b = match.innings[n - 1];
  const txt = w < 0 ? `It's a tie! ${a.runs} each.` : `${match.names[w]} wins! ${match.names[a.bat]} ${a.runs}/${a.wkts} · ${match.names[b.bat]} ${b.runs}/${b.wkts}`;
  say(match.mode === 'practice' && w !== 0 ? 'LOSE' : 'WIN'); sfx.fanfare(); sfx.crowd(1.5, 3); petals(50);
  overlay(w < 0 ? 'TIE!' : 'MOHALLA CHAMPION!', txt, 'REMATCH', () => startGame(), true);
}
// this over's balls, wides included (a wide doesn't count as one of the six)
function overLog(I) {
  const legal = I.balls % 6 === 0 && I.balls > 0 && phase === 'result' ? 6 : I.balls % 6, out = [];
  let n = 0; for (let k = I.log.length - 1; k >= 0; k--) { const r = I.log[k]; if (!r.extra) { if (n >= legal) break; n++; } out.unshift(r); }
  return { list: out, legal };
}
const ballChip = r => r.extra ? '<i class="br">wd</i>' : r.out ? '<i class="bw">W</i>' : `<i class="b${r.runs >= 6 ? 6 : r.runs >= 4 ? 4 : r.runs ? 'r' : 0}">${r.runs ? r.runs : '•'}</i>`;
function updateScore() {
  $('#score').hidden = !(match && match.inn) || phase === 'home';
  if (isCh() && match.inn) { scoreChallenge(); return; }
  if (!match || !match.inn) { ['#sTeam', '#sRuns', '#sOvers', '#sOther', '#sTarget', '#sBalls', '#sCond'].forEach(s => $(s).textContent = ''); return; }
  const I = match.inn, n = match.innings.length, prev = n > 1 ? match.innings[n - 2] : null;
  $('#sTeam').textContent = match.names[I.bat].toUpperCase(); $('#sRuns').textContent = match.scoreText(); $('#sOvers').textContent = `${match.oversText()}/${I.overs} ov`;
  // second line: the other side's score once they've batted, else who's bowling
  $('#sOther').textContent = prev && I.target ? `${match.names[prev.bat]} ${prev.runs}/${prev.wkts}` : match.mode === 'practice' ? '' : `bowler: ${match.names[I.bowl]}`;
  const left = I.overs * 6 - I.balls, need = I.target ? Math.max(0, I.target - I.runs) : 0;
  $('#sTarget').textContent = I.target ? `NEED ${need} OFF ${left} BALL${left === 1 ? '' : 'S'}` : (match.innings.length === 1 ? '1ST INNINGS' : '');
  $('#sTarget').classList.toggle('hot', !!I.target && left <= 6 && need > 0);
  // this over, ball by ball
  const ol = overLog(I);
  $('#sBalls').innerHTML = ol.list.map(ballChip).join('') + '<i class="e"></i>'.repeat(Math.max(0, 6 - ol.legal));
  powers(); const st = pw.fire >= 3 ? ' · 🔥 ON FIRE' : pw.dots >= 3 ? ' · 😰 PRESSURE' : '';
  $('#sCond').textContent = `${PITCH_NAME[match.cond.pitch]} · ${match.cond.light === 'Floodlights' ? 'DAY-NIGHT' : 'DAY'} · ${I.wickets - I.wkts} WKT${I.wickets - I.wkts === 1 ? '' : 'S'} LEFT${st}`;
}
function scoreChallenge() {
  const I = match.inn, R = I.runs, B = ch.best.runs;
  $('#sTeam').textContent = match.names[0].toUpperCase(); $('#sRuns').textContent = R; $('#sOvers').textContent = `(${I.balls} ball${I.balls === 1 ? '' : 's'})`;
  $('#sOther').textContent = B ? `best: ${B}` : 'first try: set a best!';
  const need = B - R + 1;
  $('#sTarget').textContent = !B ? 'GULLY CHALLENGE' : ch.beat ? 'NEW BEST! KEEP GOING' : `${need} TO BEAT YOUR BEST`;
  $('#sTarget').classList.toggle('hot', !!B && !ch.beat && need <= 6);
  const ol = overLog(I);
  $('#sBalls').innerHTML = ol.list.map(ballChip).join('') + '<i class="e"></i>'.repeat(Math.max(0, 6 - ol.legal));
  $('#sCond').textContent = `LEVEL ${match.over + 1} · ${match.fielders} FIELDERS${ch.streak >= 2 ? ` · STREAK ${ch.streak}` : ''}`;
}
// ---------- challenge end: instant replay, best score, share ----------
async function replay(slowK = 2.5) {
  const L = ch.lastBall; if (!L || !L.dAnim || !L.sAnim) return;
  phase = 'replay'; hideAll(); showField = true; if (ar) ar.hideBatStumps = false;
  const dA = L.dAnim, sA = L.sAnim, S = (dA.runStart ?? dA.t0 - 800) - 200, E = sA.t0 + sA.D + 600, shotAt = sA.t0;
  const r = L.r, wickets = r.how === 'bowled' || r.how === 'lbw';
  const setAt = t => { anim = t < shotAt ? dA : sA; if (ar) ar.hideBatStumps = wickets && t >= shotAt; dadiAt = r.out ? shotAt + 900 : 0; };
  const run = (from, to, k, ms) => new Promise(res => {
    vclock = { t0: from, r0: performance.now(), k }; let lastT = from;
    (function loop() { const t = tNow(), past = k > 0 ? t >= to : t <= to;
      if (k > 0) { if (lastT < dA.t0 && t >= dA.t0) sfx.whoosh(); if (lastT < shotAt && t >= shotAt) { if (wickets) sfx.stumps(); else if (r.how === 'window') sfx.glass(); else if (r.runs > 0 || r.caughtTry) sfx.bat(r.timing === 'Perfect'); } }
      lastT = t; setAt(past ? to : t);
      if (past) { res(); return; } requestAnimationFrame(loop); })();
  });
  // 1) quick rewind, back to the run-up
  $('#replayTag').innerHTML = '<i></i>◀◀ REWIND'; show('#replayTag,#rewindFx'); sfx.rewind(0.9);
  await run(E, S, -(E - S) / 900, 900);
  show('#rewindFx', false); await wait(250);
  // 2) the whole ball again, slowly: run-up, release, shot, fielders, celebration
  $('#replayTag').innerHTML = ar ? '<i></i>SLOW-MO · WALK AROUND THE TABLE' : '<i></i>SLOW-MO REPLAY';
  await run(S, E, 1 / slowK, 0);
  vclock = null; await wait(300); show('#replayTag', false);
}
async function challengeEnd() {
  await replay();
  const I = match.inn, R = I.runs, old = ch.best.runs, isNew = R > old;
  if (isNew) { ch.best = { runs: R, balls: I.balls, name: match.names[0] }; saveBest(); }
  anim = null; showField = false; dadiAt = 0; if (ar) ar.hideBatStumps = false;
  if (isNew) { sfx.fanfare(); sfx.crowd(1.5, 3); petals(50); say('WIN'); } else say('LOSE');
  const how = { caught: 'catch out', 'caught behind': 'catch out (edge)', bowled: 'clean bowled', lbw: 'LBW', window: 'window broken' }[I.log[I.log.length - 1].how] || 'out';
  overlay(isNew ? (old ? 'NEW BEST!' : 'FIRST BEST SET!') : 'OUT!',
    `<b>${R} off ${I.balls}</b>${escapeHtml(match.names[0])}, ${how} in level ${match.over + 1}. Longest streak: ${ch.bestStreak}.<br>${isNew ? (old ? `Old best was ${old}.` : 'Now beat it!') : `Your best is still ${ch.best.runs}. ${ch.best.runs - R + 1} more next time!`}`,
    'PLAY AGAIN', () => startGame(), true, true);
}
async function shareCard() {
  const I = match.inn, R = I.runs, name = match.names[0], url = location.origin + location.pathname.replace(/[^/]*$/, '');
  try { await document.fonts.load('80px Bungee'); } catch (e) {}
  const c = document.createElement('canvas'); c.width = 1080; c.height = 1080; const g = c.getContext('2d');
  g.fillStyle = '#F7C51E'; g.fillRect(0, 0, 1080, 1080);
  const cols = ['#D62828', '#F2711C', '#E8338B', '#1F6FB2', '#5DB33B'];
  for (let i = 0; i < 36; i++) { g.fillStyle = cols[i % 5]; g.fillRect(i * 30, 0, 30, 34); g.fillRect(i * 30, 1046, 30, 34); }
  g.fillStyle = '#2B2B2B'; g.textAlign = 'center';
  g.font = '92px Bungee'; g.fillText('DABBA CRICKET', 540, 170);
  g.font = '40px Bungee'; g.fillText('GULLY CHALLENGE', 540, 240);
  g.font = '48px Bungee'; g.fillText(name.toUpperCase() + ' SCORED', 540, 380);
  g.font = '300px Bungee'; g.fillStyle = '#D62828'; g.fillText(String(R), 540, 650); g.fillStyle = '#2B2B2B';
  g.font = '44px Bungee'; g.fillText(`OFF ${I.balls} BALLS · LEVEL ${match.over + 1}`, 540, 740);
  g.font = '60px Bungee'; g.fillText('CAN YOU BEAT ME?', 540, 880);
  g.font = '30px sans-serif'; g.fillText(url.replace(/^https?:\/\//, ''), 540, 960);
  window.__shareCard = c.toDataURL('image/png');
  const text = `I scored ${R} off ${I.balls} balls in Dabba Cricket's Gully Challenge! Can you beat me? ${url}`;
  const blob = await new Promise(r => c.toBlob(r, 'image/png'));
  try {
    const file = new File([blob], 'dabba-cricket-challenge.png', { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text }); return; }
    if (navigator.share) { await navigator.share({ text }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
}
$('#ovShare').onclick = () => shareCard();
// Indian TV / gully words for the big result text, per commentary language
const CALL = {
  ro: { drop: 'CATCH TAPKA! 1 RUN', wide: 'WIDE! +1', six: 'CHHAKKA!', four: 'CHAUKA!', catch: 'CATCH OUT!', bowled: 'CLEAN BOWLED!', lbw: 'LBW OUT!', window: 'KHIDKI TOOTI! OUT!', dot: 'DOT BALL', run: n => `${n} RUN${n > 1 ? 'S' : ''}` },
  en: { drop: 'DROPPED! 1 RUN', wide: 'WIDE! +1', six: 'SIX!', four: 'FOUR!', catch: 'CATCH OUT!', bowled: 'CLEAN BOWLED!', lbw: 'LBW OUT!', window: 'WINDOW BROKEN! OUT!', dot: 'DOT BALL', run: n => `${n} RUN${n > 1 ? 'S' : ''}` },
  hi: { drop: 'कैच छूटा! 1 रन', wide: 'वाइड! +1', six: 'छक्का!', four: 'चौका!', catch: 'कैच आउट!', bowled: 'क्लीन बोल्ड!', lbw: 'LBW आउट!', window: 'खिड़की टूटी! आउट!', dot: 'डॉट बॉल', run: n => `${n} रन` },
};
const PITCH_NAME = { Dusty: 'DRY TURNER', Green: 'GREEN TOP', Flat: 'FLAT TRACK' };

// ---------- 2D view (no AR) ----------
const F2 = { mid: [0, 0, 0], fwd: [1, 0, 0], side: [0, 1, 0], up: [0, 0, 1], len: 0.30 };
function draw2d() {
  if (!view2d) return;
  const c = $('#view2d'), dpr = devicePixelRatio || 1, W = c.clientWidth, H = c.clientHeight;
  if (c.width !== W * dpr) { c.width = W * dpr; c.height = H * dpr; }
  const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  const sc = Math.min(W / 0.75, H / 0.75), cx = W / 2, cy = H * 0.52;
  const pr = p => [cx - p[1] * sc, cy - p[0] * sc - p[2] * sc * 1.3];
  g.fillStyle = '#5DB33B'; g.beginPath(); g.arc(cx, cy + 0.12 * sc, 0.5 * sc, 0, 7); g.fill();
  const L = F2.len / 2, w = 0.035, q = [[-L, -w, 0], [-L, w, 0], [L, w, 0], [L, -w, 0]].map(pr);
  g.fillStyle = '#dec480'; g.strokeStyle = '#2B2B2B'; g.lineWidth = 3; g.beginPath(); q.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.closePath(); g.fill(); g.stroke();
  const now = tNow(), fallen = anim && anim.type === 'shot' && (anim.r.how === 'bowled' || anim.r.how === 'lbw') ? Math.min(1, (now - anim.t0) / 600) : 0;
  g.fillStyle = '#F7C51E'; for (const e of [-1, 1]) for (const k of [-0.009, 0, 0.009]) { const [x, y] = pr([e * (L - 0.006), k, 0]);
    if (e < 0 && fallen) { g.save(); g.translate(x, y); g.rotate(fallen * (1.2 + k * 40)); g.fillRect(-2, -14, 4, 14); g.restore(); } else g.fillRect(x - 2, y - 14, 4, 14); }
  const ps = pstate();
  if (ps.fielders) for (const z of match.inn.field) { const a = ZONE_ANGLE[z] * Math.PI / 180, [x, y] = pr([-L + 0.03 + Math.cos(a) * 0.26, Math.sin(a) * 0.26, 0]);
    g.fillStyle = '#0004'; g.beginPath(); g.ellipse(x, y, 12, 4, 0, 0, 7); g.fill(); g.fillStyle = '#fff'; g.font = '11px Baloo'; g.textAlign = 'center'; g.fillText(z, x, y + 15); g.textAlign = 'left'; }
  if (cast) {                                                    // 3D characters: soft shadows here, bodies from three.js
    const list = puppetList(F2, ps);
    for (const p of list) { const [gx, gy] = pr(p.ground), wp = p.h * sc * 0.55, al = 0.28 * (1 - Math.min(0.6, (p.lift || 0) / 0.025)); g.fillStyle = `rgba(0,0,0,${al})`; g.beginPath(); g.ellipse(gx, gy, wp * 0.5, wp * 0.16, 0, 0, 7); g.fill(); }
    try { cast.update(F2, list, now, [-2, 0, 2]); g.drawImage(cast.render2d(W, H, dpr, sc, cx, cy), 0, 0, W, H); }
    catch (e) { console.warn('3D characters failed, back to paper puppets', e); cast = null; }
  } else for (const p of puppetList(F2, ps).sort((m, n) => m.base[0] < n.base[0] ? 1 : -1)) {   // far end first
    const im = pupImg[p.name]; if (!im || !im.complete || !im.naturalWidth) continue;
    const [gx, gy] = pr(p.ground), [x, y] = pr(p.base), hp = p.h * sc * 1.3, wp = hp * im.naturalWidth / im.naturalHeight, sy = p.sy ?? 1;
    const al = 0.28 * (1 - Math.min(0.6, (p.lift || 0) / 0.025)); g.fillStyle = `rgba(0,0,0,${al})`; g.beginPath(); g.ellipse(gx, gy, wp * 0.4, wp * 0.12, 0, 0, 7); g.fill();
    g.save(); g.translate(x, y); g.rotate(-(p.tilt || 0)); g.transform(1, 0, -(p.bend || 0) / p.h, 1, 0, 0); g.scale((p.sx ?? 1) * (2 - sy) * (p.flip ? -1 : 1), sy); g.drawImage(im, -wp / 2, -hp, wp, hp); g.restore();
  }
  let p = null, trail = [];
  if (anim && anim.type === 'delivery' && now >= anim.t0) p = deliveryPos(F2, anim.del, ease(anim.del, (now - anim.t0) / anim.D));
  if (anim && anim.type === 'shot') { const s = shotProgress(now); p = shotPos(F2, anim.r, s); if (anim.r.runs >= 4 || anim.r.out) for (let k = 1; k <= 6; k++) if (s - k * 0.03 > 0) trail.push(shotPos(F2, anim.r, s - k * 0.03)); }
  ball2d = null; if (p) { const [bx, by] = pr(p), rc = c.getBoundingClientRect(); ball2d = [bx + rc.left, by + rc.top]; }
  if (aimS) { const at = aimGeom(F2), [a, b2] = aimS.band, w = 0.03, u = aimS.stopped != null ? aimS.stopped : aimU(now - aimS.t0);
    const poly = (u0, u1, ww, col) => { const q = [[at(u0), -ww, 0], [at(u0), ww, 0], [at(u1), ww, 0], [at(u1), -ww, 0]].map(pr); g.fillStyle = col; g.beginPath(); q.forEach((pt, i) => i ? g.lineTo(...pt) : g.moveTo(...pt)); g.closePath(); g.fill(); };
    poly(a, b2, w, 'rgba(247,197,30,.6)'); poly(u - 0.012, u + 0.012, 0.036, 'rgba(214,40,40,.95)'); }
  trail.forEach((t, i) => { const [x, y] = pr(t); g.fillStyle = `rgba(247,197,30,${0.5 - i * 0.07})`; g.beginPath(); g.arc(x, y, 6 - i * 0.7, 0, 7); g.fill(); });
  if (p) { const sh = pr([p[0], p[1], 0]); g.fillStyle = '#0005'; g.beginPath(); g.ellipse(sh[0], sh[1], 7, 4, 0, 0, 7); g.fill();
    const [x, y] = pr(p); g.fillStyle = '#6cc63f'; g.strokeStyle = '#2B2B2B'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); g.stroke(); }
  requestAnimationFrame(draw2d);
}
window.__game = () => ({ phase, match, faces, anim });
