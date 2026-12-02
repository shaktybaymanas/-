// Interactive layer over app.js: 3D showroom, summary card, VIN, warning lights,
// service reminders, voice input, PDF report and offline install (PWA).
import { CarViewer, webglAvailable } from './viewer3d.js';

const ACD = window.ACD || (window.ACD = {});
const uiText = JSON.parse(document.getElementById('ui-translations')?.textContent || '{}');
const $ = id => document.getElementById(id);
const lang = () => ACD.language?.() || (document.documentElement.lang === 'kk' ? 'kk' : 'ru');
const locale = () => (lang() === 'kk' ? 'kk-KZ' : 'ru-RU');

function T(key, ...values) {
  const template = uiText[lang()]?.[key] ?? uiText.ru?.[key] ?? key;
  return template.replace(/\{(\d)\}/g, (match, index) => values[index] ?? match);
}

function node(tag, className, content) {
  const item = document.createElement(tag);
  if (className) item.className = className;
  if (content !== undefined && content !== null) item.textContent = content;
  return item;
}

function icon(name) {
  return ACD.icon ? ACD.icon(name) : node('span');
}

function formatNumber(value, options) {
  return Number.isFinite(value) ? new Intl.NumberFormat(locale(), options).format(value) : '—';
}

function compactTenge(min, max) {
  const unit = max >= 1e6 ? 1e6 : max >= 1e3 ? 1e3 : 1;
  const suffix = unit === 1e6 ? ' млн' : unit === 1e3 ? (lang() === 'kk' ? ' мың' : ' тыс.') : '';
  const format = value => formatNumber(value / unit, { maximumFractionDigits: unit === 1e6 ? 1 : 0 });
  return `${format(min)}–${format(max)}${suffix} ₸`;
}

async function getJson(url, options = {}) {
  const headers = new Headers(options.headers);
  headers.set('Accept-Language', lang());
  const response = await fetch(url, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : response.statusText);
  return data;
}

function debounce(callback, delay) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => callback(...args), delay);
  };
}

function storage(key, value) {
  try {
    if (value === undefined) return localStorage.getItem(key);
    localStorage.setItem(key, value);
  } catch { /* Private mode: preferences are optional. */ }
  return null;
}

/* ------------------------------------------------------------------ 3D showroom */

const stage = $('car-stage');
const viewerElement = $('car-viewer');
const carSearch = $('car-search');
const carQuery = $('car-query');
const modelStatus = $('model-status');
const carTitle = $('diagnosis-title');
const carSub = $('car-sub');
const carSpecs = $('car-specs');
const modelCredit = $('model-credit');
const loading = $('viewer-loading');
const symptomsForm = $('symptoms-form');
const queryKey = 'ai-car-doctor.car-query';
const desktop = window.matchMedia('(min-width: 961px)');

let viewer = null;
let currentModel = null;
let userColor = null;
let vehicleRequest = 0;
let activeGarageId;
let lastDiagnosis = null;

if (viewerElement && webglAvailable()) {
  try {
    viewer = new CarViewer(viewerElement, {
      labels: { zone: id => T('zone_' + id), level: level => T('level_' + level) },
      onZoneClick: zone => focusZone(zone.id),
    });
  } catch (error) {
    console.warn('WebGL viewer is unavailable', error);
    viewer = null;
  }
}
if (!viewer && viewerElement) $('viewer-fallback').hidden = false;

function placeCar() {
  viewer?.setOffset(desktop.matches ? 0.12 : 0, desktop.matches ? 0.1 : 0.02, desktop.matches ? 1.22 : 1.32);
}
desktop.addEventListener?.('change', placeCar);
placeCar();

function bodyName(body) {
  return T('body_' + (body || 'sedan'));
}

function renderModelInfo() {
  const model = currentModel;
  if (!model) return;
  for (const item of [carTitle, carSub]) item.removeAttribute('data-i18n');
  if (model.exact) {
    carTitle.textContent = [model.make, model.model].filter(Boolean).join(' ');
    const years = model.years ? `${model.years[0]}–${model.years[1]}` : '';
    carSub.textContent = [model.generation, bodyName(model.body), years].filter(Boolean).join(' · ');
  } else {
    carTitle.textContent = model.make || T('stage_title_default');
    carSub.textContent = [bodyName(model.body), model.query].filter(Boolean).join(' · ');
  }
  const [length, , , wheelbase] = model.dims || [];
  const specs = [
    [T('spec_length'), formatNumber(length) + ' мм'],
    [T('spec_wheelbase'), formatNumber(wheelbase) + ' мм'],
  ];
  if (model.year) specs.push([T('vin_year'), String(model.year)]);
  else if (model.years) specs.push([T('spec_years'), `${model.years[0]}–${model.years[1]}`]);
  carSpecs.replaceChildren(...specs.map(([label, value]) => {
    const wrapper = node('div');
    wrapper.append(node('dt', '', label), node('dd', '', value));
    return wrapper;
  }));
  const kind = model.glb ? 'exact' : model.exact ? 'shape' : 'generic';
  setModelStatus(kind, T({ exact: 'model_exact', shape: 'model_shape', generic: 'model_generic' }[kind]));
  renderCredit();
}

function setModelStatus(kind, text) {
  modelStatus.hidden = false;
  modelStatus.dataset.kind = kind;
  modelStatus.textContent = text;
}

