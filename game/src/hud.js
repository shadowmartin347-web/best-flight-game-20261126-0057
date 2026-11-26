// HUD: all flight instruments as DOM + canvas — altitude, speed, heading,
// throttle, fuel, damage, mission card, ATC dialog, minimap, horizon.
import { altitudeFt, speedKts } from './flight.js';
import { stageLabel, currentTarget } from './missions.js';
import { standingFor } from './config.js';

export function buildHud() {
  const hud = document.createElement('div');
  hud.id = 'hud';
  hud.innerHTML = `
    <div id="mission-card">
      <div id="mission-name"></div>
      <div id="mission-stage"></div>
      <div id="mission-objective"></div>
    </div>
    <div id="atc-card">
      <div id="atc-tower"></div>
      <div id="atc-message"></div>
      <div id="score-line"></div>
    </div>
    <div id="gauges">
      <canvas id="horizon" width="180" height="90"></canvas>
      <div class="gauge-row"><span>ALT</span><b id="g-alt">0</b><i>ft</i></div>
      <div class="gauge-row"><span>SPD</span><b id="g-spd">0</b><i>kt</i></div>
      <div class="gauge-row"><span>HDG</span><b id="g-hdg">000°</b><i></i></div>
      <div class="gauge-row"><span>V/S</span><b id="g-vs">0</b><i>fpm</i></div>
      <div class="gauge-row"><span>THR</span><b id="g-thr">0%</b><i></i></div>
      <div class="bar-row"><span>FUEL</span><div class="bar"><div id="bar-fuel"></div></div><b id="g-fuel">100%</b></div>
      <div class="bar-row"><span>DMG</span><div class="bar"><div id="bar-dmg"></div></div><b id="g-dmg">0%</b></div>
    </div>
    <div id="minimap-wrap"><canvas id="minimap" width="190" height="190"></canvas><div id="minimap-label">EMBER COAST · N ↑</div></div>
    <div id="center-message"></div>
    <div id="controls-hint">W/S throttle · ↑/↓ pitch · ←/→ bank · Q/E rudder · F flaps · C camera · 1–4 mission · P pause</div>
    <div id="title-screen">
      <h1>EMBER COAST FLIGHT</h1>
      <p class="sub">Four missions over one living island — beach, volcano, city and two airfields.</p>
      <div id="mission-list"></div>
      <p class="keys">W/S throttle &nbsp;·&nbsp; Arrow keys fly &nbsp;·&nbsp; Q/E rudder &nbsp;·&nbsp; F flaps &nbsp;·&nbsp; C camera &nbsp;·&nbsp; P pause</p>
      <p class="foot">An original game. No network, no accounts — just you and the coast.</p>
    </div>`;
  document.body.appendChild(hud);
  return hud;
}

function drawHorizon(canvas, flight) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();
  ctx.translate(w / 2, h / 2);
  ctx.rotate((-flight.roll * Math.PI) / 180);
  const pitchPx = (flight.pitch / 30) * (h / 2);
  ctx.translate(0, pitchPx);
  ctx.fillStyle = '#3a7bd5';
  ctx.fillRect(-w, -h, w * 2, h);
  ctx.fillStyle = '#7a5a34';
  ctx.fillRect(-w, 0, w * 2, h);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-w, -1, w * 2, 2);
  ctx.restore();
  // Fixed wings marker.
  ctx.fillStyle = '#ffdd55';
  ctx.fillRect(w / 2 - 34, h / 2 - 2, 24, 4);
  ctx.fillRect(w / 2 + 10, h / 2 - 2, 24, 4);
  ctx.beginPath(); ctx.arc(w / 2, h / 2, 4, 0, Math.PI * 2); ctx.fill();
}

