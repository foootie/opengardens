// Open Gardens Admin Portal v1.0.0

const STORAGE_KEY = 'opengardens_data';
const VERSION = '1.0.0';

// ===== Data Layer =====

function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return { version: VERSION, events: [] };
}

function saveData(data) {
  data.version = VERSION;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

function genId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

// ===== Navigation =====

let currentSection = 'events';
let currentEventId = null;
let currentGardenId = null;
let currentFacilityId = null;
let currentTab = 'gardens';
let adminMap = null;
let markerMode = null; // 'garden' | 'facility' | 'center'
let tempMarker = null;
let gardenMarkers = [];

function showSection(name, eventId, subId) {
  document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
  const el = document.getElementById('section-' + name);
  if (el) el.classList.add('active');
  currentSection = name;
  if (eventId !== undefined) currentEventId = eventId;

  switch (name) {
    case 'events':    renderEventsList(); break;
    case 'event-edit': renderEventEdit(currentEventId); break;
    case 'event-detail': renderEventDetail(currentEventId); break;
    case 'garden-edit': renderGardenEdit(currentEventId, subId); break;
    case 'facility-edit': renderFacilityEdit(currentEventId, subId); break;
    case 'help': break;
  }
  window.scrollTo(0, 0);
}

// ===== Toast =====

function toast(msg, type = '') {
  const container = document.getElementById('toast-container');
  const el = document.createElement('div');
  el.className = 'toast' + (type ? ' toast-' + type : '');
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => el.remove(), 2800);
}

// ===== Events List =====

function renderEventsList() {
  const data = loadData();
  const container = document.getElementById('events-list');
  if (!data.events.length) {
    container.innerHTML = `<div class="empty"><div class="empty-icon">🌱</div><div class="empty-title">No events yet</div><p>Create your first Open Gardens event to get started.</p></div>`;
    return;
  }
  container.innerHTML = data.events.map(ev => {
    const gardenCount = (ev.gardens || []).length;
    const facilityCount = (ev.facilities || []).length;
    const imgTag = ev.image
      ? `<img src="${ev.image}" class="event-card-image" alt="">`
      : `<div class="event-card-image">🌸</div>`;
    return `
    <div class="event-card">
      ${imgTag}
      <div class="event-card-body">
        <div class="event-card-name">${esc(ev.name)}</div>
        <div class="event-card-meta">
          ${ev.date ? fmtDate(ev.date) : 'Date TBC'} &bull;
          ${ev.location ? esc(ev.location) : 'Location TBC'} &bull;
          ${gardenCount} garden${gardenCount !== 1 ? 's' : ''}, ${facilityCount} facilit${facilityCount !== 1 ? 'ies' : 'y'}
        </div>
        <div class="event-card-actions">
          <button class="btn btn-sm btn-primary" onclick="showSection('event-detail','${ev.id}')">Manage</button>
          <button class="btn btn-sm btn-secondary" onclick="showSection('event-edit','${ev.id}')">Edit</button>
          <button class="btn btn-sm btn-danger" onclick="confirmDeleteEvent('${ev.id}')">Delete</button>
        </div>
      </div>
    </div>`;
  }).join('');
}

function confirmDeleteEvent(id) {
  if (!confirm('Delete this event and all its gardens and facilities? This cannot be undone.')) return;
  const data = loadData();
  data.events = data.events.filter(e => e.id !== id);
  saveData(data);
  toast('Event deleted', 'success');
  renderEventsList();
}

// ===== Event Edit =====

function renderEventEdit(id) {
  const data = loadData();
  const ev = id ? data.events.find(e => e.id === id) : null;
  document.getElementById('event-edit-title').textContent = ev ? 'Edit Event' : 'New Event';

  const f = document.getElementById('event-form');
  f.name.value = ev?.name || '';
  f.description.value = ev?.description || '';
  f.date.value = ev?.date || '';
  f.startTime.value = ev?.startTime || '';
  f.endTime.value = ev?.endTime || '';
  f.location.value = ev?.location || '';
  f.centerLat.value = ev?.centerLat || '';
  f.centerLng.value = ev?.centerLng || '';
  f.zoomLevel.value = ev?.zoomLevel || 14;
  f['organiser-name'].value = ev?.organiser?.name || '';
  f['organiser-email'].value = ev?.organiser?.email || '';
  f['organiser-phone'].value = ev?.organiser?.phone || '';
  f['organiser-website'].value = ev?.organiser?.website || '';
  f.ticketInfo.value = ev?.ticketInfo || '';
  f.contactDetails.value = ev?.contactDetails || '';

  const preview = document.getElementById('event-image-preview');
  if (ev?.image) {
    preview.src = ev.image;
    preview.style.display = 'block';
  } else {
    preview.style.display = 'none';
  }

  // Map
  setTimeout(() => initEventCenterMap(ev?.centerLat, ev?.centerLng, ev?.zoomLevel), 100);
}

