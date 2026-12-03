// All drawing: the world, the cars, the HUD and the menus, on one canvas.
// The HUD is drawn on the canvas so a screenshot shows exactly what a player sees.

import { VIEW_WIDTH, VIEW_HEIGHT, TRACK_HALF_WIDTH, SPEED_TO_KMH, RACE_LAPS } from './config.js';
import { CAR_HALF_LENGTH, CAR_HALF_WIDTH } from './physics.js';
import { clamp } from './rng.js';

/** Where the title screen's buttons sit, so clicks and drawing agree. */
export const TITLE_BUTTONS = {
  trackPrev: { x: 150, y: 400, w: 60, h: 60 },
  trackNext: { x: 1070, y: 400, w: 60, h: 60 },
  carPrev: { x: 150, y: 585, w: 60, h: 60 },
  carNext: { x: 1070, y: 585, w: 60, h: 60 },
  start: { x: 490, y: 690, w: 300, h: 64 },
};
export const RESULTS_BUTTONS = {
  again: { x: 400, y: 640, w: 200, h: 56 },
  title: { x: 680, y: 640, w: 200, h: 56 },
};

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(12, 16, 24, 0.78)';
  roundRect(ctx, x, y, w, h, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

/** The camera: centred on the player, zooming out a little as speed rises. */
export function cameraFor(player, speedRatio) {
  const scale = 0.62 - speedRatio * 0.1;
  return { x: player.x, y: player.y, scale };
}

/** Draw the whole racing view: ground, track, marks, cars, then the HUD. */
export function drawRace(ctx, view) {
  const { track, cars, player, particles, skids } = view;
  const def = track.def;
  const cam = view.camera;
  ctx.save();
  ctx.fillStyle = def.ground;
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  ctx.translate(VIEW_WIDTH / 2, VIEW_HEIGHT / 2);
  ctx.scale(cam.scale, cam.scale);
  ctx.translate(-cam.x, -cam.y);
  drawGroundPattern(ctx, def, cam);
  drawDecorations(ctx, track, cam);
  drawTrack(ctx, track);
  drawSkids(ctx, skids);
  drawParticles(ctx, particles);
  for (const car of cars) drawCar(ctx, car);
  drawStartLine(ctx, track);
  ctx.restore();
  drawHud(ctx, view);
  drawMessages(ctx, view);
}

/** Faint mowing stripes across the grass, clipped to the camera's view. */
function drawGroundPattern(ctx, def, cam) {
  const half = 900 / cam.scale;
  const x0 = Math.floor((cam.x - half) / 160) * 160;
  const x1 = cam.x + half;
  ctx.fillStyle = def.groundDark;
  for (let x = x0; x < x1; x += 320) {
    ctx.fillRect(x, cam.y - half, 160, half * 2);
  }
}

/** Trees, rocks, cacti, tyre stacks and the grandstands by the start line. */
function drawDecorations(ctx, track, cam) {
  const half = 1000 / cam.scale;
  for (const item of track.decorations) {
    if (Math.abs(item.x - cam.x) > half || Math.abs(item.y - cam.y) > half) continue;
    ctx.save();
    ctx.translate(item.x, item.y);
    if (item.kind === 'tree') {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
      ctx.beginPath();
      ctx.ellipse(6, 8, item.size, item.size * 0.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2c6b2f';
      ctx.beginPath();
      ctx.arc(0, 0, item.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3f9142';
      ctx.beginPath();
      ctx.arc(-item.size * 0.25, -item.size * 0.25, item.size * 0.6, 0, Math.PI * 2);
      ctx.fill();
    } else if (item.kind === 'rock') {
      ctx.fillStyle = '#8d8578';
      ctx.beginPath();
      ctx.ellipse(0, 0, item.size, item.size * 0.75, item.rot, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#a89e8d';
      ctx.beginPath();
      ctx.ellipse(-item.size * 0.2, -item.size * 0.2, item.size * 0.55, item.size * 0.4, item.rot, 0, Math.PI * 2);
      ctx.fill();
    } else if (item.kind === 'cactus') {
      ctx.strokeStyle = '#3f7d3a';
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, item.size);
      ctx.lineTo(0, -item.size);
      ctx.moveTo(0, 0);
      ctx.lineTo(-item.size * 0.7, -item.size * 0.4);
      ctx.moveTo(0, -item.size * 0.3);
      ctx.lineTo(item.size * 0.7, -item.size * 0.7);
      ctx.stroke();
    } else if (item.kind === 'pole') {
      ctx.strokeStyle = '#7d7466';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(0, item.size);
      ctx.lineTo(0, -item.size);
      ctx.stroke();
      ctx.fillStyle = '#e8b13c';
      ctx.beginPath();
      ctx.arc(0, -item.size, 7, 0, Math.PI * 2);
      ctx.fill();
    } else if (item.kind === 'tyres') {
      ctx.fillStyle = '#1c1e22';
      ctx.beginPath();
      ctx.arc(0, 0, item.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3a3d44';
      ctx.beginPath();
      ctx.arc(0, 0, item.size * 0.55, 0, Math.PI * 2);
      ctx.fill();
    } else if (item.kind === 'stand') {
      ctx.rotate(item.rot);
      ctx.fillStyle = '#5a5148';
      ctx.fillRect(-item.size, -26, item.size * 2, 52);
      ctx.fillStyle = '#e8392e';
      ctx.fillRect(-item.size, -26, item.size * 2, 10);
      ctx.fillStyle = '#f2ede2';
      for (let k = -3; k <= 3; k += 1) ctx.fillRect(k * (item.size / 4) - 3, -12, 6, 8);
    }
    ctx.restore();
  }
}

/** The road: dark edge, asphalt, kerbs on the sharp corners, centre dashes. */
function drawTrack(ctx, track) {
  const def = track.def;
  const pts = track.samples;
  const path = () => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
  };
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  path();
  ctx.strokeStyle = def.asphaltEdge;
  ctx.lineWidth = (TRACK_HALF_WIDTH + 10) * 2;
  ctx.stroke();
  path();
  ctx.strokeStyle = def.asphalt;
  ctx.lineWidth = TRACK_HALF_WIDTH * 2;
  ctx.stroke();
  // Kerbs: red/white blocks where the road bends hard.
  for (let i = 0; i < track.count; i += 14) {
    if (track.curve[i] < 0.0016) continue;
    const p = pts[i];
    const nx = track.nx[i];
    const ny = track.ny[i];
    const s = (i / 14) % 2 === 0 ? def.kerbA : def.kerbB;
    ctx.fillStyle = s;
    ctx.beginPath();
    ctx.arc(p[0] + nx * (TRACK_HALF_WIDTH + 2), p[1] + ny * (TRACK_HALF_WIDTH + 2), 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(p[0] - nx * (TRACK_HALF_WIDTH + 2), p[1] - ny * (TRACK_HALF_WIDTH + 2), 7, 0, Math.PI * 2);
    ctx.fill();
  }
  // Centre dashes.
  ctx.strokeStyle = 'rgba(242, 237, 226, 0.5)';
  ctx.lineWidth = 3;
  ctx.setLineDash([26, 34]);
  path();
  ctx.stroke();
  ctx.setLineDash([]);
}

/** The chequered finish line across the road at the start. */
function drawStartLine(ctx, track) {
  const p = track.samples[0];
  const nx = track.nx[0];
  const ny = track.ny[0];
  const tx = track.tx[0];
  const ty = track.ty[0];
  const rows = 2;
  const cols = 12;
  const w = (TRACK_HALF_WIDTH * 2) / cols;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#111111' : '#f2ede2';
      const cx = p[0] - nx * TRACK_HALF_WIDTH + nx * (c * w + w / 2) + tx * (r * 7 - 7);
      const cy = p[1] - ny * TRACK_HALF_WIDTH + ny * (c * w + w / 2) + ty * (r * 7 - 7);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(Math.atan2(ty, tx));
      ctx.fillRect(-w / 2, -3.5, w, 7);
      ctx.restore();
    }
  }
}

function drawSkids(ctx, skids) {
  ctx.lineCap = 'round';
  for (const mark of skids) {
    ctx.strokeStyle = `rgba(15, 15, 18, ${mark.alpha})`;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(mark.x1, mark.y1);
    ctx.lineTo(mark.x2, mark.y2);
    ctx.stroke();
  }
}

function drawParticles(ctx, particles) {
  for (const p of particles) {
    ctx.globalAlpha = p.alpha;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** One car, drawn in its own silhouette: open-wheeler, coupe or pickup. */
export function drawCar(ctx, car) {
  const def = car.def;
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.heading);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.beginPath();
  ctx.ellipse(2, 4, CAR_HALF_LENGTH + 2, CAR_HALF_WIDTH + 2, 0, 0, Math.PI * 2);
  ctx.fill();
  const body = car.color;
  const dark = shade(body, -40);
  if (def.kind === 'open-wheeler') {
    ctx.fillStyle = '#141519';
    for (const [wx, wy] of [[-13, -13], [13, -13], [-13, 13], [13, 13]]) {
      roundRect(ctx, wx - 5, wy - 4, 10, 8, 2);
      ctx.fill();
    }
    ctx.fillStyle = body;
    roundRect(ctx, -CAR_HALF_LENGTH, -7, CAR_HALF_LENGTH * 2, 14, 6);
    ctx.fill();
    ctx.fillStyle = dark;
    roundRect(ctx, -6, -5, 12, 10, 4);
    ctx.fill();
    ctx.fillStyle = body;
    ctx.fillRect(-CAR_HALF_LENGTH - 3, -11, 4, 22);
    ctx.fillStyle = '#f2ede2';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(car.number), -2, 0);
  } else if (def.kind === 'coupe') {
    ctx.fillStyle = '#141519';
    for (const [wx, wy] of [[-12, -12], [12, -12], [-12, 12], [12, 12]]) {
      roundRect(ctx, wx - 5, wy - 3.5, 10, 7, 2);
      ctx.fill();
    }
    ctx.fillStyle = body;
    roundRect(ctx, -CAR_HALF_LENGTH, -CAR_HALF_WIDTH, CAR_HALF_LENGTH * 2, CAR_HALF_WIDTH * 2, 8);
    ctx.fill();
    ctx.fillStyle = dark;
    roundRect(ctx, -8, -8, 16, 16, 5);
    ctx.fill();
    ctx.fillStyle = 'rgba(200, 225, 255, 0.85)';
    roundRect(ctx, -4, -6, 8, 12, 3);
    ctx.fill();
    ctx.fillStyle = body;
    ctx.fillRect(-CAR_HALF_LENGTH - 2, -CAR_HALF_WIDTH - 2, 5, CAR_HALF_WIDTH * 2 + 4);
    ctx.fillStyle = '#f2ede2';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(car.number), 8, 0);
  } else {
    ctx.fillStyle = '#141519';
    for (const [wx, wy] of [[-12, -12], [12, -12], [-12, 12], [12, 12]]) {
      roundRect(ctx, wx - 5, wy - 3.5, 10, 7, 2);
      ctx.fill();
    }
    ctx.fillStyle = body;
    roundRect(ctx, -CAR_HALF_LENGTH, -CAR_HALF_WIDTH, CAR_HALF_LENGTH * 2, CAR_HALF_WIDTH * 2, 5);
    ctx.fill();
    ctx.fillStyle = dark;
    ctx.fillRect(-CAR_HALF_LENGTH + 2, -CAR_HALF_WIDTH + 2, 14, CAR_HALF_WIDTH * 2 - 4);
    ctx.fillStyle = 'rgba(200, 225, 255, 0.85)';
    roundRect(ctx, 2, -7, 9, 14, 3);
    ctx.fill();
    ctx.fillStyle = '#f2ede2';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(car.number), -12, 0);
  }
  ctx.restore();
  // Name tag above the car, so the field reads at a glance.
  if (car.label) {
    ctx.save();
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = 'rgba(12, 16, 24, 0.7)';
    const w = ctx.measureText(car.label).width + 12;
    roundRect(ctx, car.x - w / 2, car.y - 42, w, 18, 9);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(car.label, car.x, car.y - 28);
    ctx.restore();
  }
}

