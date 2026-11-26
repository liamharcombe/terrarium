#!/usr/bin/env node
/** Reproducible contest between two *explicitly seeded* genotypes. This tests
 * selection among existing alternatives, not evolution of novelty. */
import { World } from '../src/engine/world.js';
import { founderGenome, cloneGenome } from '../src/engine/genome.js';

function makeContestGenomes() {
  const base = founderGenome();
  const photo = cloneGenome(base), detritus = cloneGenome(base);
  for (let i=0;i<photo.length;i++) {
    if (i === 4) continue; // Preserve the same motor part in both genotypes.
    photo[i].enzymes = [12,0,0,0];
    detritus[i].enzymes = [0,12,0,0];
  }
  return {photo, detritus};
}
export function runContest({seed=1, light=1, steps=100, size=96}={}) {
  const world = new World({seed,width:size,height:size,founderCount:0,
    mutationEnabled:false,sunlightScale:light,seepScale:1});
  const {photo,detritus} = makeContestGenomes();
  for (let i=0;i<18;i++) {
    world.addFounder(photo, {lineage:1,hue:.51,energy:60});
    world.addFounder(detritus, {lineage:2,hue:.15,energy:60});
  }
  world.run(steps);
  let countPhoto=0,countDetritus=0;
  for (const o of world.organisms) {
    if (o.lineage===1) countPhoto++;
    else if (o.lineage===2) countDetritus++;
  }
  return {seed,light,steps,size,photo:countPhoto,detritus:countDetritus,
    sharePhoto:(countPhoto+countDetritus) ? countPhoto/(countPhoto+countDetritus) : null,
    total:world.organisms.length};
}
function arg(name,fallback) {const i=process.argv.indexOf(`--${name}`); return i<0?fallback:Number(process.argv[i+1]);}
if (process.argv[1]?.endsWith('experiment.mjs')) {
  const seeds=arg('seeds',5), steps=arg('steps',100), size=arg('size',96);
  if (!Number.isInteger(seeds)||seeds<1||seeds>100|| !Number.isInteger(steps)||steps<0||steps>1e7) throw new Error('Invalid experiment arguments');
  const results=[];
  for(let seed=1;seed<=seeds;seed++)for(const light of [0.1,1.6]) {
    const r = runContest({seed,light,steps,size});
    console.log(`seed=${seed} light=${light} photo=${r.photo} detritus=${r.detritus} photo-share=${r.sharePhoto === null ? "extinct" : (r.sharePhoto*100).toFixed(1)+"%"} total=${r.total}`);
    results.push(r);
  }
  for(const light of [0.1,1.6]) {
    const group=results.filter(r=>r.light===light);
    const living=group.filter(r=>r.sharePhoto!==null);
    const avg=living.length?living.reduce((a,b)=>a+b.sharePhoto,0)/living.length:null;
    console.log(`mean photo share at light=${light}: ${avg===null ? "all extinct" : (avg*100).toFixed(1)+"%"}; extinct replicates=${group.length-living.length}/${group.length}`);
  }
  console.log('This is a genotype competition control, not a demonstration of an evolved innovation.');
}
