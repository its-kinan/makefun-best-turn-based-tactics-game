// Canvas rendering: terrain, unit sprites (drawn, no image assets), range
// overlays, floating combat text and the title-screen landscape.
import { W, H, CLASSES } from './data.js';
import { decorRng } from './rng.js';
import { key } from './engine.js';

export const TILE = 64;

const GRASS = ['#4a6330', '#526b34', '#435c2c', '#57713a'];

function tileBase(ctx, kind, x, y, seed, mapIndex) {
  const px = x * TILE, py = y * TILE;
  const rng = decorRng(seed + mapIndex * 7919, x * 131 + y * 17);
  if (kind === 'water') {
    const g = ctx.createLinearGradient(px, py, px, py + TILE);
    g.addColorStop(0, '#2c5a7c'); g.addColorStop(1, '#1d425f');
    ctx.fillStyle = g; ctx.fillRect(px, py, TILE, TILE);
    ctx.strokeStyle = 'rgba(190,225,250,.55)'; ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const wy = py + 14 + i * 18 + rng.int(-3, 3);
      const wx = px + 6 + rng.int(0, 14);
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.quadraticCurveTo(wx + 12, wy - 5, wx + 24, wy);
      ctx.quadraticCurveTo(wx + 36, wy + 5, wx + 46, wy);
      ctx.stroke();
    }
    return;
  }
  // grassy base under everything else
  ctx.fillStyle = GRASS[(x * 7 + y * 13 + rng.int(0, 1)) % GRASS.length];
  ctx.fillRect(px, py, TILE, TILE);
  ctx.fillStyle = 'rgba(0,0,0,.10)';
  for (let i = 0; i < 5; i++) ctx.fillRect(px + rng.int(3, 56), py + rng.int(3, 56), 4, 2);
  ctx.fillStyle = 'rgba(255,255,220,.10)';
  for (let i = 0; i < 3; i++) ctx.fillRect(px + rng.int(3, 56), py + rng.int(3, 56), 3, 2);

  if (kind === 'bridge') {
    ctx.fillStyle = '#2c5a7c'; ctx.fillRect(px, py, TILE, TILE);
    ctx.fillStyle = '#8a6a42'; ctx.fillRect(px, py + 8, TILE, TILE - 16);
    ctx.fillStyle = '#75582f';
    for (let i = 0; i < 4; i++) ctx.fillRect(px + 4 + i * 16, py + 8, 3, TILE - 16);
    ctx.fillStyle = '#5d4423';
    ctx.fillRect(px, py + 8, TILE, 5); ctx.fillRect(px, py + TILE - 13, TILE, 5);
  } else if (kind === 'forest') {
    for (const [ox, oy, s] of [[18, 40, 1], [42, 34, 1.15], [30, 52, 0.9]]) {
      const tx = px + ox, ty = py + oy;
      ctx.fillStyle = '#4c3a22'; ctx.fillRect(tx - 2, ty - 6, 5, 9);
      ctx.fillStyle = '#274d24';
      ctx.beginPath();
      ctx.moveTo(tx, ty - 30 * s); ctx.lineTo(tx - 13 * s, ty - 4); ctx.lineTo(tx + 13 * s, ty - 4);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#35682f';
      ctx.beginPath();
      ctx.moveTo(tx, ty - 30 * s); ctx.lineTo(tx - 8 * s, ty - 12); ctx.lineTo(tx + 8 * s, ty - 12);
      ctx.closePath(); ctx.fill();
    }
  } else if (kind === 'hill') {
    ctx.fillStyle = '#7a6a45';
    ctx.beginPath();
    ctx.moveTo(px + 4, py + 54); ctx.quadraticCurveTo(px + 32, py + 6, px + 60, py + 54);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#94835a';
    ctx.beginPath();
    ctx.moveTo(px + 18, py + 54); ctx.quadraticCurveTo(px + 34, py + 18, px + 48, py + 54);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(60,48,26,.6)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(px + 24, py + 34); ctx.lineTo(px + 40, py + 34); ctx.stroke();
  } else if (kind === 'wall') {
    ctx.fillStyle = '#6b6259'; ctx.fillRect(px, py, TILE, TILE);
    ctx.fillStyle = '#7d7469'; ctx.fillRect(px, py, TILE, 12);
    ctx.strokeStyle = 'rgba(30,26,22,.65)'; ctx.lineWidth = 2;
    for (let r = 0; r < 4; r++) {
      ctx.beginPath(); ctx.moveTo(px, py + 12 + r * 14); ctx.lineTo(px + TILE, py + 12 + r * 14); ctx.stroke();
      const off = r % 2 ? 16 : 0;
      for (let c = 0; c < 3; c++) {
        ctx.beginPath();
        ctx.moveTo(px + off + c * 24, py + 12 + r * 14);
        ctx.lineTo(px + off + c * 24, py + 26 + r * 14);
        ctx.stroke();
      }
    }
    ctx.fillStyle = '#8d8378';
    for (let i = 0; i < 4; i++) ctx.fillRect(px + 2 + i * 16, py - 0, 11, 9);
  } else if (kind === 'fort') {
    ctx.fillStyle = '#8a7c5c'; ctx.fillRect(px + 3, py + 3, TILE - 6, TILE - 6);
    ctx.strokeStyle = '#5d5138'; ctx.lineWidth = 3;
    ctx.strokeRect(px + 5, py + 5, TILE - 10, TILE - 10);
    ctx.fillStyle = '#6e6046';
    for (const [cx, cy] of [[6, 6], [46, 6], [6, 46], [46, 46]]) ctx.fillRect(px + cx, py + cy, 12, 12);
    // banner pole + pennant
    ctx.strokeStyle = '#3c2f1c'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(px + 32, py + 52); ctx.lineTo(px + 32, py + 12); ctx.stroke();
    ctx.fillStyle = '#c98f2d';
    ctx.beginPath();
    ctx.moveTo(px + 32, py + 12); ctx.lineTo(px + 50, py + 18); ctx.lineTo(px + 32, py + 25);
    ctx.closePath(); ctx.fill();
  }
}

