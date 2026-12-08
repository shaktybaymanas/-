'use strict';

const viewToggle = document.getElementById('car-view-toggle');
const stage = document.getElementById('car-stage');

function setCarControls(expanded) {
  stage.dataset.controlsExpanded = String(expanded);
  viewToggle.setAttribute('aria-expanded', String(expanded));
}

viewToggle.addEventListener('click', () => setCarControls(viewToggle.getAttribute('aria-expanded') !== 'true'));
window.addEventListener('acd:open-3d', () => setCarControls(true));

const toolsToggle = document.getElementById('diagnostic-tools-toggle');
const tools = document.getElementById('advanced-tabs');

function setAdvancedTools(expanded) {
  if (!expanded && tools.querySelector('[aria-selected="true"]')) window.ACD?.selectMode('symptoms');
  tools.hidden = !expanded;
  toolsToggle.setAttribute('aria-expanded', String(expanded));
}

toolsToggle.addEventListener('click', () => setAdvancedTools(tools.hidden));
window.addEventListener('acd:open-tools', () => setAdvancedTools(true));
if (tools.querySelector('[aria-selected="true"]')) setAdvancedTools(true);

const moreMenu = document.getElementById('more-menu');
moreMenu.addEventListener('click', event => {
  if (event.target.closest('[data-page]')) moreMenu.open = false;
});
moreMenu.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !moreMenu.open) return;
  moreMenu.open = false;
  moreMenu.querySelector('summary').focus();
});
document.addEventListener('click', event => {
  if (moreMenu.open && !moreMenu.contains(event.target)) moreMenu.open = false;
});

document.querySelector('.symptoms-more')?.addEventListener('invalid', event => {
  event.currentTarget.open = true;
}, true);
