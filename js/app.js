// Open Gardens Visitor App v1.0.0

const APP_STORAGE_KEY = 'opengardens_data';
const CACHE_EVENT_KEY = 'og_cached_event_';

let eventData = null;
let appMap = null;
let userMarker = null;
let watchId = null;

// ===== Init =====

document.addEventListener('DOMContentLoaded', async () => {
  registerSW();
  setupOfflineBanner();

  const params = new URLSearchParams(window.location.search);
  const eventId = params.get('event');

  if (!eventId) {
    showError('No event specified. Please scan the QR code for your event.');
    return;
  }

  showLoading(true);
  eventData = await loadEventData(eventId);
  showLoading(false);

  if (!eventData) {
    showError('Event not found. Please check your internet connection and try again.');
    return;
  }

  renderApp();
  navigate('map');
});

// ===== Service Worker =====

function registerSW() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

// ===== Offline =====

function setupOfflineBanner() {
  const banner = document.getElementById('offline-banner');
  window.addEventListener('online', () => banner.classList.remove('show'));
  window.addEventListener('offline', () => banner.classList.add('show'));
  if (!navigator.onLine) banner.classList.add('show');
}

// ===== Data Loading =====

async function loadEventData(eventId) {
  // 1. Try fetching from hosted events.json
  try {
    const base = window.location.pathname.replace(/\/[^/]*$/, '');
    const url = base + '/data/events.json?_=' + Date.now();
    const res = await fetch(url);
    if (res.ok) {
      const json = await res.json();
      const ev = (json.events || []).find(e => e.id === eventId);
      if (ev) {
        cacheEvent(eventId, ev);
        return ev;
      }
    }
  } catch {}

  // 2. Try localStorage (admin on same device)
  try {
    const raw = localStorage.getItem(APP_STORAGE_KEY);
    if (raw) {
      const json = JSON.parse(raw);
      const ev = (json.events || []).find(e => e.id === eventId);
      if (ev) return ev;
    }
  } catch {}

  // 3. Try cached version
  try {
    const raw = localStorage.getItem(CACHE_EVENT_KEY + eventId);
    if (raw) return JSON.parse(raw);
  } catch {}

  return null;
}

function cacheEvent(eventId, data) {
  try {
    localStorage.setItem(CACHE_EVENT_KEY + eventId, JSON.stringify(data));
  } catch {}
}

// ===== Render App =====

function renderApp() {
  if (!eventData) return;

  // Header
  document.getElementById('app-event-name').textContent = eventData.name || 'Open Gardens';
  document.getElementById('app-event-date').textContent = eventData.date ? fmtDateShort(eventData.date) : '';

  renderWelcome();
}

function showLoading(show) {
  document.getElementById('app-loading').style.display = show ? 'flex' : 'none';
}

function showError(msg) {
  showLoading(false);
  document.getElementById('app-error').style.display = 'block';
  document.getElementById('app-error-msg').textContent = msg;
}

// ===== Navigation =====

let currentNavSection = null;

function navigate(section, gardenId) {
  document.querySelectorAll('.app-section').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.app-nav-btn').forEach(b => b.classList.remove('active'));

  const sectionEl = document.getElementById('section-' + section);
  if (sectionEl) sectionEl.classList.add('active');

  const navBtn = document.querySelector(`.app-nav-btn[data-section="${section}"]`);
  if (navBtn) navBtn.classList.add('active');

  currentNavSection = section;

  if (section === 'map') { setTimeout(() => initAppMap(), 50); }
  if (section === 'list') { renderGardenList(); }
  if (section === 'garden' && gardenId) { renderGardenDetail(gardenId); }
  if (section === 'info') { renderInfo(); }
  if (section === 'welcome') { renderWelcome(); }

  window.scrollTo(0, 0);
}

// ===== Welcome =====