function initEventCenterMap(lat, lng, zoom) {
  const container = document.getElementById('event-center-map');
  if (!container) return;
  if (adminMap) { adminMap.remove(); adminMap = null; }

  const defaultLat = lat || 51.5;
  const defaultLng = lng || -0.12;
  adminMap = L.map(container).setView([defaultLat, defaultLng], zoom || 13);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
  }).addTo(adminMap);

  if (lat && lng) {
    tempMarker = L.marker([lat, lng]).addTo(adminMap).bindPopup('Event centre').openPopup();
  }

  adminMap.on('click', function(e) {
    const f = document.getElementById('event-form');
    f.centerLat.value = e.latlng.lat.toFixed(6);
    f.centerLng.value = e.latlng.lng.toFixed(6);
    if (tempMarker) tempMarker.remove();
    tempMarker = L.marker(e.latlng).addTo(adminMap).bindPopup('Event centre').openPopup();
  });
}

function saveEventForm() {
  const f = document.getElementById('event-form');
  const data = loadData();
  const id = currentEventId || genId();
  const existing = data.events.find(e => e.id === id);

  const ev = {
    id,
    name: f.name.value.trim(),
    description: f.description.value.trim(),
    date: f.date.value,
    startTime: f.startTime.value,
    endTime: f.endTime.value,
    location: f.location.value.trim(),
    centerLat: parseFloat(f.centerLat.value) || null,
    centerLng: parseFloat(f.centerLng.value) || null,
    zoomLevel: parseInt(f.zoomLevel.value) || 14,
    organiser: {
      name: f['organiser-name'].value.trim(),
      email: f['organiser-email'].value.trim(),
      phone: f['organiser-phone'].value.trim(),
      website: f['organiser-website'].value.trim()
    },
    ticketInfo: f.ticketInfo.value.trim(),
    contactDetails: f.contactDetails.value.trim(),
    image: existing?.image || null,
    gardens: existing?.gardens || [],
    facilities: existing?.facilities || [],
    updatedAt: new Date().toISOString()
  };

  if (!ev.name) { toast('Event name is required', 'error'); return; }

  const preview = document.getElementById('event-image-preview');
  if (preview.src && preview.style.display !== 'none') ev.image = preview.src;

  if (existing) {
    Object.assign(existing, ev);
  } else {
    ev.createdAt = new Date().toISOString();
    data.events.push(ev);
  }

  saveData(data);
  currentEventId = id;
  toast('Event saved!', 'success');
  showSection('event-detail', id);
}

function handleEventImage(input) {
  const file = input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => {
    const preview = document.getElementById('event-image-preview');
    preview.src = e.target.result;
    preview.style.display = 'block';
  };
  reader.readAsDataURL(file);
}

// ===== Event Detail =====

function renderEventDetail(id) {
  const data = loadData();
  const ev = data.events.find(e => e.id === id);
  if (!ev) { showSection('events'); return; }

  document.getElementById('event-detail-name').textContent = ev.name;
  document.getElementById('event-detail-date').textContent = ev.date ? fmtDate(ev.date) : 'Date TBC';

  const stats = document.getElementById('event-stats');
  stats.innerHTML = `
    <div class="stat-card"><div class="stat-number">${(ev.gardens||[]).length}</div><div class="stat-label">Gardens</div></div>
    <div class="stat-card"><div class="stat-number">${(ev.facilities||[]).length}</div><div class="stat-label">Facilities</div></div>
  `;

  showTab(currentTab);
}

