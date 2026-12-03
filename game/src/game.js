// Game state: the title screen, the countdown, the race, the pause and the
// results — plus laps, positions, timing, particles and skid marks.

import {
  TRACKS, CARS, AI_DRIVERS, RACE_LAPS, COUNTDOWN_SECONDS, KEYS,
} from './config.js';
import { buildTrack } from './track.js';
import { createCar, stepCar, collideCars, CAR_HALF_LENGTH, CAR_HALF_WIDTH } from './physics.js';
import { createAiDriver, aiControl } from './ai.js';
import { SoundEngine } from './audio.js';
import {
  cameraFor, TITLE_BUTTONS, RESULTS_BUTTONS,
  drawRace, drawTitle, drawResults, drawPaused,
} from './render.js';
import { clamp } from './rng.js';

const STEP = 1 / 60;
const MAX_SKIDS = 500;
const MAX_PARTICLES = 240;

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.sound = new SoundEngine();
    this.screen = 'title';
    this.trackIndex = 0;
    this.carIndex = 0;
    this.track = buildTrack(TRACKS[0]);
    this.cars = [];
    this.ais = [];
    this.player = null;
    this.race = this.freshRace();
    this.particles = [];
    this.skids = [];
    this.keys = new Set();
    this.mouse = { x: 0, y: 0 };
    this.results = null;
    this.finishDelay = 0;
    this.lastBeep = 0;
    this.bannerTimer = 0;
  }

  freshRace() {
    return {
      time: 0,
      countdown: COUNTDOWN_SECONDS,
      goFlash: 0,
      position: 1,
      banner: '',
      started: false,
    };
  }

  get selection() {
    return { car: CARS[this.carIndex], track: TRACKS[this.trackIndex] };
  }

  /** Build the grid: the player plus three AI drivers, staggered two by two. */
  startRace(trackIndex, carIndex) {
    this.trackIndex = trackIndex;
    this.carIndex = carIndex;
    this.track = buildTrack(TRACKS[trackIndex]);
    this.cars = [];
    this.ais = [];
    this.particles = [];
    this.skids = [];
    this.race = this.freshRace();
    this.results = null;
    const playerDef = CARS[carIndex];
    const grid = [
      { def: playerDef, name: 'YOU', color: playerDef.color, number: 1, isPlayer: true },
      ...AI_DRIVERS.map((d) => {
        const def = CARS.find((c) => c.id === d.car);
        return { def, name: d.name, color: d.color, number: d.number, isPlayer: false };
      }),
    ];
    const laterals = [26, -26, 26, -26];
    grid.forEach((entry, i) => {
      const car = createCar(entry.def, this.track, i, laterals[i]);
      car.name = entry.name;
      car.label = entry.name;
      car.color = entry.color;
      car.number = entry.number;
      car.isPlayer = entry.isPlayer;
      car.lapStartTime = 0;
      this.cars.push(car);
      if (!entry.isPlayer) {
        const ai = createAiDriver(AI_DRIVERS[i - 1], laterals[i] * 0.55);
        this.ais.push({ ai, car });
      }
    });
    this.player = this.cars[0];
    this.screen = 'countdown';
  }

  backToTitle() {
    this.screen = 'title';
    this.track = buildTrack(TRACKS[this.trackIndex]);
    this.results = null;
  }

  /** One fixed step of the race simulation. */
  step(dt) {
    if (this.screen === 'countdown') {
      const before = Math.ceil(this.race.countdown);
      this.race.countdown -= dt;
      const after = Math.ceil(this.race.countdown);
      if (after !== before && after > 0) {
        this.sound.beep(false);
        this.lastBeep = after;
      }
      if (this.race.countdown <= 0) {
        this.race.countdown = 0;
        this.screen = 'race';
        this.race.started = true;
        this.race.goFlash = 0.9;
        this.sound.beep(true);
        for (const car of this.cars) car.lapStartTime = 0;
      }
      return;
    }
    if (this.screen !== 'race') return;
    this.race.time += dt;
    if (this.race.goFlash > 0) this.race.goFlash -= dt;
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.race.banner = '';
    }

    const playerControl = this.playerControl();
    const playerEvents = stepCar(this.player, playerControl, this.track, dt);
    this.noteEvents(this.player, playerEvents);
    for (const { ai, car } of this.ais) {
      if (car.finished) {
        stepCar(car, { throttle: 0.4, brake: 0, steer: 0, drift: false }, this.track, dt);
        continue;
      }
      const others = this.cars.filter((c) => c !== car);
      const control = aiControl(ai, car, this.track, this.race.time, this.player.progress, others);
      const events = stepCar(car, control, this.track, dt);
      this.noteEvents(car, events);
    }
    for (let i = 0; i < this.cars.length; i += 1) {
      for (let j = i + 1; j < this.cars.length; j += 1) collideCars(this.cars[i], this.cars[j]);
    }
    for (const car of this.cars) this.checkLap(car);
    this.race.position = this.positionOf(this.player);
    this.sound.update(clamp(Math.abs(this.player.speed) / this.player.def.topSpeed, 0, 1), this.player.drifting);
    this.updateParticles(dt);
    this.updateSkids(dt);

    if (this.player.finished) {
      this.finishDelay += dt;
      if (this.finishDelay > 1.4) this.showResults();
    }
  }

  /** Keyboard state turned into a control frame for the player car. */
  playerControl() {
    const k = this.keys;
    const has = (list) => list.some((code) => k.has(code));
    return {
      throttle: has(KEYS.up) ? 1 : 0,
      brake: has(KEYS.down) ? 1 : 0,
      steer: (has(KEYS.left) ? -1 : 0) + (has(KEYS.right) ? 1 : 0),
      drift: has(KEYS.drift),
    };
  }

  /** Skid marks, dust and sparks from one car's physics events. */
  noteEvents(car, events) {
    if (events.skid) this.addSkid(car);
    if (events.offTrack && Math.abs(car.speed) > 150 && Math.random() < 0.5) {
      this.spawnDust(car.x, car.y, car.offTrack ? '#c9b18a' : '#9aa0aa');
    }
    if (events.scrape > 0.25) this.spawnSparks(car.x, car.y);
  }

  addSkid(car) {
    if (this.skids.length >= MAX_SKIDS) this.skids.splice(0, 2);
    const bx = Math.cos(car.heading);
    const by = Math.sin(car.heading);
    const rx = -by;
    const ry = bx;
    for (const side of [-1, 1]) {
      const wx = car.x - bx * CAR_HALF_LENGTH + rx * CAR_HALF_WIDTH * side;
      const wy = car.y - by * CAR_HALF_LENGTH + ry * CAR_HALF_WIDTH * side;
      const prev = this.skids[this.skids.length - 1];
      if (prev && prev.side === side && Math.hypot(wx - prev.x2, wy - prev.y2) < 40) {
        prev.x2 = wx;
        prev.y2 = wy;
        prev.alpha = 0.5;
      } else {
        this.skids.push({ x1: wx, y1: wy, x2: wx + 1, y2: wy + 1, alpha: 0.5, side });
      }
    }
  }

  spawnDust(x, y, color) {
    if (this.particles.length >= MAX_PARTICLES) return;
    this.particles.push({
      x: x + (Math.random() - 0.5) * 20,
      y: y + (Math.random() - 0.5) * 20,
      vx: (Math.random() - 0.5) * 40,
      vy: (Math.random() - 0.5) * 40,
      size: 5 + Math.random() * 8,
      alpha: 0.5,
      decay: 1.4,
      color,
    });
  }

  spawnSparks(x, y) {
    for (let i = 0; i < 4; i += 1) {
      if (this.particles.length >= MAX_PARTICLES) return;
      this.particles.push({
        x, y,
        vx: (Math.random() - 0.5) * 320,
        vy: (Math.random() - 0.5) * 320,
        size: 2 + Math.random() * 2,
        alpha: 0.9,
        decay: 3,
        color: '#ffd23e',
      });
    }
  }

  updateParticles(dt) {
    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.alpha -= p.decay * dt;
    }
    this.particles = this.particles.filter((p) => p.alpha > 0);
  }

  updateSkids(dt) {
    for (const mark of this.skids) mark.alpha = Math.max(0.12, mark.alpha - dt * 0.008);
  }

  /** Lap counting: crossing the start line after a full loop banks a lap time. */
  checkLap(car) {
    const lap = Math.floor(car.progress / this.track.length) + 1;
    if (lap > car.lap && car.progress > 0) {
      const lapTime = this.race.time - car.lapStartTime;
      car.lastLapTime = lapTime;
      if (car.bestLapTime === 0 || lapTime < car.bestLapTime) car.bestLapTime = lapTime;
      car.lapStartTime = this.race.time;
      car.lap = lap;
      if (car.isPlayer && lap === RACE_LAPS) {
        this.race.banner = 'FINAL LAP';
        this.bannerTimer = 2.5;
      }
      if (lap > RACE_LAPS && !car.finished) {
        car.finished = true;
        car.finishTime = this.race.time;
        if (car.isPlayer) {
          this.race.banner = 'FINISH!';
          this.bannerTimer = 2;
          this.sound.fanfare();
        }
      }
    }
  }

  /** Live position: finished cars by their finish time, the rest by progress. */
  positionOf(car) {
    const score = (c) => (c.finished ? 1e9 - c.finishTime : c.progress);
    const mine = score(car);
    let pos = 1;
    for (const other of this.cars) {
      if (score(other) > mine) pos += 1;
    }
    return pos;
  }

  /** Standings for the results screen, best first. */
  showResults() {
    const rows = [...this.cars].sort((a, b) => {
      const sa = a.finished ? a.finishTime : Infinity;
      const sb = b.finished ? b.finishTime : Infinity;
      if (sa !== sb) return sa - sb;
      return b.progress - a.progress;
    });
    this.results = {
      standings: rows.map((car) => ({
        name: car.isPlayer ? 'YOU' : car.name,
        carName: car.def.name,
        isPlayer: car.isPlayer,
        timeText: car.finished ? formatRaceTime(car.finishTime) : `Lap ${Math.min(car.lap, RACE_LAPS)}/${RACE_LAPS}`,
        bestText: car.bestLapTime > 0 ? formatRaceTime(car.bestLapTime) : '--',
      })),
      playerPosition: this.positionOf(this.player),
      playerWon: this.positionOf(this.player) === 1,
    };
    this.screen = 'finished';
  }

  /** The view the renderer draws this frame. */
  view() {
    return {
      track: this.track,
      cars: this.cars,
      player: this.player || this.cars[0],
      race: this.race,
      particles: this.particles,
      skids: this.skids,
      selection: this.selection,
      results: this.results,
      camera: this.player
        ? cameraFor(this.player, clamp(Math.abs(this.player.speed) / this.player.def.topSpeed, 0, 1))
        : { x: 1000, y: 800, scale: 0.5 },
    };
  }

  /** Draw one frame for the current screen. */
  draw() {
    if (this.screen === 'title') drawTitle(this.ctx, this.view());
    else if (this.screen === 'finished' && this.results) drawResults(this.ctx, this.view());
    else {
      drawRace(this.ctx, this.view());
      if (this.screen === 'paused') drawPaused(this.ctx);
    }
  }

  /** Fixed-step simulation for a staged screenshot scene. */
  simulate(seconds, driver) {
    const steps = Math.round(seconds / STEP);
    for (let i = 0; i < steps; i += 1) {
      if (this.screen === 'countdown') {
        this.race.countdown -= STEP;
        if (this.race.countdown <= 0) {
          this.race.countdown = 0;
          this.screen = 'race';
          this.race.started = true;
          for (const car of this.cars) car.lapStartTime = 0;
        }
        continue;
      }
      if (this.screen !== 'race') break;
      if (driver) driver(this);
      this.step(STEP);
    }
  }

  /** Keyboard input: driving keys, pause, restart, mute, back. */
  onKeyDown(event) {
    if (KEYS.mute.includes(event.code)) {
      this.sound.toggleMute();
      return;
    }
    if (KEYS.pause.includes(event.code) && (this.screen === 'race' || this.screen === 'paused')) {
      this.screen = this.screen === 'race' ? 'paused' : 'race';
      return;
    }
    if (KEYS.restart.includes(event.code) && (this.screen === 'race' || this.screen === 'paused' || this.screen === 'finished')) {
      this.startRace(this.trackIndex, this.carIndex);
      return;
    }
    if (KEYS.back.includes(event.code)) {
      if (this.screen === 'paused' || this.screen === 'finished' || this.screen === 'race') this.backToTitle();
      return;
    }
    if (KEYS.confirm.includes(event.code) && this.screen === 'title') {
      this.sound.unlock();
      this.startRace(this.trackIndex, this.carIndex);
      return;
    }
    if (this.screen === 'title') {
      if (KEYS.left.includes(event.code)) this.trackIndex = (this.trackIndex + TRACKS.length - 1) % TRACKS.length;
      if (KEYS.right.includes(event.code)) this.trackIndex = (this.trackIndex + 1) % TRACKS.length;
      if (KEYS.up.includes(event.code)) this.carIndex = (this.carIndex + CARS.length - 1) % CARS.length;
      if (KEYS.down.includes(event.code)) this.carIndex = (this.carIndex + 1) % CARS.length;
      if (KEYS.left.includes(event.code) || KEYS.right.includes(event.code)) {
        this.track = buildTrack(TRACKS[this.trackIndex]);
      }
      return;
    }
    this.keys.add(event.code);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
  }

  onKeyUp(event) {
    this.keys.delete(event.code);
  }

  /** Mouse clicks on the title and results buttons. */
  onClick(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * this.canvas.width;
    const y = ((clientY - rect.top) / rect.height) * this.canvas.height;
    const inside = (b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
    if (this.screen === 'title') {
      if (inside(TITLE_BUTTONS.trackPrev) || inside(TITLE_BUTTONS.trackNext)) {
        const dir = inside(TITLE_BUTTONS.trackNext) ? 1 : -1;
        this.trackIndex = (this.trackIndex + dir + TRACKS.length) % TRACKS.length;
        this.track = buildTrack(TRACKS[this.trackIndex]);
        return;
      }
      if (inside(TITLE_BUTTONS.carPrev) || inside(TITLE_BUTTONS.carNext)) {
        const dir = inside(TITLE_BUTTONS.carNext) ? 1 : -1;
        this.carIndex = (this.carIndex + dir + CARS.length) % CARS.length;
        return;
      }
      if (inside(TITLE_BUTTONS.start)) {
        this.sound.unlock();
        this.startRace(this.trackIndex, this.carIndex);
      }
      return;
    }
    if (this.screen === 'finished') {
      if (inside(RESULTS_BUTTONS.again)) this.startRace(this.trackIndex, this.carIndex);
      if (inside(RESULTS_BUTTONS.title)) this.backToTitle();
    }
  }
}

function formatRaceTime(t) {
  if (!t || t <= 0) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}
