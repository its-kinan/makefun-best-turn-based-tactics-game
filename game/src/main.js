// Ashen Banner — game controller. Owns state, input, turn flow, enemy phase
// animation and all DOM panels; rules live in engine.js, drawing in render.js.
import { W, H, TERRAIN, CLASSES, SQUAD, MAPS } from './data.js';
import { makeRng } from './rng.js';
import {
  key, manhattan, parseMap, makeUnit, unitAt, reachable, attackTilesFrom,
  threatTiles, foeReach, forecast, strike, planEnemy,
} from './engine.js';
import { TILE, drawScene, drawTitleArt } from './render.js';
import { sound } from './audio.js';

const $ = (id) => document.getElementById(id);
const canvas = $('board');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);

const S = {
  seed: 0, rng: null, mapIndex: 0, grid: [], units: [],
  phase: 'title', round: 1, totalRounds: 0,
  selected: null, mode: 'idle', reach: null, targets: null, targetKind: null,
  hover: null, cursor: { x: 1, y: 4 }, cursorActive: false,
  threatOn: false, threat: null, foeInfo: null, inspected: null,
  floats: [], projectiles: [], pathPreview: null, blastPreview: null,
  busy: false, gen: 0, battleStartHp: {}, overlayMode: null,
};

const heroes = () => S.units.filter((u) => u.side === 'player');
const foes = () => S.units.filter((u) => u.side === 'enemy');
const alive = (list) => list.filter((u) => u.hp > 0 && !u.dead);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- setup
function setSeed(seed) {
  S.seed = seed >>> 0;
  $('seedVal').textContent = String(S.seed);
  drawTitleArt($('titleArt'), S.seed);
}

function startBattle(mapIndex, carryHp) {
  const def = MAPS[mapIndex];
  S.mapIndex = mapIndex;
  S.grid = parseMap(def);
  S.round = 1;
  S.selected = null; S.mode = 'idle'; S.reach = null; S.targets = null;
  S.foeInfo = null; S.inspected = null; S.floats = []; S.projectiles = [];
  S.busy = false; S.gen++;
  // one RNG stream per battle, derived from the campaign seed: restarting a
  // battle replays its rolls exactly
  S.rng = makeRng((S.seed ^ Math.imul(mapIndex + 1, 0x27d4eb2f)) >>> 0);
  let id = 1;
  S.units = SQUAD.map((s, i) => {
    const u = makeUnit(id++, s.cls, s.name, 'player', def.start[i][0], def.start[i][1]);
    if (carryHp && carryHp[s.name] != null) u.hp = Math.min(u.maxHp, carryHp[s.name]);
    return u;
  });
  for (const [cls, x, y] of def.foes) {
    S.units.push(makeUnit(id++, cls, CLASSES[cls].label, 'enemy', x, y));
  }
  S.battleStartHp = Object.fromEntries(heroes().map((u) => [u.name, u.hp]));
  S.phase = 'player';
  $('log').innerHTML = '';
  log(`Battle ${mapIndex + 1} of 3 — ${def.name}.`, 'sys');
  log(def.briefing);
  log(`Par: ${def.par} rounds. Rout all ${def.foes.length} foes.`);
  refreshThreat();
  banner(def.name);
  selectUnit(alive(heroes())[0]);
  updatePanel();
}

function newCampaign(seed) {
  setSeed(seed);
  S.totalRounds = 0;
  $('titleOverlay').classList.add('hidden');
  $('endOverlay').classList.add('hidden');
  startBattle(0, null);
}

function banner(text) {
  const b = $('banner');
  b.textContent = text;
  b.classList.add('show');
  setTimeout(() => b.classList.remove('show'), 1400);
}

function log(text, cls = '') {
  const el = $('log');
  const div = document.createElement('div');
  if (cls) div.className = cls;
  div.textContent = text;
  el.appendChild(div);
  el.scrollTop = el.scrollHeight;
}

// ---------------------------------------------------------------- selection
function refreshThreat() {
  S.threat = S.threatOn ? threatTiles(S.grid, S.units) : null;
  $('btnThreat').classList.toggle('toggled', S.threatOn);
}

function attackTargets(u) {
  const out = new Set();
  for (const t of attackTilesFrom(u)) {
    const v = unitAt(S.units, t.x, t.y);
    if (v && v.side === 'enemy') out.add(key(t.x, t.y));
  }
  return out;
}

function selectUnit(u) {
  if (!u) return;
  S.selected = u;
  S.inspected = null; S.foeInfo = null;
  S.targetKind = null;
  if (u.moved) {
    S.mode = 'moved'; S.reach = null;
  } else {
    S.mode = 'idle';
    S.reach = reachable(S.grid, S.units, u);
  }
  S.targets = attackTargets(u);
  S.cursor = { x: u.x, y: u.y };
  sound.select();
  updatePanel();
}

