// Ember Coast Flight — bootstrap, game loop, cameras, input, rings.
// Play: W/S throttle, arrows pitch/bank, Q/E rudder, F flaps, C camera,
// 1-4 mission, P pause, R restart. Shot mode: ?shot=<name>&seed=1.
import * as THREE from 'three';
import { MISSIONS } from './config.js';
import { groundHeight, buildTerrain, stripAt } from './terrain.js';
import { buildPlayerAircraft, drawInstrumentPanel } from './aircraft.js';
import { buildSky, applyTimeOfDay, driftClouds } from './sky.js';
import { createFlightState, stepFlight, landingVerdict, speedKts } from './flight.js';
import { buildTraffic, stepTraffic, trafficSnapshot } from './traffic.js';
import { missionById, createMissionRun, updateMission, finishLanding } from './missions.js';
import { buildHud, updateHud, showCenterMessage, showTitleScreen, hideTitleScreen } from './hud.js';
import { createAudio } from './audio.js';
import { parseShotQuery, settleWorld } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shot = parseShotQuery(window.location.search);
const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(shot ? 1 : Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x7fb2e5);
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.5, 6000);

const sky = buildSky(scene);
buildTerrain(scene);
const traffic = buildTraffic(scene);
const plane = buildPlayerAircraft();
scene.add(plane);

buildHud();
const audio = createAudio();

// Rings: gold torus markers floating over the island.
const ringGroup = new THREE.Group();
ringGroup.name = 'rings';
scene.add(ringGroup);
let ringMeshes = [];
function rebuildRings(run) {
  for (const m of ringMeshes) ringGroup.remove(m);
  // Each ring faces the direction the pilot flies in from (previous ring,
  // or the mission start for ring 1), so it reads as a gate, never edge-on.
  let prev = { x: run.mission.start.x, z: run.mission.start.z };
  ringMeshes = run.rings.map((ring, i) => {
    const mesh = new THREE.Mesh(
      new THREE.TorusGeometry(ring.radius, 1.6, 10, 40),
      new THREE.MeshBasicMaterial({ color: 0xffc832 }),
    );
    mesh.position.set(ring.x, ring.y, ring.z);
    mesh.rotation.y = Math.atan2(ring.x - prev.x, ring.z - prev.z);
    mesh.name = 'ring-' + (i + 1);
    ringGroup.add(mesh);
    prev = ring;
    return mesh;
  });
}

// Landing beacon: a lit windsock + beacon light at the active strip.
const beacon = new THREE.Mesh(new THREE.SphereGeometry(2.2, 10, 10), new THREE.MeshBasicMaterial({ color: 0x39ff88 }));
beacon.name = 'landingBeacon';
scene.add(beacon);

let mission = missionById(shot ? shot.def.mission : 'first-flight');
let run = createMissionRun(mission);
let flight = createFlightState(mission);
let timeOfDay = mission.timeOfDay;
let cameraMode = shot ? shot.def.camera : 'chase';
let paused = false;
let started = !!shot;
let panelTimer = 0;
let landingChecked = false;

rebuildRings(run);

const input = { pitch: 0, roll: 0, rudder: 0, throttleUp: false, throttleDown: false };
const keys = new Set();
window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'KeyC') { cameraMode = cameraMode === 'chase' ? 'cockpit' : 'chase'; }
  if (e.code === 'KeyF') { flight.flaps = !flight.flaps; showCenterMessage(flight.flaps ? 'Flaps down — slower, steadier.' : 'Flaps up.'); }
  if (e.code === 'KeyP') { paused = !paused; showCenterMessage(paused ? 'Paused — press P to fly on.' : 'Flying.'); }
  if (e.code === 'KeyR') restartMission();
  if (e.code.startsWith('Digit')) {
    const n = Number(e.code.slice(5));
    if (n >= 1 && n <= 4) startMission(MISSIONS[n - 1].id);
  }
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('pointerdown', () => { audio.start(); });
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

