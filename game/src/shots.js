// The screenshot scenes behind ?shot=start|play|surge|end. Each one plays the real rules
// forward from a fresh world for a fixed number of steps, steered by a simple autopilot, so the
// frame is what a short game really looks like and the same seed always gives the same frame.
// The play pilot blooms when a cluster is in range and keeps clear of motes; the end pilot
// blooms when a crowd gathers but never dodges, so it is caught out as a hurried player is.

import { BLOOM, FIELD, SHIP, STEP } from './config.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 5;
const PLAY_LIMIT_SECONDS = 150;
const SURGE_SECONDS = 9;
const END_LIMIT_SECONDS = 600;

/** Count the motes inside the bloom's reach of the ship. */
function motesInBloomRange(state) {
  let count = 0;
  const radius = BLOOM.baseRadius;
  for (const mote of state.motes) {
    if (!mote.active) continue;
    const dx = mote.x - state.ship.x;
    const dy = mote.y - state.ship.y;
    if (dx * dx + dy * dy <= radius * radius) count += 1;
  }
  return count;
}

/** The nearest mote, and how far away it is. */
function nearestMote(state) {
  let nearest = null;
  let nearestDistance = Infinity;
  for (const mote of state.motes) {
    if (!mote.active) continue;
    const dx = mote.x - state.ship.x;
    const dy = mote.y - state.ship.y;
    const distance = dx * dx + dy * dy;
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearest = mote;
    }
  }
  return { mote: nearest, distance: Math.sqrt(nearestDistance) };
}

/** Steer away from a threat, or toward the middle of the nearest cluster of motes. */
function steer(state, fleeDistance) {
  const { mote, distance } = nearestMote(state);
  const ship = state.ship;
  if (mote !== null && distance < fleeDistance) {
    const dx = ship.x - mote.x;
    const dy = ship.y - mote.y;
    const length = Math.hypot(dx, dy) || 1;
    return { tx: dx / length > 0.4 ? 1 : dx / length < -0.4 ? -1 : 0, ty: dy / length > 0.4 ? 1 : dy / length < -0.4 ? -1 : 0 };
  }
  // No threat close by: drift toward the field's centre, where the clusters gather.
  const dx = FIELD.width / 2 - ship.x;
  const dy = FIELD.height / 2 - ship.y;
  return {
    tx: dx > 60 ? 1 : dx < -60 ? -1 : 0,
    ty: dy > 60 ? 1 : dy < -60 ? -1 : 0,
  };
}

/** The careful pilot: bloom on a cluster, flee only what is about to touch the ship, and
 * otherwise close in on the nearest mote, so chains actually form instead of being fled from. */
function playPilot(state) {
  const { mote, distance } = nearestMote(state);
  const ship = state.ship;
  let control;
  if (mote !== null && distance < 70) {
    const dx = ship.x - mote.x;
    const dy = ship.y - mote.y;
    const length = Math.hypot(dx, dy) || 1;
    control = { tx: dx / length > 0.4 ? 1 : dx / length < -0.4 ? -1 : 0, ty: dy / length > 0.4 ? 1 : dy / length < -0.4 ? -1 : 0 };
  } else if (mote !== null) {
    const dx = mote.x - ship.x;
    const dy = mote.y - ship.y;
    control = { tx: dx > 40 ? 1 : dx < -40 ? -1 : 0, ty: dy > 40 ? 1 : dy < -40 ? -1 : 0 };
  } else {
    control = steer(state, 120);
  }
  control.bloom = motesInBloomRange(state) >= 2;
  control.pointer = { active: false };
  control.steering = true;
  return control;
}

/** The reckless pilot: bloom on a crowd, but never dodge. */
function endPilot(state) {
  const control = { tx: 0, ty: 0, bloom: motesInBloomRange(state) >= 2, pointer: { active: false }, steering: true };
  // Drift in a slow circle, straight into trouble.
  const angle = state.time * 0.35;
  control.tx = Math.cos(angle) > 0.3 ? 1 : Math.cos(angle) < -0.3 ? -1 : 0;
  control.ty = Math.sin(angle) > 0.3 ? 1 : Math.sin(angle) < -0.3 ? -1 : 0;
  return control;
}

/**
 * Set `world` to the named scene (start, play, surge or end; any other name is start) and
 * return the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'surge' && name !== 'end') {
    for (let index = 0; index < START_SECONDS / STEP; index += 1) {
      world.step(STEP, { tx: 0, ty: 0, bloom: false, pointer: { active: false }, steering: false }, true);
    }
    return { screen: SCREEN_TITLE, best: 0 };
  }
  if (name === 'surge') {
    world.startWave(5);
    for (let index = 0; index < SURGE_SECONDS / STEP; index += 1) {
      world.step(STEP, playPilot(world.state), false);
      if (world.state.over) break;
    }
    return { screen: world.state.over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
  }
  const limit = name === 'end' ? END_LIMIT_SECONDS : PLAY_LIMIT_SECONDS;
  const pilot = name === 'end' ? endPilot : playPilot;
  if (name === 'play') {
    // The play shot is a busy mid-game frame, so start at wave 3, where darts and splitters
    // have joined the drifters and the field is full.
    world.startWave(3);
  }
  // The play pilot chases motes and can get caught: if it dies, start over (up to three
  // fresh runs) rather than hand in a game-over frame as the play shot.
  let attempts = 0;
  for (let index = 0; index < limit / STEP; index += 1) {
    world.step(STEP, pilot(world.state), false);
    if (world.state.over) {
      if (name === 'play' && attempts < 3) {
        attempts += 1;
        world.reset();
        world.startWave(3);
        index = -1;
        continue;
      }
      break;
    }
    // The play shot is the moment a chain peaks: a pop event at chain 5 or more ends the
    // staging at once, while the multiplier is still on screen. The event is the check
    // because a chain can finish inside the very step that peaks it.
    if (name === 'play' && world.state.events.some((event) => event.kind === 'pop' && event.chain >= 5)) break;
    // Fallback, only after a minute without a chain: stop once a wave is cleared with a
    // score worth showing.
    if (name === 'play' && index * STEP > 60 && world.state.cleared >= 1 && world.state.score > 800) break;
  }
  const over = world.state.over;
  return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
}