function deselect() {
  S.selected = null; S.mode = 'idle'; S.reach = null;
  S.targets = null; S.targetKind = null; S.pathPreview = null; S.blastPreview = null;
  updatePanel();
}

function inspectFoe(u) {
  S.selected = null; S.reach = null; S.targets = null; S.mode = 'idle';
  S.inspected = u;
  S.foeInfo = foeReach(S.grid, S.units, u);
  updatePanel();
}

// ---------------------------------------------------------------- animation
function tween(ms, fn) {
  return new Promise((resolve) => {
    const t0 = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - t0) / ms);
      fn(t);
      if (t < 1) requestAnimationFrame(step); else resolve();
    };
    requestAnimationFrame(step);
  });
}

async function animatePath(u, pathKeys, gen) {
  for (let i = 1; i < pathKeys.length; i++) {
    if (gen !== S.gen) return;
    const [nx, ny] = pathKeys[i].split(',').map(Number);
    const sx = u.px, sy = u.py;
    await tween(150, (t) => { u.px = sx + (nx - sx) * t; u.py = sy + (ny - sy) * t; });
    u.x = nx; u.y = ny; u.px = nx; u.py = ny;
  }
}

async function animateStrikeFx(attacker, defender) {
  const ranged = manhattan(attacker.x, attacker.y, defender.x, defender.y) > 1;
  if (ranged) {
    sound.bow();
    const p = {
      x: attacker.x, y: attacker.y, tx: defender.x, ty: defender.y, t: 0,
      color: attacker.cls === 'mage' || attacker.cls === 'acolyte' ? '#ffb35e' : '#f3e9d2',
      r: attacker.cls === 'mage' ? 7 : 4,
    };
    S.projectiles.push(p);
    await tween(280, (t) => { p.t = t; });
    S.projectiles = S.projectiles.filter((q) => q !== p);
  } else {
    sound.swing();
    const sx = attacker.px, sy = attacker.py;
    const dx = Math.sign(defender.x - attacker.x) * 0.38;
    const dy = Math.sign(defender.y - attacker.y) * 0.38;
    await tween(130, (t) => { attacker.px = sx + dx * t; attacker.py = sy + dy * t; });
    await tween(150, (t) => { attacker.px = sx + dx * (1 - t); attacker.py = sy + dy * (1 - t); });
    attacker.px = attacker.x; attacker.py = attacker.y;
  }
}

function addFloat(u, text, color, big = false) {
  S.floats.push({ x: u.x, y: u.y, text, color, big, age: 0 });
}

async function applyEvents(events, gen) {
  for (const ev of events) {
    if (gen !== S.gen) return;
    if (ev.type === 'miss') {
      sound.miss();
      addFloat(ev.to, 'miss', '#cfd8e3');
      log(`${ev.from.name} ${ev.counter ? 'counters and ' : ''}misses ${ev.to.name}.`);
    } else {
      sound.hit();
      ev.to.flash = 220;
      addFloat(ev.to, '-' + ev.dmg, ev.to.side === 'player' ? '#ff9a8a' : '#ffd95e', ev.dmg >= 10);
      log(`${ev.from.name} ${ev.counter ? 'counters ' : 'hits '}${ev.to.name} for ${ev.dmg}.`,
        ev.to.side === 'enemy' ? 'good' : 'bad');
      if (ev.killed) {
        ev.to.dead = true; ev.to.deadT = 0;
        sound.death();
        addFloat(ev.to, '✝', '#ffffff', true);
        log(`${ev.to.name} falls!`, ev.to.side === 'enemy' ? 'good' : 'bad');
      }
    }
    updatePanel();
    await sleep(340);
  }
}

// ---------------------------------------------------------------- actions
async function doMove(u, rec) {
  const gen = S.gen;
  S.busy = true;
  u.preMove = { x: u.x, y: u.y };
  sound.move();
  await animatePath(u, rec.path, gen);
  if (gen !== S.gen) return;
  u.moved = true;
  S.mode = 'moved'; S.reach = null; S.pathPreview = null;
  S.targets = attackTargets(u);
  S.busy = false;
  refreshThreat();
  updatePanel();
  if (!canStillAct(u)) log(`${u.name} has no target in reach — Wait, or Undo the move.`);
}

function canStillAct(u) {
  if (attackTargets(u).size) return true;
  const c = CLASSES[u.cls];
  if (c.heal && healTargets(u).size) return true;
  if (c.ability && u.cooldown <= 0 && abilityUsable(u)) return true;
  return false;
}

