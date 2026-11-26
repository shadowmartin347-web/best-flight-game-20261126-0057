// Flight model: arcade physics with real decisions — throttle discipline,
// banked turns, stall, fuel and landing quality.
import * as THREE from 'three';
import { AIRCRAFT } from './config.js';
import { groundHeight, stripAt, distanceToStripCentre } from './terrain.js';

export function createFlightState(mission) {
  const start = mission.start;
  const ground = groundHeight(start.x, start.z);
  return {
    pos: new THREE.Vector3(start.x, ground + AIRCRAFT.gearHeight + 0.4, start.z),
    heading: start.heading, // degrees, 0 = north (-Z), clockwise
    pitch: 0, // degrees, + = nose up
    roll: 0, // degrees, + = bank right
    speed: 0, // m/s along the nose
    throttle: 0,
    fuel: AIRCRAFT.fuelCapacity,
    damage: 0,
    airborne: false,
    landed: false,
    crashed: false,
    verticalSpeed: 0,
    time: 0,
    gearDown: true,
    flaps: false,
    distanceFlown: 0,
  };
}

function forwardVector(headingDeg, pitchDeg) {
  const h = (headingDeg * Math.PI) / 180;
  const p = (pitchDeg * Math.PI) / 180;
  // Heading is clockwise from north (-Z): 0 = north, 90 = east, 180 = south.
  return new THREE.Vector3(Math.sin(h) * Math.cos(p), Math.sin(p), -Math.cos(h) * Math.cos(p));
}

export function stepFlight(state, input, dt) {
  if (state.crashed || state.landed) return state;
  state.time += dt;
  const ground = groundHeight(state.pos.x, state.pos.z);
  const onGround = state.pos.y <= ground + AIRCRAFT.gearHeight + 0.05;

  // Throttle: W/S, eased toward the target.
  const targetThrottle = input.throttleUp ? 1 : input.throttleDown ? 0 : state.throttle;
  state.throttle += (targetThrottle - state.throttle) * Math.min(1, dt * 1.6);
  if (input.throttleUp) state.throttle = Math.min(1, state.throttle + dt * 0.55);
  if (input.throttleDown) state.throttle = Math.max(0, state.throttle - dt * 0.7);

  // Attitude: pitch and roll follow the stick, authority grows with speed.
  const authority = onGround ? 0.5 : Math.min(1, state.speed / 40 + 0.25);
  const pitchTarget = input.pitch * 22 * authority;
  const rollTarget = input.roll * 52 * authority;
  state.pitch += (pitchTarget - state.pitch) * Math.min(1, dt * 2.2);
  state.roll += (rollTarget - state.roll) * Math.min(1, dt * 2.6);
  // Banked turn: heading follows roll; rudder adds a little direct yaw.
  state.heading += (state.roll * 0.016 + input.rudder * 8) * dt * (state.speed / 40);
  state.heading = (state.heading + 360) % 360;

  // Speed: thrust minus drag; drag rises with the square of speed and with
  // bank; flaps add drag but lower the stall.
  const stall = state.flaps ? AIRCRAFT.stallSpeed * 0.82 : AIRCRAFT.stallSpeed;
  const thrust = state.throttle * 26;
  const drag = 0.0032 * state.speed * state.speed + Math.abs(state.roll) * 0.012 + (state.flaps ? 2.2 : 0);
  state.speed += (thrust - drag) * dt;
  if (state.speed < 0) state.speed = 0;

  // Lift: above stall the nose attitude converts speed into climb.
  const fwd = forwardVector(state.heading, state.pitch);
  let vy = 0;
  if (!onGround) {
    if (state.speed > stall) {
      vy = fwd.y * state.speed * 0.9;
      // Gentle sink when level at low speed, real climb at full power.
      vy += (state.throttle - 0.55) * 6;
    } else {
      // Stalled: the nose drops, the aircraft sinks.
      vy = -9 - (stall - state.speed) * 0.25;
      state.pitch += (-14 - state.pitch) * Math.min(1, dt * 1.2);
    }
  }
  state.verticalSpeed = vy;
  const prevY = state.pos.y;
  state.pos.addScaledVector(fwd, state.speed * dt);
  state.pos.y = prevY + vy * dt;
  state.distanceFlown += state.speed * dt;

  // Fuel: burns with throttle; empty tank means the engine quits.
  state.fuel -= AIRCRAFT.fuelBurn * (0.25 + state.throttle) * dt;
  if (state.fuel <= 0) {
    state.fuel = 0;
    state.throttle = 0;
  }

  // Ground contact.
  const g2 = groundHeight(state.pos.x, state.pos.z);
  if (state.pos.y <= g2 + AIRCRAFT.gearHeight) {
    state.pos.y = g2 + AIRCRAFT.gearHeight;
    const sink = -vy;
    const rough = Math.abs(state.roll) > 22 || Math.abs(state.pitch) > 12;
    if (state.speed > 12 && (sink > 7 || rough)) {
      // Hard arrival: damage, and a violent one ends the flight.
      state.damage += Math.min(60, (sink - 7) * 6 + (rough ? 18 : 0));
      if (state.damage >= 100 || sink > 13) {
        state.crashed = true;
        state.damage = 100;
        return state;
      }
    }
    if (state.speed < 14 && state.airborne) {
      // Touchdown rollout: brake to a stop, nose level.
      state.airborne = false;
      state.speed = Math.max(0, state.speed - 22 * dt);
      state.pitch = 0; state.roll = 0;
    } else if (!state.airborne && state.throttle > 0.5) {
      // Takeoff roll: thrust (integrated above) does the work; the pilot
      // may rotate the nose, but not past 10 degrees on the ground.
      state.pitch = Math.min(state.pitch, 10);
      state.roll *= 0.9;
    } else if (!state.airborne) {
      // Taxiing or rolling to a stop without power.
      state.speed = Math.max(0, state.speed - 8 * dt);
      state.pitch = 0; state.roll *= 0.9;
    } else {
      // Airborne but brushing the ground: keep the nose level, keep speed.
      state.pitch = 0; state.roll *= 0.9;
      state.speed = Math.max(0, state.speed - 8 * dt);
    }
  } else if (state.speed > stall + 4) {
    state.airborne = true;
  }
  return state;
}

// Landing verdict at the named strip: centreline, heading, speed, sink.
export function landingVerdict(state, stripName) {
  const strip = stripAt(stripName);
  const d = distanceToStripCentre(state.pos.x, state.pos.z, strip);
  if (!d.onStrip) return null;
  const headingErr = Math.min(
    Math.abs(state.heading - strip.heading),
    Math.abs(state.heading - strip.heading - 180),
    360 - Math.abs(state.heading - strip.heading),
  );
  const aligned = headingErr < 25 || Math.abs(state.heading - ((strip.heading + 180) % 360)) < 25;
  if (!aligned) return null;
  if (state.speed > 34) return null;
  if (state.verticalSpeed < -6) return null;
  const centre = Math.max(0, 1 - Math.abs(d.across) / (strip.width / 2));
  const speedScore = Math.max(0, 1 - state.speed / 34);
  const quality = Math.round(100 * (0.45 * centre + 0.35 * speedScore + 0.2 * (1 - Math.abs(state.verticalSpeed) / 6)));
  return { quality, centre: Math.round(centre * 100), speed: Math.round(state.speed * 1.94) };
}

export function altitudeFt(state) {
  return Math.max(0, Math.round((state.pos.y - groundHeight(state.pos.x, state.pos.z)) * 3.28084));
}

export function speedKts(state) {
  return Math.round(state.speed * 1.94384);
}
