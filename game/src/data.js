// Static game data: terrain, unit classes and the three campaign maps.
// Maps are 12 wide x 10 tall. Legend of map glyphs:
//   . plain   F forest   H hill   ~ water   # wall   * fort   = bridge(plain)

export const W = 12;
export const H = 10;

export const TERRAIN = {
  plain:  { name: 'Plain',  cost: 1,        evade: 0,  def: 0, blurb: 'Open ground. No cover.' },
  bridge: { name: 'Bridge', cost: 1,        evade: 0,  def: 0, blurb: 'Planks over the water. No cover.' },
  forest: { name: 'Forest', cost: 2,        evade: 20, def: 1, blurb: 'Cost 2 to enter. +20 evade, +1 defence.' },
  hill:   { name: 'Hill',   cost: 2,        evade: 15, def: 1, blurb: 'Cost 2 to enter. +15 evade, +1 defence, +10 aim for ranged.' },
  fort:   { name: 'Fort',   cost: 1,        evade: 25, def: 2, blurb: 'Old stonework. +25 evade, +2 defence.' },
  water:  { name: 'Water',  cost: Infinity, evade: 0,  def: 0, blurb: 'Too deep to cross.' },
  wall:   { name: 'Wall',   cost: Infinity, evade: 0,  def: 0, blurb: 'Solid stone. Impassable.' },
};

export const GLYPH = {
  '.': 'plain', '=': 'bridge', F: 'forest', H: 'hill',
  '~': 'water', '#': 'wall', '*': 'fort',
};

// Class table. range is [min, max] in Manhattan tiles. ability is the special
// action; healers additionally mend one ally per turn as their basic action.
export const CLASSES = {
  knight: {
    label: 'Knight', glyph: 'sword', hp: 34, move: 5, dmg: 9, range: [1, 1],
    ability: { id: 'cleave', name: 'Cleave', cooldown: 3,
      blurb: 'Strike every adjacent foe for full damage.' },
    color: '#5aa7e8', trim: '#dceeff',
  },
  ranger: {
    label: 'Ranger', glyph: 'bow', hp: 24, move: 5, dmg: 8, range: [2, 3],
    ability: { id: 'pierce', name: 'Piercing Shot', cooldown: 3,
      blurb: 'Range 2–4, ignores terrain cover and defence.' },
    color: '#7fc96b', trim: '#e6f5d8',
  },
  mage: {
    label: 'Ember Mage', glyph: 'staff', hp: 22, move: 4, dmg: 11, range: [2, 2],
    ability: { id: 'blast', name: 'Ember Blast', cooldown: 3,
      blurb: 'Hurl fire at a tile within 3: 8 damage to all in the 3×3 patch (friend or foe).' },
    color: '#e08a4c', trim: '#ffe9d2',
  },
  cleric: {
    label: 'Cleric', glyph: 'mace', hp: 25, move: 5, dmg: 6, range: [1, 2],
    heal: 12, healRange: [1, 2],
    ability: { id: 'radiance', name: 'Radiance', cooldown: 4,
      blurb: 'Mend every ally within 2 tiles for 10 HP.' },
    color: '#f0d98c', trim: '#fff7dd',
  },
  raider: {
    label: 'Raider', glyph: 'axe', hp: 16, move: 5, dmg: 5, range: [1, 1],
    color: '#c65b4e', trim: '#ffd9d2',
  },
  archer: {
    label: 'Ash Archer', glyph: 'bow', hp: 15, move: 4, dmg: 5, range: [2, 3],
    color: '#a8576e', trim: '#f6dbe4',
  },
  acolyte: {
    label: 'Ash Acolyte', glyph: 'staff', hp: 15, move: 4, dmg: 4, range: [1, 2],
    heal: 9, healRange: [1, 2],
    color: '#8d6fc0', trim: '#e6dcf7',
  },
  brute: {
    label: 'Brute', glyph: 'club', hp: 26, move: 4, dmg: 8, range: [1, 1],
    color: '#9c4a38', trim: '#f3cfc2',
  },
  warlord: {
    label: 'Ashen Warlord', glyph: 'greatsword', hp: 34, move: 5, dmg: 10, range: [1, 1],
    boss: true,
    color: '#6e2a4e', trim: '#f2c14e',
  },
};

export const SQUAD = [
  { cls: 'knight', name: 'Bram' },
  { cls: 'ranger', name: 'Sella' },
  { cls: 'mage',   name: 'Odric' },
  { cls: 'cleric', name: 'Mira' },
];

// Each map: terrain rows, player start tiles, enemy roster [class, x, y],
// par rounds for the star rating, and the briefing line.
export const MAPS = [
  {
    name: 'The Ford',
    briefing: 'Raiders hold the far bank. Cross the bridge, use the trees, and rout them.',
    par: 7,
    rows: [
      '..F....~~.F.',
      '.F..H..~~...',
      '....F..~~.H.',
      '..H....==...',
      '.....F.==.F.',
      '.F.....~~...',
      '...H...~~.F.',
      '..F....~~...',
      '.H..F..~~.H.',
      '....F..~~...',
    ],
    start: [[1, 4], [0, 5], [1, 6], [0, 3]],
    foes: [
      ['raider', 9, 3], ['raider', 10, 5], ['archer', 11, 4],
      ['raider', 9, 7], ['archer', 10, 1], ['acolyte', 11, 6],
    ],
  },
  {
    name: 'The Ashen Grove',
    briefing: 'The grove is thick with ash and ambush. Hills are your friend; so is Mira.',
    par: 8,
    rows: [
      '.F.F....F.F.',
      'F..H..##..F.',
      '..F...##.H..',
      '.H..F....F..',
      '....FF..H...',
      '..F....F..F.',
      '.F..H....H..',
      '...F..##....',
      '.H....##..F.',
      '..F.F....F..',
    ],
    start: [[1, 8], [0, 9], [2, 9], [0, 7]],
    foes: [
      ['raider', 7, 4], ['archer', 8, 3], ['raider', 9, 6],
      ['brute', 10, 4], ['acolyte', 11, 2], ['archer', 6, 0],
      ['raider', 5, 2],
    ],
  },
  {
    name: 'The Old Fort',
    briefing: 'The Ashen Warlord waits behind his walls. Bring him down and the banner flies again.',
    par: 9,
    rows: [
      '....#....#..',
      '.F..#.*..#F.',
      '..H.#....#..',
      '....##..##..',
      '.F......F...',
      '...H..H.....',
      '..F......F..',
      '....#....#..',
      '.H..#..*.#..',
      '....#....#..',
    ],
    start: [[0, 4], [1, 5], [0, 6], [1, 3]],
    foes: [
      ['raider', 8, 4], ['archer', 10, 3], ['brute', 9, 5],
      ['acolyte', 10, 6], ['raider', 7, 8],
      ['warlord', 6, 1],
    ],
  },
];
