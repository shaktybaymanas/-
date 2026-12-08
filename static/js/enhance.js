// Interactive layer over app.js: 3D showroom, summary card, VIN, warning lights,
// service reminders, voice input, PDF report and offline install (PWA).
import { CarViewer, drawVehiclePreview, webglAvailable } from './viewer3d.js?v=10';
import { playF10Drift } from './drift-intro.js?v=7';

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
  if (!response.ok) {
    const error = new Error(typeof data.error === 'string' ? data.error : response.statusText);
    error.status = response.status;
    throw error;
  }
  return data;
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
const viewport = $('car-viewer');
const localViewer = $('local-car-viewer');
const viewerElement = localViewer || viewport;
const swatches = stage?.querySelector('.swatches');
const autoRotate = $('autorotate');
const inlineSketchfab = $('inline-sketchfab');
const viewerPreview = $('viewer-preview');
const carSearch = $('car-search');
const carQuery = $('car-query');
const carSearchHint = $('car-search-hint');
const carSearchError = $('car-search-error');
const modelStatus = $('model-status');
const resetViewButton = $('reset-car-view');
const carTitle = $('diagnosis-title');
const carSub = $('car-sub');
const carSpecs = $('car-specs');
const modelCredit = $('model-credit');
const sketchfabPreview = $('sketchfab-preview');
const sketchfabPlayer = $('sketchfab-player');
const loading = $('viewer-loading');
const symptomsForm = $('symptoms-form');
const queryKey = 'ai-car-doctor.car-query';
const introKey = 'ai-car-doctor.f10-intro-v7-seen';
const defaultCarQuery = 'BMW M5 F10 2012';
const SKETCHFAB_VIEWER_SCRIPT = 'https://static.sketchfab.com/api/sketchfab-viewer-1.12.1.js';
const SKETCHFAB_F90 = '5478e978bd634337adc8e3dc413fbfa3';

let viewer = null;
let currentModel = null;
let userColor = null;
let vehicleRequest = 0;
let previewVehicleScope;
let formLookupTimer;
let activeGarageId;
let lastDiagnosis = null;
let sketchfabLibrary;
let inlineSession;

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
  viewer?.setOffset(0, 0);
}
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
    const selected = model.form_vehicle || model.lookup;
    const name = [selected?.make || model.make, selected?.model].filter(Boolean).join(' ');
    carTitle.textContent = name || T('stage_title_default');
    carSub.textContent = [bodyName(model.body), selected?.model ? model.year : model.query].filter(Boolean).join(' · ');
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
  const kind = model.assetState === 'loaded' ? 'exact' : model.exact ? 'shape' : 'generic';
  const modelLabel = model.bundled ? 'model_local' : kind === 'exact' ? 'model_exact' : 'model_shape';
  if (showingInlineSketchfab()) setModelStatus('exact', T('model_sketchfab_inline'));
  else if (model.sketchfabState === 'loading' && !model.localDiagnostic) setModelStatus('loading', T('model_sketchfab_loading'));
  else if (!viewer) setModelStatus('unavailable', T('model_3d_unavailable'));
  else if (model.assetState === 'loading') setModelStatus('loading', T('model_loading'));
  else setModelStatus(kind, T(kind === 'generic' ? 'model_generic' : modelLabel));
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

