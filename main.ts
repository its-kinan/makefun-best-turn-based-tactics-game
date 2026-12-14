// Ashen Banner — entry point (Node 22+, standard library only).
//
// The game itself is the static site under game/ (open game/index.html via any
// static server; it makes no network requests). This program hands the entry
// in: it copies game/ and screenshots/ beside this file into the output
// directory and writes dossier.json there with the vendored make.fun library.
//
// Output directory: MAKEFUN_OUTPUT_DIR, else OUTPUT_DIR, else /output
// (empty strings fall through). The copy is byte-for-byte, so running twice
// produces identical output.
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR || process.env.OUTPUT_DIR || '/output';

// Caps the scorer enforces; passing them makes buildDossier refuse an entry
// the scorer would refuse (too many/large screenshots, oversized game tree).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log('dossier.json written to ' + out);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error('main.ts: no dossier.json written: ' + err.message);
  process.exitCode = 1;
}
