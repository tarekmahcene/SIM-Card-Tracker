let currentUser = null;

async function api(path, options = {}) {
  const res = await fetch(path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  let body = null;
  try { body = await res.json(); } catch (_) { /* no body */ }
  if (!res.ok) throw new Error((body && body.error) || `Request failed (${res.status})`);
  return body;
}

// ---------- Auth ----------

async function init() {
  try {
    currentUser = await api('/api/auth/me');
    showApp();
  } catch (_) {
    showLogin();
  }
}

function showLogin() {
  document.getElementById('login-view').hidden = false;
  document.getElementById('app-view').hidden = true;
}

function showApp() {
  document.getElementById('login-view').hidden = true;
  document.getElementById('app-view').hidden = false;
  document.getElementById('current-user').textContent = `${currentUser.full_name} (${currentUser.role})`;
  document.getElementById('tab-users-btn').hidden = currentUser.role !== 'admin';
  document.getElementById('tab-audit-btn').hidden = currentUser.role !== 'admin';
  switchTab('dashboard');
}

document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;
  const errorEl = document.getElementById('login-error');
  errorEl.textContent = '';
  try {
    currentUser = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
    showApp();
  } catch (err) {
    errorEl.textContent = err.message;
  }
});

document.getElementById('logout-btn').addEventListener('click', async () => {
  await api('/api/auth/logout', { method: 'POST' });
  currentUser = null;
  showLogin();
});

document.getElementById('change-pw-btn').addEventListener('click', () => {
  openModal({
    title: 'Change password',
    fields: [
      { name: 'currentPassword', label: 'Current password', type: 'password', required: true, full: true },
      { name: 'newPassword', label: 'New password (min 6 characters)', type: 'password', required: true, full: true },
    ],
    values: {},
    onSubmit: (v) => api('/api/auth/change-password', { method: 'POST', body: JSON.stringify(v) }),
  });
});

// ---------- Tabs ----------

document.getElementById('tabs').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-tab]');
  if (btn) switchTab(btn.dataset.tab);
});

const tabRenderers = {
  dashboard: renderDashboard,
  sims: () => simsView.refresh(),
  employees: () => employeesView.refresh(),
  m2m: () => m2mView.refresh(),
  ihd: () => ihdView.refresh(),
  users: () => usersView.refresh(),
  audit: renderAudit,
};

function switchTab(tab) {
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  document.querySelectorAll('.tab-panel').forEach(p => p.hidden = true);
  document.getElementById(`tab-${tab}`).hidden = false;
  tabRenderers[tab]();
}

// ---------- Dashboard ----------

async function renderDashboard() {
  const el = document.getElementById('tab-dashboard');
  el.innerHTML = '<p class="hint">Loading…</p>';
  const s = await api('/api/stats');

  const totalSims = s.active + s.resilie;
  const handoverSigned = totalSims - s.noHandover;
  const fingerprintGiven = totalSims - s.noFingerprint;
  const idGiven = totalSims - s.noIdNumber;

  el.innerHTML = `
    <div class="stats-grid">
      <div class="stat-card"><div class="num">${s.active}</div><div class="label">Active SIM lines</div></div>
      <div class="stat-card"><div class="num">${s.resilie}</div><div class="label">Résilié SIM lines</div></div>
      <div class="stat-card ${s.noHandover ? 'warn' : ''}"><div class="num">${s.noHandover}</div><div class="label">Handover not signed</div></div>
      <div class="stat-card ${s.noFingerprint ? 'warn' : ''}"><div class="num">${s.noFingerprint}</div><div class="label">Missing fingerprint</div></div>
      <div class="stat-card ${s.noIdNumber ? 'warn' : ''}"><div class="num">${s.noIdNumber}</div><div class="label">Missing ID number</div></div>
      <div class="stat-card"><div class="num">${s.m2m}</div><div class="label">M2M cards</div></div>
      <div class="stat-card"><div class="num">${s.ihd}</div><div class="label">IHD cards</div></div>
    </div>
    <div class="charts-grid">
      <div class="chart-card">
        <h3>SIM lines by status</h3>
        ${donutChart(totalSims, [
          { label: 'Active', value: s.active, color: 'var(--brand-red)' },
          { label: 'Résilié', value: s.resilie, color: 'var(--brand-gold-dark)' },
        ])}
      </div>
      <div class="chart-card">
        <h3>Card inventory</h3>
        ${barChart([
          { label: 'SIM', value: totalSims, color: 'var(--brand-red)' },
          { label: 'M2M', value: s.m2m, color: 'var(--brand-gold-dark)' },
          { label: 'IHD', value: s.ihd, color: 'var(--brand-green)' },
        ])}
      </div>
      <div class="chart-card">
        <h3>Handover locations</h3>
        ${barChart(s.byLocation.map(l => ({ label: l.location, value: l.c, color: 'var(--brand-red)' })))}
      </div>
      <div class="chart-card chart-card-wide">
        <h3>Compliance overview <span class="hint-inline">(SIM lines)</span></h3>
        ${complianceChart(totalSims, [
          { label: 'Handover signed', done: handoverSigned },
          { label: 'Fingerprint collected', done: fingerprintGiven },
          { label: 'ID number collected', done: idGiven },
        ])}
      </div>
    </div>
    <p class="hint">Use the tabs above to browse and edit SIM Cards, M2M Cards, and IHD Cards.</p>
    ${currentUser.role === 'admin' ? '<div id="creation-activity"></div>' : ''}
  `;

  if (currentUser.role === 'admin') {
    const activity = await api('/api/stats/creation-activity');
    createListView({
      mount: document.getElementById('creation-activity'),
      title: 'SIM cards created per user per month',
      load: () => Promise.resolve(activity.map((r, i) => ({ ...r, id: i }))),
      columns: [
        { key: 'user_name', label: 'Created by' },
        { key: 'month', label: 'Month' },
        { key: 'count', label: 'SIM cards / décharges created' },
      ],
    }).refresh();
  }
}