function healTargets(u) {
  const c = CLASSES[u.cls];
  const out = new Set();
  if (!c.heal) return out;
  for (const t of attackTilesFrom(u, u.x, u.y, c.healRange)) {
    const v = unitAt(S.units, t.x, t.y);
    if (v && v.side === u.side && v.hp < v.maxHp) out.add(key(t.x, t.y));
  }
  return out;
}

function abilityUsable(u) {
  const ab = CLASSES[u.cls].ability;
  if (!ab || u.cooldown > 0) return false;
  if (ab.id === 'cleave') return alive(foes()).some((f) => manhattan(u.x, u.y, f.x, f.y) === 1);
  if (ab.id === 'pierce') return alive(foes()).some((f) => {
    const d = manhattan(u.x, u.y, f.x, f.y); return d >= 2 && d <= 4;
  });
  if (ab.id === 'blast') return true;
  if (ab.id === 'radiance') return alive(heroes()).some(
    (h) => manhattan(u.x, u.y, h.x, h.y) <= 2 && h.hp < h.maxHp);
  return false;
}

async function doAttack(u, target, opts = {}) {
  const gen = S.gen;
  S.busy = true;
  S.targets = null; S.targetKind = null; S.blastPreview = null;
  await animateStrikeFx(u, target);
  if (gen !== S.gen) return;
  await applyEvents(strike(S.grid, S.rng, u, target, opts), gen);
  S.busy = false;
  finishUnit(u);
}

async function doHeal(u, target) {
  const gen = S.gen;
  S.busy = true;
  S.targets = null; S.targetKind = null;
  sound.heal();
  const amount = Math.min(CLASSES[u.cls].heal, target.maxHp - target.hp);
  target.hp += amount;
  addFloat(target, '+' + amount, '#8fe388', true);
  log(`${u.name} mends ${target.name} for ${amount}.`, 'good');
  updatePanel();
  await sleep(420);
  if (gen !== S.gen) return;
  S.busy = false;
  finishUnit(u);
}

async function doAbility(u, tile) {
  const ab = CLASSES[u.cls].ability;
  const gen = S.gen;
  S.busy = true;
  S.targets = null; S.targetKind = null; S.blastPreview = null;
  u.cooldown = ab.cooldown;
  if (ab.id === 'cleave') {
    sound.swing();
    const victims = alive(foes()).filter((f) => manhattan(u.x, u.y, f.x, f.y) === 1);
    log(`${u.name} cleaves ${victims.map((v) => v.name).join(', ')}!`, 'good');
    for (const v of victims) {
      await applyEvents(strike(S.grid, S.rng, u, v, { noCounter: true }), gen);
    }
  } else if (ab.id === 'pierce') {
    const target = unitAt(S.units, tile.x, tile.y);
    log(`${u.name}'s piercing shot ignores cover!`, 'good');
    await animateStrikeFx(u, target);
    await applyEvents(strike(S.grid, S.rng, u, target, { ignoreCover: true, noCounter: true }), gen);
  } else if (ab.id === 'blast') {
    sound.blast();
    const p = { x: u.x, y: u.y, tx: tile.x, ty: tile.y, t: 0, color: '#ff8c3a', r: 9 };
    S.projectiles.push(p);
    await tween(320, (t) => { p.t = t; });
    S.projectiles = S.projectiles.filter((q) => q !== p);
    log(`${u.name}'s ember blast erupts!`, 'good');
    const victims = S.units.filter((v) => v.hp > 0 && !v.dead
      && Math.abs(v.x - tile.x) <= 1 && Math.abs(v.y - tile.y) <= 1);
    for (const v of victims) {
      if (S.rng.chance(88)) {
        const dmg = 8 + S.rng.int(-1, 2);
        v.hp = Math.max(0, v.hp - dmg);
        v.flash = 240;
        addFloat(v, '-' + dmg, '#ffb35e', true);
        log(`  ${v.name} burns for ${dmg}.`, v.side === 'enemy' ? 'good' : 'bad');
        if (v.hp <= 0) { v.dead = true; v.deadT = 0; sound.death(); log(`  ${v.name} falls!`); }
      } else {
        addFloat(v, 'miss', '#cfd8e3');
      }
      updatePanel();
      await sleep(260);
    }
  } else if (ab.id === 'radiance') {
    sound.heal();
    for (const h of alive(heroes())) {
      if (manhattan(u.x, u.y, h.x, h.y) <= 2 && h.hp < h.maxHp) {
        const amount = Math.min(10, h.maxHp - h.hp);
        h.hp += amount;
        addFloat(h, '+' + amount, '#8fe388');
      }
    }
    log(`${u.name}'s radiance mends the banner line.`, 'good');
    updatePanel();
    await sleep(480);
  }
  if (gen !== S.gen) return;
  S.busy = false;
  finishUnit(u);
}