function creditButton(label, onClick) {
  const button = node('button', 'credit-action', label);
  button.type = 'button';
  button.addEventListener('click', onClick);
  return button;
}

// Attribution required by Creative Commons, plus "another model" and "turn around" for downloaded cars.
function renderCredit(notice) {
  const model = currentModel;
  const credit = model?.glb ? model.credit : null;
  const parts = [];
  if (notice) parts.push(node('span', 'credit-notice', notice));
  if (credit && typeof credit === 'object') {
    const link = node('a', '', credit.title || T('model_credit'));
    link.href = credit.url || '#';
    link.target = '_blank';
    link.rel = 'noopener';
    parts.push(node('span', '', `${T('model_credit')}: `), link);
    if (credit.author) parts.push(node('span', '', ` · ${T('model_author')} ${credit.author}`));
    if (credit.license) parts.push(node('span', '', ` · ${credit.license}`));
    if (model.wheelsRestored) parts.push(node('span', '', ` · ${T('model_wheels_restored')}`));
  } else if (credit) {
    parts.push(node('span', '', `${T('model_credit')}: ${credit}`));
  }
  const library = model?.library;
  if (library && model.glb) {
    const actions = node('span', 'credit-actions');
    if ((library.choices || 0) > 1) actions.append(creditButton(T('model_other'), () => fetchModel(model.lookup, (library.choice || 0) + 1)));
    actions.append(creditButton(T('model_flip'), () => flipModel()));
    parts.push(actions);
  } else if (library && notice && model.lookup) {
    const actions = node('span', 'credit-actions');
    actions.append(creditButton(T('model_retry'), () => fetchModel(model.lookup, undefined)));
    parts.push(actions);
    if (!library.token) parts.push(tokenForm(model.lookup));
  }
  modelCredit.replaceChildren(...parts);
  modelCredit.hidden = !parts.length;
}

// A free Sketchfab key lets the site download any downloadable car, not only the open Objaverse copies.
function tokenForm(lookup) {
  const form = node('form', 'token-form');
  const hint = node('span', 'token-hint', T('token_hint') + ' ');
  const link = node('a', '', T('token_where'));
  link.href = 'https://sketchfab.com/settings/password';
  link.target = '_blank';
  link.rel = 'noopener';
  hint.append(link);
  const input = node('input');
  Object.assign(input, { type: 'text', placeholder: T('token_placeholder'), autocomplete: 'off', spellcheck: false });
  input.setAttribute('aria-label', T('token_placeholder'));
  const save = node('button', 'credit-action', T('token_save'));
  save.type = 'submit';
  const status = node('span', 'token-status');
  form.append(hint, input, save, status);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    save.disabled = true;
    status.textContent = '';
    try {
      await getJson('/api/settings/sketchfab', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: input.value.trim() }),
      });
      if (currentModel?.library) currentModel.library.token = true;
      void fetchModel(lookup, undefined);
    } catch (error) {
      status.textContent = error.message;
      save.disabled = false;
    }
  });
  return form;
}

function megabytes(done, total) {
  const mb = value => formatNumber(value / 1048576, { maximumFractionDigits: 1 });
  if (!done) return '';
  return total ? `${mb(done)} / ${mb(total)} МБ` : `${mb(done)} МБ`;
}

let fetchRun = 0;
async function fetchModel(lookup, choice) {
  if (!lookup) return;
  const run = ++fetchRun;
  const shownFor = currentModel;
  setModelStatus('loading', T('model_searching'));
  renderCredit();
  let job;
  try {
    ({ job } = await getJson('/api/model3d/fetch', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...lookup, ...(choice === undefined ? {} : { choice }) }),
    }));
    while (job && !['done', 'failed', 'idle'].includes(job.state)) {
      if (run !== fetchRun || currentModel !== shownFor) return;
      if (job.state === 'indexing') setModelStatus('loading', T('model_indexing', megabytes(job.done, job.total)));
      else if (job.state === 'downloading') setModelStatus('loading', T('model_downloading', megabytes(job.done, job.total)));
      else setModelStatus('loading', T('model_searching'));
      await new Promise(resolve => setTimeout(resolve, 700));
      ({ job } = await getJson('/api/model3d/fetch/' + encodeURIComponent(job.key)));
    }
  } catch (error) {
    job = { state: 'failed', error: 'error' };
  }
  if (run !== fetchRun || currentModel !== shownFor) return;
  if (job?.state === 'done') {
    const params = new URLSearchParams(Object.entries(lookup).filter(([, value]) => value));
    const { model } = await getJson('/api/model3d?' + params);
    if (run === fetchRun && currentModel === shownFor) await applyModel(model, shownFor.query, lookup, { auto: false });
    return;
  }
  renderModelInfo();
  const reason = { not_found: 'model_not_found', offline: 'model_offline', blocked: 'model_offline' }[job?.error] || 'model_failed';
  renderCredit(T(reason));
}

async function flipModel() {
  const model = currentModel;
  if (!model?.library?.key) return;
  try {
    const { model: saved } = await getJson('/api/model3d/flip', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: model.library.key, flip: !model.flip }),
    });
    await applyModel({ ...model, glb: saved.glb, flip: saved.flip, credit: saved.credit }, model.query, model.lookup, { auto: false });
  } catch (error) {
    console.warn('Could not turn the model', error);
  }
}

function markSwatch(color) {
  for (const swatch of document.querySelectorAll('.swatch')) {
    swatch.setAttribute('aria-checked', String(swatch.dataset.color.toLowerCase() === String(color).toLowerCase()));
  }
}

