// Deterministic screenshot staging: ?shot=<name>&seed=1 freezes the world
// in a fixed, fully-lit state so every render is reproducible.
import * as THREE from 'three';
import { groundHeight } from './terrain.js';

export const SHOTS = {
  takeoff: {
    mission: 'first-flight',
    timeOfDay: 17.85,
    camera: 'chase',
    // On the runway, throttled up, nose on the centreline at golden hour.
    place: (flight, run) => {
      flight.pos.set(0, groundHeight(0, 470) + 2.6, 470);
      flight.heading = 0; flight.pitch = 4; flight.roll = 0;
      flight.speed = 30; flight.throttle = 1; flight.airborne = false;
      flight.fuel = 96; flight.damage = 0;
      run.stage = 0;
      run.message = 'Ember Tower: cleared for takeoff, runway 36. Wind calm, golden hour over the bay.';
    },
  },
  rings: {
    mission: 'island-hop',
    timeOfDay: 11.5,
    camera: 'chase',
    // Banked through ring 3 over the volcano slope, midday sun.
    // Staged on the approach path (from ring 2), so the ring faces the camera.
    place: (flight, run) => {
      const ring = run.rings[2];
      flight.pos.set(48, ring.y + 6, -249);
      flight.heading = 98; flight.pitch = 2; flight.roll = -15;
      flight.speed = 62; flight.throttle = 0.82; flight.airborne = true;
      flight.fuel = 71; flight.damage = 0;
      run.stage = 3;
      run.rings[0].passed = true; run.rings[1].passed = true;
      run.ringsPassed = 2; run.score = 600;
      run.message = 'Harborlight Tower: ring 2 clean, +250. Ring 3 ahead over the volcano — watch the ridge.';
    },
  },
  night: {
    mission: 'night-mail',
    timeOfDay: 21.25,
    camera: 'cockpit',
    // Night mail run, instruments lit, ring glow ahead through the clouds.
    // Staged on the approach path (from ring 1), so the ring sits centred ahead.
    place: (flight, run) => {
      const ring = run.rings[1];
      flight.pos.set(-306, ring.y + 4, -51);
      flight.heading = 313; flight.pitch = 1; flight.roll = 6;
      flight.speed = 58; flight.throttle = 0.75; flight.airborne = true;
      flight.fuel = 58; flight.damage = 4;
      run.stage = 2;
      run.rings[0].passed = true;
      run.ringsPassed = 1; run.score = 350;
      run.message = 'Ember Tower: Night Mail, ring 1 clean. Instruments are your eyes now — ring 2 dead ahead.';
    },
  },
  finale: {
    mission: 'golden-tour',
    timeOfDay: 18.4,
    camera: 'chase',
    // Final approach to Coral Strip over the beach at sunset, gear down.
    place: (flight, run) => {
      flight.pos.set(-790, groundHeight(-640, -420) + 42, -420);
      flight.heading = 90; flight.pitch = -4; flight.roll = 0;
      flight.speed = 34; flight.throttle = 0.32; flight.airborne = true;
      flight.fuel = 34; flight.damage = 0; flight.flaps = true;
      run.stage = 7;
      for (const r of run.rings) r.passed = true;
      run.ringsPassed = 6; run.score = 1600;
      run.message = 'Coral Tower: Golden Tour, all six rings — beautiful. Coral Strip is yours, winds calm, gear down.';
    },
  },
};

export function parseShotQuery(search) {
  const params = new URLSearchParams(search);
  const shot = params.get('shot');
  if (!shot || !SHOTS[shot]) return null;
  return { name: shot, seed: Number(params.get('seed') || 1), def: SHOTS[shot] };
}

// Step the world a fixed number of frames from the staged state so the
// aircraft, traffic and clouds settle identically every run.
export function settleWorld(step, frames, dt) {
  for (let i = 0; i < frames; i++) step(dt);
}
