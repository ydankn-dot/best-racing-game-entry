// Car physics: one arcade model for the player and the AI alike.
// A car has a heading and a velocity split into forward and lateral parts, so
// steering at speed slides the rear out and the drift reads on the road.

import { clamp, wrapAngle } from './rng.js';
import { TRACK_HALF_WIDTH, TRACK_WALL } from './config.js';
import { sampleAt } from './track.js';

/** Half the car's length and width, in world units. */
export const CAR_HALF_LENGTH = 21;
export const CAR_HALF_WIDTH = 12;

/** Fresh car state, parked on the grid behind the start line. */
export function createCar(def, track, gridSlot, lateral) {
  const start = track.samples[0];
  const s = -46 - gridSlot * 34;
  const at = sampleAtDistance(track, s);
  return {
    def,
    x: at.x + at.nx * lateral,
    y: at.y + at.ny * lateral,
    heading: Math.atan2(at.ty, at.tx),
    vx: 0,
    vy: 0,
    speed: 0,
    s,
    sampleIndex: at.index,
    lateral,
    progress: 0,
    lap: 1,
    finished: false,
    finishTime: 0,
    lastLapTime: 0,
    bestLapTime: 0,
    lapStartTime: 0,
    offTrack: false,
    drifting: false,
    scrape: 0,
    wrongWay: 0,
    raceTime: 0,
    prevProgress: 0,
  };
}

function sampleAtDistance(track, s) {
  const count = track.count;
  let target = ((s % track.length) + track.length) % track.length;
  let lo = 0;
  let hi = count;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (track.dist[mid] <= target) lo = mid + 1;
    else hi = mid;
  }
  const index = Math.max(0, lo - 1) % count;
  const p = track.samples[index];
  return { x: p[0], y: p[1], nx: track.nx[index], ny: track.ny[index], tx: track.tx[index], ty: track.ty[index], index };
}

/**
 * One physics step. `control` is { throttle 0..1, brake 0..1, steer -1..1, drift }.
 * Returns events the game turns into marks, dust and sound: skid, scrape, offTrack.
 */
export function stepCar(car, control, track, dt) {
  const def = car.def;
  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  const rx = -fy;
  const ry = fx;
  let vf = car.vx * fx + car.vy * fy;
  let vr = car.vx * rx + car.vy * ry;

  // Engine and brakes work along the nose.
  if (control.throttle > 0) vf += def.accel * control.throttle * dt;
  if (control.brake > 0) {
    if (vf > 12) vf -= def.brake * control.brake * dt;
    else vf -= 260 * control.brake * dt; // reverse, capped below
    if (vf < -140) vf = -140;
  }
  // Drag grows with speed; grass and gravel drag far harder than asphalt.
  const drag = 0.12 + (car.offTrack ? 1.15 : 0.0) + Math.abs(vf) * 0.00045;
  vf -= vf * drag * dt;
  if (vf > def.topSpeed) vf = def.topSpeed;
  if (Math.abs(vf) < 4 && control.throttle === 0 && control.brake === 0) vf = 0;

  // Steering turns the nose; at speed the rear steps out instead of gripping.
  // The car only turns as fast as it is moving: at a standstill it creeps
  // around (enough to wind out of a scrape, never a spin on the spot), and at
  // speed the turn is capped by what the tyres can hold, so holding full lock
  // at top speed slides the car wide instead of spinning it around.
  const speedFactor = clamp(Math.abs(vf) / 200, 0, 1);
  const grip = control.drift ? def.grip * 0.55 : def.grip;
  const rawTurn = control.steer * def.turn * (0.15 + 0.85 * speedFactor) * (vf >= 0 ? 1 : -1);
  const maxTurn = (control.drift ? 900 : 550) / Math.max(Math.abs(vf), 80);
  const turnRate = clamp(rawTurn, -maxTurn, maxTurn);
  car.heading += turnRate * dt * (control.drift ? 1.25 : 1);
  // Lateral velocity bleeds off through the tyres — less when drifting.
  vr *= Math.pow(1 - grip, dt * 60);
  vr += vf * turnRate * dt * (1 - grip) * 2.2;

  // Recompose the velocity in the car's new frame.
  const nfx = Math.cos(car.heading);
  const nfy = Math.sin(car.heading);
  const nrx = -nfy;
  const nry = nfx;
  car.vx = nfx * vf + nrx * vr;
  car.vy = nfy * vf + nry * vr;
  const oldX = car.x;
  const oldY = car.y;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = Math.hypot(car.vx, car.vy);
  car.drifting = control.drift && Math.abs(vf) > 240 && Math.abs(control.steer) > 0.4;

  // Progress by dead reckoning: project this step's movement onto the road's
  // direction at the car's current place. Snapping to the nearest sample
  // instead would teleport progress at a hairpin, where the road folds back
  // and a sample across the fold is nearer than the one beside the car.
  const at = sampleAt(track, car.s);
  let ds = (car.x - oldX) * at.tx + (car.y - oldY) * at.ty;
  const maxStep = Math.max(25, car.speed * dt * 1.5 + 10);
  ds = clamp(ds, -maxStep, maxStep);
  car.s = (((car.s + ds) % track.length) + track.length) % track.length;
  car.progress += ds;
  if (ds < -2) car.wrongWay = Math.min(2, car.wrongWay + dt);
  else car.wrongWay = Math.max(0, car.wrongWay - dt * 2);

  // Lateral offset from the sample at the car's along-track place, then the
  // wall: the road's edge pushes the car back and scrubs speed.
  const here = sampleAt(track, car.s);
  car.sampleIndex = here.index;
  car.lateral = (car.x - here.x) * here.nx + (car.y - here.y) * here.ny;
  const wall = TRACK_WALL - 8;
  car.scrape = 0;
  if (Math.abs(car.lateral) > wall) {
    const push = Math.abs(car.lateral) - wall;
    const sign = car.lateral > 0 ? 1 : -1;
    car.x -= here.nx * sign * push;
    car.y -= here.ny * sign * push;
    const intoWall = car.vx * here.nx * sign + car.vy * here.ny * sign;
    if (intoWall > 0) {
      car.vx -= here.nx * sign * intoWall * 1.4;
      car.vy -= here.ny * sign * intoWall * 1.4;
      car.speed = Math.hypot(car.vx, car.vy);
      car.scrape = Math.min(1, intoWall / 300);
      // A scrape straightens the car along the road instead of pinning it:
      // the nose turns toward the road's direction while the wall holds it.
      const roadHeading = Math.atan2(here.ty, here.tx);
      const diff = wrapAngle(roadHeading - car.heading);
      car.heading += clamp(diff, -1, 1) * Math.min(1, dt * 2.5);
    }
    car.lateral = (car.x - here.x) * here.nx + (car.y - here.y) * here.ny;
  }
  car.offTrack = Math.abs(car.lateral) > TRACK_HALF_WIDTH;

  return {
    skid: car.drifting || (Math.abs(vr) > 130 && Math.abs(vf) > 200),
    scrape: car.scrape,
    offTrack: car.offTrack,
  };
}

/** Push two overlapping cars apart and trade a little speed between them. */
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = CAR_HALF_LENGTH * 1.5;
  if (d >= min || d === 0) return false;
  const nx = dx / d;
  const ny = dy / d;
  const overlap = (min - d) / 2;
  a.x -= nx * overlap;
  a.y -= ny * overlap;
  b.x += nx * overlap;
  b.y += ny * overlap;
  const push = 60;
  a.vx -= nx * push;
  a.vy -= ny * push;
  b.vx += nx * push;
  b.vy += ny * push;
  return true;
}