function finishUnit(u) {
  u.acted = true;
  if (S.selected === u) deselect();
  refreshThreat();
  updatePanel();
  if (checkBattleEnd()) return;
  const next = alive(heroes()).find((h) => !h.acted);
  if (next) selectUnit(next);
  else {
    log('All banners have acted — the enemy moves.', 'sys');
    setTimeout(() => { if (S.phase === 'player' && !S.busy) endTurn(); }, 650);
  }
}

function checkBattleEnd() {
  if (alive(foes()).length === 0) { battleWon(); return true; }
  if (alive(heroes()).length === 0) { campaignLost(); return true; }
  return false;
}

function battleWon() {
  S.phase = 'over';
  S.totalRounds += S.round;
  sound.win();
  const def = MAPS[S.mapIndex];
  const standing = alive(heroes()).length;
  if (S.mapIndex < MAPS.length - 1) {
    // survivors mend fully at the campfire; the fallen return at half strength
    const carry = {};
    for (const h of heroes()) {
      carry[h.name] = h.hp > 0 ? h.maxHp : Math.ceil(h.maxHp / 2);
    }
    S.pendingCarry = carry;
    showEnd('battle',
      `${def.name} is yours`,
      `Routed in ${S.round} rounds (par ${def.par}) with ${standing} of 4 banners standing. ` +
      `The company mends its wounds and marches on to ${MAPS[S.mapIndex + 1].name}.`,
      '');
  } else {
    const parTotal = MAPS.reduce((a, m) => a + m.par, 0);
    let stars = 1;
    if (S.totalRounds <= parTotal + 2) stars++;
    if (standing >= 3) stars++;
    showEnd('campaign', 'The banner flies again',
      `The Ashen Warlord is broken and the fort is retaken in ${S.totalRounds} rounds ` +
      `(par ${parTotal}), ${standing} of 4 banners still standing. Seed ${S.seed} — ` +
      `replay it for a cleaner victory, or roll a new seed.`,
      '★'.repeat(stars) + '<span class="off">' + '★'.repeat(3 - stars) + '</span>');
  }
  updatePanel();
}

function campaignLost() {
  S.phase = 'over';
  sound.lose();
  showEnd('lost', 'The banner falls',
    `The company is broken at ${MAPS[S.mapIndex].name} in round ${S.round}. ` +
    `Seed ${S.seed} deals the same battle again — use the trees, watch the red threat, ` +
    `and keep Mira behind Bram.`,
    '<span class="off">★★★</span>');
  updatePanel();
}

function showEnd(mode, title, text, starsHtml) {
  S.overlayMode = mode;
  $('endTitle').textContent = title;
  $('endText').textContent = text;
  $('endStars').innerHTML = starsHtml;
  $('btnAgain').textContent = mode === 'battle' ? 'March on ▸' : 'Play again';
  $('btnAgainSeed').style.display = mode === 'battle' ? 'none' : '';
  $('endOverlay').classList.remove('hidden');
}

// ---------------------------------------------------------------- enemy phase
async function endTurn() {
  if (S.phase !== 'player' || S.busy) return;
  const gen = S.gen;
  deselect();
  S.foeInfo = null; S.inspected = null;
  S.phase = 'enemy';
  S.busy = true;
  banner('Enemy phase');
  sound.enemyTurn();
  log(`— Enemy phase, round ${S.round} —`, 'sys');
  updatePanel();
  await sleep(750);
  for (const foe of foes()) {
    if (gen !== S.gen) return;
    if (foe.hp <= 0 || foe.dead) continue;
    if (alive(heroes()).length === 0) break;
    const plan = planEnemy(S.grid, S.units, foe, S.rng);
    S.selected = foe;
    updatePanel();
    if (plan.path.length > 1) {
      sound.move();
      await animatePath(foe, plan.path, gen);
      refreshThreat();
    }
    if (gen !== S.gen) return;
    if (plan.action.kind === 'attack' && plan.action.target.hp > 0) {
      await animateStrikeFx(foe, plan.action.target);
      await applyEvents(strike(S.grid, S.rng, foe, plan.action.target), gen);
    } else if (plan.action.kind === 'heal') {
      const t = plan.action.target;
      sound.heal();
      const amount = Math.min(CLASSES[foe.cls].heal, t.maxHp - t.hp);
      t.hp += amount;
      addFloat(t, '+' + amount, '#c9a8f0', true);
      log(`${foe.name} mends ${t.name} for ${amount}.`, 'bad');
      updatePanel();
      await sleep(420);
    } else {
      await sleep(160);
    }
    S.selected = null;
    refreshThreat();
    updatePanel();
    if (checkBattleEnd()) { S.busy = false; return; }
    await sleep(140);
  }
  if (gen !== S.gen) return;
  S.round++;
  for (const h of heroes()) {
    h.acted = false; h.moved = false; h.preMove = null;
    if (h.cooldown > 0) h.cooldown--;
  }
  S.phase = 'player';
  S.busy = false;
  banner('Round ' + S.round);
  sound.turn();
  log(`— Round ${S.round}: your move —`, 'sys');
  refreshThreat();
  const first = alive(heroes())[0];
  if (first) selectUnit(first);
  updatePanel();
}