function renderWelcome() {
  if (!eventData) return;
  const container = document.getElementById('section-welcome');

  const imgHtml = eventData.image
    ? `<img src="${eventData.image}" class="event-splash-image" alt="${esc(eventData.name)}">`
    : `<div class="event-splash-placeholder">🌸</div>`;

  const ticketHtml = eventData.ticketInfo
    ? `<div class="event-info-tickets">🎫 ${esc(eventData.ticketInfo)}</div>`
    : '';

  const timeHtml = (eventData.startTime && eventData.endTime)
    ? `${eventData.startTime} – ${eventData.endTime}`
    : (eventData.startTime || '');

  container.innerHTML = `
    <div class="event-splash">
      ${imgHtml}
      <div class="event-info-card">
        <div class="event-info-name">${esc(eventData.name)}</div>
        ${eventData.date ? `<div class="event-info-date">📅 ${fmtDate(eventData.date)}${timeHtml ? ' &bull; ' + timeHtml : ''}</div>` : ''}
        ${eventData.location ? `<div class="event-info-location">📍 ${esc(eventData.location)}</div>` : ''}
        ${eventData.description ? `<div class="event-info-desc">${esc(eventData.description)}</div>` : ''}
        ${ticketHtml}
      </div>
    </div>
    <div style="padding:1rem">
      <button class="btn btn-primary btn-block btn-lg" onclick="navigate('map')">🗺️ Open Map</button>
    </div>`;
}

// ===== Map =====

function initAppMap() {
  const container = document.getElementById('app-map');
  if (!container) return;

  if (appMap) {
    appMap.invalidateSize();
    return;
  }

  const lat = eventData.centerLat || 51.5;
  const lng = eventData.centerLng || -0.12;
  const zoom = eventData.zoomLevel || 14;

  appMap = L.map(container, { zoomControl: true }).setView([lat, lng], zoom);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 19
  }).addTo(appMap);

  // Garden markers
  (eventData.gardens || []).forEach(g => {
    if (!g.lat || !g.lng) return;
    const marker = L.marker([g.lat, g.lng], { icon: gardenIcon(false) }).addTo(appMap);
    marker.bindPopup(`
      <div style="min-width:160px">
        <strong style="font-size:0.95rem">${esc(g.name)}</strong>
        ${g.owners ? `<br><span style="font-size:0.8rem;color:#666">${esc(g.owners)}</span>` : ''}
        <br><br>
        <button onclick="navigate('garden','${g.id}')" style="background:#2d7a4f;color:white;border:none;border-radius:6px;padding:4px 12px;cursor:pointer;font-size:0.85rem;width:100%">View Details →</button>
      </div>
    `);
  });

  // Facility markers
  (eventData.facilities || []).forEach(fac => {
    if (!fac.lat || !fac.lng) return;
    const ft = FACILITY_TYPES[fac.type] || FACILITY_TYPES.other;
    L.circleMarker([fac.lat, fac.lng], {
      radius: 8,
      color: '#1a5c35',
      fillColor: '#f4c430',
      fillOpacity: 0.95,
      weight: 2
    }).addTo(appMap).bindPopup(`
      <strong>${ft.icon} ${esc(fac.name || ft.label)}</strong>
      ${fac.description ? `<br><span style="font-size:0.8rem">${esc(fac.description)}</span>` : ''}
    `);
  });

  // Location button
  document.getElementById('locate-btn').addEventListener('click', locateUser);
}

function gardenIcon(active) {
  const color = active ? '#f4c430' : '#2d7a4f';
  const border = active ? '#1a5c35' : 'white';
  return L.divIcon({
    html: `<div style="background:${color};width:20px;height:20px;border-radius:50%;border:2.5px solid ${border};box-shadow:0 1px 4px rgba(0,0,0,0.35)"></div>`,
    iconSize: [20, 20],
    iconAnchor: [10, 10],
    className: ''
  });
}

function locateUser() {
  if (!navigator.geolocation) return;
  navigator.geolocation.getCurrentPosition(pos => {
    const { latitude, longitude } = pos.coords;
    if (userMarker) userMarker.remove();
    userMarker = L.circleMarker([latitude, longitude], {
      radius: 8,
      color: '#0066cc',
      fillColor: '#3399ff',
      fillOpacity: 0.8,
      weight: 2
    }).addTo(appMap).bindPopup('You are here');
    appMap.setView([latitude, longitude], 16);
  }, () => {
    alert('Could not get your location. Please check location permissions.');
  });
}

