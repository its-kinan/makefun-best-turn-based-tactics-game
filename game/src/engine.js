// Pure tactics rules: grid, movement (Dijkstra over terrain costs), attack
// geometry, combat forecast and the enemy brain. No DOM in here, so the same
// module can be unit-tested headlessly under Node.
import { W, H, TERRAIN, GLYPH, CLASSES } from './data.js';

export const key = (x, y) => x + ',' + y;
export const inBounds = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
export const manhattan = (ax, ay, bx, by) => Math.abs(ax - bx) + Math.abs(ay - by);

export function parseMap(mapDef) {
  const grid = [];
  for (let y = 0; y < H; y++) {
    const row = [];
    for (let x = 0; x < W; x++) row.push(GLYPH[mapDef.rows[y][x]] || 'plain');
    grid.push(row);
  }
  return grid;
}

export function makeUnit(id, cls, name, side, x, y) {
  const c = CLASSES[cls];
  return {
    id, cls, name, side, x, y,
    hp: c.hp, maxHp: c.hp,
    acted: false, moved: false, cooldown: 0,
    // render-only fields, ignored by the rules
    px: x, py: y, flash: 0, dead: false,
  };
}

export const unitAt = (units, x, y) =>
  units.find((u) => !u.dead && u.hp > 0 && u.x === x && u.y === y) || null;

// Dijkstra from a unit's tile. Allies may be passed through but not stopped
// on; enemies block entirely. Returns Map key -> {x, y, cost, path:[keys]}.
export function reachable(grid, units, unit) {
  const budget = CLASSES[unit.cls].move;
  const best = new Map();
  const startK = key(unit.x, unit.y);
  best.set(startK, { x: unit.x, y: unit.y, cost: 0, path: [startK] });
  const frontier = [{ x: unit.x, y: unit.y, cost: 0 }];
  while (frontier.length) {
    // tiny grid: linear-scan priority is plenty
    let bi = 0;
    for (let i = 1; i < frontier.length; i++) if (frontier[i].cost < frontier[bi].cost) bi = i;
    const cur = frontier.splice(bi, 1)[0];
    const curRec = best.get(key(cur.x, cur.y));
    if (!curRec || cur.cost > curRec.cost) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!inBounds(nx, ny)) continue;
      const step = TERRAIN[grid[ny][nx]].cost;
      if (!isFinite(step)) continue;
      const occupant = unitAt(units, nx, ny);
      if (occupant && occupant.side !== unit.side) continue;
      const cost = cur.cost + step;
      if (cost > budget) continue;
      const k = key(nx, ny);
      const prev = best.get(k);
      if (!prev || cost < prev.cost) {
        best.set(k, { x: nx, y: ny, cost, path: [...curRec.path, k] });
        frontier.push({ x: nx, y: ny, cost });
      }
    }
  }
  // cannot end a move on an occupied tile (own start tile excepted)
  for (const [k, rec] of [...best]) {
    if (k === startK) continue;
    if (unitAt(units, rec.x, rec.y)) best.delete(k);
  }
  return best;
}

// Tiles a unit could strike from a given tile (its own, by default).
export function attackTilesFrom(unit, fx = unit.x, fy = unit.y, range = CLASSES[unit.cls].range) {
  const out = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = manhattan(fx, fy, x, y);
    if (d >= range[0] && d <= range[1]) out.push({ x, y });
  }
  return out;
}

// Every tile the enemy side could strike on its next phase: union over foes
// of (reachable tiles expanded by weapon range). This is the red overlay.
export function threatTiles(grid, units) {
  const out = new Set();
  for (const foe of units) {
    if (foe.side !== 'enemy' || foe.hp <= 0) continue;
    const reach = reachable(grid, units, foe);
    for (const rec of reach.values()) {
      for (const t of attackTilesFrom(foe, rec.x, rec.y)) out.add(key(t.x, t.y));
    }
  }
  return out;
}

// One foe's personal reach (move + strike), for the click-an-enemy readout.
export function foeReach(grid, units, foe) {
  const move = new Set(reachable(grid, units, foe).keys());
  const strike = new Set();
  for (const k of move) {
    const [x, y] = k.split(',').map(Number);
    for (const t of attackTilesFrom(foe, x, y)) strike.add(key(t.x, t.y));
  }
  return { move, strike };
}

export function hitChance(grid, attacker, defender, opts = {}) {
  if (opts.ignoreCover) return 95;
  let chance = 90 - TERRAIN[grid[defender.y][defender.x]].evade;
  const ranged = CLASSES[attacker.cls].range[1] > 1;
  if (ranged && grid[attacker.y][attacker.x] === 'hill') chance += 10;
  return Math.max(35, Math.min(100, chance));
}

export function baseDamage(grid, attacker, defender, opts = {}) {
  const cover = opts.ignoreCover ? 0 : TERRAIN[grid[defender.y][defender.x]].def;
  return Math.max(1, CLASSES[attacker.cls].dmg - cover);
}

