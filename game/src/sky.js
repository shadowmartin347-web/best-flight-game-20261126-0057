// Sky: sun, moon, stars, drifting clouds and the day-night cycle.
import * as THREE from 'three';
import { skyPalette } from './config.js';
import { mulberry32, range } from './random.js';

export function buildSky(scene) {
  const sky = {};
  // Sky dome: big sphere, BackSide, colour set per time of day.
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(2600, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0x7fb2e5, side: THREE.BackSide, fog: false }),
  );
  dome.name = 'skyDome';
  scene.add(dome);
  sky.dome = dome;

  // Sun disc + moon disc (one of them is lit depending on the hour).
  const sun = new THREE.Mesh(new THREE.CircleGeometry(70, 32), new THREE.MeshBasicMaterial({ color: 0xfff2c0, fog: false }));
  sun.name = 'sunDisc';
  scene.add(sun);
  sky.sun = sun;
  const moon = new THREE.Mesh(new THREE.CircleGeometry(42, 32), new THREE.MeshBasicMaterial({ color: 0xdde6f5, fog: false }));
  moon.name = 'moonDisc';
  scene.add(moon);
  sky.moon = moon;

  // Stars: points on the dome, faded in at night.
  const starGeo = new THREE.BufferGeometry();
  const rng = mulberry32(7);
  const starPos = new Float32Array(420 * 3);
  for (let i = 0; i < 420; i++) {
    const a = rng() * Math.PI * 2;
    const e = 0.15 + rng() * 1.3;
    const r = 2400;
    starPos[i * 3] = Math.cos(a) * Math.cos(e) * r;
    starPos[i * 3 + 1] = Math.sin(e) * r;
    starPos[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r;
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 4, sizeAttenuation: false, fog: false, transparent: true, opacity: 0 }));
  stars.name = 'stars';
  scene.add(stars);
  sky.stars = stars;

  // Clouds: flattened white blobs drifting slowly. Unlit (MeshBasic) so
  // they read as clouds, not rocks; tinted per time of day in applyTimeOfDay.
  const cloudGroup = new THREE.Group();
  cloudGroup.name = 'clouds';
  const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 });
  sky.cloudMat = cloudMat;
  const crng = mulberry32(31);
  sky.clouds = [];
  for (let i = 0; i < 42; i++) {
    const puffs = new THREE.Group();
    const n = 3 + Math.floor(crng() * 3);
    for (let j = 0; j < n; j++) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(14 + crng() * 16, 10, 8), cloudMat);
      s.position.set((crng() - 0.5) * 70, (crng() - 0.5) * 8, (crng() - 0.5) * 30);
      s.scale.y = 0.45;
      puffs.add(s);
    }
    puffs.position.set((crng() - 0.5) * 2400, 150 + crng() * 160, (crng() - 0.5) * 2400);
    puffs.userData.drift = 1.5 + crng() * 2.5;
    cloudGroup.add(puffs);
    sky.clouds.push(puffs);
  }
  scene.add(cloudGroup);

  // Lights: one directional sun + hemisphere fill.
  const sunLight = new THREE.DirectionalLight(0xfff2d8, 1.6);
  sunLight.name = 'sunLight';
  scene.add(sunLight);
  sky.sunLight = sunLight;
  const hemi = new THREE.HemisphereLight(0xbfd9ff, 0x3a5a3a, 0.9);
  hemi.name = 'hemiLight';
  scene.add(hemi);
  sky.hemi = hemi;
  return sky;
}

// Place sun/moon/lights for an hour of day; follow the camera so the dome
// never clips. hour: 0..24. Returns the palette used.
export function applyTimeOfDay(sky, scene, hour, cameraPos) {
  const pal = skyPalette(hour);
  sky.dome.material.color.setHex(pal.sky);
  sky.dome.position.copy(cameraPos);
  scene.fog = scene.fog || new THREE.Fog(pal.fog, 500, 2600);
  scene.fog.color.setHex(pal.fog);
  const sunAngle = ((hour - 6) / 12) * Math.PI; // 06:00 east horizon -> 18:00 west
  const sunDir = new THREE.Vector3(Math.cos(sunAngle), Math.sin(sunAngle), 0.35).normalize();
  const night = hour >= 20.5 || hour < 5.5;
  sky.sun.position.copy(cameraPos).addScaledVector(sunDir, 2300);
  sky.sun.lookAt(cameraPos);
  sky.sun.visible = !night && sunDir.y > -0.05;
  const moonDir = sunDir.clone().multiplyScalar(-1);
  sky.moon.position.copy(cameraPos).addScaledVector(moonDir, 2300);
  sky.moon.lookAt(cameraPos);
  sky.moon.visible = night;
  sky.stars.material.opacity = night ? 0.9 : 0;
  sky.stars.position.copy(cameraPos);
  const intensity = night ? 0.25 : (hour >= 17.2 && hour < 19.3 ? 1.1 : 1.6);
  sky.sunLight.intensity = intensity;
  sky.sunLight.color.setHex(pal.sun);
  sky.sunLight.position.copy(cameraPos).addScaledVector(sunDir, 800);
  sky.sunLight.target.position.copy(cameraPos);
  sky.sunLight.target.updateMatrixWorld();
  sky.hemi.color.setHex(pal.hemi);
  sky.hemi.intensity = night ? 0.35 : 0.9;
  sky.cloudMat.color.setHex(night ? 0x4a5a78 : (hour >= 17.2 && hour < 19.3 ? 0xffd9b0 : 0xffffff));
  return pal;
}

export function driftClouds(sky, dt, time) {
  for (const c of sky.clouds) {
    c.position.x += c.userData.drift * dt;
    if (c.position.x > 1300) c.position.x = -1300;
  }
}

export { range };