// ---------------------------------------------------------------- input
function tileFromEvent(ev) {
  const r = canvas.getBoundingClientRect();
  const x = Math.floor((ev.clientX - r.left) * (canvas.width / r.width) / TILE);
  const y = Math.floor((ev.clientY - r.top) * (canvas.height / r.height) / TILE);
  if (x < 0 || y < 0 || x >= W || y >= H) return null;
  return { x, y };
}

function enterTargetMode(kind) {
  const u = S.selected;
  if (!u) return;
  if (kind === 'attack') {
    S.targets = attackTargets(u);
  } else if (kind === 'heal') {
    S.targets = healTargets(u);
  } else if (kind === 'pierce') {
    S.targets = new Set(alive(foes())
      .filter((f) => { const d = manhattan(u.x, u.y, f.x, f.y); return d >= 2 && d <= 4; })
      .map((f) => key(f.x, f.y)));
  } else if (kind === 'blast') {
    S.targets = new Set();
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const d = manhattan(u.x, u.y, x, y);
      if (d >= 1 && d <= 3) S.targets.add(key(x, y));
    }
  }
  if (!S.targets.size) { log('No valid target in range.'); return; }
  S.mode = 'target';
  S.targetKind = kind;
  updatePanel();
}

function cancelTarget() {
  const u = S.selected;
  S.targetKind = null; S.blastPreview = null;
  if (u) {
    S.mode = u.moved ? 'moved' : 'idle';
    S.reach = u.moved ? null : reachable(S.grid, S.units, u);
    S.targets = attackTargets(u);
  } else {
    S.mode = 'idle'; S.targets = null;
  }
  updatePanel();
}

function clickTile(t) {
  if (S.phase !== 'player' || S.busy || !t) return;
  S.cursor = { x: t.x, y: t.y };
  const u = unitAt(S.units, t.x, t.y);
  const sel = S.selected && S.selected.side === 'player' ? S.selected : null;

  if (S.mode === 'target' && sel) {
    if (S.targets && S.targets.has(key(t.x, t.y))) {
      if (S.targetKind === 'attack') doAttack(sel, u);
      else if (S.targetKind === 'heal') doHeal(sel, u);
      else doAbility(sel, t);
    } else cancelTarget();
    return;
  }

  if (sel && u && u.side === 'enemy' && attackTargets(sel).has(key(t.x, t.y))) {
    doAttack(sel, u);
    return;
  }
  if (u && u.side === 'player' && !u.acted) {
    if (sel !== u) selectUnit(u);
    return;
  }
  if (sel && S.reach && S.reach.has(key(t.x, t.y))
      && !(t.x === sel.x && t.y === sel.y)) {
    doMove(sel, S.reach.get(key(t.x, t.y)));
    return;
  }
  if (u && u.side === 'enemy') { inspectFoe(u); return; }
  if (u && u.side === 'player' && u.acted) {
    S.inspected = u; S.foeInfo = null; updatePanel();
    return;
  }
  deselect();
  S.inspected = null; S.foeInfo = null;
  updatePanel();
}

canvas.addEventListener('click', (ev) => { S.cursorActive = false; clickTile(tileFromEvent(ev)); });
canvas.addEventListener('mousemove', (ev) => {
  const t = tileFromEvent(ev);
  S.hover = t;
  S.pathPreview = null;
  S.blastPreview = null;
  if (t && S.reach && S.reach.has(key(t.x, t.y))) S.pathPreview = S.reach.get(key(t.x, t.y)).path;
  if (t && S.mode === 'target' && S.targetKind === 'blast') {
    S.blastPreview = new Set();
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = t.x + dx, y = t.y + dy;
      if (x >= 0 && y >= 0 && x < W && y < H) S.blastPreview.add(key(x, y));
    }
  }
  updateTileLine(t);
  updatePreview(t);
});
canvas.addEventListener('mouseleave', () => { S.hover = null; S.pathPreview = null; });