async function applyModel(model, query = '', lookup = null, { auto = true } = {}) {
  const selection = currentModel = { ...model, query, lookup };
  renderModelInfo();
  if (!userColor) markSwatch(model.color);
  if (viewer) {
    loading.hidden = false;
    try {
      const info = await viewer.setVehicle({ ...model, color: userColor || model.color });
      if (currentModel === selection) {
        if (!userColor) viewer.setColor(model.color);
        if (info?.wheelsRestored) {
          selection.wheelsRestored = true;
          renderCredit();
        }
      }
    } catch (error) {
      console.warn('3D model failed', error);
    } finally {
      if (currentModel === selection) loading.hidden = true;
    }
  }
  if (currentModel !== selection) return;
  // No exact model yet: download a free one from the open library in the background.
  const library = model.library;
  if (auto && viewer && !model.glb && library && lookup && library.status !== 'not_found') void fetchModel(lookup);
  else if (library?.status === 'not_found' && !model.glb) renderCredit(T('model_not_found'));
}

async function showVehicle(params, query = '') {
  const requestId = ++vehicleRequest;
  const lookup = Object.fromEntries(Object.entries(params).filter(([, value]) => value));
  const search = new URLSearchParams(lookup);
  try {
    const { model } = await getJson('/api/model3d?' + search);
    if (requestId !== vehicleRequest) return null;
    await applyModel(model, query, lookup);
    return model;
  } catch (error) {
    console.warn('3D model lookup failed', error);
    return null;
  }
}

function formVehicle() {
  if (!symptomsForm) return {};
  const value = name => symptomsForm.elements.namedItem(name)?.value.trim() || '';
  return { make: value('make'), model: value('model'), year: value('year') };
}

function fillForm(values) {
  if (!symptomsForm) return;
  for (const [name, value] of Object.entries(values)) {
    const field = symptomsForm.elements.namedItem(name);
    if (field && value !== undefined && value !== null && value !== '') field.value = value;
  }
}

carSearch?.addEventListener('submit', async event => {
  event.preventDefault();
  const query = carQuery.value.trim();
  if (!query) return;
  storage(queryKey, query);
  const model = await showVehicle({ q: query }, query);
  if (!model) return;
  const current = formVehicle();
  const updates = {};
  if (model.make && current.make.toLowerCase() !== model.make.toLowerCase()) {
    updates.make = model.make;
    if (model.model) updates.model = model.model;
  } else if (!current.model && model.model) updates.model = model.model;
  if (model.year) updates.year = model.year;
  fillForm(updates);
});

const syncFromForm = debounce(() => {
  const vehicle = formVehicle();
  if (!vehicle.make && !vehicle.model) return;
  const text = [vehicle.make, vehicle.model, vehicle.year].filter(Boolean).join(' ');
  carQuery.value = text;
  void showVehicle(vehicle, text);
}, 450);

for (const name of ['make', 'model', 'year']) {
  symptomsForm?.elements.namedItem(name)?.addEventListener('change', syncFromForm);
}

for (const swatch of document.querySelectorAll('.swatch')) {
  swatch.addEventListener('click', () => {
    userColor = swatch.dataset.color;
    markSwatch(userColor);
    viewer?.setColor(userColor, true);
  });
}

const viewButtons = [...document.querySelectorAll('[data-view]')];
function setView(mode) {
  for (const button of viewButtons) button.setAttribute('aria-pressed', String(button.dataset.view === mode));
  viewer?.setMode(mode);
}
for (const button of viewButtons) button.addEventListener('click', () => setView(button.dataset.view));

$('autorotate')?.addEventListener('change', event => viewer?.setAutoRotate(event.target.checked));

