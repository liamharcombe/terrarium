import { Rng } from './rng.js';
import { founderGenome, cloneGenome, develop, mutate, weights, phenotype,
  genotypeKey, validGenome } from './genome.js';
import { encodeFloat32, decodeFloat32 } from './codec.js';

export const LIMITS = Object.freeze({ minSide: 32, maxSide: 512, maxOrganisms: 800,
  maxEvents: 220, maxLineages: 1200, maxSamples: 420 });
const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const finite = v => typeof v === 'number' && Number.isFinite(v);
const safeInt = v => Number.isSafeInteger(v) && v >= 0;
const wrap = (v, max) => ((v % max) + max) % max;

export class World {
  constructor({width = 256, height = 256, seed = 1, founderCount,
    mutationEnabled = true, sunlightScale = 1, seepScale = 1} = {}) {
    if (![width, height].every(v => Number.isInteger(v) && v >= 32 && v <= 512)) {
      throw new RangeError('World width and height must be integers from 32 to 512');
    }
    this.width = width;
    this.height = height;
    this.areaTarget = width * height;
    this.tick = 0;
    this.rng = new Rng(seed);
    this.mutationEnabled = Boolean(mutationEnabled);
    this.sunlightScale = clamp(sunlightScale, 0, 3);
    this.seepScale = clamp(seepScale, 0, 3);
    this.nextId = 1;
    this.nextLineage = 2;
    this.births = 0;
    this.deaths = 0;
    this.totalSunlight = 0;
    this.totalSeep = 0;
    this.organisms = [];
    this.lineages = [{id: 1, parent: 0, originTick: 0, founderId: 1,
      hue: .51, births: 0, deaths: 0}];
    this.events = [];
    this.samples = [];
    this.sampleStride = 256;
    this.mineral = new Float32Array(width * height);
    this.rebuildBuffers();
    for (let i = 0; i < this.mineral.length; i++) {
      this.mineral[i] = 0.38 + 0.40 * this.geologyCache[i];
    }
    this.event('origin', 1, {seed: seed >>> 0});
    const count = founderCount === undefined ? clamp(Math.floor(width*height/750), 12, 100) : founderCount;
    if (!Number.isInteger(count) || count < 0 || count > LIMITS.maxOrganisms) {
      throw new RangeError('Invalid founder count');
    }
    const initial = founderGenome();
    for (let i = 0; i < count; i++) {
      this.addFounder(initial, {x: this.rng.float()*width, y: this.rng.float()*height,
        heading: this.rng.float()*TAU, lineage: 1, hue: .51,
        energy: 23 + develop(initial).length*2});
    }
    this.sample();
  }