function drawWeapon(ctx, glyph, cx, cy, trim) {
  ctx.strokeStyle = trim; ctx.fillStyle = trim; ctx.lineWidth = 3; ctx.lineCap = 'round';
  const hx = cx + 13, hy = cy + 2; // hand
  if (glyph === 'sword' || glyph === 'greatsword') {
    const len = glyph === 'greatsword' ? 30 : 23;
    ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx + len * 0.55, hy - len * 0.85); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(hx - 4, hy - 6); ctx.lineTo(hx + 7, hy + 3); ctx.stroke();
  } else if (glyph === 'axe') {
    ctx.beginPath(); ctx.moveTo(hx, hy + 8); ctx.lineTo(hx + 10, hy - 16); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(hx + 10, hy - 18); ctx.quadraticCurveTo(hx + 24, hy - 12, hx + 18, hy - 2);
    ctx.quadraticCurveTo(hx + 12, hy - 7, hx + 8, hy - 8);
    ctx.closePath(); ctx.fill();
  } else if (glyph === 'club') {
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(hx, hy + 6); ctx.lineTo(hx + 13, hy - 15); ctx.stroke();
  } else if (glyph === 'bow') {
    ctx.beginPath();
    ctx.arc(hx + 2, hy - 4, 16, -Math.PI * 0.42, Math.PI * 0.42);
    ctx.stroke();
    ctx.lineWidth = 1.5;
    const a1 = -Math.PI * 0.42, a2 = Math.PI * 0.42;
    ctx.beginPath();
    ctx.moveTo(hx + 2 + 16 * Math.cos(a1), hy - 4 + 16 * Math.sin(a1));
    ctx.lineTo(hx + 2 + 16 * Math.cos(a2), hy - 4 + 16 * Math.sin(a2));
    ctx.stroke();
  } else if (glyph === 'staff') {
    ctx.beginPath(); ctx.moveTo(hx, hy + 14); ctx.lineTo(hx + 7, hy - 20); ctx.stroke();
    ctx.beginPath(); ctx.arc(hx + 8, hy - 23, 5, 0, Math.PI * 2); ctx.fill();
  } else if (glyph === 'mace') {
    ctx.beginPath(); ctx.moveTo(hx, hy + 6); ctx.lineTo(hx + 10, hy - 13); ctx.stroke();
    ctx.beginPath(); ctx.arc(hx + 12, hy - 16, 6, 0, Math.PI * 2); ctx.fill();
  }
}

