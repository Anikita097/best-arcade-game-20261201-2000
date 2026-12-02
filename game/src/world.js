// The game's rules and state, with no drawing and no browser in it: the ship, the motes and
// their waves, the bloom pulse and its chain reactions, sparks, power-ups, score, lives and
// waves. step() advances one fixed step and queues what happened in state.events, so the caller
// can play sounds without the world knowing about audio. Nothing here allocates after
// createWorld returns: every entity lives in a pool that is allocated once, at boot.

import { BLOOM, FIELD, LIVES_MAX, LIVES_START, MOTE, POOL, POWERUP, SHIP, SPARK, WAVE } from './config.js';
import { pick, range } from './random.js';

export const EVENT_BLOOM = 'bloom';
export const EVENT_POP = 'pop';
export const EVENT_SHIELD = 'shield';
export const EVENT_GRAZE = 'graze';
export const EVENT_SPARK = 'spark';
export const EVENT_HIT = 'hit';
export const EVENT_OVER = 'over';
export const EVENT_WAVE_CLEAR = 'wave-clear';
export const EVENT_POWERUP = 'powerup';
export const EVENT_WAVE_START = 'wave-start';

const MOTES_BY_WAVE = [
  ['drift'],
  ['drift', 'dart'],
  ['drift', 'dart', 'splitter'],
  ['drift', 'dart', 'splitter', 'shielded'],
  ['drift', 'dart', 'splitter', 'shielded', 'golden'],
];
const POWERUP_KINDS = ['heart', 'wide', 'slow', 'rapid', 'magnet'];