function pct(part, total) {
  return total ? Math.round((part / total) * 100) : 0;
}

/** Two-or-more-series ring chart with a hero total in the center. */
function donutChart(total, series) {
  const size = 148, stroke = 20, r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const gap = total ? 3 : 0; // degrees-equivalent arc gap between segments, in px along circumference
  let offset = 0;
  const arcs = series.map(s => {
    const frac = total ? s.value / total : 0;
    const len = Math.max(frac * c - gap, 0);
    const circle = `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${s.color}"
      stroke-width="${stroke}" stroke-linecap="round"
      stroke-dasharray="${len} ${c - len}" stroke-dashoffset="${-offset}"
      transform="rotate(-90 ${size / 2} ${size / 2})"><title>${s.label}: ${s.value} (${pct(s.value, total)}%)</title></circle>`;
    offset += frac * c;
    return circle;
  }).join('');
  const legend = series.map(s => `
    <div class="chart-legend-item">
      <span class="swatch" style="background:${s.color}"></span>
      ${s.label} <strong>${s.value}</strong> <span class="dim">(${pct(s.value, total)}%)</span>
    </div>`).join('');
  return `
    <div class="donut-wrap">
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
        <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="#f0ebe0" stroke-width="${stroke}"></circle>
        ${arcs}
        <text x="50%" y="47%" text-anchor="middle" class="donut-num">${total}</text>
        <text x="50%" y="63%" text-anchor="middle" class="donut-label">SIM lines</text>
      </svg>
      <div class="chart-legend">${legend}</div>
    </div>`;
}

/** Independent categorical bars (one value each), scaled to the largest. */
function barChart(series) {
  const max = Math.max(1, ...series.map(s => s.value));
  return `<div class="barchart">${series.map(s => `
    <div class="barchart-row">
      <div class="barchart-label">${s.label}</div>
      <div class="barchart-track">
        <div class="barchart-fill" style="width:${Math.max(pct(s.value, max), 3)}%;background:${s.color}" title="${s.label}: ${s.value}"></div>
      </div>
      <div class="barchart-value">${s.value}</div>
    </div>`).join('')}</div>`;
}

/** Horizontal 100%-stacked bars: done (good) vs missing (critical), one row per metric. */
function complianceChart(total, metrics) {
  return `
    <div class="compliance-chart">
      ${metrics.map(m => {
        const missing = total - m.done;
        return `
        <div class="barchart-row">
          <div class="barchart-label">${m.label}</div>
          <div class="barchart-track compliance-track">
            <div class="compliance-seg good" style="width:${pct(m.done, total)}%" title="${m.label} — done: ${m.done} (${pct(m.done, total)}%)"></div>
            ${missing > 0 ? `<div class="compliance-seg missing" style="width:${pct(missing, total)}%" title="${m.label} — missing: ${missing} (${pct(missing, total)}%)"></div>` : ''}
          </div>
          <div class="barchart-value">${pct(m.done, total)}%</div>
        </div>`;
      }).join('')}
      <div class="chart-legend">
        <div class="chart-legend-item"><span class="swatch" style="background:var(--status-good)"></span>Done</div>
        <div class="chart-legend-item"><span class="swatch" style="background:var(--status-critical)"></span>Missing</div>
      </div>
    </div>`;
}

// ---------- Generic modal ----------

const modal = document.getElementById('modal');
let modalOnSubmit = null;

function openModal({ title, fields, values, onSubmit }) {
  document.getElementById('modal-title').textContent = title;
  document.getElementById('modal-error').textContent = '';
  document.getElementById('modal-save').hidden = false;
  document.getElementById('modal-cancel').textContent = 'Cancel';
  const body = document.getElementById('modal-body');
  body.innerHTML = '<div class="form-grid"></div>';
  const grid = body.firstChild;

  for (const f of fields) {
    const wrap = document.createElement('div');
    if (f.full) wrap.className = 'full';
    if (f.type === 'checkbox') {
      wrap.className = (wrap.className + ' checkbox-row').trim();
      wrap.innerHTML = `<input type="checkbox" id="f-${f.name}"><label for="f-${f.name}" style="margin:0">${f.label}</label>`;
      grid.appendChild(wrap);
      wrap.querySelector('input').checked = !!values[f.name];
      continue;
    }
    const label = document.createElement('label');
    label.htmlFor = `f-${f.name}`;
    label.textContent = f.label;
    wrap.appendChild(label);

    let input;
    if (f.type === 'select') {
      input = document.createElement('select');
      for (const opt of f.options) {
        const o = document.createElement('option');
        o.value = opt.value;
        o.textContent = opt.label;
        input.appendChild(o);
      }
    } else if (f.type === 'textarea') {
      input = document.createElement('textarea');
    } else {
      input = document.createElement('input');
      input.type = f.type || 'text';
      if (f.placeholder) input.placeholder = f.placeholder;
    }
    input.id = `f-${f.name}`;
    if (f.required) input.required = true;
    if (values[f.name] !== undefined && values[f.name] !== null) input.value = values[f.name];
    wrap.appendChild(input);
    grid.appendChild(wrap);
    if (f.autocompleteSource) attachAutocomplete(input, f.autocompleteSource);
  }

  modalOnSubmit = async () => {
    const result = {};
    for (const f of fields) {
      const el = document.getElementById(`f-${f.name}`);
      result[f.name] = f.type === 'checkbox' ? el.checked : el.value;
    }
    try {
      await onSubmit(result);
      modal.close();
    } catch (err) {
      document.getElementById('modal-error').textContent = err.message;
    }
  };

  modal.showModal();
}