function drawUnit(ctx, u, t) {
  const c = CLASSES[u.cls];
  const cx = u.px * TILE + TILE / 2;
  const bob = u.acted ? 0 : Math.sin(t / 480 + u.id * 1.7) * 1.6;
  const cy = u.py * TILE + TILE / 2 + bob;
  const alpha = u.dead ? Math.max(0, 1 - u.deadT / 600) : 1;
  ctx.save();
  ctx.globalAlpha = alpha;
  // ground shadow + team ring
  ctx.fillStyle = 'rgba(0,0,0,.32)';
  ctx.beginPath(); ctx.ellipse(cx, cy + 22, 19, 7, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = u.side === 'player' ? '#7fc0f5' : '#f08a7a';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(cx, cy + 22, 20, 8, 0, 0, Math.PI * 2); ctx.stroke();
  const scale = c.boss ? 1.22 : 1;
  ctx.translate(cx, cy); ctx.scale(scale, scale); ctx.translate(-cx, -cy);
  // cloak / body
  const body = u.flash > 0 ? '#ffffff' : c.color;
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(cx - 14, cy + 22);
  ctx.quadraticCurveTo(cx - 15, cy - 8, cx - 7, cy - 14);
  ctx.lineTo(cx + 7, cy - 14);
  ctx.quadraticCurveTo(cx + 15, cy - 8, cx + 14, cy + 22);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,.22)';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 14); ctx.lineTo(cx + 7, cy - 14);
  ctx.quadraticCurveTo(cx + 15, cy - 8, cx + 14, cy + 22); ctx.lineTo(cx, cy + 22);
  ctx.closePath(); ctx.fill();
  // belt + trim
  ctx.fillStyle = c.trim; ctx.fillRect(cx - 11, cy + 8, 22, 4);
  // head
  ctx.fillStyle = u.flash > 0 ? '#fff' : '#e8c39a';
  ctx.beginPath(); ctx.arc(cx, cy - 20, 9, 0, Math.PI * 2); ctx.fill();
  // headgear per class
  if (u.cls === 'knight' || u.cls === 'warlord' || u.cls === 'brute') {
    ctx.fillStyle = u.cls === 'knight' ? '#b9c7d4' : '#4a3a44';
    ctx.beginPath(); ctx.arc(cx, cy - 22, 10, Math.PI, 0); ctx.fill();
    ctx.fillRect(cx - 10, cy - 23, 20, 4);
    if (u.cls === 'knight') { // plume
      ctx.strokeStyle = '#5aa7e8'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(cx, cy - 32); ctx.quadraticCurveTo(cx - 10, cy - 30, cx - 13, cy - 20); ctx.stroke();
    }
    if (c.boss) { // horns + crown band
      ctx.strokeStyle = '#f2c14e'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(cx - 9, cy - 28); ctx.quadraticCurveTo(cx - 18, cy - 34, cx - 17, cy - 42); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx + 9, cy - 28); ctx.quadraticCurveTo(cx + 18, cy - 34, cx + 17, cy - 42); ctx.stroke();
      ctx.fillStyle = '#f2c14e'; ctx.fillRect(cx - 10, cy - 30, 20, 4);
    }
  } else { // hood
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(cx - 11, cy - 14);
    ctx.quadraticCurveTo(cx - 12, cy - 32, cx, cy - 33);
    ctx.quadraticCurveTo(cx + 12, cy - 32, cx + 11, cy - 14);
    ctx.quadraticCurveTo(cx, cy - 20, cx - 11, cy - 14);
    ctx.closePath(); ctx.fill();
  }
  // eyes
  ctx.fillStyle = '#241a10';
  ctx.fillRect(cx - 4, cy - 21, 2.4, 2.4); ctx.fillRect(cx + 2, cy - 21, 2.4, 2.4);
  // shield for the knight
  if (u.cls === 'knight') {
    ctx.fillStyle = '#8fa9bd';
    ctx.beginPath();
    ctx.moveTo(cx - 20, cy - 8); ctx.lineTo(cx - 8, cy - 8); ctx.lineTo(cx - 8, cy + 8);
    ctx.quadraticCurveTo(cx - 14, cy + 16, cx - 20, cy + 8);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#5aa7e8'; ctx.fillRect(cx - 15.5, cy - 6, 3, 16);
  }
  drawWeapon(ctx, c.glyph, cx, cy, c.trim);
  ctx.restore();

  ctx.save();
  ctx.globalAlpha = alpha;
  if (u.acted && u.side === 'player' && !u.dead) {
    ctx.fillStyle = 'rgba(20,16,10,.45)';
    ctx.beginPath(); ctx.arc(cx, cy - 2, 24, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f3e9d2'; ctx.font = 'bold 17px Georgia';
    ctx.textAlign = 'center'; ctx.fillText('✓', cx, cy + 4);
  }
  // HP bar
  if (!u.dead) {
    const bw = 44, bx = cx - bw / 2, by = u.py * TILE + 3;
    ctx.fillStyle = 'rgba(10,8,5,.75)'; ctx.fillRect(bx - 1, by - 1, bw + 2, 9);
    const frac = Math.max(0, u.hp / u.maxHp);
    ctx.fillStyle = frac > 0.5 ? '#7fc96b' : frac > 0.25 ? '#e8b64c' : '#d9534a';
    ctx.fillRect(bx, by, bw * frac, 7);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 10px ui-monospace,monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(u.hp), cx, by + 7);
    if (u.cooldown > 0 && u.side === 'player') {
      ctx.fillStyle = '#bcd7f5'; ctx.font = 'bold 11px Georgia';
      ctx.fillText('✦' + u.cooldown, cx + 26, by + 8);
    }
  }
  ctx.restore();
}

