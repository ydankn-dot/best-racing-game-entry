// Boot: wire the canvas, the keyboard and the mouse to the game, then run
// the loop. With ?shot=<name> in the URL, stage that screenshot scene instead
// of the interactive game and mark the frame ready for capture.

import { VIEW_WIDTH, VIEW_HEIGHT } from './config.js';
import { Game } from './game.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
canvas.width = VIEW_WIDTH;
canvas.height = VIEW_HEIGHT;

const game = new Game(canvas);
window.__emberline = game;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
if (shot) {
  // Screenshots frame the game alone: the page's help line stays out of them.
  const help = document.querySelector('.help');
  if (help) help.style.display = 'none';
  stageShot(game, shot);
  game.draw();
  document.title = 'shot-ready';
  window.__shotReady = true;
} else {
  window.addEventListener('keydown', (event) => game.onKeyDown(event));
  window.addEventListener('keyup', (event) => game.onKeyUp(event));
  canvas.addEventListener('click', (event) => game.onClick(event.clientX, event.clientY));
  canvas.addEventListener('pointerdown', () => game.sound.unlock());
  let last = performance.now();
  let acc = 0;
  const frame = (now) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    // Fixed 60 Hz steps keep the physics identical at any frame rate.
    acc += dt;
    while (acc >= 1 / 60) {
      game.step(1 / 60);
      acc -= 1 / 60;
    }
    game.draw();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
