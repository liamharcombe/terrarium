import { World } from './engine/world.js';
import { Renderer } from './render.js';
import { openStore, loadWorld, saveWorld, downloadWorld, importEnvelope,
  calculateMissedSteps, formatSteps } from './storage.js';

const TICKS_PER_SECOND = 8;
const CHUNK_SIZE = 50_000;
const $ = id => document.getElementById(id);
const nfmt = new Intl.NumberFormat('en-GB');
const canvas = $('worldCanvas');
const renderer = new Renderer(canvas);
let db = null;
let world = null;
let pendingCatchup = 0;
let paused = false;
let catchupRunning = false;
let stopCatchup = false;
let showField = true;
let speed = 1;
let inactiveAt = 0;
let lastFrame = performance.now(), lastDraw = 0, lastStats = 0, accumulator = 0;
let saveQueue = Promise.resolve();
let toastTimer = 0;
let didSaveFail = false;

function makeSeed() {
  const value = new Uint32Array(1);
  if (globalThis.crypto?.getRandomValues) crypto.getRandomValues(value);
  else value[0] = Date.now() >>> 0; // Seed only; never used during simulation.
  return value[0];
}
function showToast(message) {
  const toast = $('toast');
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 3800);
}
function saveStatus(message) { $('saveStatus').textContent = message; }
function save() {
  if (!db || !world) return Promise.resolve();
  saveQueue = saveQueue.catch(() => {}).then(async () => {
    saveStatus('Saving…');
    try {
      await saveWorld(db, world, pendingCatchup);
      didSaveFail = false;
      saveStatus('Saved locally');
    } catch (error) {
      didSaveFail = true;
      saveStatus('Save failed');
      console.error('Terrarium save failed:', error);
      showToast('Automatic save failed. Export your world as a backup.');
    }
  });
  return saveQueue;
}
function updatePlayButton() {
  const b = $('pauseButton');
  b.setAttribute('aria-label', paused ? 'Resume simulation' : 'Pause simulation');
  $('pauseIcon').innerHTML = paused
    ? '<path d="M7 4.5v15l12-7.5z"/>'
    : '<rect x="7" y="5" width="3.5" height="14" rx="1"/><rect x="13.5" y="5" width="3.5" height="14" rx="1"/>';
}
function updateExtinction() {
  const extinct = world.organisms.length === 0;
  $('extinctionNotice').hidden = !extinct;
  $('liveStatus').textContent = extinct ? 'WORLD EXTINCT' : paused ? 'SIMULATION PAUSED' :
    catchupRunning ? 'ACCELERATED EVOLUTION' : 'LIVING HABITAT';
}
function refreshStats() {
  if (!world) return;
  const m = world.summary();
  $('populationValue').textContent = nfmt.format(m.population);
  $('genotypesValue').textContent = nfmt.format(m.genotypes);
  $('generationValue').textContent = m.meanGeneration.toFixed(1);
  $('tickCount').textContent = `cycle ${nfmt.format(world.tick)}`;
  $('habitatSize').textContent = `${world.width} × ${world.height} cells`;
  $('historyParts').textContent = `${m.meanParts.toFixed(1)} mean body parts`;
  $('historyLineages').textContent = `${m.lineages} living lineages`;
  $('historyBirths').textContent = `${nfmt.format(m.births)} births · ${nfmt.format(m.deaths)} deaths`;
  $('historyCaption').textContent = `Sample interval: ${nfmt.format(world.sampleStride)} cycles`;
  updateExtinction();
  if (!$('historyPanel').hidden) { drawChart(); drawEvents(); }
}
function drawChart() {
  const chart = $('populationChart');
  const bounds = chart.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  chart.width = Math.max(1, Math.round(bounds.width*dpr));
  chart.height = Math.max(1, Math.round(bounds.height*dpr));
  const c = chart.getContext('2d');
  const w = chart.width, h = chart.height;
  c.clearRect(0, 0, w, h);
  const samples = world.samples;
  if (samples.length < 2) return;
  const xmax = Math.max(1, samples.at(-1).tick - samples[0].tick);
  const ymax = Math.max(2, ...samples.map(s => s.population));
  c.strokeStyle = '#26433d'; c.lineWidth = 1;
  c.beginPath(); c.moveTo(0, h*.7); c.lineTo(w,h*.7); c.stroke();
  c.beginPath();
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const x = (s.tick-samples[0].tick)/xmax*w;
    const y = h - 7 - s.population/ymax*(h-15);
    if (i === 0) c.moveTo(x,y); else c.lineTo(x,y);
  }
  c.strokeStyle = '#93ceb2'; c.lineWidth = Math.max(1.4, dpr*1.2); c.stroke();
}
function eventDescription(e) {
  if (e.type === 'origin') return 'A new ancestral population was seeded.';
  if (e.type === 'extinction') return 'The last organism died; no reseeding occurred.';
  if (e.type === 'reshape') return `Habitat changed from ${e.detail.from.join(' × ')} to ${e.detail.to.join(' × ')}.`;
  if (e.type === 'environment') return `Environment altered: light ${Math.round(e.detail.sunlightScale*100)}%, minerals ${Math.round(e.detail.seepScale*100)}%.`;
  if (e.type === 'mutation-control') return `Mutation ${e.detail.enabled ? 'enabled' : 'disabled'} by observer.`;
  if (e.type === 'mutation') {
    const d = e.detail;
    if (d.beforeParts !== d.afterParts) return `Lineage ${e.subject}: inherited body changed ${d.beforeParts} → ${d.afterParts} parts.`;
    if (Math.abs(d.beforePhoto-d.afterPhoto) > .001 || Math.abs(d.beforeMotor-d.afterMotor) > .001)
      return `Lineage ${e.subject}: enzyme allocation changed (body: ${d.afterParts} parts).`;
    return `Lineage ${e.subject}: inherited a mutation (possibly neutral).`;
  }
  return `World event: ${e.type}`;
}
function drawEvents() {
  const box = $('eventList');
  box.replaceChildren();
  const events = world.events.slice(-15).reverse();
  for (const e of events) {
    const div = document.createElement('div'); div.className = 'event';
    const tick = document.createElement('span'); tick.textContent = nfmt.format(e.tick);
    const label = document.createElement('span'); label.textContent = eventDescription(e);
    div.append(tick, label); box.append(div);
  }
}
function updateSettings() {
  $('mutationToggle').checked = world.mutationEnabled;
  $('lightSlider').value = String(Math.round(world.sunlightScale*100));
  $('seepSlider').value = String(Math.round(world.seepScale*100));
  $('lightOutput').textContent = `${Math.round(world.sunlightScale*100)}%`;
  $('seepOutput').textContent = `${Math.round(world.seepScale*100)}%`;
  $('fieldToggle').checked = showField;
}
function showCatchup() {
  if (pendingCatchup <= 0) { $('catchupOverlay').hidden = true; return; }
  $('catchupOverlay').hidden = false;
  $('debtSteps').textContent = `${nfmt.format(pendingCatchup)} cycles`;
  $('debtDuration').textContent = `${formatSteps(pendingCatchup)} at 1×`;
  $('catchupChunk').textContent = `Simulate next ${nfmt.format(Math.min(CHUNK_SIZE,pendingCatchup))} cycles`;
  $('catchupChoices').hidden = catchupRunning;
  $('catchupRunning').hidden = !catchupRunning;
  $('catchupProgress').hidden = !catchupRunning;
}

