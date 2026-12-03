// Emberline GP — shared constants: tracks, cars and race rules.
// Everything here is original: names, shapes and numbers invented for this game.

export const VIEW_WIDTH = 1280;
export const VIEW_HEIGHT = 800;

export const RACE_LAPS = 5;
export const RACER_COUNT = 4;
export const COUNTDOWN_SECONDS = 3;

/** Canvas pixels per world unit at rest; the camera zooms out slightly with speed. */
export const CAMERA_SCALE = 0.62;
export const CAMERA_MAX_ZOOM_OUT = 0.82;

/** How far a car's centre may stray from the centreline before it is off the road. */
export const TRACK_HALF_WIDTH = 52;
/** Hard wall: beyond this the car is pushed back onto the road. */
export const TRACK_WALL = 64;

/** A car's top speed is shown as km/h = speed * SPEED_TO_KMH. */
export const SPEED_TO_KMH = 0.42;

/**
 * One track: a closed loop of control points the spline runs through, a palette,
 * and a seed that places its decorations the same way every run.
 */
export const TRACKS = [
  {
    id: 'ember-loop',
    name: 'Ember Loop',
    tagline: 'Flowing sweepers and one hairpin that rewards braking early',
    seed: 1101,
    ground: '#3d7a3a',
    groundDark: '#356b33',
    asphalt: '#3a3d44',
    asphaltEdge: '#23252b',
    kerbA: '#d8443c',
    kerbB: '#f2ede2',
    decor: 'meadow',
    points: [
      [400, 700], [700, 420], [1200, 360], [1650, 480], [1800, 800],
      [1600, 1080], [1620, 1280], [1400, 1420], [1000, 1250], [700, 1380],
      [380, 1180], [280, 900],
    ],
  },
  {
    id: 'cinder-switchbacks',
    name: 'Cinder Switchbacks',
    tagline: 'A technical ribbon of S-curves: carry speed, or lose the pack',
    seed: 2202,
    ground: '#a97e4e',
    groundDark: '#966f43',
    asphalt: '#41444d',
    asphaltEdge: '#26282e',
    kerbA: '#e8b13c',
    kerbB: '#f2ede2',
    decor: 'canyon',
    points: [
      [1000, 320], [1500, 420], [1700, 700], [1400, 850], [1500, 1150],
      [1100, 1300], [900, 1050], [500, 1150], [350, 850], [480, 700],
      [480, 450], [700, 340],
    ],
  },
  {
    id: 'salt-flat-sprint',
    name: 'Salt Flat Sprint',
    tagline: 'Long straights and a late chicane: top speed against late braking',
    seed: 3303,
    ground: '#cfd6d2',
    groundDark: '#bcc6c1',
    asphalt: '#33363e',
    asphaltEdge: '#20222a',
    kerbA: '#2e7fc2',
    kerbB: '#f2ede2',
    decor: 'salt',
    points: [
      [900, 300], [1600, 320], [1850, 600], [1700, 900], [1750, 1250],
      [1200, 1400], [700, 1300], [400, 1000], [330, 700], [330, 450], [600, 330],
    ],
  },
];

/**
 * One car type: how it drives and how it looks. The three silhouettes are told
 * apart at a glance — open-wheeler, GT coupe, pickup — and each plays differently.
 */
export const CARS = [
  {
    id: 'comet',
    name: 'Comet',
    kind: 'open-wheeler',
    tagline: 'Fastest on the straight, twitchy in the slow stuff',
    topSpeed: 650,
    accel: 430,
    brake: 760,
    grip: 0.86,
    turn: 2.9,
    color: '#e8392e',
    accent: '#ffd23e',
  },
  {
    id: 'falcon',
    name: 'Falcon GT',
    kind: 'coupe',
    tagline: 'The balanced one: strong everywhere, best nowhere',
    topSpeed: 625,
    accel: 470,
    brake: 800,
    grip: 0.92,
    turn: 2.7,
    color: '#2e7fc2',
    accent: '#f2ede2',
  },
  {
    id: 'mule',
    name: 'Mule',
    kind: 'pickup',
    tagline: 'Grippy and eager off the line, short of top speed',
    topSpeed: 600,
    accel: 530,
    brake: 840,
    grip: 0.97,
    turn: 2.5,
    color: '#e8a13c',
    accent: '#23252b',
  },
];

/** The AI field: names, liveries and which car each drives. */
export const AI_DRIVERS = [
  { name: 'Rin', car: 'falcon', color: '#19b5a6', number: 7 },
  { name: 'Moss', car: 'mule', color: '#7a5fd0', number: 23 },
  { name: 'Juno', car: 'comet', color: '#e86aa8', number: 41 },
];

/** Keys that drive. P pauses, R restarts a race, M mutes, Esc goes back. */
export const KEYS = {
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  drift: ['Space'],
  pause: ['KeyP'],
  restart: ['KeyR'],
  mute: ['KeyM'],
  back: ['Escape'],
  confirm: ['Enter'],
};