// ===== Garden List =====

function renderGardenList() {
  const container = document.getElementById('garden-list-inner');
  const gardens = eventData?.gardens || [];
  if (!gardens.length) {
    container.innerHTML = `<div class="empty"><div class="empty-icon">🌷</div><div class="empty-title">No gardens listed</div></div>`;
    return;
  }
  container.innerHTML = gardens.map(g => {
    const thumbHtml = g.photos?.[0]
      ? `<img src="${g.photos[0]}" class="garden-list-thumb" alt="">`
      : `<div class="garden-list-thumb">🌳</div>`;
    const tagsHtml = (g.attributes || []).slice(0, 4).map(a => `<span class="tag">${esc(a)}</span>`).join('');
    return `
    <div class="garden-list-item" onclick="navigate('garden','${g.id}')">
      ${thumbHtml}
      <div class="garden-list-body">
        <div class="garden-list-name">${esc(g.name)}</div>
        ${g.owners ? `<div class="garden-list-owners">${esc(g.owners)}</div>` : ''}
        ${tagsHtml ? `<div class="garden-list-tags">${tagsHtml}</div>` : ''}
      </div>
      <div class="garden-list-arrow">›</div>
    </div>`;
  }).join('');
}

// ===== Garden Detail =====

function renderGardenDetail(gardenId) {
  const g = (eventData?.gardens || []).find(g => g.id === gardenId);
  const container = document.getElementById('section-garden');
  if (!g) {
    container.innerHTML = '<div class="empty">Garden not found</div>';
    return;
  }

  document.getElementById('app-header-title-text').textContent = g.name;

  const photosHtml = g.photos?.length
    ? g.photos.map(p => `<img src="${p}" class="garden-detail-photo" alt="">`).join('')
    : `<div class="garden-detail-photo-placeholder">🌳</div>`;

  const tagsHtml = (g.attributes || []).map(a => `<span class="tag">${esc(a)}</span>`).join('');

  container.innerHTML = `
    <div>
      <div class="garden-detail-photos">${photosHtml}</div>
      <div class="garden-detail-info">
        <h1 class="garden-detail-name">${esc(g.name)}</h1>
        ${g.owners ? `<div class="garden-detail-owners">🌿 ${esc(g.owners)}</div>` : ''}
        ${g.description ? `<div class="garden-detail-desc">${esc(g.description)}</div>` : ''}
        ${tagsHtml ? `<div class="tags" style="margin-bottom:1.25rem">${tagsHtml}</div>` : ''}

        ${g.openTimes ? `
          <div class="garden-detail-section-title">Opening Times</div>
          <div class="detail-row">⏰ <span>${esc(g.openTimes)}</span></div>
        ` : ''}

        ${g.address ? `
          <div class="garden-detail-section-title" style="margin-top:1rem">Address</div>
          <div class="detail-row">📍 <span>${esc(g.address)}</span></div>
        ` : ''}

        ${g.notes ? `
          <div style="margin-top:1rem;background:var(--green-pale);border-radius:var(--radius);padding:0.75rem;font-size:0.875rem;color:var(--text-mid)">${esc(g.notes)}</div>
        ` : ''}

        ${g.lat && g.lng ? `
          <div style="margin-top:1.25rem">
            <div class="garden-detail-section-title">Location</div>
            <div id="garden-mini-map" class="garden-detail-map"></div>
            ${appMap ? `<button class="btn btn-secondary btn-block" style="margin-top:0.5rem" onclick="showOnMainMap('${g.id}')">Show on main map</button>` : ''}
          </div>
        ` : ''}
      </div>
    </div>`;

  if (g.lat && g.lng) {
    setTimeout(() => initMiniMap('garden-mini-map', g.lat, g.lng, g.name), 100);
  }
}