document.getElementById('modal-form').addEventListener('submit', (e) => {
  e.preventDefault();
  if (modalOnSubmit) modalOnSubmit();
});
document.getElementById('modal-close').addEventListener('click', () => modal.close());
document.getElementById('modal-cancel').addEventListener('click', () => modal.close());

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function actionBadgeClass(action) {
  if (action === 'create') return 'oui';
  if (action === 'delete') return 'non';
  return 'neutral';
}

function renderHistoryList(events) {
  if (!events.length) return '<p class="hint">No history yet.</p>';
  return `<div class="history-list">${events.map(e => `
    <div class="history-item">
      <div class="history-meta">
        <span class="badge ${actionBadgeClass(e.action)}">${escapeHtml(e.action)}</span>
        <strong>${escapeHtml(e.user_name || 'Unknown')}</strong>
        <span class="dim">${new Date(e.created_at).toLocaleString()}</span>
      </div>
      ${e.details ? `<div class="history-details">${e.details.split('\n').map(line => `<div>${escapeHtml(line)}</div>`).join('')}</div>` : ''}
    </div>`).join('')}</div>`;
}

function openHistoryModal(row) {
  document.getElementById('modal-title').textContent = `History — ${row.full_name}`;
  document.getElementById('modal-error').textContent = '';
  document.getElementById('modal-save').hidden = true;
  document.getElementById('modal-cancel').textContent = 'Close';
  modalOnSubmit = () => modal.close();
  const body = document.getElementById('modal-body');
  body.innerHTML = '<p class="hint">Loading…</p>';
  modal.showModal();

  api(`/api/sims/${row.id}/history`).then(events => {
    body.innerHTML = renderHistoryList(events);
  }).catch(err => {
    body.innerHTML = `<p class="form-error">${escapeHtml(err.message)}</p>`;
  });
}

function openPersonHistoryModal(row) {
  document.getElementById('modal-title').textContent = `Owner history — ${row.full_name}`;
  document.getElementById('modal-error').textContent = '';
  document.getElementById('modal-save').hidden = true;
  document.getElementById('modal-cancel').textContent = 'Close';
  modalOnSubmit = () => modal.close();
  const body = document.getElementById('modal-body');
  body.innerHTML = '<p class="hint">Loading…</p>';
  modal.showModal();

  api(`/api/sims/person/history?name=${encodeURIComponent(row.full_name)}`).then(data => {
    if (!data.cards.length) {
      body.innerHTML = '<p class="hint">No cards found for this person.</p>';
      return;
    }
    body.innerHTML = data.cards.map(c => `
      <div class="person-card-block">
        <div class="person-card-header">
          <strong>${escapeHtml(c.card.phone_number || 'No number')}</strong>
          <span class="dim">${escapeHtml(c.card.serial_number || '')}</span>
          ${badge(c.card.status === 'active', 'Active', 'Résilié', 'active-status', 'resilie-status')}
          <span class="dim">Currently held by: ${escapeHtml(c.card.full_name)}</span>
        </div>
        ${renderHistoryList(c.history)}
      </div>
    `).join('');
  }).catch(err => {
    body.innerHTML = `<p class="form-error">${escapeHtml(err.message)}</p>`;
  });
}

// ---------- Positioned dropdown portal (escapes overflow:auto clipping) ----------
// Used by both the row-actions menu and the autocomplete suggestion list — anything
// rendered inside .tablewrap or .modal-body gets clipped by their overflow:auto, so
// these are appended straight to document.body and positioned via getBoundingClientRect.

let openPortal = null;
let openPortalAnchor = null;
let openPortalId = null;

function closePortal() {
  if (openPortal) { openPortal.remove(); openPortal = null; openPortalAnchor = null; openPortalId = null; }
}

document.addEventListener('click', (e) => {
  if (openPortal && e.target !== openPortalAnchor && !openPortal.contains(e.target)) closePortal();
});
document.addEventListener('scroll', () => closePortal(), true);
window.addEventListener('resize', () => closePortal());

function showPortal(anchorEl, id, className, innerHTML, { align = 'right', matchWidth = false } = {}) {
  closePortal();

  const el = document.createElement('div');
  el.className = className;
  el.innerHTML = innerHTML;
  // A <dialog> shown via showModal() renders in the browser's top layer, which
  // paints above all normal DOM content regardless of z-index — so a portal
  // appended to document.body would end up hidden behind an open modal. Appending
  // it as a child of the dialog instead keeps it in the same top-layer context.
  // position:fixed still measures from the viewport either way, so the coordinates
  // computed below remain correct.
  (modal.open ? modal : document.body).appendChild(el);

  const rect = anchorEl.getBoundingClientRect();
  if (matchWidth) el.style.width = `${rect.width}px`;
  el.style.top = `${rect.bottom + 4}px`;
  el.style.left = align === 'right' ? `${rect.right - el.offsetWidth}px` : `${rect.left}px`;

  openPortal = el;
  openPortalAnchor = anchorEl;
  openPortalId = id;
  return el;
}

function openActionsMenuFor(toggle, row, actions, refresh) {
  const id = `actions:${row.id}`;
  if (openPortalId === id) { closePortal(); return; }
  const menu = showPortal(toggle, id, 'actions-list',
    actions.map(a => `<button class="${a.className || ''}" data-action="${a.action}">${a.label}</button>`).join(''));
  menu.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    closePortal();
    const action = actions.find(a => a.action === btn.dataset.action);
    if (action) action.onClick(row, refresh);
  });
}