function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp((n >> 16) + amount, 0, 255);
  const g = clamp(((n >> 8) & 0xff) + amount, 0, 255);
  const b = clamp((n & 0xff) + amount, 0, 255);
  return `rgb(${r}, ${g}, ${b})`;
}

/** HUD: lap, position, speed, times and the minimap — off the road, in corners. */
function drawHud(ctx, view) {
  const { race, player } = view;
  ctx.textBaseline = 'alphabetic';
  // Top left: lap and position.
  panel(ctx, 20, 16, 210, 86);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`LAP ${Math.min(player.lap, RACE_LAPS)}/${RACE_LAPS}`, 36, 50);
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillStyle = '#ffd23e';
  ctx.fillText(`${ordinal(race.position)}  /  ${view.cars.length}`, 36, 82);
  // Top right: speed, big and readable.
  panel(ctx, VIEW_WIDTH - 230, 16, 210, 86);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 40px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(String(Math.round(Math.abs(player.speed) * SPEED_TO_KMH)), VIEW_WIDTH - 66, 58);
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillStyle = '#c8ccd4';
  ctx.fillText('km/h', VIEW_WIDTH - 36, 58);
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillStyle = '#ffd23e';
  ctx.fillText(player.drifting ? 'DRIFT!' : player.offTrack ? 'OFF TRACK' : player.def.name.toUpperCase(), VIEW_WIDTH - 36, 86);
  // Bottom left: race clock and laps.
  panel(ctx, 20, VIEW_HEIGHT - 108, 250, 92);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(formatTime(race.time), 36, VIEW_HEIGHT - 70);
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillStyle = '#c8ccd4';
  ctx.fillText(`Last ${formatTime(player.lastLapTime)}`, 36, VIEW_HEIGHT - 44);
  ctx.fillText(`Best ${formatTime(player.bestLapTime)}`, 36, VIEW_HEIGHT - 24);
  // Bottom right: minimap.
  drawMinimap(ctx, view);
  // Wrong way warning.
  if (player.wrongWay > 0.4) {
    ctx.fillStyle = '#e8392e';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('WRONG WAY', VIEW_WIDTH / 2, 140);
  }
}

