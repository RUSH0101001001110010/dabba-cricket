// Dabba Cricket: game rules and match state (pure logic, no UI). Based on the approved Phase 04 model.
export const SHOTS = ['Drive', 'Pull', 'Cut', 'Loft', 'Sweep', 'Block'];
export const DELS = ['Yorker', 'Bouncer', 'Spin', 'Slower', 'Wide line', 'Good length'];
const PACE = new Set(['Yorker', 'Bouncer', 'Good length']), SPIN = new Set(['Spin', 'Slower']);
// cell types: G<n> ground shot worth n, A aerial (catchable), E edge risk, D defended, W wicket attack
// v2.0 matchup table, built for DABBA REVEAL (both players secretly choose a face): every face beats some faces and loses to others.
// Balance checked by game-theory simulation (07./_working_files/v2_matchup): no face is dominant, every face is worth picking.
// cell types: H middled (batter read it), G<n> ground shot worth n, A aerial (catchable), E edge risk, D defended, W beaten, X wide (+1, re-bowl)
export const MATRIX = {
  Drive: ['H', 'D', 'E', 'E', 'E', 'D'],
  Pull: ['W', 'H', 'G1', 'G2', 'E', 'G1'],
  Cut: ['E', 'G4', 'W', 'G1', 'H', 'G2'],
  Loft: ['W', 'E', 'A', 'G2', 'G4', 'G2'],
  Sweep: ['W', 'E', 'G4', 'G2', 'D', 'E'],
  Block: ['D', 'D', 'D', 'E', 'X', 'D'],
};
// equilibrium bowling mix (used by the computer bowler) and batter payoff table (runs minus wicket cost), from the simulation
export const NASH_BOWL = [0.269, 0.067, 0.222, 0.2, 0.137, 0.104];
export const PAYOFF = [[3.85, 0.27, -2.13, -2.13, -2.13, 0.27], [-2.98, 3.85, 1.0, 2.0, -2.13, 1.0], [-2.13, 2.8, -2.98, 1.0, 3.85, 2.0],
  [-2.98, -2.13, -0.71, 2.0, 2.8, 2.0], [-2.98, -2.13, 2.8, 2.0, 0.27, -2.13], [0.27, 0.27, 0.27, -2.13, 1.0, 0.27]];
// what beats what, for the help card
export const COUNTERS = { Yorker: 'Drive', Bouncer: 'Pull, Cut', Spin: 'Sweep', Slower: 'Pull, Loft, Sweep', 'Wide line': 'Cut, Loft', 'Good length': 'Cut, Loft' };
// the verdict shown on the reveal card, before the timing decides the rest
export const VERDICT = { H: ['BATTER READ IT!', 'bat'], G: ['FAIR CONTEST', 'even'], A: ['UP IN THE AIR…', 'even'], D: ['SAFE SHOT', 'even'], E: ['BOWLER READ IT!', 'bowl'], W: ['BOWLER READ IT!', 'bowl'], X: ['WIDE LEFT ALONE', 'bat'] };
export const ZONES = ['Fine leg', 'Square leg', 'Midwicket', 'Long-on', 'Long-off', 'Cover', 'Point', 'Third man'];
export const SHOT_ZONE = { Drive: 'Cover', Pull: 'Midwicket', Cut: 'Point', Loft: 'Long-on', Sweep: 'Fine leg', Block: null };
// v2.0 swipe batting: swipe UP = straight zone, swipe SIDEWAYS = angled zone (lets the batter hit into a gap)
export const SHOT_ZONES = { Drive: ['Long-off', 'Cover'], Pull: ['Midwicket', 'Square leg'], Cut: ['Point', 'Third man'], Loft: ['Long-on', 'Midwicket'], Sweep: ['Square leg', 'Fine leg'], Block: [null, null] };
export const GROUNDS = { gully: { name: 'Gully lane', fielders: 3, window: true }, rooftop: { name: 'Rooftop', fielders: 3, window: false },
  maidan: { name: 'Maidan', fielders: 4, window: false }, stadium: { name: 'Stadium', fielders: 5, window: false, lights: true } };