function setUiVisible(visible) {
  document.body.classList.toggle('ui-visible', visible);
}

async function doCatchup(maxSteps) {
  if (catchupRunning || pendingCatchup <= 0) return;
  catchupRunning = true;
  stopCatchup = false;
  const planned = Math.min(maxSteps, pendingCatchup);
  let done = 0, checkpointCounter = 0;
  $('catchupProgressFill').style.width = '0%';
  showCatchup();
  while (done < planned && !stopCatchup) {
    const start = performance.now();
    let batch = 0;
    // Yield regularly: live stats stay usable and the user can cancel.
    while (done < planned && batch < 200 && performance.now()-start < 12) {
      world.step();
      done++; pendingCatchup--; batch++; checkpointCounter++;
    }
    if (checkpointCounter >= 5000) {
      checkpointCounter = 0;
      await save();
    }
    $('catchupProgressFill').style.width = `${(done/planned*100).toFixed(2)}%`;
    $('catchupRunningStatus').textContent = `${nfmt.format(done)} of ${nfmt.format(planned)} actual cycles executed`;
    renderer.draw(world, showField);
    refreshStats();
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  catchupRunning = false;
  refreshStats();
  await save();
  showCatchup();
  if (!pendingCatchup) showToast(`${nfmt.format(done)} catch-up cycles completed. Habitat resumed.`);
  else if (done) showToast(`${nfmt.format(done)} cycles completed. Remaining time is still paused.`);
}

function reshapeToWindow() {
  if (!world || catchupRunning) return;
  const rect = canvas.getBoundingClientRect();
  if (rect.height < 20 || rect.width < 20) return;
  if (world.reshapeToAspect(rect.width/rect.height)) {
    renderer.lastFieldTick = -1;
    refreshStats();
    save();
  }
}
function downloadText(content, filename, mime) {
  const blob = new Blob([content], {type: mime});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
function exportCSV() {
  const columns = ['tick','population','genotypes','lineages','meanParts','meanPhoto',
    'meanGraze','meanBite','meanMotor','meanGeneration','totalEnergy','mineral','births','deaths'];
  const lines = [columns.join(','), ...world.samples.map(s => columns.map(k => s[k]).join(','))];
  downloadText(lines.join('\n'), `terrarium-history-${world.tick}.csv`, 'text/csv');
}
async function resetWorld() {
  if (!confirm('Begin a new ecosystem? The current organisms and ancestry will be replaced. Export a backup first if you want to keep them.')) return;
  const aspect = Math.max(.2, Math.min(5, canvas.clientWidth/Math.max(1, canvas.clientHeight)));
  world = new World({seed: makeSeed()});
  world.reshapeToAspect(aspect);
  pendingCatchup = 0; paused = false; accumulator = 0;
  $('catchupOverlay').hidden = true;
  updatePlayButton(); updateSettings(); refreshStats();
  renderer.lastFieldTick = -1;
  await save();
  showToast('A new world has begun.');
}
function setupControls() {
  document.addEventListener('keydown', event => {
    if (event.key.toLowerCase() !== 'u' || event.ctrlKey || event.metaKey || event.altKey ||
        event.target.closest?.('input, select, textarea, [contenteditable="true"]')) return;
    event.preventDefault();
    setUiVisible(!document.body.classList.contains('ui-visible'));
  });
  $('pauseButton').addEventListener('click', () => {
    paused = !paused; accumulator = 0; updatePlayButton(); updateExtinction();
  });
  $('speedSelect').addEventListener('change', e => {
    speed = Number(e.target.value); accumulator = 0;
  });
  $('historyButton').addEventListener('click', () => {
    const panel = $('historyPanel'); panel.hidden = !panel.hidden;
    $('historyButton').setAttribute('aria-expanded', String(!panel.hidden));
    if (!panel.hidden) { drawChart(); drawEvents(); }
  });
  $('settingsButton').addEventListener('click', () => {
    const panel = $('settingsPanel'); panel.hidden = !panel.hidden;
    $('settingsButton').setAttribute('aria-expanded', String(!panel.hidden));
    if (!panel.hidden) updateSettings();
  });
  $('mutationToggle').addEventListener('change', e => {
    world.setMutation(e.target.checked); save();
  });
  for (const [slider, key] of [['lightSlider','sunlightScale'],['seepSlider','seepScale']]) {
    $(slider).addEventListener('input', e => {
      const value = Number(e.target.value)/100;
      $(slider === 'lightSlider' ? 'lightOutput' : 'seepOutput').textContent = `${e.target.value}%`;
      world.setEnvironment({[key]: value});
    });
    $(slider).addEventListener('change', () => save());
  }
  $('fieldToggle').addEventListener('change', e => { showField = e.target.checked; });
  $('exportButton').addEventListener('click', () => {
    downloadWorld(world, pendingCatchup);
    showToast('World backup exported.');
  });
  $('importButton').addEventListener('click', () => $('importFile').click());
  $('importFile').addEventListener('change', async e => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 16*1024*1024) { showToast('Save file exceeds the 16 MB limit.'); return; }
    try {
      const imported = importEnvelope(await file.text());
      if (!confirm(`Replace your current world with the imported world at cycle ${nfmt.format(imported.world.tick)}?`)) return;
      world = imported.world;
      pendingCatchup = Math.min(365*86400*TICKS_PER_SECOND,
        imported.pendingCatchup + calculateMissedSteps(imported.savedAt));
      paused = false; accumulator = 0;
      updatePlayButton(); updateSettings();
      reshapeToWindow();
      renderer.lastFieldTick = -1;
      refreshStats();
      showCatchup();
      await save();
      showToast('World imported and saved locally.');
    } catch (error) {
      console.error(error);
      showToast(`Cannot import world: ${error.message}`);
    }
  });
  $('resetButton').addEventListener('click', resetWorld);
  $('extinctionReset').addEventListener('click', resetWorld);
  $('csvButton').addEventListener('click', exportCSV);
  $('catchupChunk').addEventListener('click', () => void doCatchup(CHUNK_SIZE));
  $('catchupAll').addEventListener('click', () => void doCatchup(pendingCatchup));
  $('catchupStop').addEventListener('click', () => {stopCatchup = true;});
  $('catchupSkip').addEventListener('click', async () => {
    pendingCatchup = 0;
    $('catchupOverlay').hidden = true;
    await save();
    showToast('Missed time skipped. The world continues from its last actual cycle.');
  });
  let resizeTimeout;
  new ResizeObserver(() => {
    renderer.resize();
    clearTimeout(resizeTimeout);
    resizeTimeout = setTimeout(reshapeToWindow, 300);
  }).observe(canvas);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stopCatchup = true;
      inactiveAt = Date.now();
      save();
    } else if (inactiveAt) {
      const steps = calculateMissedSteps(inactiveAt);
      inactiveAt = 0;
      accumulator = 0;
      lastFrame = performance.now();
      if (steps >= TICKS_PER_SECOND*30) {
        pendingCatchup = Math.min(365*86400*TICKS_PER_SECOND, pendingCatchup+steps);
        showCatchup();
      }
    }
  });
  window.addEventListener('pagehide', () => { if (!didSaveFail) void save(); });
  setInterval(() => {
    if (!document.hidden && !catchupRunning) void save();
  }, 30_000);
}
function frame(now) {
  if (!world) return;
  const elapsed = Math.min(250, Math.max(0, now-lastFrame));
  lastFrame = now;
  if (!document.hidden && !paused && !catchupRunning && $('catchupOverlay').hidden) {
    accumulator += elapsed/1000*TICKS_PER_SECOND*speed;
    const start = performance.now();
    let steps = 0;
    while (accumulator >= 1 && steps < 60 && performance.now()-start < 12) {
      world.step(); accumulator--; steps++;
    }
    // Do not silently invent steps or accumulate days of animation-frame debt.
    accumulator = Math.min(accumulator, 120);
  }
  if (!document.hidden && now-lastDraw >= 84 && !catchupRunning) {
    renderer.draw(world, showField);
    lastDraw = now;
  }
  if (now-lastStats >= 950 && !catchupRunning) {
    refreshStats(); lastStats = now;
  }
  requestAnimationFrame(frame);
}
async function start() {
  try {
    db = await openStore();
    const result = await loadWorld(db);
    if (result.checkpoint) {
      const {checkpoint} = result;
      world = checkpoint.world;
      pendingCatchup = Math.min(365*86400*TICKS_PER_SECOND,
        checkpoint.pendingCatchup+calculateMissedSteps(checkpoint.savedAt));
      if (result.corrupt) showToast('Recovered the previous valid checkpoint after a damaged save.');
      else showToast('Living world restored from local storage.');
    } else {
      world = new World({seed: makeSeed()});
      if (result.corrupt) showToast('Saved checkpoints were unreadable; started a new world.');
      await save();
    }
    saveStatus('Saved locally');
  } catch (error) {
    console.error('Local persistence unavailable:', error);
    db = null;
    world = new World({seed: makeSeed()});
    saveStatus('Export backups');
    showToast('Local saving is unavailable. Use Export world to preserve this habitat.');
  }
  setupControls();
  updateSettings(); updatePlayButton();
  reshapeToWindow();
  refreshStats();
  if (pendingCatchup >= TICKS_PER_SECOND*30) showCatchup();
  else pendingCatchup = 0;
  requestAnimationFrame(frame);
}
void start();