function showTab(tab) {
  currentTab = tab;
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
  const tabEl = document.querySelector(`.tab[data-tab="${tab}"]`);
  if (tabEl) tabEl.classList.add('active');
  const panelEl = document.getElementById('tab-' + tab);
  if (panelEl) panelEl.classList.add('active');

  if (tab === 'gardens') renderGardensList();
  if (tab === 'facilities') renderFacilitiesList();
  if (tab === 'map') renderEventMap();
  if (tab === 'qr') renderQRCode();
  if (tab === 'pdf') renderPDFPanel();
}

// ===== Gardens List =====

function renderGardensList() {
  const data = loadData();
  const ev = data.events.find(e => e.id === currentEventId);
  if (!ev) return;
  const container = document.getElementById('tab-gardens');
  const gardens = ev.gardens || [];

  let html = `<div class="page-header"><span></span><button class="btn btn-primary" onclick="showSection('garden-edit','${ev.id}',null)">+ Add Garden</button></div>`;
  if (!gardens.length) {
    html += `<div class="empty"><div class="empty-icon">🌷</div><div class="empty-title">No gardens yet</div><p>Add the properties that will be open to visitors.</p></div>`;
  } else {
    html += '<div class="item-list">' + gardens.map(g => {
      const thumb = g.photos?.[0] ? `<img src="${g.photos[0]}" class="item-card-icon" style="object-fit:cover">` : `<div class="item-card-icon">🌳</div>`;
      return `
      <div class="item-card">
        ${thumb}
        <div class="item-card-body">
          <div class="item-card-name">${esc(g.name)}</div>
          <div class="item-card-meta">${esc(g.owners || '')} ${g.lat ? '· Located' : '· No coordinates'}</div>
        </div>
        <div class="item-card-actions">
          <button class="btn btn-sm btn-secondary" onclick="showSection('garden-edit','${ev.id}','${g.id}')">Edit</button>
          <button class="btn btn-sm btn-danger" onclick="confirmDeleteGarden('${ev.id}','${g.id}')">✕</button>
        </div>
      </div>`;
    }).join('') + '</div>';
  }
  container.innerHTML = html;
}

function confirmDeleteGarden(eventId, gardenId) {
  if (!confirm('Delete this garden?')) return;
  const data = loadData();
  const ev = data.events.find(e => e.id === eventId);
  if (!ev) return;
  ev.gardens = ev.gardens.filter(g => g.id !== gardenId);
  saveData(data);
  toast('Garden deleted');
  renderGardensList();
}

// ===== Garden Edit =====

function renderGardenEdit(eventId, gardenId) {
  currentGardenId = gardenId || null;
  const data = loadData();
  const ev = data.events.find(e => e.id === eventId);
  const g = gardenId ? ev?.gardens?.find(g => g.id === gardenId) : null;

  document.getElementById('garden-edit-title').textContent = g ? 'Edit Garden' : 'Add Garden';

  const f = document.getElementById('garden-form');
  f['g-name'].value = g?.name || '';
  f['g-description'].value = g?.description || '';
  f['g-address'].value = g?.address || '';
  f['g-lat'].value = g?.lat || '';
  f['g-lng'].value = g?.lng || '';
  f['g-owners'].value = g?.owners || '';
  f['g-openTimes'].value = g?.openTimes || '';
  f['g-notes'].value = g?.notes || '';

  renderPhotoThumbs(g?.photos || []);
  renderAttributeTags(g?.attributes || []);

  setTimeout(() => initGardenMap(
    g?.lat, g?.lng,
    ev?.centerLat, ev?.centerLng, ev?.zoomLevel
  ), 100);
}