// timing windows (ms either side of the ball reaching the bat)
const CELL_DIFFICULTY = { H: 1.0, G: 1.0, D: 0.9, A: 0.8, E: 0.65, W: 0.55, X: 1.0 };   // how hard this shot is against this ball
export function timingWindows(delivery, cond, easy = false, shot = null) {
  let perfect = 42, good = 115;
  if (shot) { const c = MATRIX[shot][DELS.indexOf(delivery)][0]; const k = CELL_DIFFICULTY[c] ?? 1; perfect *= k; good *= (0.5 + 0.5 * k); }
  const harder = (cond.pitch === 'Green' && PACE.has(delivery)) || (cond.pitch === 'Dusty' && SPIN.has(delivery));
  if (harder) { perfect *= 0.75; good *= 0.85; }
  if (cond.pitch === 'Flat') { perfect *= 1.2; good *= 1.1; }
  if (cond.light === 'Floodlights') perfect *= 0.9;
  if (easy) { perfect *= 1.5; good *= 1.3; }
  return { perfect, good };
}
export function classifyTap(dtMs, win) { // dt < 0 = early, > 0 = late; null = no tap (late)
  if (dtMs == null) return 'Late';
  const a = Math.abs(dtMs);
  if (a <= win.perfect) return 'Perfect';
  if (a <= win.good) return 'Good';
  return dtMs < 0 ? 'Early' : 'Late';
}

// resolve one ball -> {runs, out, how, cell, zone, fielded, key}
export function resolve(shot, delivery, timing, field, ground = 'gully', side = null) {
  const cell = MATRIX[shot][DELS.indexOf(delivery)], zone = side == null ? SHOT_ZONE[shot] : SHOT_ZONES[shot][side], fielded = !!zone && field.has(zone);
  const gullyWindow = GROUNDS[ground].window;
  let runs = 0, out = false, how = null;
  let extra = false, chance = false;   // chance = a catch is on: the fielding player has to take it (v2.1)
  if (cell === 'H') runs = { Perfect: 6, Good: 4, Early: 2, Late: 1 }[timing];
  else if (cell === 'X') { runs = 1; extra = true; }
  else if (cell[0] === 'G') {
    const n = +cell[1];
    runs = { Perfect: { 1: 2, 2: 4, 4: 4 }, Good: { 1: 1, 2: 2, 4: 4 }, Early: { 1: 0, 2: 1, 4: 1 }, Late: { 1: 0, 2: 0, 4: 1 } }[timing][n];
    if (timing !== 'Perfect' && fielded) runs = runs === 4 ? 2 : runs === 2 ? 1 : runs;
  } else if (cell === 'A') {
    if (timing === 'Perfect') runs = 6;
    else if (timing === 'Good') { if (fielded) chance = true; else runs = 4; }
    else if (timing === 'Early') { if (fielded) chance = true; else runs = 2; }   // mistimed early = skied to the fielder
    else if (gullyWindow && (shot === 'Pull' || shot === 'Loft')) { out = true; how = 'window'; }
    else if (fielded) chance = true; else runs = 1;
  } else if (cell === 'E') { ({ runs, out } = { Perfect: { runs: 2, out: false }, Good: { runs: 1, out: false }, Early: { runs: 0, out: false }, Late: { runs: 0, out: true } }[timing]); if (out) how = 'caught behind'; }
  else if (cell === 'D') runs = timing === 'Perfect' ? 1 : 0;
  else if (cell === 'W') { ({ runs, out } = { Perfect: { runs: 1, out: false }, Good: { runs: 0, out: false }, Early: { runs: 0, out: false }, Late: { runs: 0, out: true } }[timing]); if (out) how = delivery === 'Yorker' || delivery === 'Spin' ? 'bowled' : 'lbw'; }   // beaten: late = out
  const key = out ? (how === 'window' ? 'OUT_WINDOW' : how === 'caught' || how === 'caught behind' ? 'OUT_CAUGHT' : 'OUT_BOWLED')
            : extra ? 'WIDE' : runs === 6 ? 'SIX' : runs === 4 ? 'FOUR' : runs === 2 ? 'DOUBLE' : runs === 1 ? 'SINGLE' : 'DOT';
  return { runs, out, how, cell, zone, fielded, key: chance ? 'CHANCE' : key, shot, delivery, timing, extra, side, chance };
}

