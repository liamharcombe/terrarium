#!/usr/bin/env node
import { World } from '../src/engine/world.js';
import { writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';

function argument(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? fallback : process.argv[i+1];
}
if (process.argv.includes('--help')) {
  console.log('node tools/headless.mjs [--seed 42] [--size 128] [--steps 10000] [--mutation off] [--light 1] [--seep 1] [--csv output.csv]');
  process.exit(0);
}
const seed = Number(argument('seed', 42));
const size = Number(argument('size', 128));
const steps = Number(argument('steps', 10000));
const mutation = argument('mutation','on') !== 'off';
const light = Number(argument('light',1));
const seep = Number(argument('seep',1));
const csv = argument('csv','');
if (![seed,size,steps,light,seep].every(Number.isFinite) || !Number.isInteger(steps) || steps<0 || steps>20_000_000) {
  throw new Error('Invalid headless argument');
}
const world = new World({seed,width:size,height:size,mutationEnabled:mutation,sunlightScale:light,seepScale:seep});
const start = performance.now();
world.run(steps);
const elapsed = performance.now()-start;
console.log(JSON.stringify({seed,steps,mutation,light,seep,elapsedMs:Math.round(elapsed),
  ticksPerSecond:Math.round(steps / Math.max(.001, elapsed/1000)),
  final:world.summary(),events:world.events.length,history:world.samples.length}, null, 2));
if (csv) {
  const keys = Object.keys(world.samples[0]);
  writeFileSync(csv, [keys.join(','), ...world.samples.map(s=>keys.map(k=>s[k]).join(','))].join('\n')+'\n');
  console.log(`History written to ${csv}`);
}
