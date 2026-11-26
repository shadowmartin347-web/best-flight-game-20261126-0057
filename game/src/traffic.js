// AI traffic: three scheduled flights circling the island, with callsigns
// and nav lights, so the sky is alive.
import * as THREE from 'three';
import { buildTrafficAircraft } from './aircraft.js';
import { groundHeight } from './terrain.js';
import { mulberry32 } from './random.js';

const CIRCUITS = [
  { callsign: 'EMBER 12', center: [-150, 60], radius: 420, altitude: 210, speed: 0.055, color: 0xe8e8e8 },
  { callsign: 'CORAL 07', center: [-480, -300], radius: 300, altitude: 165, speed: -0.07, color: 0xd8e8ff },
  { callsign: 'HARBOUR 33', center: [280, 60], radius: 360, altitude: 260, speed: 0.045, color: 0xffe8c8 },
];

export function buildTraffic(scene) {
  const group = new THREE.Group();
  group.name = 'traffic';
  const planes = CIRCUITS.map((c, i) => {
    const mesh = buildTrafficAircraft(c.color);
    mesh.name = 'traffic-' + c.callsign;
    group.add(mesh);
    return { ...c, mesh, angle: (i * 2.1) };
  });
  scene.add(group);
  return { group, planes };
}

export function stepTraffic(traffic, dt, time) {
  for (const p of traffic.planes) {
    p.angle += p.speed * dt;
    const x = p.center[0] + Math.cos(p.angle) * p.radius;
    const z = p.center[1] + Math.sin(p.angle) * p.radius;
    const y = Math.max(p.altitude, groundHeight(x, z) + 60);
    p.mesh.position.set(x, y, z);
    // Face along the direction of travel.
    const nx = p.center[0] + Math.cos(p.angle + 0.05 * Math.sign(p.speed)) * p.radius;
    const nz = p.center[1] + Math.sin(p.angle + 0.05 * Math.sign(p.speed)) * p.radius;
    p.mesh.lookAt(nx, y, nz);
    // Gentle bob.
    p.mesh.position.y += Math.sin(time * 0.7 + p.angle * 3) * 1.5;
  }
}

// Deterministic snapshot for the minimap / HUD traffic list.
export function trafficSnapshot(traffic) {
  return traffic.planes.map((p) => ({
    callsign: p.callsign,
    x: p.mesh.position.x,
    z: p.mesh.position.z,
    altitudeFt: Math.round(p.mesh.position.y * 3.28084),
  }));
}

export { mulberry32 };