function initGardenMap(gLat, gLng, evLat, evLng, zoom) {
  const container = document.getElementById('garden-map');
  if (!container) return;
  if (adminMap) { adminMap.remove(); adminMap = null; }
  gardenMarkers = [];
  tempMarker = null;

  const lat = gLat || evLat || 51.5;
  const lng = gLng || evLng || -0.12;
  adminMap = L.map(container).setView([lat, lng], zoom || 15);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
  }).addTo(adminMap);

  if (gLat && gLng) {
    tempMarker = L.marker([gLat, gLng], { draggable: true }).addTo(adminMap);
    tempMarker.on('dragend', e => {
      const pos = e.target.getLatLng();
      document.getElementById('garden-form')['g-lat'].value = pos.lat.toFixed(6);
      document.getElementById('garden-form')['g-lng'].value = pos.lng.toFixed(6);
    });
  }

  // Show other gardens as grey markers
  const data = loadData();
  const ev = data.events.find(e => e.id === currentEventId);
  (ev?.gardens || []).forEach(g => {
    if (g.id !== currentGardenId && g.lat && g.lng) {
      L.circleMarker([g.lat, g.lng], { radius: 6, color: '#888', fillColor: '#ccc', fillOpacity: 0.8 })
        .addTo(adminMap).bindTooltip(g.name);
    }
  });

  adminMap.on('click', function(e) {
    const f = document.getElementById('garden-form');
    f['g-lat'].value = e.latlng.lat.toFixed(6);
    f['g-lng'].value = e.latlng.lng.toFixed(6);
    if (tempMarker) tempMarker.remove();
    tempMarker = L.marker(e.latlng, { draggable: true }).addTo(adminMap);
    tempMarker.on('dragend', ev2 => {
      const pos = ev2.target.getLatLng();
      f['g-lat'].value = pos.lat.toFixed(6);
      f['g-lng'].value = pos.lng.toFixed(6);
    });
  });
}

function renderPhotoThumbs(photos) {
  const grid = document.getElementById('photo-grid');
  grid.innerHTML = photos.map((p, i) => `
    <div class="photo-item">
      <img src="${p}" class="photo-thumb" alt="Photo ${i+1}">
      <button class="photo-remove" onclick="removePhoto(${i})" title="Remove">×</button>
    </div>
  `).join('');
  grid.dataset.photos = JSON.stringify(photos);
}

function removePhoto(index) {
  const photos = JSON.parse(document.getElementById('photo-grid').dataset.photos || '[]');
  photos.splice(index, 1);
  renderPhotoThumbs(photos);
}

function handlePhotoUpload(input) {
  const files = Array.from(input.files);
  const grid = document.getElementById('photo-grid');
  const photos = JSON.parse(grid.dataset.photos || '[]');
  let loaded = 0;
  files.forEach(file => {
    const reader = new FileReader();
    reader.onload = e => {
      photos.push(e.target.result);
      loaded++;
      if (loaded === files.length) renderPhotoThumbs(photos);
    };
    reader.readAsDataURL(file);
  });
  input.value = '';
}

function renderAttributeTags(attrs) {
  const container = document.getElementById('attr-tags');
  container.dataset.attrs = JSON.stringify(attrs);
  container.innerHTML = attrs.map((a, i) => `
    <span class="tag">${esc(a)}<span class="remove" onclick="removeAttr(${i})">×</span></span>
  `).join('');
}

function addAttrTag() {
  const input = document.getElementById('attr-input');
  const val = input.value.trim();
  if (!val) return;
  const container = document.getElementById('attr-tags');
  const attrs = JSON.parse(container.dataset.attrs || '[]');
  if (!attrs.includes(val)) attrs.push(val);
  renderAttributeTags(attrs);
  input.value = '';
}

function removeAttr(index) {
  const container = document.getElementById('attr-tags');
  const attrs = JSON.parse(container.dataset.attrs || '[]');
  attrs.splice(index, 1);
  renderAttributeTags(attrs);
}

function saveGardenForm() {
  const f = document.getElementById('garden-form');
  const data = loadData();
  const ev = data.events.find(e => e.id === currentEventId);
  if (!ev) return;

  const id = currentGardenId || genId();
  const photos = JSON.parse(document.getElementById('photo-grid').dataset.photos || '[]');
  const attrs = JSON.parse(document.getElementById('attr-tags').dataset.attrs || '[]');

  const garden = {
    id,
    name: f['g-name'].value.trim(),
    description: f['g-description'].value.trim(),
    address: f['g-address'].value.trim(),
    lat: parseFloat(f['g-lat'].value) || null,
    lng: parseFloat(f['g-lng'].value) || null,
    owners: f['g-owners'].value.trim(),
    openTimes: f['g-openTimes'].value.trim(),
    notes: f['g-notes'].value.trim(),
    photos,
    attributes: attrs
  };

  if (!garden.name) { toast('Garden name is required', 'error'); return; }

  if (!ev.gardens) ev.gardens = [];
  const idx = ev.gardens.findIndex(g => g.id === id);
  if (idx >= 0) ev.gardens[idx] = garden;
  else ev.gardens.push(garden);

  saveData(data);
  toast('Garden saved!', 'success');
  showSection('event-detail', currentEventId);
  showTab('gardens');
}