// ---------------------------------------------------------------- panel / HUD
function unitHtml(u) {
  const c = CLASSES[u.cls];
  const frac = Math.max(0, u.hp / u.maxHp);
  const ability = c.ability
    ? `<div id="abilityLine">✦ <b>${c.ability.name}</b>${u.cooldown > 0 ? ` (ready in ${u.cooldown})` : ''} — ${c.ability.blurb}</div>`
    : (c.heal ? `<div id="abilityLine">✚ Mends an ally for ${c.heal} HP.</div>` : '');
  return `
    <div><span class="uname">${u.name}</span><span class="uclass">${c.label} · ${u.side === 'player' ? 'your banner' : 'enemy'}${c.boss ? ' · BOSS' : ''}</span></div>
    <div class="hpbar ${frac <= 0.3 ? 'low' : ''}"><div style="width:${frac * 100}%"></div></div>
    <div class="statgrid">
      <div><span>HP</span><b>${u.hp}/${u.maxHp}</b></div>
      <div><span>Move</span><b>${c.move}</b></div>
      <div><span>Range</span><b>${c.range[0]}–${c.range[1]}</b></div>
      <div><span>Damage</span><b>${c.dmg}</b></div>
    </div>${ability}`;
}

function updatePanel() {
  const def = MAPS[S.mapIndex];
  $('roundVal').textContent = `Battle ${S.mapIndex + 1}/3 · ${def.name} · Round ${S.round} (par ${def.par})`;
  const pill = $('phasePill');
  pill.textContent = S.phase === 'enemy' ? 'Enemy phase'
    : S.phase === 'player' ? 'Player phase' : S.phase === 'over' ? 'Battle over' : '—';
  pill.classList.toggle('enemy', S.phase === 'enemy');
  $('objective').textContent =
    `Rout all foes — ${alive(foes()).length} remain · ${alive(heroes()).length}/4 banners standing.`;
  const shown = (S.selected && S.selected.side === 'player' ? S.selected : null)
    || S.inspected || (S.phase === 'enemy' ? S.selected : null);
  $('unitBody').innerHTML = shown ? unitHtml(shown)
    : 'Select a blue unit to move. Click a red unit to see its reach.';
  updateButtons();
  updatePreview(S.hover);
}

function updateTileLine(t) {
  if (!t) { $('tileLine').textContent = ''; return; }
  const kind = S.grid[t.y][t.x];
  const terr = TERRAIN[kind];
  const u = unitAt(S.units, t.x, t.y);
  $('tileLine').textContent =
    `${terr.name} — ${terr.blurb}` + (u ? ` · ${u.name} (${CLASSES[u.cls].label}, ${u.hp}/${u.maxHp} HP)` : '');
}

function updatePreview(t) {
  const el = $('preview');
  const sel = S.selected && S.selected.side === 'player' ? S.selected : null;
  if (!t || !sel || S.phase !== 'player') { el.textContent = ''; return; }
  const u = unitAt(S.units, t.x, t.y);
  if (S.mode === 'target' && S.targetKind === 'blast') {
    const caught = S.units.filter((v) => v.hp > 0 && Math.abs(v.x - t.x) <= 1 && Math.abs(v.y - t.y) <= 1);
    el.textContent = caught.length
      ? `Ember Blast: 7–10 fire to ${caught.map((v) => v.name).join(', ')} (88% each).`
      : 'Ember Blast: nothing caught in the patch.';
    return;
  }
  if (!u) { el.textContent = ''; return; }
  if (u.side === 'enemy' && (S.mode === 'target' || attackTargets(sel).has(key(t.x, t.y)))) {
    const opts = S.targetKind === 'pierce' ? { ignoreCover: true, noCounter: true } : {};
    const f = forecast(S.grid, sel, u, opts);
    el.textContent = `${sel.name} → ${u.name}: ${f.dmgLo}–${f.dmgHi} dmg · ${f.hit}% hit`
      + (f.lethal ? ' · lethal' : '')
      + (f.counter ? ` · counter ${f.counter.dmg} dmg at ${f.counter.hit}%` : ' · no counter');
    return;
  }
  if (u.side === 'player' && CLASSES[sel.cls].heal && healTargets(sel).has(key(t.x, t.y))) {
    el.textContent = `${sel.name} mends ${u.name} for ${Math.min(CLASSES[sel.cls].heal, u.maxHp - u.hp)} HP.`;
    return;
  }
  el.textContent = '';
}

