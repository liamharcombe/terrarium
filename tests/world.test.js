import test from 'node:test';
import assert from 'node:assert/strict';
import { World, LIMITS } from '../src/engine/world.js';
import { Rng } from '../src/engine/rng.js';
import { founderGenome, cloneGenome, develop, mutate, phenotype, validGenome } from '../src/engine/genome.js';
import { createEnvelope, importEnvelope, calculateMissedSteps } from '../src/storage.js';
import { runContest } from '../tools/experiment.mjs';

const sumMineral = world => world.mineral.reduce((a,b)=>a+b,0);

// Real bodies are developed from mutable grammar, not predefined visual sprites.
test('development is connected, bounded and capable of new body structures', () => {
  const founder = founderGenome();
  const parts = develop(founder);
  assert.ok(parts.length > 1 && parts.length <= 32);
  const cells = new Set(parts.map(p => `${p.x},${p.y}`));
  assert.equal(cells.size,parts.length);
  for (const p of parts.slice(1)) {
    assert.ok([[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dy])=>cells.has(`${p.x+dx},${p.y+dy}`)));
  }
  const original = parts.map(p=>`${p.x}:${p.y}`).join('|');
  let newStructure = false;
  for (let seed = 1; seed <= 500; seed++) {
    const altered = cloneGenome(founder);
    mutate(altered, new Rng(seed), 1);
    if (develop(altered).map(p=>`${p.x}:${p.y}`).join('|') !== original) {
      newStructure = true; break;
    }
  }
  assert.equal(newStructure,true,'No structural development changes found in sampled mutations');
});

test('mutation-disabled children inherit exact genomic instructions; changed children trace parents', () => {
  const world = new World({width:32,height:32,founderCount:0,mutationEnabled:false,
    sunlightScale:0,seepScale:0,seed:13});
  world.mineral.fill(0);
  const parent = world.addFounder(founderGenome(),{x:7,y:8,energy:150});
  world.step();
  assert.equal(world.organisms.length,2);
  const child = world.organisms.find(o=>o.parent===parent.id);
  assert.ok(child);
  assert.deepEqual(child.genome,parent.genome);
  assert.equal(child.generation,1);
  assert.equal(child.lineage,parent.lineage);
  const a = cloneGenome(founderGenome());
  const b = cloneGenome(a);
  assert.ok(mutate(b, new Rng(8), 1));
  assert.notDeepEqual(a,b);
  assert.equal(validGenome(b),true);
});

test('the reproduction energy budget pays child energy and construction loss', () => {
  const world = new World({width:32,height:32,seed:2,founderCount:0,
    mutationEnabled:false,sunlightScale:0,seepScale:0});
  world.mineral.fill(0);
  const parent = world.addFounder(founderGenome(),{energy:140});
  const before = parent.energy;
  const body = parent.body.length;
  const motor = parent.body.reduce((s,p)=>s+p.w[3],0);
  const sensory = parent.body.reduce((s,p)=>s+(parent.genome[p.state].sense.some(Boolean)?.0018:0),0);
  const maintenance = .08 + .040*body + .025*motor + sensory;
  const cost = World.reproductionCost(body);
  world.step();
  assert.equal(world.organisms.length,2);
  const total = world.organisms.reduce((s,o)=>s+o.energy,0);
  assert.ok(Math.abs(total - (before - maintenance - cost.construction)) < 1e-9);
  assert.equal(world.totalSunlight,0);
  assert.equal(world.totalSeep,0);
});

test('nonexistent resources cannot be consumed or create energy', () => {
  const world = new World({width:32,height:32,seed:3,founderCount:0,
    sunlightScale:0,seepScale:0,mutationEnabled:false});
  world.mineral.fill(0);
  const o = world.addFounder(founderGenome(),{x:10,y:10,energy:30});
  const mass = sumMineral(world);
  assert.equal(world.takeMineral(0,10),0);
  world.step();
  assert.equal(sumMineral(world),mass);
  assert.ok(o.energy < 30 && o.energy > 0);
  assert.ok(world.mineral.every(v=>v>=0));
});

test('contact extraction removes victim energy with transfer inefficiency', () => {
  const world = new World({width:32,height:32,seed:11,founderCount:0,
    sunlightScale:0,seepScale:0,mutationEnabled:false});
  world.mineral.fill(0);
  const attackerGenome = founderGenome();
  for(const r of attackerGenome) r.enzymes = [0,0,12,0];
  const inertGenome = founderGenome();
  for(const r of inertGenome) r.enzymes = [0,0,0,0];
  const attacker = world.addFounder(attackerGenome,{x:14,y:14,energy:20});
  const victim = world.addFounder(inertGenome,{x:14,y:14,energy:20});
  world.step();
  assert.ok(victim.energy < 20);
  assert.ok(attacker.energy > 20-.5,'Attacker did not receive contact energy');
  assert.ok(attacker.energy + victim.energy < 40,'Contact created net energy');
});

test('starvation allows complete extinction without reseeding', () => {
  const world = new World({width:48,height:48,seed:4,founderCount:2,
    sunlightScale:0,seepScale:0});
  world.mineral.fill(0);
  world.run(500);
  assert.equal(world.organisms.length,0);
  assert.ok(world.events.some(e=>e.type==='extinction'));
  world.run(100);
  assert.equal(world.organisms.length,0);
});