// ===== Facilities =====

const FACILITY_TYPES = {
  toilet: { label: 'Toilets', icon: '🚻' },
  parking: { label: 'Car Parking', icon: '🅿️' },
  teas: { label: 'Teas & Cakes', icon: '☕' },
  tickets: { label: 'Ticket Sales', icon: '🎫' },
  other: { label: 'Other', icon: '📍' }
};

function renderFacilitiesList() {
  const data = loadData();
  const ev = data.events.find(e => e.id === currentEventId);
  if (!ev) return;
  const container = document.getElementById('tab-facilities');
  const facilities = ev.facilities || [];

  let html = `<div class="page-header"><span></span><button class="btn btn-primary" onclick="showSection('facility-edit','${ev.id}',null)">+ Add Facility</button></div>`;
  if (!facilities.length) {
    html += `<div class="empty"><div class="empty-icon">🗺️</div><div class="empty-title">No facilities yet</div><p>Add toilets, parking, teas, ticket sales and other points of interest.</p></div>`;
  } else {
    html += '<div class="item-list">' + facilities.map(fac => {
      const ft = FACILITY_TYPES[fac.type] || FACILITY_TYPES.other;
      return `
      <div class="item-card">
        <div class="item-card-icon">${ft.icon}</div>
        <div class="item-card-body">
          <div class="item-card-name">${esc(fac.name || ft.label)}</div>
          <div class="item-card-meta">${ft.label}${fac.lat ? ' · Located' : ' · No coordinates'}</div>
        </div>
        <div class="item-card-actions">
          <button class="btn btn-sm btn-secondary" onclick="showSection('facility-edit','${ev.id}','${fac.id}')">Edit</button>
          <button class="btn btn-sm btn-danger" onclick="confirmDeleteFacility('${ev.id}','${fac.id}')">✕</button>
        </div>
      </div>`;
    }).join('') + '</div>';
  }
  container.innerHTML = html;
}

function confirmDeleteFacility(eventId, facId) {
  if (!confirm('Delete this facility?')) return;
  const data = loadData();
  const ev = data.events.find(e => e.id === eventId);
  if (!ev) return;
  ev.facilities = ev.facilities.filter(f => f.id !== facId);
  saveData(data);
  toast('Facility deleted');
  renderFacilitiesList();
}

function renderFacilityEdit(eventId, facId) {
  currentFacilityId = facId || null;
  const data = loadData();
  const ev = data.events.find(e => e.id === eventId);
  const fac = facId ? ev?.facilities?.find(f => f.id === facId) : null;

  document.getElementById('facility-edit-title').textContent = fac ? 'Edit Facility' : 'Add Facility';

  const f = document.getElementById('facility-form');
  f['fac-type'].value = fac?.type || 'toilet';
  f['fac-name'].value = fac?.name || '';
  f['fac-description'].value = fac?.description || '';
  f['fac-lat'].value = fac?.lat || '';
  f['fac-lng'].value = fac?.lng || '';

  setTimeout(() => initFacilityMap(
    fac?.lat, fac?.lng,
    ev?.centerLat, ev?.centerLng, ev?.zoomLevel
  ), 100);
}

function initFacilityMap(fLat, fLng, evLat, evLng, zoom) {
  const container = document.getElementById('facility-map');
  if (!container) return;
  if (adminMap) { adminMap.remove(); adminMap = null; }

  const lat = fLat || evLat || 51.5;
  const lng = fLng || evLng || -0.12;
  adminMap = L.map(container).setView([lat, lng], zoom || 15);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
  }).addTo(adminMap);

  if (fLat && fLng) {
    tempMarker = L.marker([fLat, fLng], { draggable: true }).addTo(adminMap);
    tempMarker.on('dragend', e => {
      const pos = e.target.getLatLng();
      document.getElementById('facility-form')['fac-lat'].value = pos.lat.toFixed(6);
      document.getElementById('facility-form')['fac-lng'].value = pos.lng.toFixed(6);
    });
  }

  adminMap.on('click', function(e) {
    const f = document.getElementById('facility-form');
    f['fac-lat'].value = e.latlng.lat.toFixed(6);
    f['fac-lng'].value = e.latlng.lng.toFixed(6);
    if (tempMarker) tempMarker.remove();
    tempMarker = L.marker(e.latlng, { draggable: true }).addTo(adminMap);
    tempMarker.on('dragend', ev2 => {
      const pos = ev2.target.getLatLng();
      f['fac-lat'].value = pos.lat.toFixed(6);
      f['fac-lng'].value = pos.lng.toFixed(6);
    });
  });
}

