import { World } from './engine/world.js';
import { checksum } from './engine/codec.js';

const DB_NAME = 'terrarium-world-v1';
const STORE = 'checkpoints';
const SLOTS = ['A', 'B'];
const MAX_EXPORT_BYTES = 16 * 1024 * 1024;
const MAX_PENDING = 365 * 24 * 60 * 60 * 8; // 1 year of 1x offline steps

function request(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}
export async function openStore() {
  if (!('indexedDB' in globalThis)) throw new Error('IndexedDB is unavailable');
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open local saves'));
    req.onblocked = () => reject(new Error('Local save database is blocked by another tab'));
  });
}
async function getSlot(db, slot) {
  return request(db.transaction(STORE, 'readonly').objectStore(STORE).get(slot));
}
function putSlot(db, slot, value) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, slot);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Save write failed'));
    tx.onabort = () => reject(tx.error ?? new Error('Save transaction aborted'));
  });
}

function parseEnvelope(raw) {
  if (!raw || raw.format !== 'terrarium-checkpoint' || raw.version !== 1 ||
    !Number.isSafeInteger(raw.revision) || raw.revision < 1 ||
    !Number.isFinite(raw.savedAt) || raw.savedAt < 0 ||
    !Number.isSafeInteger(raw.pendingCatchup) || raw.pendingCatchup < 0 ||
    raw.pendingCatchup > MAX_PENDING || typeof raw.payload !== 'string' ||
    raw.payload.length > MAX_EXPORT_BYTES || raw.digest !== checksum(raw.payload)) {
    throw new Error('Checkpoint is incomplete or corrupt');
  }
  const world = World.fromData(JSON.parse(raw.payload));
  return {world, revision: raw.revision, savedAt: raw.savedAt,
    pendingCatchup: raw.pendingCatchup};
}

/** Keep two complete checkpoints. Never replace the newest valid slot first. */
export async function loadWorld(db) {
  const rows = await Promise.all(SLOTS.map(s => getSlot(db, s)));
  const good = [];
  let corrupt = 0;
  for (let i = 0; i < rows.length; i++) {
    if (!rows[i]) continue;
    try { good.push({slot: SLOTS[i], ...parseEnvelope(rows[i])}); }
    catch { corrupt++; }
  }
  good.sort((a, b) => b.revision - a.revision);
  return {checkpoint: good[0] ?? null, corrupt};
}

export function createEnvelope(world, {revision = 1, pendingCatchup = 0,
  savedAt = Date.now()} = {}) {
  if (!Number.isSafeInteger(pendingCatchup) || pendingCatchup < 0 ||
    pendingCatchup > MAX_PENDING) throw new RangeError('Catch-up exceeds supported duration');
  const payload = JSON.stringify(world.toData());
  return {format: 'terrarium-checkpoint', version: 1, revision,
    savedAt, pendingCatchup, digest: checksum(payload), payload};
}
export async function saveWorld(db, world, pendingCatchup = 0) {
  const read = await loadWorld(db);
  const latest = read.checkpoint;
  const target = latest ? (latest.slot === 'A' ? 'B' : 'A') : 'A';
  const record = createEnvelope(world, {revision: (latest?.revision ?? 0)+1,
    pendingCatchup});
  await putSlot(db, target, record);
  return record;
}
export function importEnvelope(text) {
  if (text.length > MAX_EXPORT_BYTES) throw new Error('This save file is too large');
  return parseEnvelope(JSON.parse(text));
}
export function exportEnvelope(world, pendingCatchup = 0) {
  return JSON.stringify(createEnvelope(world, {pendingCatchup}), null, 0);
}
export function downloadWorld(world, pendingCatchup = 0) {
  const blob = new Blob([exportEnvelope(world, pendingCatchup)], {type: 'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `terrarium-${String(world.tick).padStart(8, '0')}.terrarium.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
export function calculateMissedSteps(savedAt, now = Date.now(), ticksPerSecond = 8) {
  return Math.min(MAX_PENDING, Math.floor(Math.max(0, now-savedAt)/1000*ticksPerSecond));
}
export function formatSteps(n, tps = 8) {
  const seconds = Math.floor(n/tps);
  const days = Math.floor(seconds/86400);
  const hours = Math.floor((seconds%86400)/3600);
  const minutes = Math.floor((seconds%3600)/60);
  return `${days ? `${days}d ` : ''}${hours ? `${hours}h ` : ''}${minutes || (!days && !hours) ? `${minutes}m` : ''}`.trim();
}