/** Attaches a type-ahead suggestion dropdown to a text input, sourced from getOptions(). */
function attachAutocomplete(input, getOptions) {
  input.setAttribute('autocomplete', 'off');
  const showSuggestions = () => {
    const q = input.value.trim().toLowerCase();
    if (!q) { closePortal(); return; }
    const matches = getOptions().filter(o => o.toLowerCase().includes(q)).slice(0, 8);
    if (!matches.length) { closePortal(); return; }
    const list = showPortal(input, `autocomplete:${input.id}`, 'autocomplete-list',
      matches.map(m => `<button type="button" data-value="${escapeHtml(m)}">${escapeHtml(m)}</button>`).join(''),
      { align: 'left', matchWidth: true });
    if (!list) return;
    list.addEventListener('mousedown', (e) => {
      const btn = e.target.closest('button[data-value]');
      if (!btn) return;
      input.value = btn.dataset.value;
      closePortal();
    });
  };
  input.addEventListener('input', showSuggestions);
  input.addEventListener('focus', showSuggestions);
}

// ---------- Generic sortable/searchable list view ----------

function createListView({ mount, title, columns, load, addLabel, onAdd, extraButtons, filters, rowActions }) {
  let rows = [];
  let search = '';
  let sortKey = null;
  let sortDir = 1;
  const filterValues = {};

  const storageKey = `sim-tracker:hidden-cols:${title}`;
  let hiddenCols = new Set();
  try { hiddenCols = new Set(JSON.parse(localStorage.getItem(storageKey) || '[]')); } catch (_) { /* ignore */ }

  function visibleColumns() {
    return columns.filter(c => !hiddenCols.has(c.key));
  }

  mount.innerHTML = `
    <h2>${title}</h2>
    <div class="toolbar">
      <input type="search" placeholder="Filter…">
      ${(filters || []).map(f => `<select data-filter-key="${f.key}"><option value="">All ${escapeHtml(f.label)}</option></select>`).join('')}
      <div class="spacer"></div>
      <span class="count-label"></span>
      <div class="col-toggle">
        <button class="btn secondary" type="button">Columns</button>
        <div class="col-toggle-menu" hidden>
          ${columns.map(c => `<label><input type="checkbox" value="${c.key}" ${hiddenCols.has(c.key) ? '' : 'checked'}> ${c.label}</label>`).join('')}
        </div>
      </div>
      ${(extraButtons || []).map((b, i) => `<button type="button" class="btn ${b.className ?? 'secondary'}" data-extra-btn="${i}">${b.label}</button>`).join('')}
      ${addLabel ? `<button type="button" class="btn" data-add-btn>${addLabel}</button>` : ''}
    </div>
    <div class="tablewrap">
      <table>
        <thead><tr></tr></thead>
        <tbody></tbody>
      </table>
    </div>
  `;

  const searchInput = mount.querySelector('input[type=search]');
  const countLabel = mount.querySelector('.count-label');
  const theadRow = mount.querySelector('thead tr');
  const tbody = mount.querySelector('tbody');
  const addBtn = mount.querySelector('[data-add-btn]');
  const colToggle = mount.querySelector('.col-toggle');
  const colToggleBtn = colToggle.querySelector('button');
  const colToggleMenu = colToggle.querySelector('.col-toggle-menu');

  searchInput.addEventListener('input', () => { search = searchInput.value.toLowerCase(); draw(); });
  if (addBtn && onAdd) addBtn.addEventListener('click', () => onAdd(refresh));
  (extraButtons || []).forEach((b, i) => {
    mount.querySelector(`[data-extra-btn="${i}"]`).addEventListener('click', () => b.onClick(refresh));
  });

  const filterSelects = {};
  (filters || []).forEach(f => {
    const sel = mount.querySelector(`[data-filter-key="${f.key}"]`);
    filterSelects[f.key] = sel;
    sel.addEventListener('change', () => { filterValues[f.key] = sel.value; draw(); });
  });

  function populateFilterOptions() {
    (filters || []).forEach(f => {
      const sel = filterSelects[f.key];
      const current = sel.value;
      const distinct = [...new Set(rows.map(r => r[f.key]).filter(v => v != null && String(v).trim() !== ''))]
        .sort((a, b) => String(a).localeCompare(String(b)));
      sel.innerHTML = `<option value="">All ${escapeHtml(f.label)}</option>` +
        distinct.map(v => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join('');
      sel.value = current;
    });
  }

  colToggleBtn.addEventListener('click', () => { colToggleMenu.hidden = !colToggleMenu.hidden; });
  document.addEventListener('click', (e) => {
    if (!colToggle.contains(e.target)) colToggleMenu.hidden = true;
  });
  colToggleMenu.addEventListener('change', (e) => {
    const cb = e.target;
    if (cb.type !== 'checkbox') return;
    if (cb.checked) hiddenCols.delete(cb.value); else hiddenCols.add(cb.value);
    localStorage.setItem(storageKey, JSON.stringify([...hiddenCols]));
    drawHead();
    draw();
  });

  tbody.addEventListener('click', (e) => {
    const toggle = e.target.closest('.actions-toggle');
    if (!toggle) return;
    const id = Number(toggle.closest('tr').dataset.id);
    const row = rows.find(r => r.id === id);
    const actions = rowActions.filter(a => !a.visible || a.visible(row));
    openActionsMenuFor(toggle, row, actions, refresh);
  });

  function drawHead() {
    theadRow.innerHTML = `${visibleColumns().map(c => `<th data-key="${c.key}">${c.label}</th>`).join('')}${rowActions ? '<th>Actions</th>' : ''}`;
    theadRow.querySelectorAll('th[data-key]').forEach(th => {
      th.addEventListener('click', () => {
        const key = th.dataset.key;
        sortDir = sortKey === key ? -sortDir : 1;
        sortKey = key;
        draw();
      });
    });
  }

  function draw() {
    closePortal();
    let visible = rows.filter(r => !search || JSON.stringify(r).toLowerCase().includes(search));
    (filters || []).forEach(f => {
      if (filterValues[f.key]) visible = visible.filter(r => r[f.key] === filterValues[f.key]);
    });
    if (sortKey) {
      visible = [...visible].sort((a, b) => {
        const av = (a[sortKey] ?? '').toString();
        const bv = (b[sortKey] ?? '').toString();
        return sortDir * av.localeCompare(bv, undefined, { numeric: true });
      });
    }
    const cols = visibleColumns();
    tbody.innerHTML = visible.map(r => `
      <tr data-id="${r.id}">
        ${cols.map(c => `<td>${c.render ? c.render(r) : (r[c.key] ?? '')}</td>`).join('')}
        ${rowActions ? `<td class="row-actions"><button type="button" class="btn small secondary actions-toggle" aria-label="Actions">⋮</button></td>` : ''}
      </tr>
    `).join('') || `<tr><td colspan="${cols.length + (rowActions ? 1 : 0)}" class="dim">No rows</td></tr>`;
    countLabel.textContent = `${visible.length} / ${rows.length} rows`;
  }

  drawHead();

  async function refresh() {
    rows = await load();
    populateFilterOptions();
    draw();
  }

  return { refresh };
}

function badge(value, trueLabel, falseLabel, trueClass, falseClass) {
  return value ? `<span class="badge ${trueClass}">${trueLabel}</span>` : `<span class="badge ${falseClass}">${falseLabel}</span>`;
}

function textOrDash(value) {
  const v = value == null ? '' : String(value).trim();
  if (!v || v.toLowerCase() === 'not indicated') return '<span class="dim">—</span>';
  return escapeHtml(v);
}

function truncated(value, maxWidth) {
  const v = value == null ? '' : String(value).trim();
  if (!v) return '<span class="dim">—</span>';
  return `<span class="truncate" style="max-width:${maxWidth}px" title="${escapeHtml(v)}">${escapeHtml(v)}</span>`;
}

function notesButton(r) {
  const hasNotes = (r.comments && r.comments.trim()) || (r.side_note && r.side_note.trim());
  if (!hasNotes) return '<span class="dim">—</span>';
  return `<button class="btn small secondary" data-notes-id="${r.id}" data-name="${escapeHtml(r.full_name)}" data-comments="${escapeHtml(r.comments || '')}" data-side-note="${escapeHtml(r.side_note || '')}">View</button>`;
}

function openNotesModal(btn) {
  document.getElementById('modal-title').textContent = `Notes — ${btn.dataset.name}`;
  document.getElementById('modal-error').textContent = '';
  document.getElementById('modal-save').hidden = true;
  document.getElementById('modal-cancel').textContent = 'Close';
  modalOnSubmit = () => modal.close();
  const body = document.getElementById('modal-body');
  body.innerHTML = `
    ${btn.dataset.comments ? `<p><strong>Comments</strong><br>${escapeHtml(btn.dataset.comments).replace(/\n/g, '<br>')}</p>` : ''}
    ${btn.dataset.sideNote ? `<p><strong>Side note</strong><br>${escapeHtml(btn.dataset.sideNote).replace(/\n/g, '<br>')}</p>` : ''}
  `;
  modal.showModal();
}

// ---------- Décharge (handover form) printing ----------
// Fills the actual décharge.pdf template server-side (real logo, background, and
// watermark — not an HTML approximation) and opens it in a new tab for printing.

function printHandoverForm(row) {
  if (!row.id) {
    alert('Save the SIM card first, then print the décharge.');
    return;
  }
  window.open(`/api/sims/${row.id}/decharge.pdf`, '_blank');
}

// File uploads need multipart/form-data, so this bypasses the JSON-only api()/openModal
// helpers and talks to fetch() directly — the same pattern as openNotesModal/openHistoryModal
// for building modal content by hand.
function openAttachSignedDechargeForm(row, refresh) {
  document.getElementById('modal-title').textContent = `Attach signed décharge — ${row.full_name}`;
  document.getElementById('modal-error').textContent = '';
  document.getElementById('modal-save').hidden = false;
  document.getElementById('modal-cancel').textContent = 'Cancel';
  const body = document.getElementById('modal-body');
  body.innerHTML = `
    <div class="form-grid">
      <div class="full">
        <label for="f-signed-file">Signed &amp; fingerprinted décharge (PDF, JPG, or PNG)</label>
        <input type="file" id="f-signed-file" accept=".pdf,.jpg,.jpeg,.png" required>
        ${row.signed_decharge_file ? '<p class="hint" style="margin-top:.5rem">Replaces the copy already on file.</p>' : ''}
      </div>
    </div>
  `;
  modalOnSubmit = async () => {
    const file = document.getElementById('f-signed-file').files[0];
    const errorEl = document.getElementById('modal-error');
    if (!file) { errorEl.textContent = 'Choose a file first.'; return; }
    const formData = new FormData();
    formData.append('file', file);
    try {
      const res = await fetch(`/api/sims/${row.id}/decharge-signed`, { method: 'POST', body: formData });
      const resBody = await res.json().catch(() => null);
      if (!res.ok) throw new Error((resBody && resBody.error) || `Upload failed (${res.status})`);
      modal.close();
      refresh();
    } catch (err) {
      errorEl.textContent = err.message;
    }
  };
  modal.showModal();
}

// New-hire onboarding: IT gets a ticket from HR with the recruit's name, position,
// and nationality, plus the phone/serial of the SIM being issued. This creates the
// SIM card record with that info and immediately prints the décharge for signing.
async function openNewDechargeForm(refresh) {
  const people = await api('/api/sims/people');
  const names = people.map(p => p.full_name);

  openModal({
    title: 'New décharge (new hire SIM handover)',
    values: {
      full_name: '', id_number: '', position: '', nationality: '', it_ticket_ref: '',
      phone_number: '', serial_number: '', offer: 'Haya business + 1500', handover_location: '',
    },
    fields: [
      { name: 'full_name', label: 'Full name', required: true, full: true, autocompleteSource: () => names },
      { name: 'id_number', label: 'ID number', required: true },
      { name: 'nationality', label: 'Nationality', required: true },
      { name: 'position', label: 'Position', required: true },
      { name: 'it_ticket_ref', label: 'IT ticket reference', required: true },
      { name: 'phone_number', label: 'Phone number', required: true },
      { name: 'serial_number', label: 'Serial number', required: true },
      { name: 'offer', label: 'Offer' },
      { name: 'handover_location', label: 'Handover location (Algiers / Adrar / …)' },
    ],
    onSubmit: async (v) => {
      const result = await api('/api/sims', {
        method: 'POST',
        body: JSON.stringify({
          ...v,
          status: 'active', handover_signed: 'OUI', fingerprint_given: true, id_number_given: true,
          company: 'Baladna',
        }),
      });
      refresh();
      printHandoverForm({ ...v, id: result.id });
    },
  });
}

// ---------- SIM Cards ----------

const simsView = createListView({
  mount: document.getElementById('tab-sims'),
  title: 'SIM Cards',
  load: () => api('/api/sims'),
  extraButtons: [
    { label: '+ New décharge', className: '', onClick: (refresh) => openNewDechargeForm(refresh) },
  ],
  filters: [
    { key: 'handover_location', label: 'locations' },
    { key: 'status', label: 'statuses' },
  ],
  columns: [
    { key: 'phone_number', label: 'Phone number' },
    { key: 'serial_number', label: 'Serial number' },
    { key: 'full_name', label: 'Owner', render: r => truncated(r.full_name, 150) },
    { key: 'offer', label: 'Offer' },
    { key: 'status', label: 'Status', render: r => badge(r.status === 'active', 'Active', 'Résilié', 'active-status', 'resilie-status') },
    { key: 'handover_signed', label: 'Handover', render: r => badge(r.handover_signed === 'OUI', 'Signed', 'Not signed', 'oui', 'non') },
    { key: 'handover_location', label: 'Handover location', render: r => truncated(r.handover_location, 120) },
    { key: 'fingerprint_given', label: 'Fingerprint', render: r => badge(r.fingerprint_given, 'Yes', 'No', 'oui', 'non') },
    { key: 'id_number_given', label: 'ID number', render: r => badge(r.id_number_given, 'Yes', 'No', 'oui', 'non') },
    { key: 'activation_date', label: 'Activation date', render: r => textOrDash(r.activation_date) },
    { key: 'signature_date', label: 'Signature date', render: r => textOrDash(r.signature_date) },
    { key: 'resiliation_date', label: 'Résiliation date', render: r => textOrDash(r.resiliation_date) },
    { key: 'company', label: 'Company' },
    { key: 'notes', label: 'Notes', render: r => notesButton(r) },
    { key: 'signed_decharge_file', label: 'Signed copy', render: r => badge(!!r.signed_decharge_file, 'Yes', 'No', 'oui', 'non') },
  ],
  rowActions: [
    { action: 'edit', label: 'Edit', onClick: (row, refresh) => openSimForm(row, refresh) },
    { action: 'print-decharge', label: 'Print décharge', visible: r => !!r.it_ticket_ref && !r.signed_decharge_file, onClick: (row) => printHandoverForm(row) },
    { action: 'attach-signed', label: 'Attach signed décharge', onClick: (row, refresh) => openAttachSignedDechargeForm(row, refresh) },
    { action: 'view-signed', label: 'View signed décharge', visible: r => !!r.signed_decharge_file, onClick: (row) => window.open(`/api/sims/${row.id}/decharge-signed`, '_blank') },
    { action: 'transfer', label: 'Transfer', visible: r => r.status === 'active', onClick: (row, refresh) => openTransferForm(row, refresh) },
    { action: 'resiliate', label: 'Resiliate', visible: r => r.status === 'active', onClick: (row, refresh) => openResiliateForm(row, refresh) },
    { action: 'history', label: 'History', onClick: (row) => openHistoryModal(row) },
    { action: 'person-history', label: 'Owner history', onClick: (row) => openPersonHistoryModal(row) },
    { action: 'delete', label: 'Delete', className: 'danger', visible: () => currentUser.role === 'admin', onClick: async (row, refresh) => {
      if (!confirm(`Delete the SIM card for ${row.full_name} (${row.phone_number || 'no number'})? This cannot be undone.`)) return;
      await api(`/api/sims/${row.id}`, { method: 'DELETE' });
      refresh();
    }},
  ],
});

document.querySelector('#tab-sims tbody').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-notes-id]');
  if (btn) openNotesModal(btn);
});

