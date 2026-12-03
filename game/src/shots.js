// Screenshot scenes: each one plays the real race forward from a fresh grid
// for a fixed time, steered by the same AI that drives the opponents, so the
// frame is what a real race looks like and the same scene always gives the
// same frame. ?shot=race|title|chase|finish

import { createAiDriver, aiControl } from './ai.js';

/** Drive the player's car with the AI, by pressing its keys for it. */
function autopilotDriver(game) {
  const ai = createAiDriver({ name: 'YOU' }, 0);
  ai.aggression = 1.0;
  return () => {
    const others = game.cars.filter((c) => c !== game.player);
    const control = aiControl(ai, game.player, game.track, game.race.time, game.player.progress, others);
    const keys = game.keys;
    keys.clear();
    if (control.throttle > 0) keys.add('ArrowUp');
    if (control.brake > 0) keys.add('ArrowDown');
    if (control.steer < -0.2) keys.add('ArrowLeft');
    if (control.steer > 0.2) keys.add('ArrowRight');
    if (control.drift) keys.add('Space');
  };
}

/** Run the race forward in fixed steps until the player finishes (cap 400 s). */
function driveToFinish(game, driver) {
  let elapsed = 0;
  while (!game.player.finished && elapsed < 400) {
    game.simulate(1, driver);
    elapsed += 1;
  }
  game.simulate(2.5, driver);
}

/**
 * Set the game to the named scene and return the screen it should show.
 * Unknown names stage the title screen.
 */
export function stageShot(game, name) {
  if (name === 'race') {
    game.startRace(0, 0);
    game.simulate(3.2 + 24, autopilotDriver(game));
    return;
  }
  if (name === 'chase') {
    game.startRace(1, 1);
    game.simulate(3.2 + 15, autopilotDriver(game));
    return;
  }
  if (name === 'finish') {
    game.startRace(2, 2);
    driveToFinish(game, autopilotDriver(game));
    return;
  }
  game.backToTitle();
}