test('resizing changes the real habitat while conserving mineral and energies', () => {
  const world = new World({width:96,height:96,seed:7});
  world.run(70);
  const before = sumMineral(world);
  const energies = world.organisms.map(o=>o.energy);
  const oldWidth = world.width;
  assert.equal(world.reshapeToAspect(.5),true);
  assert.notEqual(world.width,oldWidth);
  assert.equal(world.areaTarget,96*96);
  const after = sumMineral(world);
  assert.ok(Math.abs(before-after)/before < 3e-6, `Mass changed: ${before} ${after}`);
  assert.deepEqual(world.organisms.map(o=>o.energy),energies);
  assert.ok(world.events.some(e=>e.type==='reshape'));
});

test('checkpoint roundtrip reproduces the *entire future* tick for tick', () => {
  const original = new World({width:72,height:80,seed:54321});
  original.run(150);
  original.reshapeToAspect(.55);
  original.run(40);
  const loaded = World.fromData(original.toData());
  assert.deepEqual(loaded.toData(),original.toData());
  original.run(330);
  loaded.run(330);
  assert.deepEqual(loaded.toData(),original.toData());
});

test('export envelope detects corruption and preserves saved time metadata', () => {
  const world = new World({width:48,height:48,seed:4});
  world.run(25);
  const record = createEnvelope(world,{revision:7,pendingCatchup:600,savedAt:1_700_000_000_000});
  const imported = importEnvelope(JSON.stringify(record));
  assert.equal(imported.world.tick,world.tick);
  assert.equal(imported.pendingCatchup,600);
  assert.equal(imported.savedAt,1_700_000_000_000);
  assert.throws(() => importEnvelope(JSON.stringify({...record,payload:record.payload.slice(1)})),/corrupt/);
  assert.equal(calculateMissedSteps(1000,31000),240);
});

test('local resource limitation and selection favor a phototroph in bright conditions', () => {
  const bright = [], dim = [];
  for (const seed of [1,2,3,4]) {
    bright.push(runContest({seed,light:1.6,steps:100,size:96}));
    dim.push(runContest({seed,light:.1,steps:100,size:96}));
  }
  const mean = list => list.reduce((a,b)=>a+b.sharePhoto,0)/list.length;
  assert.ok(mean(bright) > mean(dim)+.45,
    `No differential survival: bright ${mean(bright)} dim ${mean(dim)}`);
  // Mutation is OFF in this contest; this is *selection on existing variation*,
  // explicitly not a demonstration of novel adaptation or speciation.
});

test('long runs keep all evolving histories and individuals within explicit bounds', () => {
  const world = new World({width:96,height:96,seed:22});
  world.run(5000);
  assert.ok(world.organisms.length <= LIMITS.maxOrganisms);
  assert.ok(world.lineages.length <= LIMITS.maxLineages);
  assert.ok(world.events.length <= LIMITS.maxEvents);
  assert.ok(world.samples.length <= LIMITS.maxSamples);
  assert.ok(world.organisms.every(o=>Number.isFinite(o.energy) && o.energy>0 && o.body.length<=32));
  assert.ok(world.mineral.every(v=>Number.isFinite(v) && v>=0));
  const m = world.summary();
  assert.ok(Number.isFinite(m.meanParts) && Number.isFinite(m.totalEnergy));
});

test('deterministic RNG state and genetic phenotype are stable', () => {
  const a = new Rng(923), b = new Rng(923);
  for(let i=0;i<1000;i++) assert.equal(a.u32(),b.u32());
  assert.equal(a.state,b.state);
  const p = phenotype(founderGenome());
  assert.ok(p.photo>0 && p.motor>0 && p.parts>1);
  assert.ok(Math.abs(p.photo+p.graze+p.bite+p.motor-1)<1e-10);
});

// Minimal IndexedDB transaction double: enough to test alternating recovery
// without introducing dependencies or pretending to test a real browser.
test('two-slot checkpoint writer recovers last valid world after newest slot corruption', async () => {
  const {saveWorld, loadWorld} = await import('../src/storage.js');
  const records = new Map();
  const db = {
    transaction(_name, mode) {
      const tx = {oncomplete: null, onerror: null, onabort: null};
      tx.objectStore = () => ({
        get(key) {
          const req = {result: undefined, onsuccess:null, onerror:null};
          queueMicrotask(() => {
            req.result = records.get(key);
            req.onsuccess?.();
          });
          return req;
        },
        put(value, key) {
          if (mode !== 'readwrite') throw new Error('Read-only transaction');
          queueMicrotask(() => {
            records.set(key, value);
            tx.oncomplete?.();
          });
        }
      });
      return tx;
    }
  };
  const world = new World({width:32,height:32,seed:10});
  await saveWorld(db, world, 120);
  world.run(20);
  await saveWorld(db, world, 100);
  const loaded = await loadWorld(db);
  assert.equal(loaded.checkpoint.world.tick,20);
  assert.equal(loaded.checkpoint.pendingCatchup,100);
  // The last completed revision is in B; break it but leave revision A intact.
  records.get('B').digest = '00000000';
  const recovered = await loadWorld(db);
  assert.equal(recovered.corrupt,1);
  assert.equal(recovered.checkpoint.world.tick,0);
  assert.equal(recovered.checkpoint.pendingCatchup,120);
});
