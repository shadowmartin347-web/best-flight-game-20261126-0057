// Missions: staged objectives, rings, scoring and standings.
// A mission is a list of stages: TAKEOFF, then one RING per ring, then LAND.
import { MISSIONS, TOWERS, standingFor } from './config.js';
import { groundHeight } from './terrain.js';

export function missionById(id) {
  return MISSIONS.find((m) => m.id === id) || MISSIONS[0];
}

export function createMissionRun(mission) {
  const rings = mission.rings.map(([x, z, alt]) => ({
    x, z, y: groundHeight(x, z) + alt, radius: 26, passed: false,
  }));
  return {
    mission,
    stage: 0, // 0 = takeoff, 1..N = rings, N+1 = land
    rings,
    score: 0,
    ringsPassed: 0,
    startedAt: 0,
    finishedAt: null,
    result: null, // 'complete' | 'crashed' | 'out-of-fuel'
    message: `Cleared for takeoff, runway ${mission.landing === 'coral' ? 'Coral Strip' : 'Ember Field'}. ${TOWERS[mission.tower].name} ${TOWERS[mission.tower].freq}.`,
    tower: TOWERS[mission.tower],
  };
}

export function stageLabel(run) {
  const n = run.rings.length;
  if (run.stage === 0) return 'STAGE 1/' + (n + 2) + ' — TAKEOFF';
  if (run.stage <= n) return `STAGE ${run.stage + 1}/${n + 2} — RING ${run.stage}/${n}`;
  return `STAGE ${n + 2}/${n + 2} — LAND AT ${run.mission.landing === 'coral' ? 'CORAL STRIP' : 'EMBER FIELD'}`;
}

export function currentTarget(run) {
  if (run.stage === 0) return null;
  if (run.stage <= run.rings.length) return run.rings[run.stage - 1];
  return null;
}

// Advance the mission from the flight state. Returns event strings for the HUD.
export function updateMission(run, flight, dt) {
  const events = [];
  const n = run.rings.length;
  if (run.result) return events;
  if (flight.crashed) {
    run.result = 'crashed';
    run.finishedAt = flight.time;
    events.push('MAYDAY — aircraft down. Mission failed. Press R to fly again.');
    return events;
  }
  if (flight.fuel <= 0 && !flight.airborne && flight.speed < 2) {
    run.result = 'out-of-fuel';
    run.finishedAt = flight.time;
    events.push('Fuel exhausted on the ground. Mission failed. Press R to fly again.');
    return events;
  }
  if (run.stage === 0 && flight.airborne) {
    run.stage = 1;
    run.score += 100;
    events.push('Airborne! ' + run.tower.name + ': climb and fly ring 1 of ' + n + '.');
    return events;
  }
  if (run.stage >= 1 && run.stage <= n) {
    const ring = run.rings[run.stage - 1];
    const dx = flight.pos.x - ring.x, dy = flight.pos.y - ring.y, dz = flight.pos.z - ring.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dist < ring.radius) {
      ring.passed = true;
      run.ringsPassed++;
      run.score += 250;
      run.stage++;
      if (run.stage <= n) {
        events.push(`Ring ${run.ringsPassed} of ${n} — clean! +250. Next ring ahead, ${run.tower.name}.`);
      } else {
        events.push(`All ${n} rings — beautiful flying! +250. Now land at ${run.mission.landing === 'coral' ? 'Coral Strip' : 'Ember Field'}.`);
      }
    }
    return events;
  }
  return events;
}

export function finishLanding(run, flight, verdict) {
  if (run.result) return null;
  run.result = 'complete';
  run.finishedAt = flight.time;
  const timeBonus = Math.max(0, 600 - Math.round(flight.time)) ;
  const landingPoints = verdict.quality * 5;
  const fuelBonus = Math.round(flight.fuel * 2);
  run.score += landingPoints + timeBonus + fuelBonus;
  return {
    quality: verdict.quality,
    landingPoints,
    timeBonus,
    fuelBonus,
    total: run.score,
    standing: standingFor(run.score),
  };
}