export function drawScene(ctx, s, t) {
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) tileBase(ctx, s.grid[y][x], x, y, s.seed, s.mapIndex);

  // grid lines
  ctx.strokeStyle = 'rgba(20,26,12,.35)'; ctx.lineWidth = 1;
  for (let x = 0; x <= W; x++) { ctx.beginPath(); ctx.moveTo(x * TILE, 0); ctx.lineTo(x * TILE, H * TILE); ctx.stroke(); }
  for (let y = 0; y <= H; y++) { ctx.beginPath(); ctx.moveTo(0, y * TILE); ctx.lineTo(W * TILE, y * TILE); ctx.stroke(); }

  const fill = (x, y, style) => { ctx.fillStyle = style; ctx.fillRect(x * TILE + 1, y * TILE + 1, TILE - 2, TILE - 2); };

  if (s.threat) for (const k of s.threat) {
    const [x, y] = k.split(',').map(Number);
    fill(x, y, 'rgba(217,60,44,.27)');
  }
  if (s.foeInfo) {
    for (const k of s.foeInfo.strike) { const [x, y] = k.split(',').map(Number); fill(x, y, 'rgba(180,90,220,.20)'); }
    for (const k of s.foeInfo.move) { const [x, y] = k.split(',').map(Number); fill(x, y, 'rgba(240,160,60,.30)'); }
  }
  if (s.reach) for (const rec of s.reach.values()) {
    if (s.selected && rec.x === s.selected.x && rec.y === s.selected.y) continue;
    fill(rec.x, rec.y, 'rgba(70,150,240,.34)');
    ctx.strokeStyle = 'rgba(190,225,255,.7)'; ctx.lineWidth = 1.5;
    ctx.strokeRect(rec.x * TILE + 3, rec.y * TILE + 3, TILE - 6, TILE - 6);
  }
  if (s.targets) for (const k of s.targets) {
    const [x, y] = k.split(',').map(Number);
    const heal = s.targetKind === 'heal' || s.targetKind === 'radiance';
    fill(x, y, heal ? 'rgba(90,220,120,.38)' : 'rgba(240,70,50,.42)');
    ctx.strokeStyle = heal ? '#b8ffc9' : '#ffc4b8'; ctx.lineWidth = 2.5;
    const p = 4 + Math.sin(t / 160) * 2;
    ctx.strokeRect(x * TILE + p, y * TILE + p, TILE - 2 * p, TILE - 2 * p);
  }
  if (s.blastPreview) for (const k of s.blastPreview) {
    const [x, y] = k.split(',').map(Number);
    fill(x, y, 'rgba(255,140,40,.45)');
  }
  if (s.pathPreview && s.pathPreview.length > 1) {
    ctx.strokeStyle = 'rgba(255,240,190,.9)'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.setLineDash([2, 9]);
    ctx.beginPath();
    s.pathPreview.forEach((k, i) => {
      const [x, y] = k.split(',').map(Number);
      const cx = x * TILE + 32, cy = y * TILE + 32;
      if (i === 0) ctx.moveTo(cx, cy); else ctx.lineTo(cx, cy);
    });
    ctx.stroke(); ctx.setLineDash([]);
  }

  const sorted = [...s.units].sort((a, b) => a.py - b.py);
  for (const u of sorted) if (!u.dead || u.deadT < 700) drawUnit(ctx, u, t);

  if (s.selected && !s.selected.dead) {
    const u = s.selected;
    ctx.strokeStyle = '#ffd95e'; ctx.lineWidth = 3.5;
    const r = 27 + Math.sin(t / 200) * 2.5;
    ctx.beginPath();
    ctx.ellipse(u.px * TILE + 32, u.py * TILE + 54, r, r * 0.42, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (s.cursor && s.phase === 'player') {
    ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.lineWidth = 2.5;
    ctx.setLineDash([7, 5]);
    ctx.strokeRect(s.cursor.x * TILE + 2, s.cursor.y * TILE + 2, TILE - 4, TILE - 4);
    ctx.setLineDash([]);
  } else if (s.hover && s.phase === 'player') {
    ctx.strokeStyle = 'rgba(255,255,255,.65)'; ctx.lineWidth = 2;
    ctx.strokeRect(s.hover.x * TILE + 2, s.hover.y * TILE + 2, TILE - 4, TILE - 4);
  }

  for (const p of s.projectiles) {
    const x = (p.x + (p.tx - p.x) * p.t) * TILE + 32;
    const y = (p.y + (p.ty - p.y) * p.t) * TILE + 26 - Math.sin(p.t * Math.PI) * 26;
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(x, y, p.r || 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = p.color; ctx.globalAlpha = 0.5; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.lineTo(x - (p.tx - p.x) * 14, y - (p.ty - p.y) * 14 + 6); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  for (const f of s.floats) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - f.age / 1100);
    ctx.font = `bold ${f.big ? 30 : 23}px Georgia`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(10,6,2,.85)';
    const fx = f.x * TILE + 32, fy = f.y * TILE + 18 - f.age / 22;
    ctx.strokeText(f.text, fx, fy);
    ctx.fillStyle = f.color; ctx.fillText(f.text, fx, fy);
    ctx.restore();
  }
  if (s.phase === 'enemy') {
    ctx.fillStyle = 'rgba(90,16,10,.10)';
    ctx.fillRect(0, 0, W * TILE, H * TILE);
  }
}

// Painted landscape for the title sheet: dawn over the fort, banner flying.
export function drawTitleArt(canvas, seed) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#2b3350'); sky.addColorStop(0.55, '#8a5a3c'); sky.addColorStop(1, '#e0a458');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
  const rng = decorRng(seed, 4242);
  ctx.fillStyle = 'rgba(255,244,214,.85)';
  for (let i = 0; i < 46; i++) ctx.fillRect(rng.int(0, w), rng.int(0, 62), 2, 2);
  // sun
  const sun = ctx.createRadialGradient(w * 0.72, h * 0.62, 4, w * 0.72, h * 0.62, 74);
  sun.addColorStop(0, 'rgba(255,226,160,.95)'); sun.addColorStop(1, 'rgba(255,190,90,0)');
  ctx.fillStyle = sun; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#ffe6ae';
  ctx.beginPath(); ctx.arc(w * 0.72, h * 0.62, 24, 0, Math.PI * 2); ctx.fill();
  // far hills
  ctx.fillStyle = '#4c4030';
  ctx.beginPath(); ctx.moveTo(0, h);
  for (let x = 0; x <= w; x += 40) ctx.lineTo(x, h * 0.66 - Math.sin(x / 90 + seed % 7) * 16);
  ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
  // fort silhouette
  ctx.fillStyle = '#241b12';
  const fx = w * 0.16, fy = h * 0.30;
  ctx.fillRect(fx, fy + 34, 150, h - fy - 34);
  ctx.fillRect(fx - 16, fy, 34, h - fy);
  ctx.fillRect(fx + 132, fy + 10, 34, h - fy - 10);
  for (let i = 0; i < 5; i++) ctx.fillRect(fx + 4 + i * 30, fy + 24, 16, 12);
  ctx.fillRect(fx - 16, fy - 10, 10, 12); ctx.fillRect(fx + 8, fy - 10, 10, 12);
  // banner
  ctx.strokeStyle = '#171008'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(fx + 1, fy - 8); ctx.lineTo(fx + 1, fy - 58); ctx.stroke();
  ctx.fillStyle = '#c98f2d';
  ctx.beginPath();
  ctx.moveTo(fx + 1, fy - 58);
  ctx.quadraticCurveTo(fx + 34, fy - 52, fx + 58, fy - 44);
  ctx.quadraticCurveTo(fx + 32, fy - 40, fx + 1, fy - 38);
  ctx.closePath(); ctx.fill();
  // pine silhouettes
  ctx.fillStyle = '#1c2416';
  for (let i = 0; i < 15; i++) {
    const tx = rng.int(0, w), th = rng.int(34, 74), ty = h - rng.int(0, 8);
    if (tx > fx - 30 && tx < fx + 190) continue;
    ctx.beginPath();
    ctx.moveTo(tx, ty - th); ctx.lineTo(tx - th * 0.24, ty); ctx.lineTo(tx + th * 0.24, ty);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#141a10'; ctx.fillRect(0, h - 12, w, 12);
}
