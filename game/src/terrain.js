// Terrain: analytic heightfield shared by the mesh and the flight model,
// so what you see is exactly what you land on.
import * as THREE from 'three';
import { WORLD } from './config.js';
import { makeNoise2D, mulberry32, range } from './random.js';

const noise = makeNoise2D(20261126);
const noise2 = makeNoise2D(77);

function gauss(x, z, cx, cz, r) {
  const dx = (x - cx) / r, dz = (z - cz) / r;
  return Math.exp(-(dx * dx + dz * dz));
}

function stripBlend(x, z, strip) {
  // 1 inside the runway rectangle, fading to 0 outside it.
  const c = Math.cos((strip.heading * Math.PI) / 180);
  const s = Math.sin((strip.heading * Math.PI) / 180);
  const dx = x - strip.x, dz = z - strip.z;
  const along = dx * s + dz * c; // runway axis
  const across = dx * c - dz * s;
  const hl = strip.length / 2 + 40, hw = strip.width / 2 + 36;
  if (Math.abs(along) > hl || Math.abs(across) > hw) return 0;
  const fa = Math.max(0, 1 - (Math.abs(along) - strip.length / 2) / 40);
  const fb = Math.max(0, 1 - (Math.abs(across) - strip.width / 2) / 36);
  return Math.min(fa, fb);
}

function cityBlend(x, z) {
  const dx = x - WORLD.city.x, dz = z - WORLD.city.z;
  const d = Math.sqrt(dx * dx + dz * dz);
  if (d > WORLD.city.radius + 40) return 0;
  return Math.max(0, 1 - (d - WORLD.city.radius) / 40);
}

export function groundHeight(x, z) {
  const r = Math.sqrt(x * x + z * z);
  // Main island dome + rolling hills.
  let h = 46 * gauss(x, z, 0, 0, 620);
  h += 14 * gauss(x, z, -420, 260, 300);
  h += 10 * noise(x / 260, z / 260);
  h += 4 * noise2(x / 90, z / 90);
  // Volcano cone on top of the dome.
  const vd = Math.sqrt((x - WORLD.volcano.x) ** 2 + (z - WORLD.volcano.z) ** 2);
  const cone = Math.max(0, 1 - vd / WORLD.volcano.radius);
  h += WORLD.volcano.height * cone * cone;
  // Crater dip.
  h -= 26 * gauss(x, z, WORLD.volcano.x, WORLD.volcano.z, 42);
  // Beach ring: flatten toward sea level at the island edge.
  const edge = Math.max(0, (r - 780) / 220);
  h *= Math.max(0, 1 - edge * edge);
  // Flatten runways and the city pad onto the terrain.
  const ember = stripBlend(x, z, WORLD.emberField);
  if (ember > 0) h = h * (1 - ember) + 8 * ember;
  const coral = stripBlend(x, z, WORLD.coralStrip);
  if (coral > 0) h = h * (1 - coral) + 6 * coral;
  const city = cityBlend(x, z);
  if (city > 0) h = h * (1 - city) + WORLD.city.padHeight * city;
  return Math.max(h, -6);
}

function colorFor(h, x, z) {
  // Sand, grass, rock, snow — by height, with a little noise variation.
  const n = noise(x / 70, z / 70) * 0.06;
  if (h < 2.5) return [0.86 + n, 0.78 + n, 0.58 + n]; // sand
  if (h < 26) return [0.32 + n, 0.55 + n, 0.26 + n]; // grass
  if (h < 70) return [0.42 + n, 0.48 + n, 0.30 + n]; // scrub
  if (h < 130) return [0.45 + n, 0.40 + n, 0.36 + n]; // rock
  return [0.92 + n, 0.90 + n, 0.88 + n]; // snow / ash
}