function saveFacilityForm() {
  const f = document.getElementById('facility-form');
  const data = loadData();
  const ev = data.events.find(e => e.id === currentEventId);
  if (!ev) return;

  const id = currentFacilityId || genId();
  const fac = {
    id,
    type: f['fac-type'].value,
    name: f['fac-name'].value.trim(),
    description: f['fac-description'].value.trim(),
    lat: parseFloat(f['fac-lat'].value) || null,
    lng: parseFloat(f['fac-lng'].value) || null
  };

  if (!ev.facilities) ev.facilities = [];
  const idx = ev.facilities.findIndex(x => x.id === id);
  if (idx >= 0) ev.facilities[idx] = fac;
  else ev.facilities.push(fac);

  saveData(data);
  toast('Facility saved!', 'success');
  showSection('event-detail', currentEventId);
  showTab('facilities');
}

// ===== Event Map Tab =====

function renderEventMap() {
  const container = document.getElementById('tab-map');
  container.innerHTML = '<div id="admin-event-map" class="map-container map-container-lg"></div>';
  const data = loadData();
  const ev = data.events.find(e => e.id === currentEventId);
  if (!ev) return;

  if (adminMap) { adminMap.remove(); adminMap = null; }

  const lat = ev.centerLat || 51.5;
  const lng = ev.centerLng || -0.12;
  adminMap = L.map('admin-event-map').setView([lat, lng], ev.zoomLevel || 14);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
  }).addTo(adminMap);

  (ev.gardens || []).forEach(g => {
    if (!g.lat || !g.lng) return;
    L.marker([g.lat, g.lng], { icon: greenIcon() })
      .addTo(adminMap)
      .bindPopup(`<strong>${esc(g.name)}</strong>${g.owners ? '<br>' + esc(g.owners) : ''}`);
  });

  (ev.facilities || []).forEach(fac => {
    if (!fac.lat || !fac.lng) return;
    const ft = FACILITY_TYPES[fac.type] || FACILITY_TYPES.other;
    L.circleMarker([fac.lat, fac.lng], { radius: 8, color: '#2d7a4f', fillColor: '#f4c430', fillOpacity: 0.9, weight: 2 })
      .addTo(adminMap)
      .bindPopup(`${ft.icon} <strong>${esc(fac.name || ft.label)}</strong>`);
  });
}

function greenIcon() {
  return L.divIcon({
    html: '<div style="background:#2d7a4f;width:16px;height:16px;border-radius:50%;border:2px solid white;box-shadow:0 1px 4px rgba(0,0,0,0.3)"></div>',
    iconSize: [16, 16],
    iconAnchor: [8, 8],
    className: ''
  });
}

// ===== QR Code =====

function renderQRCode() {
  const container = document.getElementById('tab-qr');
  container.innerHTML = `
    <div class="qr-panel">
      <p style="margin-bottom:1rem;color:var(--text-mid)">Scan this QR code to open the visitor app for this event.</p>
      <canvas id="qr-canvas" class="qr-canvas"></canvas>
      <div class="qr-url" id="qr-url-display"></div>
      <div style="display:flex;gap:0.5rem;justify-content:center;flex-wrap:wrap">
        <button class="btn btn-primary" onclick="downloadQR()">Download QR Code</button>
        <button class="btn btn-secondary" onclick="copyQRUrl()">Copy URL</button>
      </div>
      <div style="margin-top:1.5rem;text-align:left">
        <p style="font-size:0.85rem;color:var(--text-light);margin-bottom:0.5rem"><strong>Base URL override</strong> (leave blank for auto-detect):</p>
        <input type="text" id="qr-base-url" placeholder="https://antonjung.github.io/opengardens" style="max-width:400px" oninput="generateQR()">
      </div>
    </div>`;
  generateQR();
}