function creditLink(text, url) {
  if (!url?.startsWith('https://')) return node('span', '', text);
  const link = node('a', '', text);
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

function inlineSketchfabSource(model) {
  const source = model?.sketchfab;
  return source?.inline === true && /^[0-9a-f]{32}$/.test(source.uid || '') ? source : null;
}

function showingInlineSketchfab() {
  return Boolean(inlineSession && currentModel === inlineSession.selection &&
    currentModel.sketchfabState === 'ready' && !currentModel.localDiagnostic);
}

function syncInlineSketchfab() {
  if (!inlineSketchfab) return;
  const visible = showingInlineSketchfab();
  if (resetViewButton) resetViewButton.hidden = !viewer || visible;
  localViewer.hidden = visible;
  stage.classList.toggle('uses-sketchfab', visible);
  swatches.hidden = visible && !inlineSession.paint;
  if (currentModel) markSwatch(userColor || (!visible ? currentModel.color : null));
  inlineSketchfab.hidden = Boolean(inlineSession?.selection.sketchfabState === 'ready' && !visible);
  inlineSketchfab.classList.toggle('is-visible', visible);
  inlineSketchfab.setAttribute('aria-hidden', String(!visible));
  if (inlineSession) inlineSession.frame.tabIndex = visible ? 0 : -1;
  syncSketchfabRotation();
}

function clearInlineSketchfab() {
  if (!inlineSession) return;
  clearTimeout(inlineSession.loadTimer);
  clearInterval(inlineSession.rotationTimer);
  inlineSession.resizeObserver?.disconnect();
  inlineSession = null;
  inlineSketchfab.replaceChildren();
  syncInlineSketchfab();
}

function loadSketchfabLibrary() {
  if (typeof window.Sketchfab === 'function') return Promise.resolve(window.Sketchfab);
  if (!sketchfabLibrary) {
    sketchfabLibrary = new Promise((resolve, reject) => {
      const script = node('script');
      const fail = () => {
        clearTimeout(timer);
        script.remove();
        reject(new Error('Sketchfab Viewer API did not load'));
      };
      const timer = setTimeout(fail, 5000);
      script.src = SKETCHFAB_VIEWER_SCRIPT;
      script.async = true;
      script.onload = () => {
        if (typeof window.Sketchfab !== 'function') return fail();
        clearTimeout(timer);
        resolve(window.Sketchfab);
      };
      script.onerror = fail;
      document.head.append(script);
    }).catch(error => {
      sketchfabLibrary = null;
      throw error;
    });
  }
  return sketchfabLibrary;
}

function colorComponents(hex) {
  return hex.slice(1).match(/../g).map(value => parseInt(value, 16) / 255);
}

function syncSketchfabBackground() {
  if (!inlineSession?.api) return;
  const dark = document.documentElement.dataset.theme === 'dark';
  inlineSession.api.setBackground({ color: colorComponents(dark ? '#151619' : '#ffffff') });
}

function applySketchfabPaint(session, hex) {
  if (!session?.paint || !hex) return;
  const color = colorComponents(hex).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  const channels = { ...session.paint.channels };
  for (const key of ['AlbedoPBR', 'DiffuseColor']) {
    if (!channels[key]?.enable) continue;
    const channel = { ...channels[key], color };
    delete channel.texture;
    channels[key] = channel;
  }
  session.api.setMaterial({ ...session.paint, channels });
}

function frameSketchfabF90(session) {
  const { api } = session;
  const fitScale = () => {
    const { clientWidth, clientHeight } = viewport;
    return clientWidth && clientHeight ? Math.min(2.4, Math.max(1.48, 2.28 * clientHeight / clientWidth)) : 0;
  };
  // The published scene's default target is offset from the body, so it clips on narrow screens.
  const center = [0, 0, 0.76];
  const cameraOffset = [11.17, 10.73, 2.59];
  let appliedScale = fitScale() || 1.85;
  api.setCameraLookAt(cameraOffset.map((value, index) => center[index] + value * appliedScale), center, 0);
  session.resizeObserver = new ResizeObserver(() => {
    const scale = fitScale();
    if (!scale || Math.abs(scale - appliedScale) < 0.02) return;
    api.getCameraLookAt((error, camera) => {
      if (error || session !== inlineSession) return;
      const ratio = scale / appliedScale;
      appliedScale = scale;
      const position = camera.position.map((value, index) => camera.target[index] + (value - camera.target[index]) * ratio);
      api.setCameraLookAt(position, camera.target, 0);
    });
  });
  session.resizeObserver.observe(viewport);
}

function syncSketchfabRotation() {
  const session = inlineSession;
  if (!session?.api) return;
  clearInterval(session.rotationTimer);
  const rotating = () => session === inlineSession && showingInlineSketchfab() && autoRotate.checked;
  if (!rotating()) return;
  const idle = () => !document.hidden && !inlineSketchfab.matches(':hover, :focus-within');
  session.rotationTimer = setInterval(() => {
    if (!idle()) return;
    session.api.getCameraLookAt((error, camera) => {
      if (error || !rotating() || !idle()) return;
      const [x, y, z] = camera.position;
      const [cx, cy] = camera.target;
      const angle = 0.0314;
      const dx = x - cx;
      const dy = y - cy;
      const position = [cx + dx * Math.cos(angle) - dy * Math.sin(angle),
        cy + dx * Math.sin(angle) + dy * Math.cos(angle), z];
      session.api.setCameraLookAt(position, camera.target, 0.39);
    });
  }, 400);
}

function startInlineSketchfab(selection) {
  const source = inlineSketchfabSource(selection);
  if (!source || !inlineSketchfab || !localViewer) return;
  if (!navigator.onLine) {
    selection.sketchfabState = 'unavailable';
    renderModelInfo();
    return;
  }
  const frame = node('iframe');
  frame.title = source.title;
  frame.setAttribute('allow', 'autoplay; fullscreen');
  frame.allowFullscreen = true;
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  selection.sketchfabState = 'loading';
  const session = inlineSession = { selection, frame };
  const stillSelected = () => inlineSession === session && currentModel === selection;
  session.fail = () => {
    if (!stillSelected()) return;
    selection.sketchfabState = 'unavailable';
    clearInlineSketchfab();
    renderModelInfo();
  };
  session.loadTimer = setTimeout(session.fail, 25000);
  inlineSketchfab.replaceChildren(frame);
  syncInlineSketchfab();
  renderModelInfo();

  // iframe load also fires for some cross-origin error pages. Switch only when Sketchfab reports a ready scene.
  loadSketchfabLibrary().then(Sketchfab => {
    if (!stillSelected()) return;
    const client = new Sketchfab(frame);
    client.init(source.uid, {
      autostart: 1,
      camera: 0,
      dnt: 1,
      ui_controls: 0,
      ui_hint: 0,
      ui_infos: 0,
      ui_stop: 0,
      success(api) {
        if (!stillSelected()) return;
        api.addEventListener('viewerready', () => {
          if (!stillSelected() || selection.sketchfabState !== 'loading') return;
          clearTimeout(session.loadTimer);
          session.api = api;
          api.setCameraEasing('easeLinear');
          syncSketchfabBackground();
          if (source.uid === SKETCHFAB_F90) frameSketchfabF90(session);
          selection.sketchfabState = 'ready';
          syncInlineSketchfab();
          renderModelInfo();
          if (source.uid === SKETCHFAB_F90) api.getMaterialList((error, materials) => {
            if (error || !stillSelected()) return;
            session.paint = materials.find(material => material.name === 'Carpaint');
            applySketchfabPaint(session, userColor);
            swatches.hidden = showingInlineSketchfab() && !session.paint;
          });
        });
      },
      error: session.fail,
    });
  }).catch(session.fail);
}

window.addEventListener('acd:theme', syncSketchfabBackground);
window.addEventListener('offline', () => inlineSession?.fail());
window.addEventListener('online', () => {
  if (currentModel?.sketchfabState === 'unavailable') startInlineSketchfab(currentModel);
});

function openSketchfab(source) {
  if (!/^[0-9a-f]{32}$/.test(source.uid)) return;
  $('sketchfab-title').textContent = source.title;
  $('sketchfab-attribution').replaceChildren(
    creditLink(T('model_sketchfab_source'), source.url), ' · ',
    creditLink(source.author, source.author_url), ' · ', creditLink(source.license, source.license_url),
  );
  sketchfabPlayer.title = source.title;
  sketchfabPlayer.src = `https://sketchfab.com/models/${source.uid}/embed?autostart=1`;
  sketchfabPreview.showModal();
}

sketchfabPreview?.addEventListener('close', () => sketchfabPlayer.removeAttribute('src'));

// Attribution required by Creative Commons, plus "another model" and "turn around" for downloaded cars.
function renderCredit(notice) {
  const model = currentModel;
  const inlineSource = inlineSketchfabSource(model);
  const credit = !showingInlineSketchfab() && model?.assetState === 'loaded' && (!inlineSource || model.credit?.url !== inlineSource.url) ? model.credit : null;
  const message = notice || (model?.sketchfabState === 'unavailable' ? T('model_sketchfab_unavailable') :
    model?.assetState === 'failed' ? T('model_asset_failed') : '');
  const parts = [];
  if (message) parts.push(node('span', 'credit-notice', message));
  if (credit && typeof credit === 'object') {
    const link = creditLink(credit.title || T('model_credit'), credit.url);
    parts.push(node('span', '', `${T('model_credit')}: `), link);
    if (credit.author) parts.push(` · ${T('model_author')} `, creditLink(credit.author, credit.author_url));
    if (credit.license) parts.push(' · ', creditLink(credit.license, credit.license_url));
    if (model.wheelsRestored) parts.push(node('span', '', ` · ${T('model_wheels_restored')}`));
  } else if (credit) {
    parts.push(node('span', '', `${T('model_credit')}: ${credit}`));
  }
  if (inlineSource) {
    if (credit) parts.push(' · ');
    parts.push(creditLink(inlineSource.title, inlineSource.url), ' · ',
      creditLink(inlineSource.author, inlineSource.author_url), ' · ', creditLink(inlineSource.license, inlineSource.license_url));
    modelCredit.replaceChildren(...parts);
    modelCredit.hidden = false;
    return;
  }
  const library = model?.library;
  if (model?.sketchfab && sketchfabPreview) {
    const actions = node('span', 'credit-actions');
    actions.append(creditButton(T('model_view_sketchfab'), () => openSketchfab(model.sketchfab)));
    actions.append(creditLink(T('model_sketchfab_source'), model.sketchfab.url));
    if (library && !model.glb && model.lookup && !message) {
      actions.append(creditButton(T('model_download_local'), () => {
        if (library.token) void fetchModel(model.lookup);
        else renderCredit(T('model_sketchfab_auth'));
      }));
    }
    parts.push(actions);
  }
  if (library && model.assetState === 'loaded') {
    const actions = node('span', 'credit-actions');
    if ((library.choices || 0) > 1) actions.append(creditButton(T('model_other'), () => fetchModel(model.lookup, (library.choice || 0) + 1)));
    actions.append(creditButton(T('model_flip'), () => flipModel()));
    parts.push(actions);
  } else if (library && message && !model.glb && model.lookup) {
    if (library.token || !model.sketchfab) {
      const actions = node('span', 'credit-actions');
      actions.append(creditButton(T('model_retry'), () => fetchModel(model.lookup)));
      parts.push(actions);
    }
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
  Object.assign(input, { type: 'password', placeholder: T('token_placeholder'), autocomplete: 'off', spellcheck: false });
  input.setAttribute('aria-label', T('token_placeholder'));
  const save = node('button', 'credit-action', T('token_save'));
  save.type = 'submit';
  const status = node('span', 'token-status');
  form.append(hint, input, save, status);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const selected = currentModel;
    save.disabled = true;
    status.textContent = '';
    try {
      await getJson('/api/settings/sketchfab', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: input.value.trim() }),
      });
      if (currentModel === selected && selected?.library) {
        selected.library.token = true;
        void fetchModel(lookup);
      }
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
    if (job?.state === 'done' && run === fetchRun && currentModel === shownFor) {
      const params = new URLSearchParams(lookup);
      const { model } = await getJson('/api/model3d?' + params);
      if (run === fetchRun && currentModel === shownFor) await applyModel(model, shownFor.query, lookup, { auto: false });
      return;
    }
  } catch (error) {
    job = { state: 'failed', error: 'error' };
  }
  if (run !== fetchRun || currentModel !== shownFor) return;
  renderModelInfo();
  const reason = { not_found: 'model_not_found', offline: 'model_offline', blocked: 'model_offline',
    sketchfab_auth: 'model_sketchfab_auth' }[job?.error] || 'model_failed';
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
    if (currentModel === model) {
      await applyModel({ ...model, glb: saved.glb, flip: saved.flip, credit: saved.credit }, model.query, model.lookup, { auto: false });
    }
  } catch (error) {
    console.warn('Could not turn the model', error);
  }
}