const rnd = a => a[Math.floor(Math.random() * a.length)];
export function randomConditions(ground = 'gully') {
  return { pitch: rnd(['Dusty', 'Green', 'Flat']), light: GROUNDS[ground].lights ? 'Floodlights' : rnd(['Day', 'Floodlights']) };
}
// 'computer captain' for the solo challenge: put fielders where this batsman has been scoring
export function smartField(n, log) {
  const w = {}; for (const r of log) { const z = SHOT_ZONE[r.shot]; if (z && r.runs > 0) w[z] = (w[z] || 0) + r.runs; }
  const hot = Object.keys(w).sort((a, b) => w[b] - w[a]).slice(0, Math.max(1, n - 1));
  const rest = ZONES.filter(z => !hot.includes(z)).sort(() => Math.random() - 0.5);
  return { field: new Set([...hot, ...rest].slice(0, n)), hot };
}
// computer bowler for solo modes: mixes the equilibrium with a counter to the batter's recent favourite shots
export function aiDelivery(log, level = 0) {
  const f = SHOTS.map(() => 1); for (const r of log.slice(-8)) f[SHOTS.indexOf(r.shot)] += 1.5;
  const t = f.reduce((a, b) => a + b, 0), adapt = Math.min(0.75, 0.35 + 0.08 * level);
  const pay = DELS.map((_, d) => f.reduce((a, w, s) => a + w / t * PAYOFF[s][d], 0));
  const lo = Math.min(...pay), sm = pay.map(p => Math.exp(-(p - lo) / 0.8)), ss = sm.reduce((a, b) => a + b, 0);
  const w = DELS.map((_, d) => (1 - adapt) * NASH_BOWL[d] + adapt * sm[d] / ss);
  let u = Math.random() * w.reduce((a, b) => a + b, 0); for (let d = 0; d < 6; d++) { u -= w[d]; if (u <= 0) return d; } return 5;
}
export function randomField(n) { const z = [...ZONES].sort(() => Math.random() - 0.5); return new Set(z.slice(0, n)); }