function updateButtons() {
  const sel = S.selected && S.selected.side === 'player' && !S.selected.acted ? S.selected : null;
  const active = S.phase === 'player' && !S.busy;
  $('btnAttack').disabled = !(active && sel && attackTargets(sel).size);
  $('btnHeal').disabled = !(active && sel && healTargets(sel).size);
  $('btnHeal').style.display = sel && CLASSES[sel.cls].heal ? '' : 'none';
  const ab = sel && CLASSES[sel.cls].ability;
  $('btnAbility').disabled = !(active && sel && abilityUsable(sel));
  $('btnAbility').textContent = ab
    ? `✦ ${ab.name}${sel.cooldown > 0 ? ' (' + sel.cooldown + ')' : ''}` : '✦ Ability';
  $('btnWait').disabled = !(active && sel);
  $('btnUndo').disabled = !(active && sel && sel.moved && sel.preMove);
  $('btnEnd').disabled = !active;
}

// ---------------------------------------------------------------- controls
function undoMove() {
  const u = S.selected;
  if (!u || u.side !== 'player' || !u.moved || !u.preMove || S.busy) return;
  u.x = u.preMove.x; u.y = u.preMove.y; u.px = u.x; u.py = u.y;
  u.moved = false; u.preMove = null;
  log(`${u.name} steps back.`);
  selectUnit(u);
  refreshThreat();
}

function cycleUnit() {
  const ready = alive(heroes()).filter((h) => !h.acted);
  if (!ready.length) return;
  const i = ready.indexOf(S.selected);
  selectUnit(ready[(i + 1) % ready.length]);
}

$('btnAttack').onclick = () => enterTargetMode('attack');
$('btnHeal').onclick = () => enterTargetMode('heal');
$('btnAbility').onclick = () => {
  const u = S.selected;
  if (!u) return;
  const id = CLASSES[u.cls].ability.id;
  if (id === 'cleave' || id === 'radiance') doAbility(u, null);
  else enterTargetMode(id);
};
$('btnWait').onclick = () => { if (S.selected) { log(`${S.selected.name} waits.`); finishUnit(S.selected); } };
$('btnUndo').onclick = undoMove;
$('btnThreat').onclick = () => { S.threatOn = !S.threatOn; refreshThreat(); };
$('btnEnd').onclick = endTurn;
$('btnHelp').onclick = () => $('helpOverlay').classList.remove('hidden');
$('btnHelpClose').onclick = () => $('helpOverlay').classList.add('hidden');
$('btnSound').onclick = () => {
  $('btnSound').textContent = sound.toggle() ? '♪ Sound off' : '♪ Sound on';
};
$('btnRestart').onclick = () => {
  $('endOverlay').classList.add('hidden');
  startBattle(S.mapIndex, { ...S.battleStartHp });
  log('Battle restarted from the same seed.', 'sys');
};
const rollSeed = () => (Math.imul(S.seed ^ 0x9e3779b9, 1103515245) + 12345) >>> 0;
$('btnNewSeed').onclick = () => newCampaign(rollSeed() % 900000 + 1000);
$('btnTitleSeed').onclick = () => setSeed(rollSeed() % 900000 + 1000);
$('btnStart').onclick = () => newCampaign(S.seed);
$('btnAgain').onclick = () => {
  $('endOverlay').classList.add('hidden');
  if (S.overlayMode === 'battle') startBattle(S.mapIndex + 1, S.pendingCarry);
  else newCampaign(S.seed);
};
$('btnAgainSeed').onclick = () => newCampaign(rollSeed() % 900000 + 1000);

document.addEventListener('keydown', (ev) => {
  const k = ev.key.toLowerCase();
  if (!$('helpOverlay').classList.contains('hidden')) {
    if (k === 'escape' || k === 'h' || k === 'enter') $('helpOverlay').classList.add('hidden');
    return;
  }
  if (S.phase === 'title') {
    if (k === 'enter' || k === ' ') newCampaign(S.seed);
    return;
  }
  const dirs = { arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0],
    arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1] };
  if (dirs[k]) {
    ev.preventDefault();
    S.cursorActive = true;
    S.cursor.x = Math.max(0, Math.min(W - 1, S.cursor.x + dirs[k][0]));
    S.cursor.y = Math.max(0, Math.min(H - 1, S.cursor.y + dirs[k][1]));
    S.hover = { ...S.cursor };
    S.pathPreview = S.reach && S.reach.has(key(S.cursor.x, S.cursor.y))
      ? S.reach.get(key(S.cursor.x, S.cursor.y)).path : null;
    updateTileLine(S.cursor);
    updatePreview(S.cursor);
  } else if (k === 'enter') {
    ev.preventDefault();
    clickTile({ ...S.cursor });
  } else if (k === 'tab') {
    ev.preventDefault();
    if (S.phase === 'player' && !S.busy) cycleUnit();
  } else if (k === 'escape') {
    if (S.mode === 'target') cancelTarget();
    else { deselect(); S.inspected = null; S.foeInfo = null; updatePanel(); }
  } else if (k === 'e') endTurn();
  else if (k === 'u') undoMove();
  else if (k === 't') { S.threatOn = !S.threatOn; refreshThreat(); }
  else if (k === 'h') $('helpOverlay').classList.remove('hidden');
  else if (k === 'm') $('btnSound').click();
  else if (k === ' ' && S.selected && S.phase === 'player' && !S.busy) {
    ev.preventDefault();
    log(`${S.selected.name} waits.`);
    finishUnit(S.selected);
  }
});