function focusZone(zoneId) {
  const internalZones = ['engine', 'gearbox', 'fuel', 'exhaust', 'battery', 'cooling'];
  setView(zoneId === 'engine' || zoneId === 'cooling' ? 'engine' : internalZones.includes(zoneId) ? 'xray' : '3d');
  stage?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

/* ------------------------------------------------------------------ Summary card */

const summaryEmpty = $('summary-empty');
const summaryContent = $('summary-content');

function percentText(value) {
  return Number.isFinite(value) ? formatNumber(value, { style: 'percent', maximumFractionDigits: 0 }) : '—';
}

function mainFinding(result) {
  const knowledge = result.knowledge?.[0];
  const candidate = result.candidates?.[0];
  if (knowledge) {
    const causes = (knowledge.causes || []).slice(0, 2).join('. ');
    return { title: knowledge.title, text: causes || knowledge.system || '', level: knowledge.level };
  }
  if (candidate) return { title: candidate.label, text: candidate.description || '', level: result.health?.level };
  return { title: result.title || result.code || T('report_result'), text: result.summary || result.description || '', level: result.found ? 'medium' : 'low' };
}

function renderSummary() {
  if (!summaryContent) return;
  const result = lastDiagnosis?.result;
  if (!result) {
    summaryEmpty.hidden = false;
    summaryContent.hidden = true;
    return;
  }
  summaryEmpty.hidden = true;
  summaryContent.hidden = false;
  const health = result.health;
  const score = node('div', 'score');
  score.append(node('b', '', health ? String(health.score) : '—'), node('span', '', '/ 100'));
  const meter = node('div', 'meter');
  meter.dataset.level = health?.level || 'attention';
  const fill = node('i');
  fill.style.width = '0';
  meter.append(fill);
  requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.width = `${health ? health.score : 0}%`; }));

  const finding = mainFinding(result);
  const cause = node('div', 'cause');
  const level = health?.level || ({ high: 'urgent', medium: 'attention', low: 'attention' }[finding.level] || 'attention');
  const pill = node('span', 'pill', T('health_' + level));
  pill.dataset.level = level;
  cause.append(pill, node('h2', '', finding.title));
  if (finding.text) cause.append(node('p', '', finding.text));

  const facts = node('dl', 'row3');
  const candidate = result.candidates?.[0];
  const repair = result.repair;
  for (const [label, value] of [
    [T('summary_probability'), candidate ? percentText(Math.min(candidate.score, 0.99)) : '—'],
    [T('summary_repair'), repair ? '≈ ' + compactTenge(repair.min_kzt, repair.max_kzt) : '—'],
    [T('summary_drive'), repair ? T('drive_' + repair.drive) : '—'],
  ]) {
    const wrapper = node('div');
    wrapper.append(node('dt', '', label), node('dd', '', value));
    facts.append(wrapper);
  }

  const parts = [score, meter, cause, facts];
  const alternatives = [];
  for (const match of (result.knowledge || []).slice(1, 3)) alternatives.push([match.title, match.urgency || '']);
  for (const item of (result.candidates || []).slice(1, 3)) {
    if (item.score >= 0.03) alternatives.push([item.label, percentText(item.score)]);
  }
  if (alternatives.length) {
    const list = node('ul', 'alt');
    for (const [label, value] of alternatives.slice(0, 3)) {
      const row = node('li');
      row.append(node('span', '', label), node('span', '', value));
      list.append(row);
    }
    parts.push(node('p', 'alt-title', T('summary_alternatives')), list);
  }
  const zones = result.zones || [];
  if (zones.length) {
    const chips = node('div', 'zone-chips');
    for (const zone of zones) {
      const chip = node('button', 'zone-chip', T('zone_' + zone.id));
      chip.type = 'button';
      chip.dataset.level = zone.level;
      chip.title = T('level_' + zone.level);
      chip.addEventListener('click', () => focusZone(zone.id));
      chips.append(chip);
    }
    parts.push(node('p', 'alt-title', T('summary_zones')), chips);
  }
  const actions = node('div', 'summary-actions');
  const report = node('button');
  report.type = 'button';
  report.append(icon('printer'), node('span', '', T('summary_report')));
  report.addEventListener('click', printReport);
  const details = node('a');
  details.href = '#result-diagnosis';
  details.append(icon('report'), node('span', '', T('summary_details')));
  details.addEventListener('click', event => {
    event.preventDefault();
    $('result-diagnosis')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  actions.append(report, details);
  parts.push(actions);
  summaryContent.replaceChildren(...parts);
}

window.addEventListener('acd:diagnosis', event => {
  const { kind, result, record } = event.detail || {};
  if (!result) return;
  lastDiagnosis = { kind, result, record };
  renderSummary();
  viewer?.setZones(result.zones || []);
});

/* Ask the AI mechanic from the summary column. */
$('ask-bar')?.addEventListener('submit', event => {
  event.preventDefault();
  const input = $('ask-input');
  const question = input.value.trim();
  if (!question || !ACD.askAssistant) return;
  ACD.askAssistant(question, lastDiagnosis?.record, lastDiagnosis?.result);
  input.value = '';
});

/* "New check" resets the symptom fields and brings the form into view. */
$('new-check')?.addEventListener('click', () => {
  if (location.hash && location.hash !== '#diagnosis') return;
  for (const name of ['symptoms', 'additional', 'dtc']) {
    const field = symptomsForm?.elements.namedItem(name);
    if (field) field.value = '';
  }
  ACD.selectMode?.('symptoms');
  requestAnimationFrame(() => {
    document.querySelector('.diagnosis-tools')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('symptoms-text')?.focus({ preventScroll: true });
  });
});

/* ------------------------------------------------------------------ VIN decoder */

const vinToggle = $('vin-toggle');
const vinForm = $('vin-form');
const vinResult = $('vin-result');

vinToggle?.addEventListener('click', () => {
  const open = vinForm.hidden;
  vinForm.hidden = !open;
  vinToggle.setAttribute('aria-expanded', String(open));
  if (open) $('vin-input').focus();
});

vinForm?.addEventListener('submit', async event => {
  event.preventDefault();
  const value = $('vin-input').value.replace(/[\s-]+/g, '').toUpperCase();
  if (value.length !== 17) {
    vinResult.replaceChildren(node('p', 'is-error', T('vin_length')));
    return;
  }
  try {
    const { result } = await getJson('/api/vin/' + encodeURIComponent(value));
    const facts = node('dl');
    for (const [label, data] of [
      [T('vin_make'), result.make || '—'], [T('vin_year'), result.year || '—'],
      [T('vin_country'), result.country || result.region || '—'],
      [T('vin_check'), result.checksum_ok ? T('vin_check_ok') : T('vin_check_bad')],
    ]) {
      const wrapper = node('div');
      wrapper.append(node('dt', '', label), node('dd', '', String(data)));
      facts.append(wrapper);
    }
    const parts = [facts];
    for (const warning of [result.warning, result.warning_make].filter(Boolean)) parts.push(node('p', 'is-warning', warning));
    if (result.make) {
      fillForm({ make: result.make, year: result.year });
      parts.push(node('p', '', T('vin_applied')));
    }
    vinResult.replaceChildren(...parts);
    if (result.model3d) {
      const text = [result.make, result.year].filter(Boolean).join(' ');
      carQuery.value = text;
      await applyModel(result.model3d, text);
    }
  } catch (error) {
    vinResult.replaceChildren(node('p', 'is-error', error.message));
  }
});

/* ------------------------------------------------------------------ Warning lights */

const lightsGrid = $('lights-grid');
const lightsPhoto = $('lights-photo');
let lights = [];
let lightState = { selected: null, matches: null, preview: null, busy: false };

function lightSvg(light, size = 48) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 48 48');
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2.6');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = light.svg;
  return svg;
}