export function buildTerrain(scene) {
  const group = new THREE.Group();
  group.name = 'terrain';

  // Heightfield mesh, 160x160 segments over a 2400m square.
  const size = 2400, seg = 160;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = groundHeight(x, z);
    pos.setY(i, h);
    const c = colorFor(h, x, z);
    colors[i * 3] = c[0]; colors[i * 3 + 1] = c[1]; colors[i * 3 + 2] = c[2];
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const land = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  land.name = 'island';
  group.add(land);

  // Sea plane.
  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(6000, 6000),
    new THREE.MeshLambertMaterial({ color: 0x1e6f9e, transparent: true, opacity: 0.94 }),
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = 0;
  sea.name = 'sea';
  group.add(sea);

  // Volcano crater glow (emissive disc, visible at night).
  const crater = new THREE.Mesh(
    new THREE.CircleGeometry(30, 24),
    new THREE.MeshBasicMaterial({ color: 0xff5a1e }),
  );
  crater.rotation.x = -Math.PI / 2;
  crater.position.set(WORLD.volcano.x, groundHeight(WORLD.volcano.x, WORLD.volcano.z) + 1.5, WORLD.volcano.z);
  crater.name = 'craterGlow';
  group.add(crater);

  group.add(buildRunway(WORLD.emberField, 'EMBER FIELD'));
  group.add(buildRunway(WORLD.coralStrip, 'CORAL STRIP'));
  group.add(buildCity(scene));
  group.add(buildLighthouse());
  group.add(buildTrees());
  scene.add(group);
  return group;
}

function buildRunway(strip, label) {
  const g = new THREE.Group();
  g.name = label;
  const h = groundHeight(strip.x, strip.z);
  const mat = new THREE.MeshLambertMaterial({ color: 0x2b2f36 });
  const slab = new THREE.Mesh(new THREE.PlaneGeometry(strip.width, strip.length), mat);
  slab.rotation.x = -Math.PI / 2;
  slab.rotation.z = (strip.heading * Math.PI) / 180;
  slab.position.set(strip.x, h + 0.35, strip.z);
  g.add(slab);
  // Centreline dashes.
  const dashMat = new THREE.MeshBasicMaterial({ color: 0xf5f5f5 });
  const n = Math.floor(strip.length / 40);
  for (let i = 0; i < n; i++) {
    const d = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 16), dashMat);
    d.rotation.x = -Math.PI / 2;
    d.rotation.z = (strip.heading * Math.PI) / 180;
    const along = -strip.length / 2 + 20 + i * 40;
    const s = Math.sin((strip.heading * Math.PI) / 180);
    const c = Math.cos((strip.heading * Math.PI) / 180);
    d.position.set(strip.x + along * s, h + 0.5, strip.z + along * c);
    g.add(d);
  }
  // Threshold lights: green at the landing end, red at the far end.
  const mkLights = (along, color) => {
    const m = new THREE.MeshBasicMaterial({ color });
    for (const off of [-strip.width / 2 + 2, -strip.width / 4, strip.width / 4, strip.width / 2 - 2]) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(1.1, 8, 8), m);
      const s = Math.sin((strip.heading * Math.PI) / 180);
      const c = Math.cos((strip.heading * Math.PI) / 180);
      b.position.set(strip.x + along * s + off * c, h + 1, strip.z + along * c - off * s);
      g.add(b);
    }
  };
  mkLights(strip.length / 2 - 4, 0x22ff66);
  mkLights(-strip.length / 2 + 4, 0xff2222);
  return g;
}