function openResiliateForm(row, refresh) {
  openModal({
    title: `Resiliate — ${row.full_name}`,
    values: { resiliation_date: '' },
    fields: [
      { name: 'resiliation_date', label: 'Date de résiliation', placeholder: "e.g. 04/07/2026 or 'not indicated'", required: true, full: true },
    ],
    onSubmit: async (v) => {
      await api(`/api/sims/${row.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: 'resilie', resiliation_date: v.resiliation_date }),
      });
      refresh();
    },
  });
}

async function openTransferForm(row, refresh) {
  const people = await api('/api/sims/people');
  const names = people.map(p => p.full_name).filter(n => n && n.toLowerCase() !== row.full_name.toLowerCase());

  openModal({
    title: `Transfer — ${row.full_name}`,
    values: { full_name: '' },
    fields: [
      { name: 'full_name', label: 'Transfer to (start typing — existing or new person)', required: true, full: true,
        autocompleteSource: () => names },
    ],
    onSubmit: async (v) => {
      const newFullName = v.full_name.trim();
      if (!newFullName) throw new Error('Enter a name to transfer to.');
      await api(`/api/sims/${row.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          full_name: newFullName,
          handover_signed: 'NON',
          fingerprint_given: false,
          id_number_given: false,
          activation_date: '',
          signature_date: '',
          handover_location: '',
        }),
      });
      refresh();
    },
  });
}

