// Amber Sky — Golden-Hour Flight: the hand-in program.
//
// The game itself is the static site under game/ (open game/index.html in a
// desktop browser; it plays offline with no network requests). This program
// is only the courier: it copies game/ and screenshots/ from beside this
// file into the output directory — /output in the grader, or
// MAKEFUN_OUTPUT_DIR when set locally — and writes dossier.json there using
// buildDossier from the vendored make.fun library, so the judge receives
// the game, its screenshots and a summary of its source in one place.
//
// Local check:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Play locally:
//   node serve.ts   then open http://localhost:8080

import {
  cpSync, existsSync, lstatSync, mkdirSync, readdirSync, writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier, DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, DossierError,
  GAME_PATH_MAX_BYTES, INDEX_HTML_MAX_BYTES, type DossierCaps,
} from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The caps the scorer enforces. text_max_bytes shapes how much source the
// dossier carries; the rest mirror refusals the scorer would make anyway
// (too many or too-large screenshots, an oversized game tree), so failing
// here with a clear message beats failing silently at grading time.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyIntoOutput(name: string): void {
  const source = join(repoRoot, name);
  const target = join(outputDir, name);
  mkdirSync(target, { recursive: true });
  if (existsSync(source)) {
    cpSync(source, target, { recursive: true });
  }
}

mkdirSync(outputDir, { recursive: true });
copyIntoOutput('game');
copyIntoOutput('screenshots');

try {
  const dossier = buildDossier(outputDir, caps);
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  const parsed = JSON.parse(new TextDecoder().decode(dossier)) as {
    images?: unknown[];
  };
  console.log(
    'Amber Sky handed in: dossier.json written to ' + outputDir
    + ' (' + dossier.length + ' bytes, '
    + (parsed.images?.length ?? 0) + ' screenshots).',
  );
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at the first problem; list every problem we can see
  // so one local run is enough to fix them all.
  console.error('main.ts: no dossier.json written. Problems found:');
  for (const problem of describeProblems(outputDir, err)) {
    console.error('  ' + problem);
  }
  process.exitCode = 1;
}

// Walk the copied tree the way the dossier builder does and describe, in
// plain words, anything that breaks a cap or a format rule.
function describeProblems(dir: string, firstError: DossierError): string[] {
  const problems: string[] = [];
  const num = (value: number): string => value.toLocaleString('en-US');

  const gameDir = join(dir, 'game');
  if (!isDirectory(gameDir)) {
    problems.push('game/ is missing (it must hold the static site, index.html at its root)');
  } else {
    let entries = 0;
    let totalBytes = 0;
    let indexBytes = -1;
    const stack = [''];
    while (stack.length > 0) {
      const rel = stack.pop() as string;
      for (const entry of safeListing(join(gameDir, rel))) {
        const path = rel === '' ? entry.name : rel + '/' + entry.name;
        entries += 1;
        if (Buffer.byteLength(path) > (caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES)) {
          problems.push('game/' + path + ' has a path over '
            + num(caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES) + ' bytes');
        }
        const stats = lstatSync(join(gameDir, path));
        if (stats.isDirectory()) {
          stack.push(path);
        } else if (stats.isFile()) {
          totalBytes += stats.size;
          if (path === 'index.html') indexBytes = stats.size;
        } else {
          problems.push('game/' + path + ' is a link or special file; only plain files belong in game/');
        }
      }
    }
    if (entries > (caps.game_max_files ?? Infinity)) {
      problems.push('game/ has ' + num(entries) + ' entries, over the cap of '
        + num(caps.game_max_files as number));
    }
    if (totalBytes > (caps.game_max_bytes ?? Infinity)) {
      problems.push('game/ totals ' + num(totalBytes) + ' bytes, over the cap of '
        + num(caps.game_max_bytes as number));
    }
    if (indexBytes < 0) {
      problems.push('game/index.html is missing');
    } else if (indexBytes > INDEX_HTML_MAX_BYTES) {
      problems.push('game/index.html is ' + num(indexBytes) + ' bytes, over the cap of '
        + num(INDEX_HTML_MAX_BYTES));
    }
  }

  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!isDirectory(shotsDir)) {
    problems.push('screenshots/ is missing (it holds 3 or 4 PNG/JPEG screenshots)');
  } else {
    const shots = safeListing(shotsDir)
      .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
      .map((entry) => entry.name)
      .sort();
    if (shots.length === 0) {
      problems.push('screenshots/ holds no image');
    }
    if (shots.length > maxShots) {
      problems.push('screenshots/ has ' + shots.length + ' files, over the cap of '
        + maxShots + ': ' + shots.join(', '));
    }
    for (const name of shots) {
      const bytes = lstatSync(join(shotsDir, name)).size;
      if (bytes > maxShotBytes) {
        problems.push('screenshots/' + name + ' is ' + num(bytes)
          + ' bytes, over the cap of ' + num(maxShotBytes));
      }
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
        problems.push('screenshots/' + name + ' has a name outside letters, digits and . _ -');
      }
    }
  }

  problems.push('first refusal from buildDossier: ' + firstError.message);
  return problems;
}

function isDirectory(path: string): boolean {
  try {
    return lstatSync(path).isDirectory();
  } catch {
    return false;
  }
}

function safeListing(path: string) {
  try {
    return readdirSync(path, { withFileTypes: true });
  } catch {
    return [];
  }
}