function startMission(id) {
  mission = missionById(id);
  run = createMissionRun(mission);
  flight = createFlightState(mission);
  timeOfDay = mission.timeOfDay;
  landingChecked = false;
  rebuildRings(run);
  hideTitleScreen();
  started = true;
  paused = false;
  audio.start();
  showCenterMessage(`${mission.name} — ${mission.briefing}`, 6000);
}

function restartMission() {
  startMission(mission.id);
}

function readInput() {
  input.pitch = (keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0);
  input.roll = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0);
  input.rudder = (keys.has('KeyE') ? 1 : 0) - (keys.has('KeyQ') ? 1 : 0);
  input.throttleUp = keys.has('KeyW');
  input.throttleDown = keys.has('KeyS');
}

function placeCamera(dt) {
  const h = (flight.heading * Math.PI) / 180;
  const p = (flight.pitch * Math.PI) / 180;
  const r = (flight.roll * Math.PI) / 180;
  const fwd = new THREE.Vector3(Math.sin(h) * Math.cos(p), Math.sin(p), -Math.cos(h) * Math.cos(p));
  const up = new THREE.Vector3(Math.sin(r) * Math.cos(h), Math.cos(r), -Math.sin(r) * Math.cos(h));
  if (cameraMode === 'cockpit') {
    // Pilot's eye: just behind the canopy line, high enough to see the nose
    // and the lit instrument panel below it. The canopy itself is hidden
    // in cockpit view (it would fill the frame from inside).
    const eye = flight.pos.clone().addScaledVector(fwd, 0.2).add(new THREE.Vector3(0, 1.1, 0));
    camera.position.copy(eye);
    camera.up.set(0, 1, 0);
    camera.lookAt(eye.clone().addScaledVector(fwd, 60).add(new THREE.Vector3(0, -3.0, 0)));
  } else {
    const desired = flight.pos.clone().addScaledVector(fwd, -15).add(new THREE.Vector3(0, 5.2, 0));
    camera.position.lerp(desired, Math.min(1, dt * 5));
    camera.up.copy(up);
    camera.lookAt(flight.pos.clone().addScaledVector(fwd, 26));
  }
}

function updatePlaneMesh() {
  plane.position.copy(flight.pos);
  plane.rotation.order = 'YXZ';
  plane.rotation.y = (-flight.heading * Math.PI) / 180;
  plane.rotation.x = (flight.pitch * Math.PI) / 180;
  plane.rotation.z = (-flight.roll * Math.PI) / 180;
  // The canopy would fill the frame from the pilot's seat: hide it in
  // cockpit view, show it in chase view.
  const canopy = plane.getObjectByName('canopy');
  if (canopy) canopy.visible = cameraMode !== 'cockpit';
  const prop = plane.getObjectByName('propeller');
  if (prop) prop.rotation.z += flight.throttle * 0.9;
  // Landing gear tucks away once airborne and fast.
  const gearVisible = !flight.airborne || flight.speed < 40;
  plane.children.forEach((c) => { if (c.geometry && c.geometry.type === 'CylinderGeometry' && c.position.y < -1) c.visible = gearVisible; });
}

function updateRings(time) {
  ringMeshes.forEach((mesh, i) => {
    const ring = run.rings[i];
    mesh.material.color.setHex(ring.passed ? 0x39ff88 : 0xffc832);
    mesh.scale.setScalar(ring.passed ? 0.6 : 1);
  });
  const strip = stripAt(run.mission.landing);
  beacon.position.set(strip.x, groundHeight(strip.x, strip.z) + 14, strip.z);
  beacon.material.color.setHex(Math.floor(time * 2) % 2 === 0 ? 0x39ff88 : 0xffffff);
}