function initMiniMap(containerId, lat, lng, name) {
  const container = document.getElementById(containerId);
  if (!container) return;
  const miniMap = L.map(container, { zoomControl: false, dragging: false, scrollWheelZoom: false })
    .setView([lat, lng], 16);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© OpenStreetMap'
  }).addTo(miniMap);
  L.marker([lat, lng]).addTo(miniMap).bindPopup(esc(name || '')).openPopup();
}

function showOnMainMap(gardenId) {
  navigate('map');
  const g = (eventData?.gardens || []).find(g => g.id === gardenId);
  if (g?.lat && g?.lng && appMap) {
    appMap.setView([g.lat, g.lng], 17);
  }
}

// ===== Info Page =====

function renderInfo() {
  if (!eventData) return;
  const container = document.getElementById('info-content');
  const ev = eventData;

  const facilityGroups = {};
  (ev.facilities || []).forEach(fac => {
    if (!facilityGroups[fac.type]) facilityGroups[fac.type] = [];
    facilityGroups[fac.type].push(fac);
  });

  const facilityHtml = Object.entries(facilityGroups).map(([type, facs]) => {
    const ft = FACILITY_TYPES[type] || FACILITY_TYPES.other;
    return facs.map(fac => `
      <div class="facility-card">
        <div class="facility-icon">${ft.icon}</div>
        <div>
          <div class="facility-name">${esc(fac.name || ft.label)}</div>
          ${fac.description ? `<div class="facility-desc">${esc(fac.description)}</div>` : ''}
        </div>
      </div>`).join('');
  }).join('');

  container.innerHTML = `
    <div class="info-section">
      ${ev.ticketInfo ? `
        <div class="info-block">
          <div class="info-block-title">🎫 Tickets</div>
          <p>${esc(ev.ticketInfo)}</p>
        </div>` : ''}

      ${facilityHtml ? `
        <div class="info-block">
          <div class="info-block-title">🗺️ Facilities</div>
          ${facilityHtml}
        </div>` : ''}

      ${(ev.organiser?.name || ev.organiser?.email || ev.organiser?.phone || ev.contactDetails) ? `
        <div class="info-block">
          <div class="info-block-title">📞 Contact</div>
          ${ev.organiser?.name ? `<p><strong>${esc(ev.organiser.name)}</strong></p>` : ''}
          ${ev.organiser?.phone ? `<p>Tel: <a href="tel:${esc(ev.organiser.phone)}">${esc(ev.organiser.phone)}</a></p>` : ''}
          ${ev.organiser?.email ? `<p>Email: <a href="mailto:${esc(ev.organiser.email)}">${esc(ev.organiser.email)}</a></p>` : ''}
          ${ev.organiser?.website ? `<p>Web: <a href="${esc(ev.organiser.website)}" target="_blank">${esc(ev.organiser.website)}</a></p>` : ''}
          ${ev.contactDetails ? `<p>${esc(ev.contactDetails)}</p>` : ''}
        </div>` : ''}

      <div class="info-block" style="background:var(--green-pale);border:1px solid var(--border)">
        <div class="info-block-title">ℹ️ About</div>
        <p>${ev.description ? esc(ev.description) : 'Open Gardens event.'}</p>
        <p style="margin-top:0.5rem;font-size:0.8rem;color:var(--text-light)">
          ${(ev.gardens||[]).length} garden${(ev.gardens||[]).length !== 1 ? 's' : ''} open for visiting.
        </p>
      </div>
    </div>`;
}

// ===== Constants =====

const FACILITY_TYPES = {
  toilet:  { label: 'Toilets',     icon: '🚻' },
  parking: { label: 'Car Parking', icon: '🅿️' },
  teas:    { label: 'Teas & Cakes',icon: '☕' },
  tickets: { label: 'Ticket Sales',icon: '🎫' },
  other:   { label: 'Other',       icon: '📍' }
};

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

function fmtDateShort(d) {
  if (!d) return '';
  try {
    return new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  } catch { return d; }
}