function drawMinimap(ctx, view) {
  const { track, cars, player } = view;
  const size = 190;
  const x0 = VIEW_WIDTH - size - 20;
  const y0 = VIEW_HEIGHT - size - 16;
  panel(ctx, x0, y0, size, size);
  const b = track.bounds;
  const scale = Math.min((size - 30) / (b.maxX - b.minX), (size - 30) / (b.maxY - b.minY));
  const ox = x0 + 15 + ((size - 30) - (b.maxX - b.minX) * scale) / 2;
  const oy = y0 + 15 + ((size - 30) - (b.maxY - b.minY) * scale) / 2;
  const mapX = (x) => ox + (x - b.minX) * scale;
  const mapY = (y) => oy + (y - b.minY) * scale;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  track.samples.forEach(([x, y], i) => {
    if (i === 0) ctx.moveTo(mapX(x), mapY(y));
    else ctx.lineTo(mapX(x), mapY(y));
  });
  ctx.closePath();
  ctx.stroke();
  for (const car of cars) {
    ctx.fillStyle = car === player ? '#ffffff' : car.color;
    ctx.beginPath();
    ctx.arc(mapX(car.x), mapY(car.y), car === player ? 6 : 4.5, 0, Math.PI * 2);
    ctx.fill();
    if (car === player) {
      ctx.strokeStyle = '#e8392e';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
}

/** Centre-screen messages: the countdown, the green light, the final lap. */
function drawMessages(ctx, view) {
  const { race } = view;
  if (race.countdown > 0) {
    const n = Math.ceil(race.countdown);
    ctx.fillStyle = 'rgba(12, 16, 24, 0.55)';
    ctx.beginPath();
    ctx.arc(VIEW_WIDTH / 2, 300, 62, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd23e';
    ctx.font = 'bold 84px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(n), VIEW_WIDTH / 2, 304);
    ctx.textBaseline = 'alphabetic';
  } else if (race.goFlash > 0) {
    ctx.globalAlpha = clamp(race.goFlash, 0, 1);
    ctx.fillStyle = '#3fae4e';
    ctx.font = 'bold 72px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('GO!', VIEW_WIDTH / 2, 300);
    ctx.globalAlpha = 1;
  }
  if (race.banner) {
    ctx.fillStyle = '#ffd23e';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(race.banner, VIEW_WIDTH / 2, 170);
  }
}

/** Title screen: name, track and car pickers, how to drive, start button. */
export function drawTitle(ctx, view) {
  const { selection, track } = view;
  ctx.fillStyle = '#10141d';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  drawTrackBackdrop(ctx, track, VIEW_WIDTH / 2, 400, 700, 170);
  ctx.fillStyle = 'rgba(10, 13, 20, 0.42)';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23e';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText('E M B E R L I N E   G P', VIEW_WIDTH / 2, 92);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 88px system-ui, sans-serif';
  ctx.fillText('EMBERLINE GP', VIEW_WIDTH / 2, 180);
  ctx.fillStyle = '#c8ccd4';
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText('Four cars. Five laps. One finish line that means something.', VIEW_WIDTH / 2, 222);
  // Track picker.
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText('TRACK', VIEW_WIDTH / 2, 288);
  drawArrowButton(ctx, TITLE_BUTTONS.trackPrev, '<');
  drawArrowButton(ctx, TITLE_BUTTONS.trackNext, '>');
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.fillText(track.def.name, VIEW_WIDTH / 2, 512);
  ctx.fillStyle = '#c8ccd4';
  ctx.font = '17px system-ui, sans-serif';
  ctx.fillText(track.def.tagline, VIEW_WIDTH / 2, 542);
  // Car picker.
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText('CAR', VIEW_WIDTH / 2, 578);
  drawArrowButton(ctx, TITLE_BUTTONS.carPrev, '<');
  drawArrowButton(ctx, TITLE_BUTTONS.carNext, '>');
  const car = selection.car;
  ctx.fillStyle = car.color;
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText(`${car.name}  —  ${car.kind}`, VIEW_WIDTH / 2, 640);
  ctx.fillStyle = '#c8ccd4';
  ctx.font = '17px system-ui, sans-serif';
  ctx.fillText(car.tagline, VIEW_WIDTH / 2, 668);
  // Start button.
  const b = TITLE_BUTTONS.start;
  ctx.fillStyle = '#e8392e';
  roundRect(ctx, b.x, b.y, b.w, b.h, 14);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px system-ui, sans-serif';
  ctx.fillText('START RACE', VIEW_WIDTH / 2, b.y + 42);
  ctx.fillStyle = '#8a90a0';
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillText('Drive: W A S D or arrows  •  Space drifts  •  P pauses  •  M mutes', VIEW_WIDTH / 2, 776);
}

function drawArrowButton(ctx, b, label) {
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  roundRect(ctx, b.x, b.y, b.w, b.h, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, b.x + b.w / 2, b.y + b.h / 2 + 2);
  ctx.textBaseline = 'alphabetic';
}

/** The track, shrunk behind a menu, so the screen shows the circuit at a glance. */
function drawTrackBackdrop(ctx, track, cx, cy, maxW, maxH) {
  const b = track.bounds;
  const scale = Math.min(maxW / (b.maxX - b.minX), maxH / (b.maxY - b.minY));
  const ox = cx - ((b.minX + b.maxX) / 2) * scale;
  const oy = cy - ((b.minY + b.maxY) / 2) * scale;
  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(scale, scale);
  ctx.lineJoin = 'round';
  ctx.beginPath();
  track.samples.forEach(([x, y], i) => {
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.strokeStyle = track.def.asphaltEdge;
  ctx.lineWidth = (TRACK_HALF_WIDTH + 10) * 2;
  ctx.stroke();
  ctx.strokeStyle = track.def.asphalt;
  ctx.lineWidth = TRACK_HALF_WIDTH * 2;
  ctx.stroke();
  ctx.restore();
}

/** Results: the standings, every driver's time and best lap. */
export function drawResults(ctx, view) {
  const { results, track } = view;
  ctx.fillStyle = '#10141d';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  drawTrackBackdrop(ctx, track, VIEW_WIDTH / 2, 400, 760, 340);
  ctx.fillStyle = 'rgba(10, 13, 20, 0.45)';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23e';
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText('RACE OVER', VIEW_WIDTH / 2, 90);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 64px system-ui, sans-serif';
  ctx.fillText(results.playerWon ? 'YOU WIN!' : `${ordinal(results.playerPosition)} PLACE`, VIEW_WIDTH / 2, 168);
  ctx.fillStyle = '#c8ccd4';
  ctx.font = '19px system-ui, sans-serif';
  ctx.fillText(`${track.def.name}  •  ${RACE_LAPS} laps`, VIEW_WIDTH / 2, 204);
  panel(ctx, 340, 240, 600, 320);
  ctx.textAlign = 'left';
  ctx.font = 'bold 20px system-ui, sans-serif';
  results.standings.forEach((row, i) => {
    const y = 292 + i * 56;
    ctx.fillStyle = row.isPlayer ? '#ffd23e' : '#ffffff';
    ctx.fillText(`${i + 1}`, 372, y);
    ctx.fillText(row.name, 430, y);
    ctx.fillText(row.carName, 640, y);
    ctx.textAlign = 'right';
    ctx.fillText(row.timeText, 908, y);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#8a90a0';
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillText(`best ${row.bestText}`, 372, y + 22);
    ctx.font = 'bold 20px system-ui, sans-serif';
  });
  drawButton(ctx, RESULTS_BUTTONS.again, 'RACE AGAIN');
  drawButton(ctx, RESULTS_BUTTONS.title, 'CHANGE TRACK');
  ctx.fillStyle = '#8a90a0';
  ctx.font = '15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('R restarts  •  Esc back to the title screen', VIEW_WIDTH / 2, 724);
}

function drawButton(ctx, b, label) {
  ctx.fillStyle = '#e8392e';
  roundRect(ctx, b.x, b.y, b.w, b.h, 12);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, b.x + b.w / 2, b.y + b.h / 2 + 1);
  ctx.textBaseline = 'alphabetic';
}

/** Pause overlay, drawn over the frozen race. */
export function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(10, 13, 20, 0.6)';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 56px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PAUSED', VIEW_WIDTH / 2, 360);
  ctx.fillStyle = '#c8ccd4';
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText('P resumes  •  R restarts  •  Esc quits to the title screen', VIEW_WIDTH / 2, 410);
}

export function ordinal(n) {
  if (n === 1) return '1st';
  if (n === 2) return '2nd';
  if (n === 3) return '3rd';
  return `${n}th`;
}

export function formatTime(t) {
  if (!t || t <= 0) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}