function lightIcon(light, className = 'light-icon') {
  const wrapper = node('span', className);
  wrapper.dataset.color = light.color;
  wrapper.append(lightSvg(light));
  return wrapper;
}

function lightText(light) {
  return light[lang()] || light.ru;
}

function renderLightGrid() {
  if (!lightsGrid) return;
  lightsGrid.replaceChildren(...lights.map(light => {
    const button = node('button', 'light-button');
    button.type = 'button';
    button.setAttribute('aria-pressed', String(lightState.selected === light.id));
    button.append(lightIcon(light), node('span', '', lightText(light).name));
    button.addEventListener('click', () => selectLight(light.id));
    return button;
  }));
}

function selectLight(id, keepMatches = false) {
  lightState = { ...lightState, selected: id, matches: keepMatches ? lightState.matches : null };
  if (!keepMatches) lightState.preview = null;
  renderLightGrid();
  ACD.renderCurrentResults?.();
  const light = lights.find(item => item.id === id);
  if (light?.zone) viewer?.setZones([{ id: light.zone, level: light.level }]);
}

function renderLights(container) {
  const body = node('div', 'output');
  if (lightState.busy) {
    ACD.showEmpty?.(container, T('lights_reading'), '', 'camera');
    return;
  }
  if (lightState.preview || lightState.matches) {
    const row = node('div', 'light-matches');
    if (lightState.preview) {
      const image = node('img', 'photo-preview');
      image.src = lightState.preview;
      image.alt = '';
      body.append(image);
    }
    body.append(node('h4', '', T('lights_matches')));
    for (const match of lightState.matches || []) {
      const light = lights.find(item => item.id === match.id);
      if (!light) continue;
      const button = node('button', 'light-match');
      button.type = 'button';
      const svgWrap = lightIcon(light);
      button.append(svgWrap, node('span', '', lightText(light).name), node('small', '', T('lights_similarity', percentText(match.score))));
      button.addEventListener('click', () => selectLight(light.id, true));
      row.append(button);
    }
    body.append(row, node('p', 'hint', T('lights_photo_note')));
  }
  const light = lights.find(item => item.id === lightState.selected);
  if (light) {
    const text = lightText(light);
    const detail = node('div', 'light-detail');
    const info = node('div');
    const level = { high: 'urgent', medium: 'attention', low: 'attention' }[light.level] || 'attention';
    const pill = node('span', 'pill', T('health_' + level));
    pill.dataset.level = level;
    info.append(pill, node('h3', '', text.name));
    if (light.zone) info.append(node('p', '', T('zone_' + light.zone)));
    detail.append(lightIcon(light), info);
    body.append(detail, node('h4', '', T('lights_meaning')), node('p', '', text.meaning),
      node('h4', '', T('lights_action')), node('p', '', text.action));
    const actions = node('div', 'summary-actions');
    if (light.zone) {
      const show = node('button');
      show.type = 'button';
      show.append(icon('car'), node('span', '', T('lights_show')));
      show.addEventListener('click', () => focusZone(light.zone));
      actions.append(show);
    }
    const ask = node('button');
    ask.type = 'button';
    ask.append(icon('message'), node('span', '', T('lights_ask')));
    ask.addEventListener('click', () => ACD.askAssistant?.(`${text.name}: ${text.meaning} ${lang() === 'kk' ? 'Не істеу керек?' : 'Что делать?'}`));
    actions.append(ask);
    body.append(actions);
  }
  if (!body.children.length) {
    ACD.showEmpty?.(container, T('lights_empty_title'), T('lights_empty_hint'), 'light');
    return;
  }
  container.replaceChildren(body);
}
ACD.renderLights = renderLights;

/* Photo matching: compare the colour and the shape of the brightest region with reference icons. */
const MASK = 32;

