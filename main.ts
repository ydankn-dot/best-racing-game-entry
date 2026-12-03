// Emberline GP — the entry program (Node 22, standard library only).
// It hands the game in: copies game/ and screenshots/ from beside this file
// to /output and writes /output/dossier.json with the vendored make.fun
// library, the summary the judge reads. Outside the grader's container,
// MAKEFUN_OUTPUT_DIR stands in for /output:
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// The program runs twice and both runs must write the same bytes: copying
// files and building the dossier are both deterministic, so they do.

import { cpSync, existsSync, lstatSync, mkdirSync, openSync, closeSync, readSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, DossierError, GAME_PATH_MAX_BYTES, INDEX_HTML_MAX_BYTES, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's own caps: only text_max_bytes shapes the dossier's bytes; the
// rest refuse an entry the scorer would refuse (more than 4 screenshots or one
// over 256 KiB; game/ over 993 files or 48 MiB in all, or a path over 1000 bytes).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(dossierRefusalReport(out, err));
  process.exitCode = 1;
}

/**
 * Every refusal buildDossier would make of the output directory, one line
 * each, where buildDossier itself stops at the first: a cap with the path over
 * it and what was measured, or another rule a file breaks. It reads only
 * directory listings and each screenshot's first 8 bytes.
 */
function dossierRefusalReport(dir: string, err: Error): string {
  const found: string[] = [];
  const n = (v: number): string => v.toLocaleString('en-US');
  const gameDir = join(dir, 'game');
  const shotsDir = join(dir, 'screenshots');

  const listDir = (path: string, shown: string) => {
    try {
      return readdirSync(path, { withFileTypes: true });
    } catch {
      found.push(`dossier: ${shown} cannot be read`);
      return [];
    }
  };

  // game/: plain files and directories only, within the caps.
  let gameEntries = 0;
  let gameBytes = 0;
  let indexBytes = -1;
  try {
    if (!lstatSync(gameDir).isDirectory()) {
      found.push('dossier: game/ is missing or not a directory (it is a directory of static files, its index.html at its root)');
    } else {
      const stack: string[] = [''];
      while (stack.length > 0) {
        const rel = stack.pop()!;
        for (const entry of listDir(rel === '' ? gameDir : join(gameDir, rel), rel === '' ? 'game/' : `game/${rel}/`)) {
          const path = rel === '' ? entry.name : `${rel}/${entry.name}`;
          if (Buffer.byteLength(path) > GAME_PATH_MAX_BYTES) {
            found.push(`dossier cap: game/${path} is a path of ${n(Buffer.byteLength(path))} bytes (max ${n(GAME_PATH_MAX_BYTES)})`);
          }
          gameEntries += 1;
          const st = lstatSync(join(gameDir, path));
          if (st.isDirectory()) stack.push(path);
          else if (st.isFile()) {
            gameBytes += st.size;
            if (path === 'index.html') indexBytes = st.size;
          } else {
            found.push(`dossier: game/${path} is a symbolic link or special file (game/ holds plain files and directories only)`);
          }
        }
      }
      if (gameEntries > caps.game_max_files) found.push(`dossier cap: game/ has ${n(gameEntries)} files and directories (max ${n(caps.game_max_files)})`);
      if (gameBytes > caps.game_max_bytes) found.push(`dossier cap: game/'s files come to ${n(gameBytes)} bytes (max ${n(caps.game_max_bytes)})`);
      if (indexBytes === -1) found.push('dossier: game/index.html is missing (the page a browser opens, at game/\'s root)');
      else if (indexBytes > INDEX_HTML_MAX_BYTES) found.push(`dossier cap: game/index.html is ${n(indexBytes)} bytes (max ${n(INDEX_HTML_MAX_BYTES)})`);
    }
  } catch {
    found.push('dossier: game/ cannot be read');
  }

  // screenshots/: 1 to 4 PNG or JPEG files, within the caps.
  try {
    if (!lstatSync(shotsDir).isDirectory()) {
      found.push('dossier: screenshots/ is missing or not a directory (it holds your PNG or JPEG screenshots, the first by name the cover)');
    } else {
      const shots = listDir(shotsDir, 'screenshots/')
        .filter((e) => e.isFile() && !e.name.startsWith('.'))
        .map((e) => e.name)
        .sort();
      if (shots.length === 0) found.push('dossier: screenshots/ holds no image (the first by name is the cover)');
      if (shots.length > Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES)) {
        found.push(`dossier cap: screenshots/ has ${n(shots.length)} files (max ${n(DOSSIER_MAX_IMAGES)}): ${shots.join(', ')}`);
      }
      const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
      for (const name of shots) {
        if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
          found.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
        }
        const bytes = lstatSync(join(shotsDir, name)).size;
        if (bytes > maxShotBytes) found.push(`dossier cap: screenshots/${name} is ${n(bytes)} bytes (max ${n(maxShotBytes)})`);
        const head = Buffer.alloc(8);
        const fd = openSync(join(shotsDir, name), 'r');
        try {
          readSync(fd, head, 0, 8, 0);
        } finally {
          closeSync(fd);
        }
        if (!head.equals(png) && !(head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)) {
          found.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG (screenshots/ holds only the images)`);
        }
      }
    }
  } catch {
    found.push('dossier: screenshots/ cannot be read');
  }

  if (found.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${found.length === 1 ? '1 reason' : `${found.length} reasons`}):`,
    ...found.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}