// ---------------- match ----------------
export class Match {
  constructor({ mode = 'vs', ground = 'gully', names = ['Player 1', 'Player 2'], overs = 2, wickets = 2 } = {}) {
    Object.assign(this, { mode, ground, names, overs, wickets });
    this.cond = randomConditions(ground);
    this.innings = []; this.phase = 'toss'; this.super = false; this.winner = null;
  }
  get inn() { return this.innings[this.innings.length - 1]; }
  get fielders() { // challenge: one more fielder every two overs, up to 5
    if (this.mode === 'challenge') return Math.min(5, GROUNDS[this.ground].fielders + Math.floor((this.inn ? this.inn.balls : 0) / 12));
    return GROUNDS[this.ground].fielders; }
  get over() { return this.inn ? Math.floor(this.inn.balls / 6) : 0; }
  toss(batFirst) { // batFirst = index of the player who bats first
    this.innings.push(this.newInnings(batFirst)); this.phase = 'field'; return this;
  }
  newInnings(bat, overs = this.overs, wickets = this.wickets) {
    return { bat, bowl: 1 - bat, runs: 0, wkts: 0, balls: 0, overs, wickets, log: [], field: new Set(), rerolls: { bat: 1, bowl: 1 },
      target: null };
  }
  setField(zones) { this.inn.field = new Set(zones); this.phase = 'roll'; }
  autoField() { this.setField(randomField(this.fielders)); }
  useReroll(side) { if (this.inn.rerolls[side] > 0) { this.inn.rerolls[side]--; return true; } return false; }
  // v2.1: ball() works the ball out without scoring it, so a catch or a review can change it; commit() scores it
  playBall(shotIdx, delIdx, timing, side = null) { const r = this.ball(shotIdx, delIdx, timing, side); if (r.chance) this.settleCatch(r, Math.random() < 0.6); return this.commit(r); }
  ball(shotIdx, delIdx, timing, side = null) { return resolve(SHOTS[shotIdx], DELS[delIdx], timing, this.inn.field, this.ground, side); }
  settleCatch(r, caught) {
    r.chance = false; r.caughtTry = true;
    if (caught) { r.out = true; r.how = 'caught'; r.runs = 0; r.key = 'OUT_CAUGHT'; } else { r.dropped = true; r.runs = 1; r.key = 'SINGLE'; }
    return r;
  }
  commit(r) {
    const I = this.inn; this._snap = { winner: this.winner, sup: this.super };
    I.runs += r.runs; if (r.out) I.wkts++; if (!r.extra) I.balls++; I.log.push(r);   // a wide is bowled again
    r.overBall = `${Math.floor(Math.max(0, I.balls - 1) / 6)}.${(Math.max(0, I.balls - 1) % 6) + 1}`;
    r.inningsOver = I.wkts >= I.wickets || I.balls >= I.overs * 6 || (I.target != null && I.runs >= I.target);
    r.overDone = !r.inningsOver && !r.extra && I.balls % 6 === 0;
    if (r.overDone) I.rerolls = { bat: 1, bowl: 1 };
    this.phase = r.inningsOver ? 'inningsEnd' : r.overDone ? 'field' : 'roll';
    if (r.inningsOver) this.endInnings();
    return r;
  }
  // Dadi's review: the last out is overturned (only before the next ball)
  overturn(r) {
    const I = this.inn; if (!r.out) return r;
    I.wkts--; r.out = false; r.how = null; r.key = 'NOT_OUT'; r.overturned = true;
    this.winner = this._snap ? this._snap.winner : null; this.super = this._snap ? this._snap.sup : false;
    r.inningsOver = I.balls >= I.overs * 6 || (I.target != null && I.runs >= I.target);
    r.overDone = !r.inningsOver && !r.extra && I.balls % 6 === 0;
    this.phase = r.inningsOver ? 'inningsEnd' : r.overDone ? 'field' : 'roll';
    if (r.inningsOver) this.endInnings();
    return r;
  }
  endInnings() {
    if (this.mode === 'challenge') { this.phase = 'matchEnd'; return; }
    const n = this.innings.length;
    if (n % 2 === 1) { this.phase = 'inningsBreak'; return; }
    const a = this.innings[n - 2], b = this.innings[n - 1];
    if (b.runs > a.runs) this.winner = b.bat; else if (a.runs > b.runs) this.winner = a.bat;
    else if (this.mode === 'vs') { this.phase = 'superOver'; this.super = true; return; }
    else this.winner = -1;
    this.phase = 'matchEnd';
  }
  startNextInnings() {
    const n = this.innings.length, prev = this.inn;
    if (this.phase === 'superOver') {         // the side that batted second bats first in the super over
      const I = this.newInnings(prev.bat, 1, 1); I.target = null; this.innings.push(I);
    } else {
      const I = this.newInnings(prev.bowl, prev.overs, prev.wickets); I.target = prev.runs + 1; this.innings.push(I);
    }
    this.phase = 'field';
  }
  scoreText(I = this.inn) { return `${I.runs}/${I.wkts}`; }
  oversText(I = this.inn) { return `${Math.floor(I.balls / 6)}.${I.balls % 6}`; }
}