function maskFromCanvas(context, size, isOn) {
  const { data } = context.getImageData(0, 0, size, size);
  const on = new Uint8Array(size * size);
  const xs = [], ys = [];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const index = (y * size + x) * 4;
      if (isOn(data[index], data[index + 1], data[index + 2], data[index + 3])) {
        on[y * size + x] = 1;
        xs.push(x);
        ys.push(y);
      }
    }
  }
  if (xs.length < 6) return null;
  // A robust bounding box: stray reflections at the edges should not stretch the icon.
  xs.sort((a, b) => a - b);
  ys.sort((a, b) => a - b);
  const pick = (values, share) => values[Math.min(values.length - 1, Math.floor(values.length * share))];
  const minX = pick(xs, 0.01), maxX = pick(xs, 0.99), minY = pick(ys, 0.01), maxY = pick(ys, 0.99);
  // Crop to the bounding box, keep the aspect ratio and resample to a fixed grid.
  const width = maxX - minX + 1, height = maxY - minY + 1, side = Math.max(width, height);
  const offsetX = minX - (side - width) / 2, offsetY = minY - (side - height) / 2;
  const grid = new Float32Array(MASK * MASK);
  for (let y = 0; y < MASK; y += 1) {
    for (let x = 0; x < MASK; x += 1) {
      let total = 0, count = 0;
      for (let sy = 0; sy < 2; sy += 1) {
        for (let sx = 0; sx < 2; sx += 1) {
          const px = Math.floor(offsetX + (x + sx / 2 + 0.25) * side / MASK);
          const py = Math.floor(offsetY + (y + sy / 2 + 0.25) * side / MASK);
          if (px >= 0 && py >= 0 && px < size && py < size) total += on[py * size + px];
          count += 1;
        }
      }
      grid[y * MASK + x] = total / count;
    }
  }
  return blur(blur(grid));
}

function blur(grid) {
  const out = new Float32Array(grid.length);
  for (let y = 0; y < MASK; y += 1) {
    for (let x = 0; x < MASK; x += 1) {
      let total = 0, count = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= MASK || ny >= MASK) continue;
          total += grid[ny * MASK + nx];
          count += 1;
        }
      }
      out[y * MASK + x] = total / count;
    }
  }
  return out;
}

function cosine(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (let index = 0; index < a.length; index += 1) {
    dot += a[index] * b[index];
    na += a[index] * a[index];
    nb += b[index] * b[index];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

function loadImage(source) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = source;
  });
}

let templates = null;
async function lightTemplates() {
  if (templates) return templates;
  const size = 96;
  templates = [];
  for (const light of lights) {
    const markup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="${size}" height="${size}" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${light.svg.replace(/'/g, '"')}</svg>`;
    const image = await loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(markup));
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.fillStyle = '#000';
    context.fillRect(0, 0, size, size);
    context.drawImage(image, 0, 0, size, size);
    templates.push({ id: light.id, color: light.color, mask: maskFromCanvas(context, size, r => r > 110) });
  }
  return templates;
}

function hueFamily(r, g, b) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  if (max - min < 40) return null;
  let hue;
  if (max === r) hue = ((g - b) / (max - min) + 6) % 6;
  else if (max === g) hue = (b - r) / (max - min) + 2;
  else hue = (r - g) / (max - min) + 4;
  hue *= 60;
  if (hue < 18 || hue >= 330) return 'red';
  if (hue < 70) return 'amber';
  if (hue < 170) return 'green';
  if (hue < 260) return 'blue';
  return 'red';
}

async function recognisePhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = await loadImage(url);
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    context.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, size, size);
    const preview = canvas.toDataURL('image/jpeg', 0.8);
    const { data } = context.getImageData(0, 0, size, size);
    // Brightness threshold adapts to the photo: the glowing icon is the brightest part of the frame.
    const values = [];
    const votes = { red: 0, amber: 0, green: 0, blue: 0 };
    for (let index = 0; index < data.length; index += 4) values.push(0.299 * data[index] + 0.587 * data[index + 1] + 0.114 * data[index + 2]);
    const sorted = [...values].sort((a, b) => a - b);
    const threshold = Math.max(sorted[Math.floor(sorted.length * 0.8)], sorted[Math.floor(sorted.length * 0.5)] + 35);
    for (let index = 0; index < data.length; index += 4) {
      if (values[index / 4] < threshold) continue;
      const family = hueFamily(data[index], data[index + 1], data[index + 2]);
      if (family) votes[family] += 1;
    }
    const color = Object.entries(votes).sort((a, b) => b[1] - a[1])[0];
    const detected = color[1] > 12 ? color[0] : null;
    // Warning lights are coloured: keep bright *and* saturated pixels, so grey text and glare are ignored.
    const coloured = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b >= threshold * 0.8 && Math.max(r, g, b) - Math.min(r, g, b) > 70;
    const bright = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b >= threshold;
    const mask = (detected && maskFromCanvas(context, size, coloured)) || maskFromCanvas(context, size, bright);
    const references = await lightTemplates();
    const matches = references.map(reference => {
      const shape = mask && reference.mask ? cosine(mask, reference.mask) : 0;
      const colorScore = !detected ? 0.5 : detected === reference.color || (detected === 'green' && reference.color === 'blue') ? 1 : 0;
      return { id: reference.id, score: Math.max(0, Math.min(1, 0.7 * shape + 0.3 * colorScore)) };
    }).sort((a, b) => b.score - a.score).slice(0, 3);
    return { preview, matches };
  } finally {
    URL.revokeObjectURL(url);
  }
}

lightsPhoto?.addEventListener('change', async () => {
  const file = lightsPhoto.files?.[0];
  const output = lightsPhoto.parentElement.querySelector('.file-name');
  if (output) output.textContent = file ? file.name : '';
  if (!file) return;
  lightState = { ...lightState, busy: true };
  ACD.renderCurrentResults?.();
  try {
    const { preview, matches } = await recognisePhoto(file);
    lightState = { selected: matches[0]?.id || null, matches, preview, busy: false };
    renderLightGrid();
    const light = lights.find(item => item.id === lightState.selected);
    if (light?.zone) viewer?.setZones([{ id: light.zone, level: light.level }]);
  } catch (error) {
    console.warn('Photo could not be read', error);
    lightState = { ...lightState, busy: false, matches: [], preview: null };
  }
  ACD.renderCurrentResults?.();
});