function distanceSquared(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

export function createWorld(random) {
  const ship = {
    x: FIELD.width / 2, y: FIELD.height / 2, vx: 0, vy: 0,
    angle: -Math.PI / 2, invulnerable: 0, thrusting: false,
  };
  const motes = [];
  for (let i = 0; i < POOL.motes; i += 1) {
    motes.push({ active: false, kind: 'drift', x: 0, y: 0, vx: 0, vy: 0, radius: 0, hp: 1, shield: false, grazed: false, seed: 0, age: 0, scheduled: false });
  }
  const sparks = [];
  for (let i = 0; i < POOL.sparks; i += 1) {
    sparks.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0 });
  }
  const rings = [];
  for (let i = 0; i < POOL.rings; i += 1) {
    rings.push({ active: false, x: 0, y: 0, radius: 0, maxRadius: 0, age: 0, life: 0 });
  }
  const particles = [];
  for (let i = 0; i < POOL.particles; i += 1) {
    particles.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 0, size: 0, color: '#fff' });
  }
  const popups = [];
  for (let i = 0; i < POOL.popups; i += 1) {
    popups.push({ active: false, x: 0, y: 0, life: 0, text: '', color: '#fff', size: 0 });
  }
  const powerups = [];
  for (let i = 0; i < POOL.powerups; i += 1) {
    powerups.push({ active: false, kind: 'heart', x: 0, y: 0, vy: 0, life: 0 });
  }
  // Pending chain detonations: a mote and the seconds until it goes off.
  const pending = [];
  for (let i = 0; i < POOL.motes; i += 1) pending.push({ mote: null, timer: 0 });

  const state = {
    ship, motes, sparks, rings, particles, popups, powerups,
    score: 0, lives: LIVES_START, wave: 1,
    wavePhase: 'banner', bannerTimer: WAVE.bannerTime,
    spawnTimer: 0, spawned: 0, quota: WAVE.quota(1),
    cooldown: 0, chain: 0, chainShown: 0, chainTimer: 0, bestChain: 0, kills: 0, grazes: 0,
    effects: { wide: 0, slow: 0, rapid: 0, magnet: 0 },
    shake: 0, time: 0, over: false, cleared: 0,
    events: [],
  };

  function free(pool) {
    for (let i = 0; i < pool.length; i += 1) if (!pool[i].active) return pool[i];
    return null;
  }

  function burst(x, y, color, count, speed) {
    for (let i = 0; i < count; i += 1) {
      const particle = free(particles);
      if (particle === null) return;
      const angle = random() * Math.PI * 2;
      const velocity = range(random, speed * 0.3, speed);
      particle.active = true;
      particle.x = x;
      particle.y = y;
      particle.vx = Math.cos(angle) * velocity;
      particle.vy = Math.sin(angle) * velocity;
      particle.maxLife = range(random, 0.3, 0.7);
      particle.life = particle.maxLife;
      particle.size = range(random, 1.5, 3.5);
      particle.color = color;
    }
  }

  function popup(x, y, text, color, size) {
    const item = free(popups);
    if (item === null) return;
    item.active = true;
    // Keep the text on the field: a popup at the edge is clipped by the canvas.
    item.x = Math.min(FIELD.width - 60, Math.max(60, x));
    item.y = y;
    item.life = 1.0;
    item.text = text;
    item.color = color;
    item.size = size;
  }

  function dropSparks(x, y) {
    for (let i = 0; i < SPARK.perKill; i += 1) {
      const spark = free(sparks);
      if (spark === null) return;
      const angle = random() * Math.PI * 2;
      const velocity = range(random, 40, 130);
      spark.active = true;
      spark.x = x;
      spark.y = y;
      spark.vx = Math.cos(angle) * velocity;
      spark.vy = Math.sin(angle) * velocity;
      spark.life = SPARK.life;
    }
  }

  function dropPowerup(x, y, kind) {
    const item = free(powerups);
    if (item === null) return;
    item.active = true;
    item.kind = kind ?? pick(random, POWERUP_KINDS);
    item.x = x;
    item.y = y;
    item.vy = 46;
    item.life = POWERUP.life;
  }

  function scheduleDetonation(mote, delay) {
    if (mote.scheduled) return;
    for (let i = 0; i < pending.length; i += 1) {
      if (pending[i].mote === null) {
        pending[i].mote = mote;
        pending[i].timer = delay;
        mote.scheduled = true;
        return;
      }
    }
  }

  function bloomRadius() {
    return BLOOM.baseRadius * (state.effects.wide > 0 ? POWERUP.wideRadiusMult : 1);
  }

  function fireBloom() {
    if (state.cooldown > 0 || state.over) return false;
    state.cooldown = BLOOM.cooldown * (state.effects.rapid > 0 ? POWERUP.rapidCooldownMult : 1);
    state.chain = 0;
    const ring = free(rings);
    if (ring !== null) {
      ring.active = true;
      ring.x = ship.x;
      ring.y = ship.y;
      ring.radius = 10;
      ring.maxRadius = bloomRadius();
      ring.age = 0;
      ring.life = BLOOM.expandTime + 0.25;
    }
    const radius = bloomRadius();
    const radiusSquared = radius * radius;
    for (let i = 0; i < motes.length; i += 1) {
      const mote = motes[i];
      if (mote.active && distanceSquared(mote.x, mote.y, ship.x, ship.y) <= radiusSquared) {
        scheduleDetonation(mote, 0);
      }
    }
    state.events.push({ kind: EVENT_BLOOM });
    return true;
  }

  function detonate(mote) {
    mote.active = false;
    mote.scheduled = false;
    const spec = MOTE[mote.kind];
    if (mote.shield) {
      mote.shield = false;
      mote.active = true;
      mote.hp = 1;
      burst(mote.x, mote.y, '#8fb7ff', 10, 160);
      popup(mote.x, mote.y - 18, 'SHIELD CRACKED', '#8fb7ff', 15);
      state.events.push({ kind: EVENT_SHIELD });
      return;
    }
    state.chain += 1;
    state.bestChain = Math.max(state.bestChain, state.chain);
    // The multiplier stays on screen for a beat after the chain ends, so a chain's peak is
    // readable instead of flashing past in a single frame.
    state.chainShown = state.chain;
    state.chainTimer = 0.9;
    state.kills += 1;
    const points = spec.points * state.chain;
    state.score += points;
    state.cooldown = Math.max(0, state.cooldown - BLOOM.killRefund);
    burst(mote.x, mote.y, spec.color, 16, 260);
    dropSparks(mote.x, mote.y);
    popup(mote.x, mote.y - 14, `+${points}`, state.chain >= 4 ? '#ffd94a' : '#f4f1ff', state.chain >= 4 ? 22 : 16);
    state.events.push({ kind: EVENT_POP, chain: state.chain });
    if (mote.kind === 'splitter') {
      for (let i = 0; i < 2; i += 1) spawnMote('mini', mote.x, mote.y);
    }
    if (mote.kind === 'golden') dropPowerup(mote.x, mote.y);
    // Light the neighbours: the chain jumps to every mote near this one.
    const chainSquared = BLOOM.chainRadius * BLOOM.chainRadius;
    for (let i = 0; i < motes.length; i += 1) {
      const other = motes[i];
      if (other.active && !other.scheduled && distanceSquared(other.x, other.y, mote.x, mote.y) <= chainSquared) {
        scheduleDetonation(other, BLOOM.chainDelay);
      }
    }
  }

  function spawnMote(kind, x, y) {
    const mote = free(motes);
    if (mote === null) return null;
    const spec = MOTE[kind];
    mote.active = true;
    mote.kind = kind;
    mote.radius = spec.radius;
    mote.hp = spec.hp;
    mote.shield = kind === 'shielded';
    mote.grazed = false;
    mote.scheduled = false;
    mote.age = 0;
    mote.seed = random() * Math.PI * 2;
    if (x !== undefined && y !== undefined) {
      mote.x = x;
      mote.y = y;
    } else {
      // Slip in from a random edge, drifting toward the field.
      const side = Math.floor(random() * 4);
      if (side === 0) { mote.x = range(random, 0, FIELD.width); mote.y = -24; }
      else if (side === 1) { mote.x = range(random, 0, FIELD.width); mote.y = FIELD.height + 24; }
      else if (side === 2) { mote.x = -24; mote.y = range(random, 0, FIELD.height); }
      else { mote.x = FIELD.width + 24; mote.y = range(random, 0, FIELD.height); }
    }
    const angle = Math.atan2(FIELD.height / 2 - mote.y, FIELD.width / 2 - mote.x) + range(random, -0.7, 0.7);
    const speed = spec.speed * range(random, 0.85, 1.2);
    mote.vx = Math.cos(angle) * speed;
    mote.vy = Math.sin(angle) * speed;
    return mote;
  }

  function waveKinds(n) {
    return MOTES_BY_WAVE[Math.min(n - 1, MOTES_BY_WAVE.length - 1)];
  }

  function startWave(n) {
    state.wave = n;
    state.wavePhase = 'banner';
    state.bannerTimer = WAVE.bannerTime;
    state.spawnTimer = 0;
    state.spawned = 0;
    const surge = n % WAVE.surgeEvery === 0;
    state.quota = WAVE.quota(n) + (surge ? WAVE.surgeBonus : 0);
    state.events.push({ kind: EVENT_WAVE_START, wave: n, surge });
    if (surge) {
      // The surge opens as a ring of drifters closing in from every side.
      for (let i = 0; i < 12; i += 1) {
        const angle = (i / 12) * Math.PI * 2;
        spawnMote('drift', FIELD.width / 2 + Math.cos(angle) * 560, FIELD.height / 2 + Math.sin(angle) * 380);
      }
      state.spawned += 12;
    }
  }

  function reset() {
    ship.x = FIELD.width / 2;
    ship.y = FIELD.height / 2;
    ship.vx = 0;
    ship.vy = 0;
    ship.angle = -Math.PI / 2;
    ship.invulnerable = 0;
    for (const mote of motes) { mote.active = false; mote.scheduled = false; }
    for (const spark of sparks) spark.active = false;
    for (const ring of rings) ring.active = false;
    for (const particle of particles) particle.active = false;
    for (const item of popups) item.active = false;
    for (const item of powerups) item.active = false;
    for (const item of pending) item.mote = null;
    state.score = 0;
    state.lives = LIVES_START;
    state.chain = 0;
    state.chainShown = 0;
    state.chainTimer = 0;
    state.bestChain = 0;
    state.kills = 0;
    state.grazes = 0;
    state.cooldown = 0;
    state.shake = 0;
    state.time = 0;
    state.over = false;
    state.cleared = 0;
    state.effects.wide = 0;
    state.effects.slow = 0;
    state.effects.rapid = 0;
    state.effects.magnet = 0;
    startWave(1);
  }

  function applyPowerup(kind) {
    if (kind === 'heart') {
      state.lives = Math.min(LIVES_MAX, state.lives + 1);
      popup(ship.x, ship.y - 30, '+1 LIFE', '#ff8fa3', 20);
    } else if (kind === 'wide') {
      state.effects.wide = POWERUP.wideTime;
      popup(ship.x, ship.y - 30, 'WIDE BLOOM', '#ffb347', 20);
    } else if (kind === 'slow') {
      state.effects.slow = POWERUP.slowTime;
      popup(ship.x, ship.y - 30, 'SLOW TIME', '#7df9ff', 20);
    } else if (kind === 'rapid') {
      state.effects.rapid = POWERUP.rapidTime;
      popup(ship.x, ship.y - 30, 'RAPID BLOOM', '#c792ff', 20);
    } else if (kind === 'magnet') {
      state.effects.magnet = POWERUP.magnetTime;
      popup(ship.x, ship.y - 30, 'SPARK MAGNET', '#ffd94a', 20);
    }
    state.events.push({ kind: EVENT_POWERUP, powerup: kind });
  }

  function anyMoteAlive() {
    for (let i = 0; i < motes.length; i += 1) if (motes[i].active) return true;
    return false;
  }

  /**
   * One fixed step. `control` is { tx, ty, bloom }: thrust direction (-1/0/1 per axis) and
   * whether the bloom button was pressed this step. With `harmless` set (the title screen's
   * backdrop) motes drift but nothing can hurt the ship and nothing scores.
   */
  function step(dt, control, harmless) {
    state.events.length = 0;
    if (state.over) return;
    state.time += dt;
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 3);
    if (state.cooldown > 0) state.cooldown = Math.max(0, state.cooldown - dt);
    if (state.chainTimer > 0) {
      state.chainTimer = Math.max(0, state.chainTimer - dt);
      if (state.chainTimer === 0) state.chainShown = 0;
    }
    for (const key of Object.keys(state.effects)) {
      if (state.effects[key] > 0) state.effects[key] = Math.max(0, state.effects[key] - dt);
    }
    if (ship.invulnerable > 0) ship.invulnerable = Math.max(0, ship.invulnerable - dt);

    // Steering: thrust, drag, and a hard speed cap; the ship eases toward the pointer when the
    // mouse is doing the steering instead.
    const pointing = control.pointer && control.pointer.active && !control.steering;
    if (pointing) {
      const dx = control.pointer.x - ship.x;
      const dy = control.pointer.y - ship.y;
      const distance = Math.hypot(dx, dy);
      if (distance > 4) {
        const pull = Math.min(1, distance / 120);
        ship.vx += (dx / distance) * SHIP.thrust * pull * dt;
        ship.vy += (dy / distance) * SHIP.thrust * pull * dt;
      } else {
        ship.vx *= Math.max(0, 1 - SHIP.drag * 3 * dt);
        ship.vy *= Math.max(0, 1 - SHIP.drag * 3 * dt);
      }
    } else {
      ship.vx += control.tx * SHIP.thrust * dt;
      ship.vy += control.ty * SHIP.thrust * dt;
    }
    const drag = Math.max(0, 1 - SHIP.drag * dt);
    ship.vx *= drag;
    ship.vy *= drag;
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > SHIP.maxSpeed) {
      ship.vx = (ship.vx / speed) * SHIP.maxSpeed;
      ship.vy = (ship.vy / speed) * SHIP.maxSpeed;
    }
    ship.x = Math.min(FIELD.width - SHIP.radius, Math.max(SHIP.radius, ship.x + ship.vx * dt));
    ship.y = Math.min(FIELD.height - SHIP.radius, Math.max(SHIP.radius, ship.y + ship.vy * dt));
    if (speed > 24) ship.angle = Math.atan2(ship.vy, ship.vx);
    ship.thrusting = pointing ? speed > 60 : (control.tx !== 0 || control.ty !== 0);

    if (control.bloom && !harmless) fireBloom();

    // The chain ticks down: each pending mote goes off in turn.
    for (let i = 0; i < pending.length; i += 1) {
      const item = pending[i];
      if (item.mote === null) continue;
      item.timer -= dt;
      if (item.timer <= 0) {
        const mote = item.mote;
        item.mote = null;
        if (mote.active) detonate(mote);
        else mote.scheduled = false;
      }
    }
    // A chain that has gone quiet resets, so the next bloom starts a fresh multiplier.
    let chainAlive = false;
    for (let i = 0; i < pending.length; i += 1) if (pending[i].mote !== null) { chainAlive = true; break; }
    if (!chainAlive) state.chain = 0;

    // Waves: banner, then spawn the quota, then wait for the field to clear.
    if (!harmless) {
      if (state.wavePhase === 'banner') {
        state.bannerTimer -= dt;
        if (state.bannerTimer <= 0) state.wavePhase = 'spawning';
      } else if (state.wavePhase === 'spawning') {
        state.spawnTimer -= dt;
        if (state.spawnTimer <= 0 && state.spawned < state.quota) {
          const kinds = waveKinds(state.wave);
          let kind = pick(random, kinds);
          // Golden motes are rare: one in twenty spawns, and never two in a row.
          if (kind === 'golden' && random() > 0.05) kind = 'drift';
          spawnMote(kind);
          state.spawned += 1;
          state.spawnTimer += WAVE.spawnInterval(state.wave) * range(random, 0.7, 1.3);
        }
        if (state.spawned >= state.quota) state.wavePhase = 'clearing';
      } else if (state.wavePhase === 'clearing' && !anyMoteAlive()) {
        const bonus = WAVE.clearBonus(state.wave);
        state.score += bonus;
        state.cleared += 1;
        popup(FIELD.width / 2, FIELD.height / 2 - 40, `WAVE ${state.wave} CLEAR  +${bonus}`, '#ffd94a', 26);
        state.events.push({ kind: EVENT_WAVE_CLEAR, wave: state.wave, bonus });
        if (random() < POWERUP.waveClearChance) dropPowerup(range(random, 200, FIELD.width - 200), 60);
        startWave(state.wave + 1);
      }
    } else {
      // The title screen's backdrop: a slow drift of motes, never a wave, never a threat.
      state.spawnTimer -= dt;
      let alive = 0;
      for (let i = 0; i < motes.length; i += 1) if (motes[i].active) alive += 1;
      if (state.spawnTimer <= 0 && alive < 12) {
        spawnMote(pick(random, ['drift', 'dart', 'splitter']));
        state.spawnTimer += 0.7;
      }
    }

    // Motes drift, wobble, and (for darts) lean toward the ship.
    const slow = state.effects.slow > 0 ? POWERUP.slowFactor : 1;
    for (let i = 0; i < motes.length; i += 1) {
      const mote = motes[i];
      if (!mote.active) continue;
      mote.age += dt;
      const wobble = Math.sin(mote.age * 2.2 + mote.seed) * 22;
      if (mote.kind === 'dart') {
        const dx = ship.x - mote.x;
        const dy = ship.y - mote.y;
        const distance = Math.hypot(dx, dy) || 1;
        mote.vx += (dx / distance) * 130 * dt * slow;
        mote.vy += (dy / distance) * 130 * dt * slow;
      }
      mote.x += (mote.vx + Math.cos(mote.seed) * wobble * 0.4) * slow * dt;
      mote.y += (mote.vy + Math.sin(mote.seed) * wobble * 0.4) * slow * dt;
      // A mote that drifts off the far side wraps back in from a random edge.
      if (mote.x < -60 || mote.x > FIELD.width + 60 || mote.y < -60 || mote.y > FIELD.height + 60) {
        mote.active = false;
        mote.scheduled = false;
        continue;
      }
      if (harmless) continue;
      const distanceSquaredToShip = distanceSquared(mote.x, mote.y, ship.x, ship.y);
      const touch = mote.radius + SHIP.radius;
      if (distanceSquaredToShip < touch * touch) {
        if (ship.invulnerable === 0) {
          mote.active = false;
          mote.scheduled = false;
          state.lives -= 1;
          ship.invulnerable = SHIP.invulnerable;
          state.shake = 1;
          burst(ship.x, ship.y, '#ff5d73', 26, 320);
          state.events.push({ kind: EVENT_HIT, lives: state.lives });
          if (state.lives <= 0) {
            state.over = true;
            burst(ship.x, ship.y, '#ffd94a', 60, 420);
            state.events.push({ kind: EVENT_OVER, score: state.score });
          }
        }
      } else if (!mote.grazed && distanceSquaredToShip < SHIP.grazeRadius * SHIP.grazeRadius) {
        mote.grazed = true;
        state.grazes += 1;
        state.score += 5;
        state.cooldown = Math.max(0, state.cooldown - BLOOM.grazeRefund);
        popup(mote.x, mote.y - 16, 'GRAZE +5', '#7df9ff', 13);
        state.events.push({ kind: EVENT_GRAZE });
      }
    }

    // Sparks drift, fade, and pay out when the ship sweeps them up.
    for (let i = 0; i < sparks.length; i += 1) {
      const spark = sparks[i];
      if (!spark.active) continue;
      spark.life -= dt;
      if (spark.life <= 0) { spark.active = false; continue; }
      if (state.effects.magnet > 0) {
        const dx = ship.x - spark.x;
        const dy = ship.y - spark.y;
        const distance = Math.hypot(dx, dy) || 1;
        spark.vx += (dx / distance) * 900 * dt;
        spark.vy += (dy / distance) * 900 * dt;
      }
      spark.x += spark.vx * dt;
      spark.y += spark.vy * dt;
      spark.vx *= Math.max(0, 1 - 1.2 * dt);
      spark.vy *= Math.max(0, 1 - 1.2 * dt);
      if (distanceSquared(spark.x, spark.y, ship.x, ship.y) < SPARK.collectRadius * SPARK.collectRadius) {
        spark.active = false;
        state.score += SPARK.points;
        state.events.push({ kind: EVENT_SPARK });
      }
    }

    // Power-ups fall slowly and are picked up on touch.
    for (let i = 0; i < powerups.length; i += 1) {
      const item = powerups[i];
      if (!item.active) continue;
      item.life -= dt;
      if (item.life <= 0) { item.active = false; continue; }
      item.y += item.vy * dt;
      if (item.y > FIELD.height - 20) item.y = FIELD.height - 20;
      if (!harmless && distanceSquared(item.x, item.y, ship.x, ship.y) < (SHIP.radius + 18) * (SHIP.radius + 18)) {
        item.active = false;
        applyPowerup(item.kind);
      }
    }

    // Rings expand and fade; particles fly and fade; popups rise and fade.
    for (let i = 0; i < rings.length; i += 1) {
      const ring = rings[i];
      if (!ring.active) continue;
      ring.age += dt;
      if (ring.age >= ring.life) { ring.active = false; continue; }
      const progress = Math.min(1, ring.age / BLOOM.expandTime);
      ring.radius = 10 + (ring.maxRadius - 10) * (1 - (1 - progress) * (1 - progress));
    }
    for (let i = 0; i < particles.length; i += 1) {
      const particle = particles[i];
      if (!particle.active) continue;
      particle.life -= dt;
      if (particle.life <= 0) { particle.active = false; continue; }
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vx *= Math.max(0, 1 - 2.4 * dt);
      particle.vy *= Math.max(0, 1 - 2.4 * dt);
    }
    for (let i = 0; i < popups.length; i += 1) {
      const item = popups[i];
      if (!item.active) continue;
      item.life -= dt * 0.9;
      item.y -= 34 * dt;
      if (item.life <= 0) item.active = false;
    }
  }

  reset();
  return { state, reset, step, fireBloom, startWave };
}