async function openSimForm(row, refresh) {
  const people = await api('/api/sims/people');
  const names = people.map(p => p.full_name).filter(n => n && (!row || n.toLowerCase() !== row.full_name.toLowerCase()));

  const values = row || {
    full_name: '', phone_number: '', serial_number: '', offer: 'Haya business + 1500',
    status: 'active', handover_signed: 'OUI', activation_date: '', signature_date: '',
    resiliation_date: '', company: 'Baladna', handover_location: '', fingerprint_given: true,
    id_number_given: true, id_number: '', nationality: '', position: '', it_ticket_ref: '', comments: '', side_note: '',
  };
  openModal({
    title: row ? `Edit SIM — ${row.full_name}` : 'Add SIM card',
    values,
    fields: [
      { name: 'full_name', label: 'Full name (Utilisateur final)', required: true, full: true,
        autocompleteSource: () => names },
      { name: 'phone_number', label: 'Phone number (Numéro de la puce)' },
      { name: 'serial_number', label: 'Serial number (Numéro de série)' },
      { name: 'offer', label: 'Offer (Offre)' },
      { name: 'status', label: 'Status', type: 'select', options: [{ value: 'active', label: 'Active' }, { value: 'resilie', label: 'Résilié' }] },
      { name: 'handover_signed', label: 'Handover signed? (Décharge)', type: 'select', options: [{ value: 'OUI', label: 'OUI' }, { value: 'NON', label: 'NON' }] },
      { name: 'activation_date', label: "Date d'activation", placeholder: "e.g. 17/05/2026 or 'not indicated'" },
      { name: 'signature_date', label: 'Date de signature' },
      { name: 'resiliation_date', label: 'Date de résiliation' },
      { name: 'company', label: 'Company (Entité)' },
      { name: 'handover_location', label: 'Handover location (Algiers / Adrar / …)' },
      { name: 'fingerprint_given', label: 'Fingerprint given (empreinte)', type: 'checkbox' },
      { name: 'id_number_given', label: 'ID number given', type: 'checkbox' },
      { name: 'id_number', label: 'ID number' },
      { name: 'nationality', label: 'Nationality' },
      { name: 'position', label: 'Position' },
      { name: 'it_ticket_ref', label: 'IT ticket reference' },
      { name: 'comments', label: 'Comments', type: 'textarea', full: true },
      { name: 'side_note', label: 'Side note', type: 'textarea', full: true },
    ],
    onSubmit: async (v) => {
      if (row) await api(`/api/sims/${row.id}`, { method: 'PUT', body: JSON.stringify(v) });
      else await api('/api/sims', { method: 'POST', body: JSON.stringify(v) });
      refresh();
    },
  });
}