async function loadLights() {
  try {
    const data = await getJson('/api/lights');
    lights = data.lights || [];
    renderLightGrid();
    if (ACD.activeMode?.() === 'lights') ACD.renderCurrentResults?.();
  } catch (error) {
    console.warn('Warning lights could not be loaded', error);
  }
}

/* ------------------------------------------------------------------ Service reminders */

const serviceBody = $('service-body');
let garageVehicles = [];
let serviceVehicleId = null;
let serviceStatus = null;
let serviceMessage = null;

function vehicleLabel(profile) {
  const { make, model, year } = profile.vehicle || {};
  return [profile.name, [make, model].filter(Boolean).join(' '), year].filter(Boolean).join(' · ');
}

function serviceLeftText(item) {
  if (item.status === 'unknown') return T('service_unknown_hint');
  const parts = [];
  if (Number.isFinite(item.km_left)) parts.push(item.km_left >= 0 ? T('service_left_km', formatNumber(item.km_left)) : T('service_over_km', formatNumber(-item.km_left)));
  if (Number.isFinite(item.months_left)) parts.push(item.months_left >= 0 ? T('service_left_months', formatNumber(item.months_left)) : T('service_over_months', formatNumber(-item.months_left)));
  return parts.join(' · ') || T('service_unknown');
}

function renderService() {
  if (!serviceBody) return;
  if (!garageVehicles.length) {
    ACD.showEmpty?.(serviceBody, T('service_title'), T('service_empty'), 'wrench');
    return;
  }
  const toolbar = node('form', 'service-toolbar');
  const vehicleField = node('label');
  vehicleField.append(node('span', '', T('service_vehicle')));
  const select = node('select');
  for (const profile of garageVehicles) select.append(new Option(vehicleLabel(profile), profile.id));
  select.value = String(serviceVehicleId);
  select.addEventListener('change', () => {
    serviceVehicleId = Number(select.value);
    serviceMessage = null;
    void loadService();
  });
  vehicleField.append(select);
  const mileageField = node('label');
  mileageField.append(node('span', '', T('service_mileage')));
  const mileage = node('input');
  mileage.type = 'number';
  mileage.min = '0';
  mileage.max = '2000000';
  mileage.inputMode = 'numeric';
  mileage.name = 'mileage';
  mileage.value = serviceStatus?.mileage_km ?? '';
  mileageField.append(mileage);
  const save = node('button', 'primary', T('service_save'));
  save.type = 'submit';
  toolbar.append(vehicleField, mileageField, save);
  toolbar.addEventListener('submit', event => {
    event.preventDefault();
    if (mileage.value === '') return;
    void updateService({ mileage: Number(mileage.value) });
  });
  const parts = [toolbar];
  if (serviceStatus?.items) {
    const listNode = node('ul', 'service-list');
    for (const item of serviceStatus.items) {
      const row = node('li', 'service-item');
      row.dataset.status = item.status;
      const head = node('div', 'service-item-head');
      const chip = node('span', 'status-chip', T('service_' + item.status));
      chip.dataset.status = item.status;
      head.append(node('h3', '', item[lang()] || item.ru), chip);
      row.append(head, node('p', 'service-left', serviceLeftText(item)), node('p', '', T('service_every', formatNumber(item.interval_km), formatNumber(item.interval_months))));
      if (item.last_km !== null || item.done_on) {
        const last = [Number.isFinite(item.last_km) ? formatNumber(item.last_km) + ' км' : '', item.done_on ? new Date(item.done_on).toLocaleDateString(locale()) : ''].filter(Boolean).join(', ');
        row.append(node('p', '', T('service_last', last)));
      }
      const done = node('button', 'secondary', T('service_done'));
      done.type = 'button';
      done.addEventListener('click', () => {
        const payload = { item: item.id, done_on: new Date().toISOString().slice(0, 10) };
        if (Number.isFinite(serviceStatus.mileage_km)) payload.km = serviceStatus.mileage_km;
        void updateService(payload);
      });
      row.append(done);
      listNode.append(row);
    }
    parts.push(listNode);
  }
  if (serviceMessage) parts.push(node('p', 'service-message' + (serviceMessage.error ? ' is-error' : ''), serviceMessage.text));
  serviceBody.replaceChildren(...parts);
}

async function loadService() {
  if (!serviceVehicleId) {
    serviceStatus = null;
    renderService();
    return;
  }
  try {
    const { result } = await getJson(`/api/garage/${serviceVehicleId}/service`);
    serviceStatus = result;
  } catch (error) {
    serviceStatus = null;
    serviceMessage = { error: true, text: error.message };
  }
  renderService();
}

async function updateService(payload) {
  try {
    const { result } = await getJson(`/api/garage/${serviceVehicleId}/service`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    });
    serviceStatus = result;
    serviceMessage = null;
  } catch (error) {
    serviceMessage = { error: true, text: error.message };
  }
  renderService();
}

function onGarage(detail) {
  const { vehicles = [], activeId } = detail || {};
  garageVehicles = vehicles;
  if (!vehicles.some(profile => profile.id === serviceVehicleId)) {
    serviceVehicleId = activeId || vehicles[0]?.id || null;
    void loadService();
  } else renderService();
  if (activeId !== activeGarageId) {
    activeGarageId = activeId;
    const profile = vehicles.find(item => item.id === activeId);
    if (profile) {
      serviceVehicleId = profile.id;
      void loadService();
      const { make, model, year } = profile.vehicle || {};
      const text = [make, model, year].filter(Boolean).join(' ');
      carQuery.value = text;
      void showVehicle({ make, model, year }, text);
    }
  }
}
window.addEventListener('acd:garage', event => onGarage(event.detail));