function getAppUrl(eventId) {
  const override = document.getElementById('qr-base-url')?.value?.trim();
  if (override) return override.replace(/\/$/, '') + '/app.html?event=' + eventId;
  const base = window.location.origin + window.location.pathname.replace(/\/[^/]*$/, '');
  return base + '/app.html?event=' + eventId;
}

function generateQR() {
  const data = loadData();
  const ev = data.events.find(e => e.id === currentEventId);
  if (!ev) return;

  const url = getAppUrl(ev.id);
  document.getElementById('qr-url-display').textContent = url;

  const canvas = document.getElementById('qr-canvas');
  if (!canvas || !window.QRCode) {
    if (canvas) canvas.parentElement.insertAdjacentHTML('beforeend', '<p class="alert alert-info" style="margin-top:1rem">QR library loading…</p>');
    return;
  }

  QRCode.toCanvas(canvas, url, { width: 240, margin: 2, color: { dark: '#1a5c35', light: '#ffffff' } });
}

function downloadQR() {
  const canvas = document.getElementById('qr-canvas');
  if (!canvas) return;
  const a = document.createElement('a');
  a.download = 'open-gardens-qr.png';
  a.href = canvas.toDataURL();
  a.click();
}

function copyQRUrl() {
  const url = document.getElementById('qr-url-display')?.textContent;
  if (!url) return;
  navigator.clipboard.writeText(url).then(() => toast('URL copied!', 'success'));
}

// ===== PDF Generation =====

function renderPDFPanel() {
  const container = document.getElementById('tab-pdf');
  container.innerHTML = `
    <div style="text-align:center;padding:2rem">
      <div style="font-size:3rem;margin-bottom:1rem">📄</div>
      <h3 style="margin-bottom:0.5rem">PDF Brochure</h3>
      <p style="color:var(--text-light);margin-bottom:1.5rem">Generate a printable PDF brochure including all gardens and facilities for visitors.</p>
      <button class="btn btn-primary btn-lg" onclick="generatePDF()">Generate PDF Brochure</button>
    </div>`;
}