// ---------- Employees ----------
// A directory of everyone currently holding at least one SIM card. Not a separate
// data source — derived from sim_cards.full_name — so it's always in sync.

const employeesView = createListView({
  mount: document.getElementById('tab-employees'),
  title: 'Employees',
  load: async () => (await api('/api/sims/people')).map((p, i) => ({ ...p, id: i })),
  columns: [
    { key: 'full_name', label: 'Name' },
    { key: 'active_count', label: 'Active cards' },
    { key: 'resilie_count', label: 'Résilié cards' },
    { key: 'total_count', label: 'Total cards' },
  ],
  rowActions: [
    { action: 'history', label: 'History', onClick: (row) => openPersonHistoryModal({ full_name: row.full_name }) },
  ],
});

// ---------- M2M Cards ----------

const m2mView = createListView({
  mount: document.getElementById('tab-m2m'),
  title: 'M2M Cards',
  addLabel: '+ Add M2M card',
  load: () => api('/api/m2m'),
  onAdd: (refresh) => openM2mForm(null, refresh),
  columns: [
    { key: 'msisdn', label: 'MSISDN' },
    { key: 'offer', label: 'Offre' },
    { key: 'serial_number', label: 'N°SIM' },
    { key: 'client_account_number', label: 'Numéro Client/Compte' },
    { key: 'account_name', label: 'Compte' },
    { key: 'usage_note', label: 'Usage' },
  ],
  rowActions: [
    { action: 'edit', label: 'Edit', onClick: (row, refresh) => openM2mForm(row, refresh) },
    { action: 'delete', label: 'Delete', className: 'danger', onClick: async (row, refresh) => {
      if (!confirm(`Delete M2M card ${row.msisdn || row.serial_number}?`)) return;
      await api(`/api/m2m/${row.id}`, { method: 'DELETE' });
      refresh();
    }},
  ],
});

