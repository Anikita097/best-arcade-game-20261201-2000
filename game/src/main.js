// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The game
// moves between four screens: title, play, paused and game over. Restarting is instant: one key
// or click and a fresh world is already flying.
//
// ?seed=N fixes the falling pattern. ?shot=start|play|surge|end (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.

import { BEST_KEY, FIELD, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld } from './world.js';
import { ACTION_BLOOM, ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, false);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  // A click that starts the game also queues a bloom; swallow that one bloom so the fresh
  // run does not fire a pulse the player never asked for.
  let suppressBloomOnce = false;

  // Screen readers (and anyone watching the page's text) hear the screen changes and each hit.
  function announce(message) {
    status.textContent = message;
  }

  /** Turn a world's event queue into sounds, one event at a time. */
  function playEvents() {
    for (const event of world.state.events) {
      if (event.kind === 'bloom') audio.bloom();
      else if (event.kind === 'pop') audio.pop(event.chain);
      else if (event.kind === 'shield') audio.shieldCrack();
      else if (event.kind === 'graze') audio.graze();
      else if (event.kind === 'spark') audio.spark();
      else if (event.kind === 'hit') audio.hit();
      else if (event.kind === 'over') audio.gameOver();
      else if (event.kind === 'wave-clear') audio.waveClear();
      else if (event.kind === 'powerup') audio.powerup();
    }
  }

  function startGame() {
    audio.unlock();
    world.reset();
    accumulator = 0;
    suppressBloomOnce = true;
    screen = SCREEN_PLAY;
    announce('Playing. Three lives. Bloom the motes.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    announce(`Game over. Score ${world.state.score}. Best ${best}.`);
  }

  /** The frame's one-shot presses, taken once and handed to both halves of the frame. */
  function handleActions(actions) {
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Muted.' : 'Sound on.');
    }
    if (actions & ACTION_RESTART && (screen === SCREEN_PLAY || screen === SCREEN_OVER)) {
      startGame();
      return;
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) {
      startGame();
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function step(actions) {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { tx: 0, ty: 0, bloom: false, pointer: { active: false }, steering: false }, true);
      return;
    }
    const thrust = input.thrust();
    // The pointer steers in canvas pixels; the world thinks in playfield pixels.
    let pointer = input.pointer;
    if (pointer.active && pointer.x !== null) {
      const logical = renderer.toLogical(pointer.x, pointer.y);
      pointer = { x: logical.x, y: logical.y, active: true };
    }
    const bloom = Boolean(actions & ACTION_BLOOM) && !suppressBloomOnce;
    suppressBloomOnce = false;
    const control = {
      tx: thrust.x,
      ty: thrust.y,
      bloom,
      pointer,
      steering: input.steering,
    };
    // A bloom pressed while paused is swallowed: it must not fire on resume.
    world.step(STEP, control, false);
    playEvents();
    if (world.state.over) endGame();
    else if (world.state.events.some((event) => event.kind === 'hit')) {
      announce(world.state.lives === 1 ? 'Hit. 1 life left.' : `Hit. ${world.state.lives} lives left.`);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const actions = input.takeActions();
    handleActions(actions);
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step(actions);
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best, audio.muted);
  }

  // Leaving the tab pauses a running game rather than letting motes drift unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Nova Bloom. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
