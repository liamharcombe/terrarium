import { Rng } from './rng.js';

export const STATES = 8;
export const MAX_PARTS = 32;
export const MAX_RADIUS = 8;
const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];

function rule(grow, enzymes, sense) { return { grow, enzymes, sense }; }
export function founderGenome() {
  // A viable branching ancestor. The same rules may be mutated into very
  // different connected bodies; no species or trophic roles are assigned.
  return [
    rule([2, 3, 4, 5], [9, 4, 0, 1], [1, 2, -1]),
    rule([0, 6, 0, 0], [12, 1, 0, 0], [2, 1, 0]),
    rule([0, 0, 7, 0], [10, 3, 0, 1], [2, 1, -1]),
    rule([0, 0, 0, 8], [11, 2, 0, 0], [2, 2, 0]),
    rule([0, 0, 0, 0], [1, 1, 0, 12], [3, 2, -2]),
    rule([0, 0, 0, 0], [12, 0, 0, 0], [2, 1, 0]),
    rule([0, 0, 0, 0], [9, 3, 0, 0], [2, 2, 0]),
    rule([0, 0, 0, 0], [10, 2, 0, 0], [2, 2, 0])
  ];
}
export function cloneGenome(genome) {
  return genome.map(r => ({grow: r.grow.slice(), enzymes: r.enzymes.slice(), sense: r.sense.slice()}));
}

/** Repeat a tiny local grammar breadth-first, with no implied species labels. */
export function develop(genome) {
  const parts = [{x: 0, y: 0, state: 0}];
  const occupied = new Set(['0,0']);
  for (let cursor = 0; cursor < parts.length && parts.length < MAX_PARTS; cursor++) {
    const part = parts[cursor];
    const transitions = genome[part.state].grow;
    for (let d = 0; d < 4 && parts.length < MAX_PARTS; d++) {
      const next = transitions[d];
      if (next === 0) continue;
      const x = part.x + DX[d], y = part.y + DY[d];
      if (Math.abs(x) > MAX_RADIUS || Math.abs(y) > MAX_RADIUS) continue;
      const key = `${x},${y}`;
      if (occupied.has(key)) continue;
      occupied.add(key);
      parts.push({x, y, state: next - 1});
    }
  }
  return parts;
}

export function weights(rule) {
  const sum = rule.enzymes[0] + rule.enzymes[1] + rule.enzymes[2] + rule.enzymes[3];
  const div = Math.max(1, sum);
  return rule.enzymes.map(v => v / div);
}

/** Mutates instructions (body topology), enzyme allocation, and sensory signs. */
export function mutate(genome, rng, probability = 0.24) {
  if (!(rng instanceof Rng)) throw new TypeError('An explicit saved RNG is required');
  if (rng.float() >= probability) return false;
  const before = JSON.stringify(genome);
  const edits = rng.float() < 0.15 ? 2 : 1;
  for (let edit = 0; edit < edits; edit++) {
    const r = genome[rng.range(STATES)];
    switch (rng.range(11)) {
      case 0: case 1: case 2: case 3:
        r.grow[rng.range(4)] = rng.range(STATES + 1);
        break;
      case 4: case 5: case 6: case 7: {
        const i = rng.range(4);
        const v = rng.float() < 0.14
          ? rng.range(13)
          : r.enzymes[i] + (rng.float() < 0.5 ? -2 : 2);
        r.enzymes[i] = Math.max(0, Math.min(12, v));
        break;
      }
      default: {
        const i = rng.range(3);
        const v = r.sense[i] + (rng.float() < 0.5 ? -1 : 1);
        r.sense[i] = Math.max(-8, Math.min(8, v));
      }
    }
  }
  return JSON.stringify(genome) !== before;
}

export function phenotype(genome, parts = develop(genome)) {
  let photo = 0, graze = 0, bite = 0, motor = 0;
  for (const p of parts) {
    const w = weights(genome[p.state]);
    photo += w[0]; graze += w[1]; bite += w[2]; motor += w[3];
  }
  const divisor = parts.length;
  return { parts: divisor, photo: photo/divisor, graze: graze/divisor,
    bite: bite/divisor, motor: motor/divisor };
}

/** Small stable genotype key, collision-tolerant (not a cryptographic identity). */
export function genotypeKey(genome) {
  let h = 2166136261;
  for (const r of genome) {
    for (const v of [...r.grow, ...r.enzymes, ...r.sense]) {
      h ^= v & 255; h = Math.imul(h, 16777619) >>> 0;
    }
  }
  return h >>> 0;
}

export function validGenome(g) {
  return Array.isArray(g) && g.length === STATES && g.every(r =>
    r && Array.isArray(r.grow) && r.grow.length === 4 &&
    r.grow.every(n => Number.isInteger(n) && n >= 0 && n <= STATES) &&
    Array.isArray(r.enzymes) && r.enzymes.length === 4 &&
    r.enzymes.every(n => Number.isInteger(n) && n >= 0 && n <= 12) &&
    Array.isArray(r.sense) && r.sense.length === 3 &&
    r.sense.every(n => Number.isInteger(n) && n >= -8 && n <= 8));
}