// Forecast shown before committing: expected damage band, hit chance, and
// the counterattack if the defender survives and can reach back.
export function forecast(grid, attacker, defender, opts = {}) {
  const dmg = baseDamage(grid, attacker, defender, opts);
  const hit = hitChance(grid, attacker, defender, opts);
  const d = manhattan(attacker.x, attacker.y, defender.x, defender.y);
  const dr = CLASSES[defender.cls].range;
  const canCounter = !opts.noCounter && d >= dr[0] && d <= dr[1] && defender.hp > dmg + 2;
  return {
    dmgLo: Math.max(1, dmg - 1), dmgHi: dmg + 2, hit,
    counter: canCounter
      ? { dmg: Math.max(1, baseDamage(grid, defender, attacker) - 3),
          hit: hitChance(grid, defender, attacker) }
      : null,
    lethal: defender.hp <= dmg - 1,
  };
}

// Resolve one strike. Returns events the UI animates/logs.
export function strike(grid, rng, attacker, defender, opts = {}) {
  const events = [];
  const hit = rng.chance(hitChance(grid, attacker, defender, opts));
  if (!hit) {
    events.push({ type: 'miss', from: attacker, to: defender });
  } else {
    const dmg = Math.max(1, baseDamage(grid, attacker, defender, opts) + rng.int(-1, 2));
    defender.hp = Math.max(0, defender.hp - dmg);
    events.push({ type: 'hit', from: attacker, to: defender, dmg, killed: defender.hp <= 0 });
  }
  const d = manhattan(attacker.x, attacker.y, defender.x, defender.y);
  const dr = CLASSES[defender.cls].range;
  if (!opts.noCounter && defender.hp > 0 && d >= dr[0] && d <= dr[1]) {
    const cHit = rng.chance(hitChance(grid, defender, attacker));
    if (!cHit) {
      events.push({ type: 'miss', from: defender, to: attacker, counter: true });
    } else {
      const dmg = Math.max(1, baseDamage(grid, defender, attacker) - 3 + rng.int(-1, 1));
      attacker.hp = Math.max(0, attacker.hp - dmg);
      events.push({ type: 'hit', from: defender, to: attacker, dmg, counter: true, killed: attacker.hp <= 0 });
    }
  }
  return events;
}

// ---- enemy brain -----------------------------------------------------------
// Decide one foe's activation: {path, action} where action is
// {kind:'attack'|'heal'|'wait', target}. Healers mend the most wounded ally
// they can reach; everyone else prefers a tile they can strike the weakest
// reachable hero from (kill shots first), otherwise advances on the nearest
// hero while favouring cover.
export function planEnemy(grid, units, foe, rng) {
  const heroes = units.filter((u) => u.side === 'player' && u.hp > 0);
  const reach = reachable(grid, units, foe);
  const cls = CLASSES[foe.cls];

  if (cls.heal) {
    const wounded = units.filter(
      (u) => u.side === 'enemy' && u.hp > 0 && u.id !== foe.id && u.hp <= u.maxHp - 4);
    let bestPlan = null;
    for (const ally of wounded) {
      for (const rec of reach.values()) {
        const d = manhattan(rec.x, rec.y, ally.x, ally.y);
        if (d >= cls.healRange[0] && d <= cls.healRange[1]) {
          const score = (ally.maxHp - ally.hp) * 10 - rec.cost;
          if (!bestPlan || score > bestPlan.score) {
            bestPlan = { score, path: rec.path, action: { kind: 'heal', target: ally } };
          }
        }
      }
    }
    if (bestPlan) return bestPlan;
  }

  let bestPlan = null;
  for (const rec of reach.values()) {
    for (const hero of heroes) {
      const d = manhattan(rec.x, rec.y, hero.x, hero.y);
      if (d < cls.range[0] || d > cls.range[1]) continue;
      const probe = { ...foe, x: rec.x, y: rec.y };
      const dmg = baseDamage(grid, probe, hero);
      const kill = hero.hp <= dmg ? 1000 : 0;
      // weakest-first, cover for the foe, slight seeded jitter for variety
      const score = kill + (40 - hero.hp) * 4 + dmg * 3
        + TERRAIN[grid[rec.y][rec.x]].evade * 0.4 - rec.cost + rng.next() * 3;
      if (!bestPlan || score > bestPlan.score) {
        bestPlan = { score, path: rec.path, action: { kind: 'attack', target: hero } };
      }
    }
  }
  if (bestPlan) return bestPlan;

  // No strike available: close the distance, preferring cover on ties.
  let bestAdvance = null;
  for (const rec of reach.values()) {
    const nearest = Math.min(...heroes.map((h) => manhattan(rec.x, rec.y, h.x, h.y)));
    const score = -nearest * 10 + TERRAIN[grid[rec.y][rec.x]].evade * 0.3 - rec.cost * 0.1
      + rng.next() * 0.5;
    if (!bestAdvance || score > bestAdvance.score) {
      bestAdvance = { score, path: rec.path, action: { kind: 'wait' } };
    }
  }
  return bestAdvance || { path: [key(foe.x, foe.y)], action: { kind: 'wait' } };
}