function drawMinimap(canvas, flight, run, traffic) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  const scale = w / 2200;
  const toX = (x) => w / 2 + x * scale;
  const toY = (z) => h / 2 + z * scale;
  // Sea + island.
  ctx.fillStyle = '#1e6f9e';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#3f7d3a';
  ctx.beginPath(); ctx.arc(w / 2, h / 2, 950 * scale, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#8a6a4a';
  ctx.beginPath(); ctx.arc(toX(380), toY(-330), 42 * scale + 4, 0, Math.PI * 2); ctx.fill();
  // Runways.
  ctx.strokeStyle = '#f5f5f5'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(toX(0), toY(120)); ctx.lineTo(toX(0), toY(540)); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(toX(-790), toY(-420)); ctx.lineTo(toX(-490), toY(-420)); ctx.stroke();
  // City.
  ctx.fillStyle = '#d8cdb8';
  ctx.beginPath(); ctx.arc(toX(260), toY(140), 12, 0, Math.PI * 2); ctx.fill();
  // Rings.
  for (const ring of run.rings) {
    ctx.beginPath(); ctx.arc(toX(ring.x), toY(ring.z), 5, 0, Math.PI * 2);
    ctx.fillStyle = ring.passed ? '#39ff88' : '#ffdd55';
    ctx.fill();
    ctx.strokeStyle = '#10141a'; ctx.lineWidth = 1; ctx.stroke();
  }
  // Traffic.
  ctx.fillStyle = '#ffffff';
  for (const t of traffic) {
    ctx.beginPath(); ctx.arc(toX(t.x), toY(t.z), 3, 0, Math.PI * 2); ctx.fill();
  }
  // Player: triangle pointing along heading (clockwise from north: 0 up).
  const px = toX(flight.pos.x), py = toY(flight.pos.z);
  const a = (flight.heading * Math.PI) / 180;
  const ux = Math.sin(a), uy = -Math.cos(a); // tip direction (canvas coords)
  ctx.fillStyle = '#ff5533';
  ctx.beginPath();
  ctx.moveTo(px + ux * 10, py + uy * 10);
  ctx.lineTo(px - ux * 6 + Math.cos(a) * 6.5, py - uy * 6 + Math.sin(a) * 6.5);
  ctx.lineTo(px - ux * 6 - Math.cos(a) * 6.5, py - uy * 6 - Math.sin(a) * 6.5);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5; ctx.stroke();
}

let lastMessage = '';
export function updateHud(els, flight, run, traffic, score) {
  const $ = (id) => document.getElementById(id);
  $('g-alt').textContent = altitudeFt(flight).toLocaleString('en-US');
  $('g-spd').textContent = speedKts(flight);
  $('g-hdg').textContent = String(Math.round(flight.heading)).padStart(3, '0') + '°';
  $('g-vs').textContent = Math.round(flight.verticalSpeed * 196.85);
  $('g-thr').textContent = Math.round(flight.throttle * 100) + '%';
  $('g-fuel').textContent = Math.round(flight.fuel) + '%';
  $('g-dmg').textContent = Math.round(flight.damage) + '%';
  $('bar-fuel').style.width = Math.max(0, flight.fuel) + '%';
  $('bar-fuel').style.background = flight.fuel < 25 ? '#ff5533' : '#39ff88';
  $('bar-dmg').style.width = Math.min(100, flight.damage) + '%';
  $('bar-dmg').style.background = flight.damage > 50 ? '#ff5533' : '#ffaa22';
  $('mission-name').textContent = `MISSION ${run.mission.num} — ${run.mission.name.toUpperCase()}`;
  $('mission-stage').textContent = stageLabel(run);
  const target = currentTarget(run);
  $('mission-objective').textContent = run.result === 'complete'
    ? `COMPLETE — score ${run.score} · standing ${standingFor(run.score)}`
    : run.result
      ? run.result.toUpperCase() + ' — press R to fly again'
      : target
        ? `Next ring ${Math.round(Math.hypot(flight.pos.x - target.x, flight.pos.y - target.y, flight.pos.z - target.z))} m ahead`
        : run.stage > run.rings.length
          ? `Land at ${run.mission.landing === 'coral' ? 'Coral Strip' : 'Ember Field'} — gentle touchdown, wings level`
          : 'Take off — rotate at 55 kt';
  $('atc-tower').textContent = `${run.tower.name} · ${run.tower.freq}`;
  $('atc-message').textContent = run.message;
  $('score-line').textContent = `SCORE ${run.score} · ${standingFor(run.score)} · RINGS ${run.ringsPassed}/${run.rings.length}`;
  drawHorizon($('horizon'), flight);
  drawMinimap($('minimap'), flight, run, traffic);
}

export function showCenterMessage(text, ms = 4200) {
  const el = document.getElementById('center-message');
  if (!el) return;
  el.textContent = text;
  el.style.opacity = '1';
  clearTimeout(el._t);
  el._t = setTimeout(() => { el.style.opacity = '0'; }, ms);
}

export function showTitleScreen(missions, onPick) {
  const list = document.getElementById('mission-list');
  list.innerHTML = missions.map((m) => `
    <button class="mission-btn" data-id="${m.id}">
      <b>${m.num}. ${m.name}</b>
      <span>${m.briefing}</span>
      <em>${m.rings.length} rings · ${m.landing === 'coral' ? 'land Coral Strip' : 'land Ember Field'}</em>
    </button>`).join('');
  for (const btn of list.querySelectorAll('.mission-btn')) {
    btn.addEventListener('click', () => onPick(btn.dataset.id));
  }
  document.getElementById('title-screen').style.display = 'block';
}

export function hideTitleScreen() {
  document.getElementById('title-screen').style.display = 'none';
}