function generatePDF() {
  if (!window.jspdf) { toast('PDF library still loading, please wait…', 'error'); return; }
  const { jsPDF } = window.jspdf;
  const data = loadData();
  const ev = data.events.find(e => e.id === currentEventId);
  if (!ev) return;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a5' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const margin = 15;
  const contentW = W - margin * 2;

  // Title page
  doc.setFillColor(45, 122, 79);
  doc.rect(0, 0, W, 60, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(22);
  doc.setFont('helvetica', 'bold');
  doc.text(ev.name || 'Open Gardens', W / 2, 28, { align: 'center' });
  doc.setFontSize(11);
  doc.setFont('helvetica', 'normal');
  if (ev.date) doc.text(fmtDate(ev.date), W / 2, 38, { align: 'center' });
  if (ev.startTime && ev.endTime) doc.text(`${ev.startTime} – ${ev.endTime}`, W / 2, 45, { align: 'center' });
  if (ev.location) doc.text(ev.location, W / 2, 52, { align: 'center' });

  let y = 70;
  doc.setTextColor(26, 46, 31);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');

  if (ev.description) {
    const lines = doc.splitTextToSize(ev.description, contentW);
    doc.text(lines, margin, y);
    y += lines.length * 5 + 6;
  }

  if (ev.ticketInfo) {
    doc.setFillColor(244, 196, 48);
    doc.roundedRect(margin, y, contentW, 10, 2, 2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.text('Tickets: ' + ev.ticketInfo, margin + 3, y + 6.5);
    doc.setFont('helvetica', 'normal');
    y += 14;
  }

  // Contact
  if (ev.organiser?.name || ev.contactDetails) {
    y += 2;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('Contact', margin, y); y += 6;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    if (ev.organiser?.name) { doc.text(ev.organiser.name, margin, y); y += 5; }
    if (ev.organiser?.phone) { doc.text('Tel: ' + ev.organiser.phone, margin, y); y += 5; }
    if (ev.organiser?.email) { doc.text('Email: ' + ev.organiser.email, margin, y); y += 5; }
    if (ev.contactDetails) {
      const lines = doc.splitTextToSize(ev.contactDetails, contentW);
      doc.text(lines, margin, y); y += lines.length * 5;
    }
  }

  // Gardens
  const gardens = ev.gardens || [];
  if (gardens.length) {
    doc.addPage();
    y = margin;
    doc.setFillColor(45, 122, 79);
    doc.rect(0, 0, W, 14, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(13);
    doc.setFont('helvetica', 'bold');
    doc.text('The Gardens', W / 2, 10, { align: 'center' });
    doc.setTextColor(26, 46, 31);
    y = 22;

    gardens.forEach((g, i) => {
      if (y > H - 30) { doc.addPage(); y = margin; }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(45, 122, 79);
      doc.text(`${i + 1}. ${g.name}`, margin, y); y += 6;

      doc.setTextColor(26, 46, 31);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);

      if (g.owners) { doc.setFont('helvetica', 'italic'); doc.text(g.owners, margin, y); doc.setFont('helvetica', 'normal'); y += 5; }
      if (g.address) { doc.text(g.address, margin, y); y += 5; }
      if (g.openTimes) { doc.text('Open: ' + g.openTimes, margin, y); y += 5; }

      if (g.description) {
        doc.setFontSize(9);
        const lines = doc.splitTextToSize(g.description, contentW);
        doc.text(lines, margin, y);
        y += lines.length * 4 + 3;
      }

      if (g.attributes?.length) {
        doc.setTextColor(74, 158, 110);
        doc.text(g.attributes.join(' · '), margin, y);
        doc.setTextColor(26, 46, 31);
        y += 5;
      }

      // Add photo if present and fits
      if (g.photos?.[0]) {
        try {
          const photoH = 40;
          if (y + photoH > H - 10) { doc.addPage(); y = margin; }
          doc.addImage(g.photos[0], 'JPEG', margin, y, contentW, photoH, undefined, 'MEDIUM');
          y += photoH + 4;
        } catch {}
      }

      doc.setDrawColor(200, 230, 212);
      doc.line(margin, y + 2, W - margin, y + 2);
      y += 7;
    });
  }

  // Facilities
  const facilities = ev.facilities || [];
  if (facilities.length) {
    if (y > H - 50) { doc.addPage(); y = margin; }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(45, 122, 79);
    doc.text('Facilities', margin, y); y += 7;
    doc.setTextColor(26, 46, 31);

    facilities.forEach(fac => {
      const ft = FACILITY_TYPES[fac.type] || FACILITY_TYPES.other;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text(ft.label + (fac.name ? ': ' + fac.name : ''), margin, y); y += 5;
      if (fac.description) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        const lines = doc.splitTextToSize(fac.description, contentW);
        doc.text(lines, margin, y);
        y += lines.length * 4 + 2;
      }
    });
  }

  // Footer on all pages
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setFontSize(7);
    doc.setTextColor(150, 180, 160);
    doc.text(`Page ${p} of ${pageCount}  ·  Open Gardens`, W / 2, H - 5, { align: 'center' });
  }

  doc.save(`open-gardens-${slugify(ev.name)}.pdf`);
  toast('PDF downloaded!', 'success');
}

// ===== Import / Export =====

function exportData() {
  const data = loadData();
  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'events.json';
  a.click();
  URL.revokeObjectURL(a.href);
  toast('Data exported. Place events.json in the data/ folder of your GitHub Pages deployment.', 'success');
}

function importData(input) {
  const file = input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => {
    try {
      const imported = JSON.parse(e.target.result);
      if (!imported.events) throw new Error('Invalid format');
      if (!confirm(`Import ${imported.events.length} event(s)? This will REPLACE your current data.`)) return;
      saveData(imported);
      toast('Data imported!', 'success');
      showSection('events');
    } catch {
      toast('Invalid data file', 'error');
    }
  };
  reader.readAsText(file);
  input.value = '';
}

// ===== Utils =====

function esc(str) {
  if (!str) return '';
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function fmtDate(d) {
  if (!d) return '';
  try {
    return new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  } catch { return d; }
}

function slugify(str) {
  return (str || 'event').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

// ===== Init =====

document.addEventListener('DOMContentLoaded', () => {
  showSection('events');
});
