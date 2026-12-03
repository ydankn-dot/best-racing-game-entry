// AI drivers: each follows the racing line, brakes for the corner ahead, and
// stays close to the player — a rubber band keeps the field bunched all race.

import { clamp, wrapAngle } from './rng.js';
import { sampleAt, maxCurveAhead } from './track.js';

/** Fastest speed at which this car can hold a corner of curvature `curve`. */
function turnLimitedSpeed(def, curve) {
  const radius = 1 / curve;
  // The steering the tyres can hold caps the turn rate at speed, as in physics.
  const rate = (v) => Math.min(
    def.turn * (0.15 + 0.85 * Math.min(v / 200, 1)),
    550 / Math.max(v, 80),
  );
  if (40 > rate(40) * radius * 0.95) return 40;
  let lo = 40;
  let hi = def.topSpeed;
  for (let i = 0; i < 20; i += 1) {
    const mid = (lo + hi) / 2;
    if (mid <= rate(mid) * radius * 0.95) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** Fresh AI state for one driver: its line offset and how hard it is pushing. */
export function createAiDriver(driver, laneOffset) {
  return { driver, laneOffset, targetSpeed: 0, aggression: 0.9 + laneOffset * 0.01, avoidOffset: 0 };
}

/**
 * One control frame for an AI car. `raceTime` is seconds since the green light;
 * `playerProgress` is the player's distance along the loop, for the rubber band;
 * `others` are the other cars, so a faster car can go around a slower one
 * instead of shoving it down the straight.
 */
export function aiControl(ai, car, track, raceTime, playerProgress, others) {
  const speed = Math.abs(car.speed);
  const lookahead = 70 + speed * 0.3;
  const target = sampleAt(track, car.s + lookahead);
  // Aim at the racing line, pulled a lane's width to this driver's side.
  // The aim stays well inside the road: half width 52, car half width 12.
  const baseOffset = clamp(target.raceOffset + ai.laneOffset, -30, 30);
  // Overtake: a slower car just ahead on our line means passing on the side
  // with room, instead of pushing it down the road nose to tail. The move
  // blends in over a quarter of a second, so two cars side by side do not
  // swerve at each other.
  let wantAvoid = 0;
  if (others) {
    for (const other of others) {
      const gap = other.progress - car.progress;
      if (gap > 15 && gap < 130 && Math.abs(other.lateral - car.lateral) < 36 && other.speed < car.speed - 10) {
        wantAvoid = other.lateral >= 0 ? -30 : 30;
        break;
      }
    }
  }
  ai.avoidOffset += (wantAvoid - ai.avoidOffset) * 0.06;
  const aimOffset = clamp(baseOffset + ai.avoidOffset, -34, 34);
  // Steer by the road's direction ahead, corrected back toward the line:
  // pointing at a distant point alone (pure pursuit) turns too late and runs
  // wide at every corner. In this y-down world the normal is the right side,
  // so too far right means steering left, a negative correction.
  const roadHeading = Math.atan2(target.ty, target.tx);
  const lateralError = car.lateral - aimOffset;
  const correction = clamp(-lateralError * 0.03, -0.5, 0.5);
  const steer = clamp(wrapAngle(roadHeading + correction - car.heading) * 2.0, -1, 1);

  // Corner ahead: the sharper it is, the slower the target speed — the slower
  // of the grip limit and what this car's steering can actually turn.
  const curve = maxCurveAhead(track, car.s, lookahead + 120);
  const cornerSpeed = curve > 0.0004
    ? Math.min(Math.sqrt(420 / curve), turnLimitedSpeed(car.def, curve))
    : car.def.topSpeed;
  let targetSpeed = Math.min(car.def.topSpeed, cornerSpeed * ai.aggression);

  // Rubber band: fall behind and the car finds pace; pull away and it eases off.
  const gap = playerProgress - car.progress;
  const band = clamp(gap * 0.00025, -0.08, 0.15);
  targetSpeed *= 1 + band;
  // The field is still finding its feet in the first seconds after the start.
  if (raceTime < 4) targetSpeed *= 0.92;

  const throttle = speed < targetSpeed ? 1 : 0;
  const brake = speed > targetSpeed * 1.06 ? 1 : 0;
  // Drift the slow hairpins like a driver would, never on the straights.
  const drift = curve > 0.004 && speed > 300 && Math.abs(steer) > 0.55;
  return { throttle, brake, steer, drift };
}