function buildCity(scene) {
  const g = new THREE.Group();
  g.name = 'harborlightCity';
  const rng = mulberry32(4242);
  const winMat = new THREE.MeshLambertMaterial({ color: 0x3a4a5e, emissive: 0xffc861, emissiveIntensity: 0.55 });
  const roofMat = new THREE.MeshLambertMaterial({ color: 0x8a5a3c });
  const wallColors = [0xd8cdb8, 0xb8c4d0, 0xc8b8a0, 0xa8b8c8, 0xe0d8c8];
  for (let i = 0; i < 46; i++) {
    const a = rng() * Math.PI * 2;
    const r = 18 + rng() * (WORLD.city.radius - 30);
    const x = WORLD.city.x + Math.cos(a) * r;
    const z = WORLD.city.z + Math.sin(a) * r;
    const w = 10 + rng() * 16, d = 10 + rng() * 16, ht = 10 + rng() * rng() * 42;
    const y = groundHeight(x, z);
    const b = new THREE.Mesh(
      new THREE.BoxGeometry(w, ht, d),
      new THREE.MeshLambertMaterial({ color: wallColors[i % wallColors.length] }),
    );
    b.position.set(x, y + ht / 2, z);
    b.rotation.y = rng() * Math.PI;
    g.add(b);
    const win = new THREE.Mesh(new THREE.BoxGeometry(w * 0.7, ht * 0.55, 0.6), winMat);
    win.position.set(x, y + ht / 2, z + d / 2 + 0.1);
    win.rotation.y = b.rotation.y;
    g.add(win);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.72, 4 + rng() * 4, 4), roofMat);
    roof.position.set(x, y + ht + 2, z);
    roof.rotation.y = Math.PI / 4 + b.rotation.y;
    g.add(roof);
  }
  // Harbor pier + control tower.
  const pier = new THREE.Mesh(new THREE.BoxGeometry(12, 2, 150), new THREE.MeshLambertMaterial({ color: 0x6a5a48 }));
  pier.position.set(WORLD.city.x - 120, 1.5, WORLD.city.z + 130);
  g.add(pier);
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(5, 7, 46, 10), new THREE.MeshLambertMaterial({ color: 0xd8d8d8 }));
  tower.position.set(WORLD.city.x + 40, groundHeight(WORLD.city.x + 40, WORLD.city.z - 60) + 23, WORLD.city.z - 60);
  g.add(tower);
  const cab = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 7, 10), new THREE.MeshLambertMaterial({ color: 0x224466, emissive: 0x88bbff, emissiveIntensity: 0.8 }));
  cab.position.set(tower.position.x, tower.position.y + 26, tower.position.z);
  g.add(cab);
  scene.add(g);
  return g;
}

function buildLighthouse() {
  const g = new THREE.Group();
  g.name = 'lighthouse';
  const x = WORLD.lighthouse.x, z = WORLD.lighthouse.z;
  const y = groundHeight(x, z);
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(4, 6, 34, 12),
    new THREE.MeshLambertMaterial({ color: 0xf0ead8 }),
  );
  body.position.set(x, y + 17, z);
  g.add(body);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 4.6, 5, 12), new THREE.MeshLambertMaterial({ color: 0xc0392b }));
  band.position.set(x, y + 22, z);
  g.add(band);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(3.2, 12, 12), new THREE.MeshBasicMaterial({ color: 0xfff2b0 }));
  lamp.position.set(x, y + 36, z);
  lamp.name = 'lighthouseLamp';
  g.add(lamp);
  return g;
}

function buildTrees() {
  const g = new THREE.Group();
  g.name = 'palms';
  const rng = mulberry32(99);
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x7a5a38 });
  const leafMat = new THREE.MeshLambertMaterial({ color: 0x2e7d32 });
  const trunkGeo = new THREE.CylinderGeometry(0.5, 0.8, 7, 6);
  const leafGeo = new THREE.ConeGeometry(3.4, 6, 7);
  for (let i = 0; i < 170; i++) {
    const a = rng() * Math.PI * 2;
    const r = 120 + rng() * 720;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const h = groundHeight(x, z);
    if (h < 3 || h > 40) continue;
    // Keep runways, city and the volcano clear.
    if (stripBlend(x, z, WORLD.emberField) > 0 || stripBlend(x, z, WORLD.coralStrip) > 0) continue;
    if (Math.hypot(x - WORLD.city.x, z - WORLD.city.z) < WORLD.city.radius + 10) continue;
    const t = new THREE.Mesh(trunkGeo, trunkMat);
    t.position.set(x, h + 3.5, z);
    g.add(t);
    const l = new THREE.Mesh(leafGeo, leafMat);
    l.position.set(x, h + 9, z);
    g.add(l);
  }
  return g;
}

// Runway geometry helpers for the flight model.
export function stripAt(name) {
  return name === 'coral' ? WORLD.coralStrip : WORLD.emberField;
}

export function distanceToStripCentre(x, z, strip) {
  const c = Math.cos((strip.heading * Math.PI) / 180);
  const s = Math.sin((strip.heading * Math.PI) / 180);
  const dx = x - strip.x, dz = z - strip.z;
  const along = dx * s + dz * c;
  const across = dx * c - dz * s;
  return { along, across, onStrip: Math.abs(along) <= strip.length / 2 && Math.abs(across) <= strip.width / 2 };
}

export { range };
