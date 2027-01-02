import {readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {KPattern} from 'cubing/kpuzzle';
import {cube3x3x3} from 'cubing/puzzles';
import {experimentalSolve3x3x3IgnoringCenters} from 'cubing/search';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(scriptDir, '..');
const SOURCE_PATH = path.join(rootDir, 'public/assets/aistudio/f2l-algorithms_10f4da0c.json');
const DECK_PATH = path.join(rootDir, 'public/assets/aistudio/f2l-case-scrambles_32dbcfff.json');
const OUTPUT_PATH = path.join(rootDir, 'public/assets/aistudio/f2l-prebaked-scrambles.json');

const VARIANTS_PER_CASE = 3;
const MAX_ATTEMPTS_PER_VARIANT = 16;
const DEFAULT_CENTERS = [0, 1, 2, 3, 4, 5];
const U_LAYER_IDS = new Set([0, 1, 2, 3]);
const U_LAYER_POSITIONS = [0, 1, 2, 3];
const ALLOWED_MOVE_RE = /^[URFDLB](?:2|')?$/;

// Deterministic PRNG so pre-baked output is reproducible.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function tokenize(seq) {
  return String(seq || '').trim().split(/\s+/).filter(Boolean);
}

function invertMove(tok) {
  if (!tok || tok.endsWith('2')) return tok;
  if (tok.endsWith("'")) return tok.slice(0, -1);
  return `${tok}'`;
}

function invertSeq(seq) {
  return tokenize(seq).reverse().map(invertMove).join(' ');
}

function normalizeSeq(seq) {
  return tokenize(seq)
    .map(tok => (tok.endsWith("2'") ? tok.slice(0, -1) : tok))
    .join(' ');
}

function stripEdgeU(tokens) {
  let s = 0;
  let e = tokens.length;
  while (s < e && /^U/.test(tokens[s])) s += 1;
  while (e > s && /^U/.test(tokens[e - 1])) e -= 1;
  return tokens.slice(s, e);
}

function isInverse(cand, alg) {
  const c = tokenize(cand);
  const inv = tokenize(invertSeq(alg));
  if (c.length === 0 || inv.length === 0) return false;
  if (c.join(' ') === inv.join(' ')) return true;
  const sc = stripEdgeU(c).join(' ');
  const si = stripEdgeU(inv).join(' ');
  return sc.length > 0 && sc === si;
}

function applyCenterRot(centers, rot) {
  const [U, L, F, R, B, D] = centers;
  if (rot === 'y') return [U, F, R, B, L, D];
  if (rot === 'x') return [F, L, D, R, U, B];
  return [L, D, F, U, B, R];
}

function buildCenterResetMap() {
  const map = new Map();
  const queue = [{centers: [...DEFAULT_CENTERS], seq: []}];
  map.set(DEFAULT_CENTERS.join(','), '');
  const rots = [
    {tok: 'y', axis: 'y', reps: 1},
    {tok: "y'", axis: 'y', reps: 3},
    {tok: 'y2', axis: 'y', reps: 2},
    {tok: 'x', axis: 'x', reps: 1},
    {tok: "x'", axis: 'x', reps: 3},
    {tok: 'x2', axis: 'x', reps: 2},
    {tok: 'z', axis: 'z', reps: 1},
    {tok: "z'", axis: 'z', reps: 3},
    {tok: 'z2', axis: 'z', reps: 2},
  ];
  while (queue.length > 0 && map.size < 24) {
    const cur = queue.shift();
    for (const r of rots) {
      let next = cur.centers;
      for (let i = 0; i < r.reps; i += 1) next = applyCenterRot(next, r.axis);
      const key = next.join(',');
      if (!map.has(key)) {
        const nextSeq = [...cur.seq, r.tok];
        map.set(key, nextSeq.join(' '));
        queue.push({centers: next, seq: nextSeq});
      }
    }
  }
  return map;
}

const centerResetMap = buildCenterResetMap();

function findCenterResetRotation(centers) {
  const key = centers.join(',');
  if (key === DEFAULT_CENTERS.join(',')) return '';
  const rotToReach = centerResetMap.get(key);
  return rotToReach ? invertSeq(rotToReach) : '';
}

function countInversions(arr) {
  let inv = 0;
  for (let i = 0; i < arr.length; i += 1) {
    for (let j = i + 1; j < arr.length; j += 1) {
      if (arr[i] > arr[j]) inv += 1;
    }
  }
  return inv;
}

function permParity(orig, next) {
  const map = new Map();
  orig.forEach((v, i) => map.set(v, i));
  return countInversions(next.map(v => map.get(v) ?? 0)) % 2;
}

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function randomizeFreeLL(input, rng) {
  const corners = {pieces: [...input.CORNERS.pieces], orientation: [...input.CORNERS.orientation]};
  const edges = {pieces: [...input.EDGES.pieces], orientation: [...input.EDGES.orientation]};
  const centers = {
    pieces: [...input.CENTERS.pieces],
    orientation: [...input.CENTERS.orientation],
    orientationMod: input.CENTERS.orientationMod ? [...input.CENTERS.orientationMod] : [1, 1, 1, 1, 1, 1],
  };

  const freeC = U_LAYER_POSITIONS.filter(pos => U_LAYER_IDS.has(corners.pieces[pos]));
  const freeE = U_LAYER_POSITIONS.filter(pos => U_LAYER_IDS.has(edges.pieces[pos]));

  const origC = freeC.map(pos => corners.pieces[pos]);
  const origE = freeE.map(pos => edges.pieces[pos]);
  const nextC = freeC.length >= 2 ? shuffle([...origC], rng) : [...origC];
  const nextE = freeE.length >= 2 ? shuffle([...origE], rng) : [...origE];

  const cP = freeC.length >= 2 ? permParity(origC, nextC) : 0;
  const eP = freeE.length >= 2 ? permParity(origE, nextE) : 0;
  if (cP !== eP) {
    if (freeE.length >= 2) [nextE[0], nextE[1]] = [nextE[1], nextE[0]];
    else if (freeC.length >= 2) [nextC[0], nextC[1]] = [nextC[1], nextC[0]];
  }

  freeC.forEach((pos, idx) => { corners.pieces[pos] = nextC[idx]; });
  freeE.forEach((pos, idx) => { edges.pieces[pos] = nextE[idx]; });

  if (freeC.length >= 2) {
    let sum = 0;
    const twists = freeC.map((_, idx) => {
      if (idx === freeC.length - 1) return (3 - (sum % 3)) % 3;
      const d = Math.floor(rng() * 3);
      sum += d;
      return d;
    });
    const unchanged =
      nextC.every((v, i) => v === origC[i]) &&
      nextE.every((v, i) => v === origE[i]) &&
      twists.every(t => t === 0);
    const finalTwists = unchanged
      ? freeC.map((_, idx) => (idx === 0 ? 1 : idx === freeC.length - 1 ? 2 : 0))
      : twists;
    freeC.forEach((pos, idx) => {
      corners.orientation[pos] = (corners.orientation[pos] + finalTwists[idx]) % 3;
    });
  }

  if (freeE.length >= 2) {
    let sum = 0;
    const flips = freeE.map((_, idx) => {
      if (idx === freeE.length - 1) return sum % 2;
      const f = Math.floor(rng() * 2);
      sum += f;
      return f;
    });
    freeE.forEach((pos, idx) => {
      edges.orientation[pos] = (edges.orientation[pos] + flips[idx]) % 2;
    });
  }

  return {CORNERS: corners, EDGES: edges, CENTERS: centers};
}

function preservesF2LAndCross(canonical, candidate) {
  for (let pos = 0; pos < 8; pos += 1) {
    const piece = canonical.CORNERS.pieces[pos];
    if (piece >= 4 || pos >= 4) {
      if (candidate.CORNERS.pieces[pos] !== piece) return false;
      if (candidate.CORNERS.orientation[pos] !== canonical.CORNERS.orientation[pos]) return false;
    }
  }
  for (let pos = 0; pos < 12; pos += 1) {
    const piece = canonical.EDGES.pieces[pos];
    if (piece >= 4 || pos >= 4) {
      if (candidate.EDGES.pieces[pos] !== piece) return false;
      if (candidate.EDGES.orientation[pos] !== canonical.EDGES.orientation[pos]) return false;
    }
  }
  for (let i = 0; i < 6; i += 1) {
    if (candidate.CENTERS.pieces[i] !== DEFAULT_CENTERS[i]) return false;
  }
  return true;
}

function makeKey(rec) {
  return rec.category === 'Advanced F2L'
    ? `adv:${String(rec.case).trim()}|${rec.slot}`
    : `${Number(rec.case)}|${rec.slot}`;
}

async function main() {
  const start = Date.now();
  const rng = mulberry32(0xF2102026);
  const standard = process.argv.includes('--standard');
  const records = standard
    ? (await import('../src/data/cases.ts')).F2L_CASES.flatMap(c =>
        Object.entries(c.slots).map(([slot, moves]) => ({case: c.case, slot, ...moves})))
    : JSON.parse(await readFile(SOURCE_PATH, 'utf8')).records;
  const kpuzzle = await cube3x3x3.kpuzzle();

  const out = {};
  const deck = [];
  let totalGenerated = 0;

  for (let idx = 0; idx < records.length; idx += 1) {
    const rec = records[idx];
    const key = makeKey(rec);
    const cleanSetup = normalizeSeq(rec.setup);
    const alg = normalizeSeq(rec.algorithm);

    const basePattern = kpuzzle.defaultPattern().applyAlg(cleanSetup);
    const resetRot = findCenterResetRotation(basePattern.patternData.CENTERS.pieces);
    const canonical = resetRot
      ? kpuzzle.defaultPattern().applyAlg(`${resetRot} ${cleanSetup}`)
      : basePattern;
    const canonData = canonical.patternData;

    const variants = [];
    const seen = new Set();

    while (variants.length < VARIANTS_PER_CASE + 1) {
      let found = null;
      for (let attempt = 0; attempt < MAX_ATTEMPTS_PER_VARIANT; attempt += 1) {
        const randData = randomizeFreeLL(canonData, rng);
        const target = new KPattern(kpuzzle, randData);
        const sol = await experimentalSolve3x3x3IgnoringCenters(target);
        const scramble = normalizeSeq(sol.invert().toString());
        if (!scramble || seen.has(scramble)) continue;

        const tokens = tokenize(scramble);
        if (tokens.length === 0 || !tokens.every(tok => ALLOWED_MOVE_RE.test(tok))) continue;
        if (isInverse(scramble, alg)) continue;

        const applied = kpuzzle.defaultPattern().applyAlg(scramble).patternData;
        if (!preservesF2LAndCross(canonData, applied)) continue;

        found = scramble;
        break;
      }

      if (!found) {
        throw new Error(`Failed to generate clean variant #${variants.length + 1} for ${key} (${cleanSetup})`);
      }

      seen.add(found);
      variants.push(found);
      totalGenerated += 1;
    }

    // First scramble is the offline fallback, with three more for random practice.
    if (standard) {
      out[key] = variants;
      continue;
    }
    const {category, subgroup, slot, name, algorithm} = rec;
    deck.push({category, subgroup, case: rec.case, slot, name,
      scramble_setup: variants.shift(), solving_algorithm: algorithm});
    out[key] = variants;
    if ((idx + 1) % 50 === 0 || idx + 1 === records.length) {
      console.log(`Generated ${idx + 1}/${records.length} cases (${totalGenerated} scrambles, ${((Date.now() - start) / 1000).toFixed(1)}s)`);
    }
  }

  if (standard) {
    if (Object.keys(out).length !== 164) throw Error('Incomplete Standard deck');
    await writeFile(path.join(rootDir, 'src/data/standardScrambles.json'), JSON.stringify(out, null, 2) + '\n');
    process.exit(0);
  }

  const payload = {
    version: 1,
    variantsPerCase: VARIANTS_PER_CASE,
    count: Object.keys(out).length,
    scrambles: out,
  };

  if (records.length !== 380 || payload.count !== records.length) throw Error('Incomplete practice deck');
  await writeFile(DECK_PATH, JSON.stringify({generator: 'scripts/generate-prebaked-scrambles.mjs',
    records: deck}, null, 2) + '\n', 'utf8');
  await writeFile(OUTPUT_PATH, `${JSON.stringify(payload)}\n`, 'utf8');
  const bytes = Buffer.byteLength(JSON.stringify(payload), 'utf8');
  console.log(`Wrote ${OUTPUT_PATH} (${payload.count} cases, ${totalGenerated} scrambles, ${(bytes / 1024).toFixed(1)} KiB).`);
  process.exit(0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