let last = performance.now();
let frames = 0;
let shotReady = false;

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
  last = now;
  if (!started || paused) {
    renderer.render(scene, camera);
    return;
  }
  if (!shot) timeOfDay = (timeOfDay + dt / 240) % 24; // slow day-night cycle
  readInput();
  stepFlight(flight, input, dt);
  const events = updateMission(run, flight, dt);
  for (const ev of events) {
    run.message = ev;
    showCenterMessage(ev, 5000);
  }
  // Landing: when the mission is on its final stage, a gentle touchdown
  // on the strip completes it.
  if (!run.result && run.stage === run.rings.length + 1 && !flight.airborne && flight.speed < 34) {
    const verdict = landingVerdict(flight, run.mission.landing);
    if (verdict && !landingChecked) {
      landingChecked = true;
      flight.landed = true;
      const result = finishLanding(run, flight, verdict);
      showCenterMessage(`TOUCHDOWN — landing quality ${verdict.quality}/100. Score ${result.total} · ${result.standing}`, 8000);
      run.message = `${run.tower.name}: welcome home. Landing ${verdict.quality}/100 — score ${result.total}.`;
    }
  }
  if (flight.crashed && !run.result) updateMission(run, flight, dt);
  stepTraffic(traffic, dt, flight.time);
  driftClouds(sky, dt, flight.time);
  applyTimeOfDay(sky, scene, timeOfDay, camera.position);
  updatePlaneMesh();
  updateRings(flight.time);
  placeCamera(dt);
  panelTimer += dt;
  if (panelTimer > 0.25) {
    panelTimer = 0;
    drawInstrumentPanel(plane, {
      altFt: Math.max(0, Math.round((flight.pos.y - groundHeight(flight.pos.x, flight.pos.z)) * 3.28084)),
      speedKts: speedKts(flight),
      headingDeg: flight.heading,
    });
  }
  updateHud(null, flight, run, trafficSnapshot(traffic), run.score);
  audio.update(flight.throttle, speedKts(flight), flight.airborne);
  renderer.render(scene, camera);
  frames++;
  if (shot && !shotReady && frames >= 3) {
    shotReady = true;
    window.__shotReady = true;
  }
}

// Shot staging: freeze the world in its staged state, settle, then render.
// The live frame loop NEVER runs in shot mode, so the capture is exactly
// the staged state and reproduces byte for byte on a second run.
if (shot) {
  hideTitleScreen();
  started = true;
  shot.def.place(flight, run);
  rebuildRings(run);
  timeOfDay = shot.def.timeOfDay;
  cameraMode = shot.def.camera;
  settleWorld((dt) => {
    stepTraffic(traffic, dt, 12);
    driftClouds(sky, dt, 12);
    applyTimeOfDay(sky, scene, timeOfDay, camera.position);
    updatePlaneMesh();
    updateRings(12);
    placeCamera(1);
    drawInstrumentPanel(plane, {
      altFt: Math.max(0, Math.round((flight.pos.y - groundHeight(flight.pos.x, flight.pos.z)) * 3.28084)),
      speedKts: speedKts(flight),
      headingDeg: flight.heading,
    });
    updateHud(null, flight, run, trafficSnapshot(traffic), run.score);
    renderer.render(scene, camera);
  }, 24, 1 / 60);
  window.__shotReady = true;
} else {
  showTitleScreen(MISSIONS, (id) => startMission(id));
  // Title backdrop: park the camera over the bay at golden hour.
  timeOfDay = 17.85;
  flight.pos.set(-260, 190, 620);
  flight.heading = 25; flight.pitch = -4; flight.roll = 0;
  flight.speed = 0; flight.throttle = 0;
  applyTimeOfDay(sky, scene, timeOfDay, camera.position);
  updatePlaneMesh();
  camera.position.set(-260, 200, 700);
  camera.lookAt(0, 40, 200);
  requestAnimationFrame(frame);
}
window.__game = {
  get flight() { return flight; },
  get run() { return run; },
  startMission,
  restartMission,
};