function markSwatch(color) {
  for (const swatch of document.querySelectorAll('.swatch')) {
    swatch.setAttribute('aria-checked', String(swatch.dataset.color.toLowerCase() === String(color).toLowerCase()));
  }
}

async function applyModel(model, query = '', lookup = null, { auto = true, onReady } = {}) {
  clearInlineSketchfab();
  const selection = currentModel = { ...model, query, lookup, assetState: viewer && model.glb ? 'loading' : 'schematic' };
  const source = inlineSketchfabSource(model);
  const hasOriginalGlb = source && viewer && model.glb && model.credit?.url?.endsWith(source.uid);
  drawVehiclePreview(viewerPreview, { ...model, color: userColor || model.color });
  if (source) setView('3d');
  if (source && !hasOriginalGlb) startInlineSketchfab(selection);
  else renderModelInfo();
  if (!userColor) markSwatch(model.color);
  if (viewer) {
    loading.hidden = false;
    try {
      const info = await viewer.setVehicle({ ...model, color: userColor || model.color },
        model.id === 'bmw_f10' ? onReady : undefined);
      if (currentModel === selection) {
        if (!userColor) viewer.setColor(model.color);
        selection.assetState = info?.source === 'glb' ? 'loaded' : model.glb ? 'failed' : 'schematic';
        selection.wheelsRestored = info?.wheelsRestored;
      }
    } catch (error) {
      selection.assetState = 'failed';
      console.warn('3D model failed', error);
    } finally {
      if (currentModel === selection) {
        loading.hidden = true;
        if (hasOriginalGlb && selection.assetState === 'failed') startInlineSketchfab(selection);
        else renderModelInfo();
      }
    }
  }
  if (currentModel !== selection) return;
  // No exact model yet: download a free one from the open library in the background.
  const library = model.library;
  if (auto && !inlineSketchfabSource(model) && viewer && !model.glb && library && lookup &&
      library.status !== 'not_found' && (!model.sketchfab || library.token)) void fetchModel(lookup);
  else if (library?.status === 'not_found' && !model.glb && !model.sketchfab) renderCredit(T('model_not_found'));
}

function renderCarSearchError(message = '', invalid = false) {
  carSearchHint.hidden = Boolean(message);
  carSearchError.textContent = message;
  carSearchError.hidden = !message;
  if (invalid) carQuery.setAttribute('aria-invalid', 'true');
  else carQuery.removeAttribute('aria-invalid');
}