  rebuildBuffers() {
    const n = this.width * this.height;
    this.scratch = new Float32Array(n);
    this.ownerA = new Int32Array(n);
    this.ownerB = new Int32Array(n);
    this.occupancy = new Uint16Array(n);
    this.geologyCache = new Float32Array(n);
    this.lightBase = new Float32Array(n);
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const nx = x / this.width, ny = y / this.height;
        const ridge = Math.abs(Math.sin(nx*17 + ny*11)*Math.cos(ny*13 - nx*9));
        const i = y*this.width + x;
        this.geologyCache[i] = 0.18 + 0.82*ridge*ridge;
        const band = Math.max(0.05, 1 - Math.abs(nx - 0.36)*1.25);
        const mottling = 0.78 + 0.22*Math.abs(Math.sin(nx*18 + ny*9));
        this.lightBase[i] = band*mottling;
      }
    }
    this.season = 0.90 + 0.10*Math.sin(this.tick/2400);
    for (const o of this.organisms) this.setBody(o);
  }
  setBody(o) {
    o.body = develop(o.genome).map(p => ({...p, w: weights(o.genome[p.state])}));
  }
  index(x, y) {
    return wrap(y, this.height)*this.width + wrap(x, this.width);
  }
  light(x, y) {
    return this.sunlightScale * this.season * this.lightBase[this.index(x, y)];
  }
  partXY(o, p, s = Math.sin(o.heading), c = Math.cos(o.heading)) {
    return [Math.round(o.x + p.x*c - p.y*s), Math.round(o.y + p.x*s + p.y*c)];
  }
  event(type, subject = 0, detail = {}) {
    this.events.push({tick: this.tick, type, subject, detail});
    if (this.events.length > LIMITS.maxEvents) this.events.shift();
  }
  /** Experiment helper: deliberately seeds a genotype, not a persistent species rule. */
  addFounder(genome, {x, y, energy, lineage = 1, hue = .51, heading = 0} = {}) {
    if (!validGenome(genome) || this.organisms.length >= LIMITS.maxOrganisms) {
      throw new Error('Invalid founder genome or full habitat');
    }
    const body = develop(genome);
    const o = {
      id: this.nextId++, parent: 0, lineage, generation: 0, age: 0,
      x: wrap(x ?? this.rng.float()*this.width, this.width),
      y: wrap(y ?? this.rng.float()*this.height, this.height),
      heading: wrap(heading, TAU),
      energy: energy ?? (23 + body.length*2), hue,
      genome: cloneGenome(genome), body: []
    };
    if (!finite(o.energy) || o.energy <= 0) throw new Error('Invalid energy');
    this.setBody(o);
    this.organisms.push(o);
    this.births++;
    let l = this.lineages.find(l => l.id === lineage);
    if (!l) {
      l = {id: lineage, parent: 0, originTick: this.tick, founderId: o.id,
        hue, births: 0, deaths: 0};
      this.lineages.push(l);
      this.nextLineage = Math.max(this.nextLineage, lineage+1);
    }
    l.births++;
    return o;
  }
  setEnvironment({sunlightScale = this.sunlightScale, seepScale = this.seepScale} = {}) {
    const s = clamp(sunlightScale, 0, 3), m = clamp(seepScale, 0, 3);
    if (s === this.sunlightScale && m === this.seepScale) return;
    this.sunlightScale = s; this.seepScale = m;
    this.event('environment', 0, {sunlightScale: s, seepScale: m});
  }
  setMutation(enabled) {
    if (this.mutationEnabled === Boolean(enabled)) return;
    this.mutationEnabled = Boolean(enabled);
    this.event('mutation-control', 0, {enabled: this.mutationEnabled});
  }
  takeMineral(i, requested) {
    const taken = Math.min(this.mineral[i], Math.max(0, requested));
    this.mineral[i] -= taken;
    return taken;
  }
  refreshMineral() {
    const w = this.width, h = this.height, m = this.mineral, s = this.scratch;
    let influx = 0;
    for (let i = 0; i < m.length; i++) {
      const old = m[i];
      m[i] = Math.min(5, old + .0168 * this.seepScale * this.geologyCache[i]);
      influx += m[i] - old;
    }
    this.totalSeep += influx;
    // Conservative wrap-around diffusion; apply once per eight simulation ticks.
    for (let y = 0; y < h; y++) {
      const row = y*w, up = ((y+h-1)%h)*w, down = ((y+1)%h)*w;
      for (let x = 0; x < w; x++) {
        const left = (x+w-1)%w, right = (x+1)%w;
        const i = row+x;
        s[i] = m[i]*.84 + (m[row+left]+m[row+right]+m[up+x]+m[down+x])*.04;
      }
    }
    this.mineral = s;
    this.scratch = m;
  }
  populateOccupancy() {
    this.occupancy.fill(0); this.ownerA.fill(0); this.ownerB.fill(0);
    const occupancy = this.occupancy, ownerA = this.ownerA, ownerB = this.ownerB;
    for (let i = 0; i < this.organisms.length; i++) {
      const o = this.organisms[i], sn = Math.sin(o.heading), cs = Math.cos(o.heading);
      for (const p of o.body) {
        const at = this.index(...this.partXY(o, p, sn, cs));
        if (occupancy[at] < 65535) occupancy[at]++;
        const owner = i+1;
        if (!ownerA[at]) ownerA[at] = owner;
        else if (ownerA[at] !== owner && !ownerB[at]) ownerB[at] = owner;
      }
    }
  }
  nearbyOther(x, y, own) {
    for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const at = this.index(x+dx, y+dy);
      const a = this.ownerA[at], b = this.ownerB[at];
      if (a && a !== own+1) return a-1;
      if (b && b !== own+1) return b-1;
    }
    return -1;
  }
  static reproductionCost(bodyCount) {
    return {childEnergy: 10 + 1.8*bodyCount, construction: 6 + .75*bodyCount,
      reserve: 12 + bodyCount};
  }
  depositCorpse(o) {
    const amount = .5;
    const sn = Math.sin(o.heading), cs = Math.cos(o.heading);
    for (const p of o.body) {
      const at = this.index(...this.partXY(o, p, sn, cs));
      this.mineral[at] = Math.min(5, this.mineral[at] + amount);
    }
  }
  step() {
    this.tick++;
    this.season = .90 + .10*Math.sin(this.tick/2400);
    if (this.tick % 8 === 0) this.refreshMineral();
    if (this.organisms.length === 0) {
      if (this.tick % this.sampleStride === 0) this.sample();
      return;
    }
    this.populateOccupancy();
    const n = this.organisms.length;
    const delta = new Float64Array(n), motorPower = new Float64Array(n);
    const desireX = new Float64Array(n), desireY = new Float64Array(n);
    const attacks = [];
    const start = this.rng.range(n);
    for (let k = 0; k < n; k++) {
      const i = (k+start)%n;
      const o = this.organisms[i], sn = Math.sin(o.heading), cs = Math.cos(o.heading);
      let motor = 0, fx = 0, fy = 0, sensory = 0;
      for (const p of o.body) {
        const [x, y] = this.partXY(o, p, sn, cs);
        const at = this.index(x, y), [photo, graze, bite, thrust] = p.w;
        const shade = 1/Math.sqrt(Math.max(1, this.occupancy[at]));
        const lightPotential = .33*photo*this.light(x, y)*shade;
        const mineralForPhoto = this.takeMineral(at, lightPotential*.26);
        const sunlightGain = mineralForPhoto/.26;
        delta[i] += sunlightGain;
        this.totalSunlight += sunlightGain;
        const eaten = this.takeMineral(at, .27*graze);
        delta[i] += eaten*.75;
        motor += thrust;
        if (bite > 0) {
          const victim = this.nearbyOther(x, y, i);
          if (victim >= 0) attacks.push([i, victim, .33*bite]);
          delta[i] -= bite*.008;
        }
        const sense = o.genome[p.state].sense;
        if (sense[0] || sense[1] || sense[2]) {
          const mx = this.mineral[this.index(x+1,y)] - this.mineral[this.index(x-1,y)];
          const my = this.mineral[this.index(x,y+1)] - this.mineral[this.index(x,y-1)];
          const lx = this.light(x+1,y) - this.light(x-1,y);
          const ly = this.light(x,y+1) - this.light(x,y-1);
          const ox = this.occupancy[this.index(x+2,y)] - this.occupancy[this.index(x-2,y)];
          const oy = this.occupancy[this.index(x,y+2)] - this.occupancy[this.index(x,y-2)];
          fx += lx*sense[0] + mx*sense[1]*.15 + ox*sense[2]*.08;
          fy += ly*sense[0] + my*sense[1]*.15 + oy*sense[2]*.08;
          sensory += .0018;
        }
      }
      const parts = o.body.length;
      motorPower[i] = Math.min(.95, .52*motor/(1 + .32*parts));
      desireX[i] = fx; desireY[i] = fy;
      delta[i] -= .08 + .040*parts + .025*motor + sensory + Math.min(.20, o.age*.000004);
    }
    // Attacks transfer existing energy only. No victim can pay twice from
    // money it does not have; 32% dissipates.
    for (const [attacker, victim, demand] of attacks) {
      if (attacker === victim) continue;
      const available = Math.max(0, this.organisms[victim].energy+delta[victim]);
      const taken = Math.min(available, demand);
      delta[victim] -= taken;
      delta[attacker] += taken*.68;
    }
    for (let i = 0; i < n; i++) {
      const o = this.organisms[i];
      o.energy += delta[i];
      o.age++;
      const fx = desireX[i], fy = desireY[i], gradient = Math.hypot(fx, fy);
      const sn = Math.sin(o.heading), cs = Math.cos(o.heading);
      const turn = gradient > .0001 ? clamp((cs*fy-sn*fx)/gradient*.12, -.12, .12) : 0;
      o.heading = wrap(o.heading + turn + this.rng.signed()*.065, TAU);
      o.x = wrap(o.x + Math.cos(o.heading)*motorPower[i], this.width);
      o.y = wrap(o.y + Math.sin(o.heading)*motorPower[i], this.height);
    }
    // Death is permanent. The simulation never reseeds after extinction.
    for (let i = 0; i < this.organisms.length;) {
      if (this.organisms[i].energy > 0) { i++; continue; }
      const dead = this.organisms[i];
      this.deaths++;
      const line = this.lineages.findLast(l => l.id === dead.lineage);
      if (line) line.deaths++;
      this.depositCorpse(dead);
      this.organisms[i] = this.organisms[this.organisms.length-1];
      this.organisms.pop();
    }
    const children = [];
    for (let i = 0; i < this.organisms.length; i++) {
      if (this.organisms.length + children.length >= LIMITS.maxOrganisms) break;
      const parent = this.organisms[i];
      const cost = World.reproductionCost(parent.body.length);
      if (parent.energy < cost.childEnergy+cost.construction+cost.reserve) continue;
      const genome = cloneGenome(parent.genome);
      const changed = this.mutationEnabled && mutate(genome, this.rng);
      const childBody = develop(genome);
      const actual = World.reproductionCost(childBody.length);
      if (parent.energy < actual.childEnergy+actual.construction+actual.reserve) continue;
      parent.energy -= actual.childEnergy+actual.construction;
      const id = this.nextId++;
      let lineage = parent.lineage, hue = parent.hue;
      if (changed) {
        lineage = this.nextLineage++;
        hue = wrap(hue + this.rng.signed()*.032, 1);
        this.lineages.push({id: lineage, parent: parent.lineage,
          originTick: this.tick, founderId: id, hue, births: 0, deaths: 0});
        if (this.lineages.length > LIMITS.maxLineages) this.lineages.shift();
        const oldP = phenotype(parent.genome, parent.body);
        const newP = phenotype(genome, childBody);
        this.event('mutation', lineage, {parentLineage: parent.lineage,
          beforeParts: oldP.parts, afterParts: newP.parts,
          beforePhoto: oldP.photo, afterPhoto: newP.photo,
          beforeMotor: oldP.motor, afterMotor: newP.motor});
      }
      const child = {id, parent: parent.id, lineage,
        generation: parent.generation+1, age: 0,
        x: wrap(parent.x+this.rng.signed()*2, this.width),
        y: wrap(parent.y+this.rng.signed()*2, this.height),
        heading: wrap(parent.heading+this.rng.signed()*.7, TAU),
        energy: actual.childEnergy, hue, genome, body: []};
      this.setBody(child);
      children.push(child);
      this.births++;
      const line = this.lineages.findLast(l => l.id === lineage);
      if (line) line.births++;
    }
    this.organisms.push(...children);
    if (this.organisms.length === 0) this.event('extinction');
    if (this.tick % this.sampleStride === 0) this.sample();
  }
  run(steps) {
    if (!safeInt(steps)) throw new RangeError('Steps must be a nonnegative integer');
    for (let i = 0; i < steps; i++) this.step();
  }
  summary() {
    const pop = this.organisms.length;
    const genotypes = new Set(), lineages = new Set();
    let parts = 0, photo = 0, graze = 0, bite = 0, motor = 0, generation = 0, energy = 0;
    for (const o of this.organisms) {
      genotypes.add(genotypeKey(o.genome)); lineages.add(o.lineage);
      const p = phenotype(o.genome, o.body);
      parts += p.parts; photo += p.photo; graze += p.graze;
      bite += p.bite; motor += p.motor;
      generation += o.generation; energy += o.energy;
    }
    const denom = Math.max(1, pop);
    let mineral = 0;
    for (let i = 0; i < this.mineral.length; i++) mineral += this.mineral[i];
    return {tick: this.tick, population: pop, genotypes: genotypes.size,
      lineages: lineages.size, meanParts: parts/denom, meanPhoto: photo/denom,
      meanGraze: graze/denom, meanBite: bite/denom, meanMotor: motor/denom,
      meanGeneration: generation/denom, totalEnergy: energy, mineral,
      births: this.births, deaths: this.deaths};
  }
  sample() {
    if (this.samples.length >= LIMITS.maxSamples) {
      this.samples = this.samples.filter((_, i) => i % 2 === 0);
      this.sampleStride *= 2;
    }
    this.samples.push(this.summary());
  }
  /** Conservatively scatter finite mineral mass to a new habitat aspect. */
  reshapeToAspect(aspect) {
    if (!finite(aspect)) return false;
    const a = clamp(aspect, .2, 5);
    const w = clamp(Math.round(Math.sqrt(this.areaTarget*a)), 32, 512);
    const h = clamp(Math.round(this.areaTarget/w), 32, 512);
    return this.reshape(w, h);
  }
  reshape(newWidth, newHeight) {
    if (![newWidth, newHeight].every(v => Number.isInteger(v) && v >= 32 && v <= 512)) return false;
    if (this.width === newWidth && this.height === newHeight) return false;
    const oldWidth = this.width, oldHeight = this.height;
    const mineral = new Float32Array(newWidth*newHeight);
    for (let y = 0; y < oldHeight; y++) for (let x = 0; x < oldWidth; x++) {
      const fx = (x+.5)*newWidth/oldWidth - .5;
      const fy = (y+.5)*newHeight/oldHeight - .5;
      const ax = Math.floor(fx), ay = Math.floor(fy);
      const dx = fx-ax, dy = fy-ay;
      const mass = this.mineral[y*oldWidth+x];
      for (let yy = 0; yy < 2; yy++) for (let xx = 0; xx < 2; xx++) {
        const nx = wrap(ax+xx, newWidth), ny = wrap(ay+yy, newHeight);
        mineral[ny*newWidth+nx] += mass*(xx ? dx : 1-dx)*(yy ? dy : 1-dy);
      }
    }
    for (const o of this.organisms) {
      o.x = wrap(o.x*newWidth/oldWidth, newWidth);
      o.y = wrap(o.y*newHeight/oldHeight, newHeight);
    }
    this.width = newWidth; this.height = newHeight;
    this.mineral = mineral;
    this.rebuildBuffers();
    this.event('reshape', 0, {from: [oldWidth, oldHeight], to: [newWidth,newHeight]});
    return true;
  }

  toData() {
    return {format: 'terrarium-world', version: 1, width: this.width,
      height: this.height, areaTarget: this.areaTarget, tick: this.tick,
      rngState: this.rng.state, mutationEnabled: this.mutationEnabled,
      sunlightScale: this.sunlightScale, seepScale: this.seepScale,
      nextId: this.nextId, nextLineage: this.nextLineage,
      births: this.births, deaths: this.deaths,
      totalSunlight: this.totalSunlight, totalSeep: this.totalSeep,
      sampleStride: this.sampleStride, mineral: encodeFloat32(this.mineral),
      organisms: this.organisms.map(o => ({id: o.id, parent: o.parent,
        lineage: o.lineage, generation: o.generation, age: o.age,
        x: o.x, y: o.y, heading: o.heading, energy: o.energy,
        hue: o.hue, genome: o.genome})),
      lineages: this.lineages, events: this.events, samples: this.samples};
  }
  static fromData(d) {
    if (!d || d.format !== 'terrarium-world' || d.version !== 1 ||
      ![d.width, d.height].every(v => Number.isInteger(v) && v >= 32 && v <= 512) ||
      !safeInt(d.tick) || !safeInt(d.nextId) || !safeInt(d.nextLineage) ||
      !safeInt(d.births) || !safeInt(d.deaths) || !safeInt(d.rngState) ||
      d.rngState > 0xffffffff || !safeInt(d.areaTarget) ||
      d.areaTarget < 32*32 || d.areaTarget > 512*512 ||
      typeof d.mutationEnabled !== 'boolean' ||
      ![d.sunlightScale, d.seepScale].every(v => finite(v) && v >= 0 && v <= 3) ||
      ![d.totalSunlight, d.totalSeep].every(v => finite(v) && v >= 0) ||
      !safeInt(d.sampleStride) || d.sampleStride < 1 ||
      !Array.isArray(d.organisms) || d.organisms.length > LIMITS.maxOrganisms ||
      !Array.isArray(d.lineages) || d.lineages.length > LIMITS.maxLineages ||
      !Array.isArray(d.events) || d.events.length > LIMITS.maxEvents ||
      !Array.isArray(d.samples) || d.samples.length > LIMITS.maxSamples) {
      throw new Error('Invalid or unsupported Terrarium world');
    }
    const m = decodeFloat32(d.mineral, d.width*d.height);
    const o = new World({width: d.width, height: d.height, seed: 0, founderCount: 0});
    o.width = d.width; o.height = d.height; o.areaTarget = d.areaTarget;
    o.tick = d.tick; o.rng.state = d.rngState >>> 0;
    o.mutationEnabled = d.mutationEnabled;
    o.sunlightScale = d.sunlightScale; o.seepScale = d.seepScale;
    o.nextId = d.nextId; o.nextLineage = d.nextLineage;
    o.births = d.births; o.deaths = d.deaths;
    o.totalSunlight = d.totalSunlight; o.totalSeep = d.totalSeep;
    o.sampleStride = d.sampleStride; o.mineral = m;
    o.organisms = d.organisms.map(item => {
      if (![item.id,item.parent,item.lineage,item.generation,item.age].every(safeInt) ||
        ![item.x, item.y, item.heading, item.energy, item.hue].every(finite) ||
        item.energy <= 0 || !validGenome(item.genome)) throw new Error('Invalid organism');
      return {...item, genome: cloneGenome(item.genome), body: []};
    });
    // Keep history as data only, never interpreted as executable input.
    o.lineages = structuredClone(d.lineages);
    o.events = structuredClone(d.events);
    o.samples = structuredClone(d.samples);
    o.rebuildBuffers();
    return o;
  }
}