// ---------------------------------------------------------------- render loop
let lastT = performance.now();
function frame(now) {
  const dt = Math.min(50, now - lastT);
  lastT = now;
  for (const f of S.floats) f.age += dt;
  S.floats = S.floats.filter((f) => f.age < 1150);
  for (const u of S.units) {
    if (u.flash > 0) u.flash -= dt;
    if (u.dead) u.deadT = (u.deadT || 0) + dt;
  }
  drawScene(ctx, {
    grid: S.grid, units: S.units, seed: S.seed, mapIndex: S.mapIndex,
    selected: S.selected, reach: S.phase === 'player' ? S.reach : null,
    targets: S.phase === 'player' ? S.targets : null, targetKind: S.targetKind,
    hover: S.hover, cursor: S.cursorActive ? S.cursor : null,
    threat: S.threat, foeInfo: S.foeInfo, floats: S.floats,
    projectiles: S.projectiles, pathPreview: S.pathPreview,
    blastPreview: S.blastPreview, phase: S.phase,
  }, now);
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- boot / shots
$('roster').innerHTML = SQUAD.map((s) => {
  const c = CLASSES[s.cls];
  return `<div class="rc"><b>${s.name}</b><i>${c.label}</i><br>HP ${c.hp} · Move ${c.move} · Dmg ${c.dmg}<br>✦ ${c.ability.name}</div>`;
}).join('');
$('legend').innerHTML = [
  ['#526b34', 'Plain — open'], ['#35682f', 'Forest — +20 evade, cost 2'],
  ['#94835a', 'Hill — +15 evade, +aim'], ['#8a7c5c', 'Fort — +25 evade, +2 def'],
  ['#2c5a7c', 'Water — impassable'], ['#6b6259', 'Wall — impassable'],
].map(([c, t]) => `<div><span class="sw" style="background:${c}"></span>${t}</div>`).join('');

const seedParam = parseInt(params.get('seed') || '', 10);
setSeed(Number.isFinite(seedParam) ? seedParam : 20261214);
// paint a real battle behind the title sheet
startBattle(0, null);
S.phase = 'title';
updatePanel();
requestAnimationFrame(frame);

// Deterministic screenshot setups: ?shot=battle|enemy|win (title is default).
const shot = params.get('shot');
if (shot === 'battle' || shot === 'enemy' || shot === 'win') {
  $('titleOverlay').classList.add('hidden');
  startBattle(shot === 'win' ? 2 : 0, null);
  const [bram, sella, odric, mira] = heroes();
  const place = (u, x, y, hp) => { u.x = x; u.y = y; u.px = x; u.py = y; if (hp) u.hp = hp; };
  if (shot === 'battle') {
    S.round = 3;
    place(bram, 6, 5, 24); place(sella, 5, 6); place(odric, 6, 4, 15); place(mira, 4, 5);
    place(foes()[0], 8, 4, 13); place(foes()[1], 9, 5);
    bram.acted = true;
    S.threatOn = true; refreshThreat();
    log('Bram hits Raider for 8.', 'good');
    log('Ash Archer hits Odric for 4.', 'bad');
    selectUnit(odric);
    S.hover = { x: 8, y: 4 };
    updatePanel(); updatePreview(S.hover); updateTileLine(S.hover);
  } else if (shot === 'enemy') {
    S.round = 2;
    place(bram, 7, 4, 19); place(sella, 5, 6, 14); place(odric, 5, 3); place(mira, 4, 5);
    place(foes()[0], 8, 4, 12);
    S.phase = 'enemy'; S.busy = true;
    S.selected = foes()[0];
    S.threatOn = true; refreshThreat();
    banner('Enemy phase');
    log('— Enemy phase, round 2 —', 'sys');
    log('Raider hits Bram for 6.', 'bad');
    addFloat(bram, '-6', '#ff9a8a', true);
    updatePanel();
  } else {
    S.totalRounds = 14; S.round = 6;
    place(bram, 8, 2, 17); place(sella, 7, 4, 12); place(odric, 7, 3, 9); place(mira, 6, 5, 20);
    for (const f of foes()) { f.hp = 0; f.dead = true; f.deadT = 9999; }
    battleWon();
  }
}