async function showVehicle(params, query = '', { useInDiagnosis = false, restoring = false, onReady } = {}) {
  clearTimeout(formLookupTimer);
  const requestId = ++vehicleRequest;
  const lookup = Object.fromEntries(Object.entries(params).filter(([, value]) => value));
  const search = new URLSearchParams(lookup);
  renderCarSearchError();
  try {
    const { model } = await getJson('/api/model3d?' + search);
    if (requestId !== vehicleRequest) return;
    if (useInDiagnosis) {
      storage(queryKey, query);
      if (model.form_vehicle) useModelInDiagnosis(model.form_vehicle, model);
      else clearDiagnosis();
    }
    const scope = useInDiagnosis && !model.form_vehicle ? undefined : ACD.vehicle?.().scope;
    previewVehicleScope = undefined;
    syncDiagnosticZones();
    await applyModel(model, query, lookup, { onReady });
    if (requestId !== vehicleRequest) return;
    previewVehicleScope = scope;
    syncDiagnosticZones();
  } catch (error) {
    if (requestId !== vehicleRequest) return;
    if (restoring && error.status === 400) {
      storage(queryKey, '');
      carQuery.value = defaultCarQuery;
      return showVehicle({ q: defaultCarQuery }, defaultCarQuery);
    }
    const invalid = error.status === 400;
    renderCarSearchError(invalid && error.message ? error.message : T('model_lookup_failed'), invalid);
  }
}

function formVehicle() {
  if (!symptomsForm) return {};
  const value = name => symptomsForm.elements.namedItem(name)?.value.trim() || '';
  return { make: value('make'), model: value('model'), year: value('year'), engine: value('engine') };
}

function sameVehicleText(first, second) {
  const key = value => String(value ?? '').normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
  return key(first) === key(second);
}

function useModelInDiagnosis(vehicle, model) {
  const current = formVehicle();
  const sameModel = sameVehicleText(current.model, vehicle.model) ||
    (model.exact && currentModel?.id === model.id && sameVehicleText(current.model, model.model));
  const previousFamily = model.exact && currentModel?.exact && sameVehicleText(currentModel.make, model.make) &&
    sameVehicleText(currentModel.model, model.model);
  const sameCar = sameVehicleText(current.make, vehicle.make) && sameModel &&
    (!previousFamily || currentModel.id === model.id) &&
    (!vehicle.year || sameVehicleText(current.year, vehicle.year));
  if (!sameCar) clearDiagnosis();
  ACD.setShowroomVehicle?.({
    make: vehicle.make, model: sameCar ? current.model : vehicle.model, year: vehicle.year || (sameCar ? current.year : ''),
    engine: sameCar ? current.engine : '',
  });
}

carSearch?.addEventListener('submit', event => {
  event.preventDefault();
  const query = carQuery.value.trim();
  if (!query) return;
  void showVehicle({ q: query }, query, { useInDiagnosis: true });
});
carQuery?.addEventListener('input', () => renderCarSearchError());

function showFormVehicle(delay = 0) {
  clearTimeout(formLookupTimer);
  ++vehicleRequest;
  const { make, model, year } = formVehicle();
  const text = [make, model, year].filter(Boolean).join(' ');
  carQuery.value = text;
  if (delay) formLookupTimer = setTimeout(() => void showVehicle({ make, model, year }, text), delay);
  else void showVehicle({ make, model, year }, text);
}

window.addEventListener('acd:vehicle', event => {
  const { source } = event.detail;
  previewVehicleScope = undefined;
  clearDiagnosis();
  if (source === 'showroom') return;
  showFormVehicle(source === 'form' ? 450 : 0);
});

for (const swatch of document.querySelectorAll('.swatch')) {
  swatch.addEventListener('click', () => {
    userColor = swatch.dataset.color;
    markSwatch(userColor);
    if (currentModel) drawVehiclePreview(viewerPreview, { ...currentModel, color: userColor });
    viewer?.setColor(userColor, true);
    applySketchfabPaint(inlineSession, userColor);
  });
}

const viewButtons = [...document.querySelectorAll('[data-view]')];
function syncZoneButtons() {
  for (const chip of document.querySelectorAll('.zone-chip[data-zone]')) {
    chip.setAttribute('aria-pressed', String(chip.dataset.zone === viewer?.focusedZoneId));
  }
}

function setView(mode, zoneId = null) {
  for (const button of viewButtons) button.setAttribute('aria-pressed', String(button.dataset.view === mode));
  viewer?.setMode(mode, zoneId);
  if (viewer && inlineSketchfabSource(currentModel)) {
    currentModel.localDiagnostic = Boolean(zoneId) || mode !== '3d';
    syncInlineSketchfab();
    renderModelInfo();
  }
  syncZoneButtons();
}
for (const button of viewButtons) button.addEventListener('click', () => setView(button.dataset.view));
if (resetViewButton && viewer) {
  resetViewButton.hidden = false;
  resetViewButton.addEventListener('click', () => setView('3d'));
}

autoRotate?.addEventListener('change', event => {
  viewer?.setAutoRotate(event.target.checked);
  syncSketchfabRotation();
});

function focusZone(zoneId) {
  window.dispatchEvent(new Event('acd:open-3d'));
  const internalZones = ['gearbox', 'fuel', 'exhaust', 'battery'];
  const mode = zoneId === 'engine' || zoneId === 'cooling' ? 'engine' : internalZones.includes(zoneId) ? 'xray' : '3d';
  setView(mode, zoneId);
  const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  stage?.scrollIntoView({ behavior, block: 'center' });
}

/* ------------------------------------------------------------------ Summary card */

const summaryEmpty = $('summary-empty');
const summaryContent = $('summary-content');
const summaryArea = summaryContent?.closest('.summary');
const assistantBar = $('ask-bar');

function percentText(value) {
  return Number.isFinite(value) ? formatNumber(value, { style: 'percent', maximumFractionDigits: 0 }) : '—';
}

const findingRank = { low: 1, medium: 2, high: 3 };