function openM2mForm(row, refresh) {
  const values = row || { msisdn: '', offer: 'LA CARTE M2M Secondaire 500', serial_number: '', client_account_number: '', account_name: 'SPA BALADNA EL DJAZAIR', usage_note: '' };
  openModal({
    title: row ? `Edit M2M card — ${row.msisdn || row.serial_number}` : 'Add M2M card',
    values,
    fields: [
      { name: 'msisdn', label: 'MSISDN' },
      { name: 'offer', label: 'Offre' },
      { name: 'serial_number', label: 'N°SIM', required: true },
      { name: 'client_account_number', label: 'Numéro Client/Compte' },
      { name: 'account_name', label: 'Compte' },
      { name: 'usage_note', label: 'Usage', full: true },
    ],
    onSubmit: async (v) => {
      if (row) await api(`/api/m2m/${row.id}`, { method: 'PUT', body: JSON.stringify(v) });
      else await api('/api/m2m', { method: 'POST', body: JSON.stringify(v) });
      refresh();
    },
  });
}

// ---------- IHD Cards ----------

const ihdView = createListView({
  mount: document.getElementById('tab-ihd'),
  title: 'IHD Cards (Internet Haut Débit)',
  addLabel: '+ Add IHD card',
  load: () => api('/api/ihd'),
  onAdd: (refresh) => openIhdForm(null, refresh),
  columns: [
    { key: 'msisdn', label: 'MSISDN' },
    { key: 'offer', label: 'Offre' },
    { key: 'serial_number', label: 'N°SIM' },
    { key: 'client_account_number', label: 'Numéro Client/Compte' },
    { key: 'account_name', label: 'Compte' },
  ],
  rowActions: [
    { action: 'edit', label: 'Edit', onClick: (row, refresh) => openIhdForm(row, refresh) },
    { action: 'delete', label: 'Delete', className: 'danger', onClick: async (row, refresh) => {
      if (!confirm(`Delete IHD card ${row.msisdn || row.serial_number}?`)) return;
      await api(`/api/ihd/${row.id}`, { method: 'DELETE' });
      refresh();
    }},
  ],
});

function openIhdForm(row, refresh) {
  const values = row || { msisdn: '', offer: 'Offre Haut Debit', serial_number: '', client_account_number: '', account_name: 'SPA BALADNA EL DJAZAIR' };
  openModal({
    title: row ? `Edit IHD card — ${row.msisdn || row.serial_number}` : 'Add IHD card',
    values,
    fields: [
      { name: 'msisdn', label: 'MSISDN' },
      { name: 'offer', label: 'Offre' },
      { name: 'serial_number', label: 'N°SIM', required: true },
      { name: 'client_account_number', label: 'Numéro Client/Compte' },
      { name: 'account_name', label: 'Compte' },
    ],
    onSubmit: async (v) => {
      if (row) await api(`/api/ihd/${row.id}`, { method: 'PUT', body: JSON.stringify(v) });
      else await api('/api/ihd', { method: 'POST', body: JSON.stringify(v) });
      refresh();
    },
  });
}

// ---------- Users (admin) ----------

const usersView = createListView({
  mount: document.getElementById('tab-users'),
  title: 'Users',
  addLabel: '+ Add user',
  load: () => api('/api/users'),
  onAdd: (refresh) => openUserForm(null, refresh),
  columns: [
    { key: 'full_name', label: 'Full name' },
    { key: 'email', label: 'Email' },
    { key: 'role', label: 'Role' },
    { key: 'active', label: 'Active', render: r => badge(r.active, 'Active', 'Disabled', 'oui', 'non') },
    { key: 'created_at', label: 'Created' },
  ],
  rowActions: [
    { action: 'edit', label: 'Edit', onClick: (row, refresh) => openUserForm(row, refresh) },
    { action: 'delete', label: 'Delete', className: 'danger', onClick: async (row, refresh) => {
      if (!confirm(`Delete user ${row.full_name}?`)) return;
      try { await api(`/api/users/${row.id}`, { method: 'DELETE' }); refresh(); }
      catch (err) { alert(err.message); }
    }},
  ],
});

function openUserForm(row, refresh) {
  const values = row ? { ...row, password: '' } : { full_name: '', email: '', password: '', role: 'user', active: true };
  openModal({
    title: row ? `Edit user — ${row.full_name}` : 'Add user',
    values,
    fields: [
      { name: 'full_name', label: 'Full name', required: true, full: true },
      { name: 'email', label: 'Email', required: !row, full: true },
      { name: 'password', label: row ? 'New password (leave blank to keep current)' : 'Password (min 6 characters)', type: 'password', required: !row, full: true },
      { name: 'role', label: 'Role', type: 'select', options: [{ value: 'user', label: 'User' }, { value: 'admin', label: 'Admin' }] },
      ...(row ? [{ name: 'active', label: 'Account active', type: 'checkbox' }] : []),
    ],
    onSubmit: async (v) => {
      if (row) await api(`/api/users/${row.id}`, { method: 'PUT', body: JSON.stringify(v) });
      else await api('/api/users', { method: 'POST', body: JSON.stringify(v) });
      refresh();
    },
  });
}

// ---------- Audit log (admin) ----------

async function renderAudit() {
  const el = document.getElementById('tab-audit');
  el.innerHTML = '<p class="hint">Loading…</p>';
  const rows = await api('/api/stats/audit-log');
  el.innerHTML = `
    <h2>Activity Log</h2>
    <p class="hint">Most recent 300 changes across all record types.</p>
    <div class="tablewrap">
      <table>
        <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Type</th><th>Details</th></tr></thead>
        <tbody>
          ${rows.map(r => `<tr><td>${new Date(r.created_at).toLocaleString()}</td><td>${r.user_name || ''}</td><td>${r.action}</td><td>${r.entity_type}</td><td>${r.details || ''}</td></tr>`).join('') || '<tr><td colspan="5" class="dim">No activity yet</td></tr>'}
        </tbody>
      </table>
    </div>
  `;
}

init();