/* ------------------------------------------------------------------ PDF report */

function printReport() {
  const report = $('print-report');
  if (!report) return;
  const result = lastDiagnosis?.result;
  const header = node('header');
  header.append(node('h1', '', `AI Car Doctor · ${T('report_title')}`), node('span', '', new Date().toLocaleString(locale())));
  const parts = [header];
  const vehicle = formVehicle();
  const vehicleText = [vehicle.make, vehicle.model, vehicle.year].filter(Boolean).join(' ') || carTitle.textContent;
  parts.push(node('h2', '', `${T('report_vehicle')}: ${vehicleText}`));
  if (viewer) {
    const image = node('img');
    image.src = viewer.snapshot();
    image.alt = '';
    parts.push(image);
  }
  if (!result) {
    parts.push(node('p', '', T('report_empty')));
  } else {
    const facts = node('dl');
    const repair = result.repair;
    for (const [label, value] of [
      [T('summary_state'), result.health ? `${result.health.score} / 100 · ${T('health_' + result.health.level)}` : '—'],
      [T('summary_repair'), repair ? `${formatNumber(repair.min_kzt)}–${formatNumber(repair.max_kzt)} ₸` : '—'],
      [T('summary_drive'), repair ? T('drive_' + repair.drive) : '—'],
    ]) {
      const wrapper = node('div');
      wrapper.append(node('dt', '', label), node('dd', '', value));
      facts.append(wrapper);
    }
    parts.push(facts);
    if (result.zones?.length) {
      parts.push(node('h2', '', T('report_findings')));
      const list = node('ul');
      for (const zone of result.zones) list.append(node('li', '', `${T('zone_' + zone.id)}: ${T('level_' + zone.level)}${zone.source ? ` (${zone.source})` : ''}`));
      parts.push(list);
    }
    const output = $('result-diagnosis')?.querySelector('.output');
    if (output) {
      parts.push(node('h2', '', T('report_result')));
      const copy = output.cloneNode(true);
      const wrapper = node('div', 'report-body');
      wrapper.append(copy);
      parts.push(wrapper);
    }
  }
  parts.push(node('p', 'disclaimer', T('report_disclaimer')));
  report.replaceChildren(...parts);
  // Give the image a moment to decode before the print dialog opens.
  setTimeout(() => window.print(), 150);
}

/* ------------------------------------------------------------------ Voice input */

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null;
if (Recognition) {
  for (const button of document.querySelectorAll('.voice-button')) {
    button.hidden = false;
    button.addEventListener('click', () => toggleVoice(button));
  }
}

function toggleVoice(button) {
  if (recognition) {
    recognition.stop();
    return;
  }
  const target = $(button.dataset.voiceTarget);
  if (!target) return;
  const base = target.value.trim();
  recognition = new Recognition();
  recognition.lang = locale();
  recognition.interimResults = true;
  recognition.continuous = false;
  button.classList.add('is-listening');
  button.setAttribute('aria-pressed', 'true');
  const previousTitle = button.title;
  button.title = T('voice_listening');
  recognition.onresult = event => {
    const spoken = [...event.results].map(result => result[0].transcript).join(' ').trim();
    target.value = [base, spoken].filter(Boolean).join(base && !/[.!?]$/.test(base) ? ', ' : ' ');
  };
  recognition.onerror = () => { button.title = T('voice_error'); };
  recognition.onend = () => {
    button.classList.remove('is-listening');
    button.setAttribute('aria-pressed', 'false');
    if (button.title === T('voice_listening')) button.title = previousTitle;
    recognition = null;
    target.dispatchEvent(new Event('input', { bubbles: true }));
    if (target === carQuery && carQuery.value.trim()) carSearch.requestSubmit();
  };
  recognition.start();
}

/* ------------------------------------------------------------------ PWA */

if ('serviceWorker' in navigator && (location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname))) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {}));
}
let installPrompt = null;
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  installPrompt = event;
  $('install-app').hidden = false;
});
$('install-app')?.addEventListener('click', async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  await installPrompt.userChoice.catch(() => null);
  installPrompt = null;
  $('install-app').hidden = true;
});

/* ------------------------------------------------------------------ Language & start-up */

window.addEventListener('acd:language', () => {
  renderModelInfo();
  renderSummary();
  renderLightGrid();
  renderService();
  if (viewer) viewer.setZones(viewer.zones);
});

window.addEventListener('hashchange', () => {
  if (location.hash === '#garage') void loadService();
});

const garageState = ACD.garage?.();
if (garageState?.status === 'ready') onGarage(garageState);
const initial = formVehicle();
if (activeGarageId) {
  // The active garage car is already shown by onGarage().
} else if (initial.make) {
  const text = [initial.make, initial.model, initial.year].filter(Boolean).join(' ');
  carQuery.value = text;
  void showVehicle(initial, text);
} else {
  const saved = storage(queryKey) || 'BMW 528i F10 2014';
  carQuery.value = saved;
  void showVehicle({ q: saved }, saved);
}
void loadLights();
if (!garageVehicles.length) renderService();