function assessDiagnosis(kind, result) {
  const matches = result.knowledge || [];
  const knowledge = matches.reduce((strongest, item) => (
    !strongest || findingRank[item.level] > findingRank[strongest.level] ? item : strongest
  ), null);
  const reportedCode = kind === 'dtc' ? result : result.dtc;
  const dtc = reportedCode?.found ? reportedCode : null;
  const candidate = result.candidates?.[0];
  const sufficient = Boolean(knowledge || dtc || (
    candidate && result.confidence !== 'low' && result.health?.level !== 'unknown'
  ));
  const repair = sufficient ? result.repair : null;
  const codeFirst = Boolean(dtc && (!knowledge || knowledge.level === 'low'));
  const level = codeFirst ? 'medium' : knowledge?.level;
  const drive = knowledge && repair?.drive && (level !== 'high' || repair.drive === 'no') ? repair.drive : null;
  const zones = sufficient ? (result.zones || []).filter(zone => !reportedCode || dtc || zone.source !== reportedCode.code) : [];
  return { knowledge, matches, dtc, candidate, sufficient, repair, codeFirst, level, drive, zones };
}

function appendSummaryFinding(parts, result, assessment) {
  const { knowledge, dtc, candidate, sufficient, codeFirst, level } = assessment;
  const lead = node('div', 'summary-lead');
  if (!sufficient) {
    const question = result.clarifications?.[0]?.prompt || T('summary_followup_question');
    lead.append(node('h2', '', T('summary_insufficient')), node('p', '', question));
    const clarify = node('button', 'text-button summary-clarify', T('summary_clarify'));
    clarify.type = 'button';
    clarify.addEventListener('click', () => {
      const questionField = $('result-diagnosis')?.querySelector('.clarification-select');
      if (questionField) {
        questionField.focus();
        return;
      }
      ACD.selectMode?.('symptoms');
      $('symptoms-text')?.focus();
    });
    lead.append(clarify);
    parts.push(lead);
    return;
  }

  const pill = node('span', 'pill', level ? T('level_' + level) : T('summary_urgency_unknown'));
  pill.dataset.level = level || 'unknown';
  lead.dataset.level = pill.dataset.level;
  const step = codeFirst ? T('summary_dtc_action', dtc.code) :
    (knowledge || candidate)?.checks?.[0] || T('summary_followup_question');
  lead.append(pill, node('h2', '', T('summary_next_step')), node('p', '', step));
  parts.push(lead);

  const cause = node('div', 'cause');
  const finding = codeFirst ? dtc : knowledge || candidate;
  const explanation = codeFirst ? dtc.summary :
    knowledge ? knowledge.causes?.slice(0, 2).join('. ') || knowledge.system : candidate?.description;
  cause.append(node('h3', '', finding.title || finding.label));
  if (explanation) cause.append(node('p', '', explanation));
  parts.push(cause);
}

function renderSummary() {
  if (!summaryContent) return;
  const mode = ACD.activeMode?.();
  if (summaryArea) summaryArea.hidden = mode !== 'symptoms' && mode !== 'dtc';
  if (assistantBar) assistantBar.hidden = !lastDiagnosis;
  if (!lastDiagnosis) {
    summaryEmpty.hidden = false;
    summaryContent.hidden = true;
    return;
  }
  summaryEmpty.hidden = true;
  summaryContent.hidden = false;
  const { kind, result } = lastDiagnosis;
  const assessment = assessDiagnosis(kind, result);
  const { matches, knowledge, candidate, sufficient, repair, drive, zones } = assessment;
  const parts = [];
  appendSummaryFinding(parts, result, assessment);

  const facts = node('dl', 'row3');
  for (const [label, value] of [
    [T('summary_index'), sufficient && Number.isFinite(result.health?.score) ? `${formatNumber(result.health.score)} / 100` : null],
    [T('summary_repair'), repair ? '≈ ' + compactTenge(repair.min_kzt, repair.max_kzt) : null],
    [T('summary_drive'), drive ? T('drive_' + drive) : null],
  ]) {
    if (!value) continue;
    const wrapper = node('div');
    wrapper.append(node('dt', '', label), node('dd', '', value));
    facts.append(wrapper);
  }
  if (facts.childElementCount) parts.push(facts);
  if (sufficient && candidate && Number.isFinite(candidate.score)) {
    const confidence = node('dl', 'summary-confidence');
    confidence.append(node('dt', '', T('summary_confidence')), node('dd', '', `${candidate.label} · ${percentText(candidate.score)}`));
    parts.push(confidence);
  }

  const alternatives = matches.filter(match => assessment.codeFirst || match !== knowledge).slice(0, 3);
  if (alternatives.length) {
    const list = node('ul', 'alt');
    for (const match of alternatives) {
      const row = node('li');
      row.append(node('span', '', match.title), node('span', '', match.urgency));
      list.append(row);
    }
    parts.push(node('p', 'alt-title', T('summary_alternatives')), list);
  }
  if (zones.length) {
    const chips = node('div', 'zone-chips');
    for (const zone of zones) {
      const chip = node('button', 'zone-chip', T('zone_' + zone.id));
      chip.type = 'button';
      chip.dataset.level = zone.level;
      chip.dataset.zone = zone.id;
      chip.setAttribute('aria-pressed', String(zone.id === viewer?.focusedZoneId));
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
  const { kind, result, record, output } = event.detail || {};
  if (!result) {
    clearDiagnosis();
    return;
  }
  lastDiagnosis = { kind, result, record, output };
  renderSummary();
  syncDiagnosticZones();
});

function clearDiagnosis() {
  lastDiagnosis = null;
  renderSummary();
  syncDiagnosticZones();
}

function syncDiagnosticZones() {
  if (!viewer) return;
  const scope = ACD.vehicle?.().scope;
  if (previewVehicleScope === undefined || previewVehicleScope !== scope) {
    viewer.setZones([]);
  } else if (lastDiagnosis) {
    viewer.setZones(assessDiagnosis(lastDiagnosis.kind, lastDiagnosis.result).zones);
  } else {
    const light = ACD.activeMode?.() === 'lights' && lightState.scope === scope ? selectedLight() : null;
    viewer.setZones(light?.zone ? [{ id: light.zone, level: light.level }] : []);
  }
  syncZoneButtons();
}

/* Ask the AI mechanic from the summary column. */
assistantBar?.addEventListener('submit', event => {
  event.preventDefault();
  const input = $('ask-input');
  const question = input.value.trim();
  if (!question || !ACD.askAssistant) return;
  ACD.askAssistant(question, lastDiagnosis?.record, lastDiagnosis?.result);
  input.value = '';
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
    const requestId = vehicleRequest;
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
    if (result.needs_model) {
      parts.push(node('p', '', T('vin_choose_model')));
    } else if (result.supported === false) {
      parts.push(node('p', 'is-warning', T('fleet_hint')));
    } else if (result.make && requestId === vehicleRequest) {
      const current = formVehicle();
      const sameMake = sameVehicleText(current.make, result.make);
      const sameYear = !result.year || sameVehicleText(current.year, result.year);
      if (!sameMake || !sameYear) clearDiagnosis();
      ACD.setShowroomVehicle?.({
        make: result.make, model: sameMake ? current.model : '',
        year: result.year || (sameMake ? current.year : ''), engine: sameMake && sameYear ? current.engine : '',
      });
      parts.push(node('p', '', T('vin_applied')));
      showFormVehicle();
    }
    vinResult.replaceChildren(...parts);
  } catch (error) {
    vinResult.replaceChildren(node('p', 'is-error', error.message));
  }
});

/* ------------------------------------------------------------------ Warning lights */

const lightsGrid = $('lights-grid');
const lightsPhoto = $('lights-photo');
const lightsPhotoResult = $('lights-photo-result');
let lights = [];
let photoRequest = 0;
let lightsReady;
let lightState = {};

function blankLightState() {
  return { scope: ACD.vehicle?.().scope, behavior: 'unspecified' };
}

function resetLightPhoto() {
  ++photoRequest;
  if (!lightsPhoto) return;
  lightsPhoto.value = '';
  const output = lightsPhoto.parentElement.querySelector('.file-name');
  if (output) output.textContent = '';
}

window.addEventListener('acd:vehicle', () => {
  resetLightPhoto();
  lightState = blankLightState();
  renderLightGrid();
});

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

function selectedLight() {
  const light = lights.find(item => item.id === lightState.selected);
  if (light?.flashing && lightState.behavior === 'flashing') {
    const flashing = light.flashing;
    return { ...light, level: flashing.level, [lang()]: { ...lightText(light), ...lightText(flashing) } };
  }
  return light;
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

function selectLight(id, keepPhoto = false) {
  if (!keepPhoto) resetLightPhoto();
  lightState = { ...(keepPhoto ? lightState : blankLightState()), selected: id, behavior: 'unspecified' };
  renderLightGrid();
  ACD.renderCurrentResults?.();
  $('light-result-title')?.focus();
}

function renderLightPhoto() {
  if (!lightsPhotoResult) return;
  if (lightState.busy) {
    lightsPhotoResult.replaceChildren(node('p', 'hint', T('lights_reading')));
    return;
  }
  if (lightState.photoError) {
    lightsPhotoResult.replaceChildren(node('p', 'is-error', T('lights_photo_error')));
    return;
  }
  if (!lightState.preview) {
    lightsPhotoResult.replaceChildren();
    return;
  }
  const image = node('img', 'photo-preview');
  image.src = lightState.preview;
  image.alt = '';
  if (!lightState.matches?.length) {
    lightsPhotoResult.replaceChildren(image, node('p', 'hint', T('lights_unrecognized')));
    return;
  }
  const heading = node('h3', '', T('lights_matches'));
  const row = node('div', 'light-matches');
  for (const match of lightState.matches) {
    const light = lights.find(item => item.id === match.id);
    if (!light) continue;
    const button = node('button', 'light-match');
    button.type = 'button';
    button.setAttribute('aria-pressed', String(lightState.selected === light.id));
    button.append(lightIcon(light), node('span', '', lightText(light).name));
    button.addEventListener('click', () => selectLight(light.id, true));
    row.append(button);
  }
  lightsPhotoResult.replaceChildren(image, heading, node('p', 'hint', T('lights_photo_note')), row);
}

function lightBehavior() {
  const label = node('label', 'light-behavior');
  const select = node('select');
  select.id = 'light-behavior';
  for (const value of ['unspecified', 'steady', 'flashing']) {
    select.add(new Option(T('lights_' + value), value));
  }
  select.value = lightState.behavior;
  select.addEventListener('change', () => {
    lightState.behavior = select.value;
    ACD.renderCurrentResults?.();
    $('light-behavior')?.focus({preventScroll: true});
  });
  label.append(node('span', '', T('lights_behavior')), select);
  return label;
}

function renderLights(container) {
  if (lightState.scope !== ACD.vehicle?.().scope) lightState = blankLightState();
  renderLightPhoto();
  syncDiagnosticZones();
  const body = node('div', 'output');
  const light = selectedLight();
  if (light) {
    const text = lightText(light);
    const detail = node('div', 'light-detail');
    const info = node('div');
    const pill = node('span', 'pill', T('level_' + light.level));
    pill.dataset.level = light.level;
    const title = node('h3', '', text.name);
    title.id = 'light-result-title';
    title.tabIndex = -1;
    info.append(pill, title);
    if (light.zone) info.append(node('p', '', T('zone_' + light.zone)));
    detail.append(lightIcon(light), info);
    body.append(detail);
    if (light.flashing) body.append(lightBehavior());
    body.append(node('h4', '', T('lights_meaning')), node('p', '', text.meaning),
      node('h4', '', T('lights_action')), node('p', '', text.action));
    if (light.flashing && lightState.behavior === 'unspecified') body.append(node('p', 'hint', T('lights_choose_behavior')));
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
    ask.addEventListener('click', () => ACD.askAssistant?.(T('lights_ask_question', text.prompt || text.name)));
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
const PHOTO_MIN_SHAPE = 0.55;
const PHOTO_MIN_MATCH = 0.58;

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
  if (xs.length < 6 || xs.length > size * size * 0.8) return null;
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

let lightTemplateRequest;
async function lightTemplates() {
  await lightsReady;
  if (lightTemplateRequest) return lightTemplateRequest;
  const size = 96;
  lightTemplateRequest = Promise.all(lights.map(async light => {
    const markup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="${size}" height="${size}" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${light.svg.replace(/'/g, '"')}</svg>`;
    const image = await loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(markup));
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.fillStyle = '#000';
    context.fillRect(0, 0, size, size);
    context.drawImage(image, 0, 0, size, size);
    return { id: light.id, color: light.color, mask: maskFromCanvas(context, size, r => r > 110) };
  })).catch(error => {
    lightTemplateRequest = undefined;
    throw error;
  });
  return lightTemplateRequest;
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
    const matches = references.flatMap(reference => {
      const shape = mask && reference.mask ? cosine(mask, reference.mask) : 0;
      const colorScore = !detected ? 0.5 : detected === reference.color || (detected === 'green' && reference.color === 'blue') ? 1 : 0;
      const score = 0.7 * shape + 0.3 * colorScore;
      return shape >= PHOTO_MIN_SHAPE && score >= PHOTO_MIN_MATCH ? [{ id: reference.id, score }] : [];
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
  const request = ++photoRequest;
  lightState = { ...blankLightState(), busy: Boolean(file) };
  const scope = lightState.scope;
  renderLightGrid();
  ACD.renderCurrentResults?.();
  if (!file) return;
  try {
    const { preview, matches } = await recognisePhoto(file);
    if (request !== photoRequest || scope !== ACD.vehicle?.().scope) return;
    lightState = { ...blankLightState(), matches, preview };
  } catch (error) {
    if (request !== photoRequest || scope !== ACD.vehicle?.().scope) return;
    console.warn('Photo could not be read', error);
    lightState = { ...blankLightState(), photoError: true };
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
let serviceRead = 0;
let serviceLoading = false;
let serviceDraft = null;
const serviceWrites = new Set();

function vehicleLabel(profile) {
  const { make, model, year } = profile.vehicle || {};
  const modelName = [make, model].filter(Boolean).join(' ');
  return [...new Set([profile.name, modelName, year].filter(Boolean))].join(' · ');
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
  const restoreSelectionFocus = document.activeElement?.id === 'service-vehicle-select';
  select.id = 'service-vehicle-select';
  for (const profile of garageVehicles) select.append(new Option(vehicleLabel(profile), profile.id));
  select.value = String(serviceVehicleId);
  select.addEventListener('change', () => {
    serviceVehicleId = Number(select.value);
    serviceDraft = null;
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
  const status = serviceStatus?.garage_id === serviceVehicleId ? serviceStatus : null;
  const id = status?.garage_id;
  const busy = !status || serviceLoading || serviceWrites.has(id);
  mileage.value = status?.mileage_km ?? '';
  mileage.disabled = busy;
  mileageField.append(mileage);
  const save = node('button', 'primary', T('service_save'));
  save.type = 'submit';
  save.disabled = busy;
  toolbar.append(vehicleField, mileageField, save);
  toolbar.addEventListener('submit', event => {
    event.preventDefault();
    if (mileage.value === '' || busy) return;
    void updateService(id, { mileage: Number(mileage.value) });
  });
  const parts = [toolbar];
  if (serviceLoading) {
    const loading = node('p', 'service-message', T('service_loading'));
    loading.setAttribute('role', 'status');
    parts.push(loading);
  }
  if (status?.items) {
    if (status.log?.length) parts.push(serviceLog(status));
    const listNode = node('ul', 'service-list');
    for (const item of status.items) {
      const row = node('li', 'service-item');
      row.dataset.status = item.status;
      const head = node('div', 'service-item-head');
      const chip = node('span', 'status-chip', T('service_' + item.status));
      chip.dataset.status = item.status;
      head.append(node('h3', '', item[lang()] || item.ru), chip);
      row.append(head, node('p', 'service-left', serviceLeftText(item)), node('p', '', T('service_every', formatNumber(item.interval_km), formatNumber(item.interval_months))));
      const last = serviceWhen(item.last_km, item.done_on);
      if (last) row.append(node('p', '', T('service_last', last)));
      const done = node('button', 'secondary', T('service_record_work'));
      done.type = 'button';
      done.disabled = busy;
      done.setAttribute('aria-expanded', String(serviceDraft?.item === item.id));
      done.addEventListener('click', () => {
        if (busy || id !== serviceVehicleId) return;
        serviceDraft = { item: item.id, done_on: localServiceDate(), km: '' };
        serviceMessage = null;
        renderService();
        serviceBody.querySelector('.service-work-form [name="done_on"]')?.focus();
      });
      if (serviceDraft?.item === item.id) row.append(serviceWorkForm(id, busy));
      else row.append(done);
      listNode.append(row);
    }
    parts.push(listNode);
  }
  if (serviceMessage) {
    const message = node('p', 'service-message' + (serviceMessage.error ? ' is-error' : ''), serviceMessage.text);
    message.setAttribute('role', serviceMessage.error ? 'alert' : 'status');
    parts.splice(1, 0, message);
  }
  serviceBody.replaceChildren(...parts);
  if (restoreSelectionFocus) select.focus({ preventScroll: true });
}

function localServiceDate() {
  const now = new Date();
  const digits = value => String(value).padStart(2, '0');
  return [now.getFullYear(), digits(now.getMonth() + 1), digits(now.getDate())].join('-');
}

function serviceWhen(km, date) {
  return [
    Number.isFinite(km) ? formatNumber(km) + ' км' : '',
    date ? new Date(date + 'T00:00:00').toLocaleDateString(locale()) : '',
  ].filter(Boolean).join(' · ');
}

function serviceLog(status) {
  const section = node('details', 'service-log');
  const items = new Map(status.items.map(item => [item.id, item]));
  const entries = node('ul');
  for (const entry of status.log) {
    const work = items.get(entry.item);
    const line = node('li');
    line.append(node('strong', '', work?.[lang()] || work?.ru || entry.item));
    const when = serviceWhen(entry.km, entry.done_on);
    if (when) line.append(node('span', '', when));
    entries.append(line);
  }
  section.append(node('summary', '', T('service_log')), entries);
  return section;
}

function serviceWorkForm(id, busy) {
  const form = node('form', 'form service-work-form');
  const draft = serviceDraft;
  const group = node('fieldset');
  group.disabled = busy;
  const fields = node('div', 'field-grid');
  for (const [name, type, label] of [
    ['done_on', 'date', 'service_work_date'], ['km', 'number', 'service_work_km']
  ]) {
    const field = node('label', '', T(label));
    const input = node('input');
    input.type = type;
    input.name = name;
    input.value = draft[name];
    if (name === 'done_on') {
      input.required = true;
      input.max = localServiceDate();
    } else {
      input.min = '0';
      input.max = '2000000';
      input.inputMode = 'numeric';
    }
    input.addEventListener('input', () => { draft[name] = input.value; });
    field.append(input);
    fields.append(field);
  }
  const actions = node('div', 'garage-vehicle-actions');
  const save = node('button', 'primary', T('service_save_work'));
  save.type = 'submit';
  const cancel = node('button', 'text-button', T('garage_cancel'));
  cancel.type = 'button';
  cancel.addEventListener('click', () => {
    serviceDraft = null;
    renderService();
  });
  actions.append(save, cancel);
  group.append(fields, actions);
  form.append(group);
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!busy && id === serviceVehicleId && serviceDraft === draft) void updateService(id, { ...draft });
  });
  return form;
}

async function loadService() {
  const request = ++serviceRead;
  const id = serviceVehicleId;
  serviceLoading = Boolean(id);
  if (serviceStatus?.garage_id !== id) serviceStatus = null;
  renderService();
  if (!id) {
    serviceStatus = null;
    return;
  }
  try {
    const { result } = await getJson(`/api/garage/${id}/service`);
    if (request !== serviceRead || id !== serviceVehicleId) return;
    serviceStatus = result;
  } catch (error) {
    if (request !== serviceRead || id !== serviceVehicleId) return;
    serviceStatus = null;
    serviceMessage = { error: true, text: error.message };
  } finally {
    if (request === serviceRead && id === serviceVehicleId) {
      serviceLoading = false;
      renderService();
    }
  }
}

async function updateService(id, payload) {
  if (!id || id !== serviceVehicleId || serviceStatus?.garage_id !== id || serviceLoading || serviceWrites.has(id)) return;
  serviceWrites.add(id);
  serviceMessage = null;
  renderService();
  try {
    const { result } = await getJson(`/api/garage/${id}/service`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    });
    if (id === serviceVehicleId) {
      ++serviceRead;
      serviceLoading = false;
      serviceStatus = result;
      if (payload.item) serviceDraft = null;
      serviceMessage = { error: false, text: T('service_saved') };
    }
  } catch (error) {
    if (id === serviceVehicleId) serviceMessage = { error: true, text: error.message };
  } finally {
    serviceWrites.delete(id);
    if (id === serviceVehicleId) renderService();
  }
}

function onGarage(detail) {
  const { vehicles = [], activeId } = detail || {};
  garageVehicles = vehicles;
  const requested = activeId !== activeGarageId && vehicles.some(profile => profile.id === activeId)
    ? activeId : serviceVehicleId;
  activeGarageId = activeId;
  const id = vehicles.some(profile => profile.id === requested) ? requested : vehicles[0]?.id ?? null;
  if (id !== serviceVehicleId) {
    serviceVehicleId = id;
    serviceDraft = null;
    serviceMessage = null;
    void loadService();
  } else {
    renderService();
  }
}
window.addEventListener('acd:garage', event => onGarage(event.detail));

/* ------------------------------------------------------------------ PDF report */

function printReport() {
  const report = $('print-report');
  if (!report || !lastDiagnosis) return;
  const { kind, result, record, output } = lastDiagnosis;
  const header = node('header');
  header.append(node('h1', '', `AI Car Doctor · ${T('report_title')}`), node('span', '', new Date().toLocaleString(locale())));
  const parts = [header];
  const vehicle = record?.vehicle || formVehicle();
  const vehicleText = [vehicle.make, vehicle.model, vehicle.year].filter(Boolean).join(' ') || carTitle.textContent;
  parts.push(node('h2', '', `${T('report_vehicle')}: ${vehicleText}`));
  if (viewer && previewVehicleScope !== undefined && previewVehicleScope === ACD.vehicle?.().scope && !showingInlineSketchfab()) {
    const image = node('img');
    image.src = viewer.snapshot();
    image.alt = '';
    parts.push(image);
  }
  if (!result) {
    parts.push(node('p', '', T('report_empty')));
  } else {
    const facts = node('dl');
    const { sufficient, level, repair, drive, zones } = assessDiagnosis(kind, result);
    const state = sufficient ? T(level ? 'level_' + level : 'summary_urgency_unknown') : T('summary_insufficient');
    for (const [label, value] of [
      [T('summary_state'), state],
      [T('summary_index'), sufficient && Number.isFinite(result.health?.score) ? `${formatNumber(result.health.score)} / 100` : null],
      [T('summary_repair'), repair ? `${formatNumber(repair.min_kzt)}–${formatNumber(repair.max_kzt)} ₸` : null],
      [T('summary_drive'), drive ? T('drive_' + drive) : null],
    ]) {
      if (!value) continue;
      const wrapper = node('div');
      wrapper.append(node('dt', '', label), node('dd', '', value));
      facts.append(wrapper);
    }
    parts.push(facts);
    if (zones.length) {
      parts.push(node('h2', '', T('report_findings')));
      const list = node('ul');
      for (const zone of zones) list.append(node('li', '', `${T('zone_' + zone.id)}: ${T('level_' + zone.level)}${zone.source ? ` (${zone.source})` : ''}`));
      parts.push(list);
    }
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
  renderCarSearchError();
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
const firstVisit = !storage(introKey);
if (firstVisit) storage(introKey, '1');
if (initial.make || initial.model) {
  showFormVehicle();
} else {
  const saved = garageState?.activeId ? null : storage(queryKey);
  const query = saved || defaultCarQuery;
  carQuery.value = query;
  let onReady;
  const pendingIntro = new AbortController();
  if (firstVisit && storage(introKey) && !garageState?.activeId && viewer &&
      !viewer.reducedMotion.matches && !document.hidden && ['', '#diagnosis'].includes(location.hash)) {
    const cancel = () => pendingIntro.abort();
    const options = { capture: true, signal: pendingIntro.signal };
    document.addEventListener('pointerdown', cancel, options);
    document.addEventListener('keydown', cancel, options);
    document.addEventListener('visibilitychange', cancel, options);
    window.addEventListener('hashchange', cancel, options);
    onReady = readyViewer => {
      if (pendingIntro.signal.aborted || ACD.garage?.()?.activeId) return;
      pendingIntro.abort();
      playF10Drift(readyViewer, $('drift-intro'));
    };
  }
  void showVehicle({ q: query }, query, {
    useInDiagnosis: Boolean(saved), restoring: Boolean(saved), onReady,
  }).finally(() => pendingIntro.abort());
}
lightsReady = loadLights();
if (!garageVehicles.length) renderService();
ACD.renderCurrentResults?.();
