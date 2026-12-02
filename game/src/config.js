// NOVA BLOOM — every tuning number and colour in one place. The playfield is a fixed
// 1280x720 logical area; the renderer scales it to the window, so no rule below depends on
// the screen size. The look: warm amber/gold blooms against cool teal and violet motes on a
// deep indigo field, so the eye always finds the nearest threat and the next chain.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

export const SHIP = {
  radius: 14,
  thrust: 1500,
  maxSpeed: 430,
  drag: 2.6,
  /** Seconds of mercy after a hit, during which the ship blinks and cannot be hit again. */
  invulnerable: 2.0,
  /** How close a mote must pass, without touching, to count as a graze. */
  grazeRadius: 56,
};

export const LIVES_START = 3;
export const LIVES_MAX = 5;

/** The bloom pulse: the ring the ship fires, and the chain it sets off. */
export const BLOOM = {
  baseRadius: 165,
  /** Seconds the ring takes to reach full size. */
  expandTime: 0.42,
  /** Seconds before the pulse can fire again. */
  cooldown: 1.45,
  /** How far a detonation reaches to light the next mote. */
  chainRadius: 150,
  /** Delay between one detonation in a chain and the next. */
  chainDelay: 0.07,
  /** Cooldown refunded per mote detonated, and per graze. */
  killRefund: 0.07,
  grazeRefund: 0.18,
};

/** Mote kinds. hp 2 means the first bloom hit only cracks the shield. */
export const MOTE = {
  drift: { radius: 15, speed: 55, hp: 1, points: 50, color: '#5ee6d8' },
  dart: { radius: 12, speed: 150, hp: 1, points: 80, color: '#c792ff' },
  splitter: { radius: 19, speed: 70, hp: 1, points: 100, color: '#ff9ecf' },
  shielded: { radius: 18, speed: 62, hp: 2, points: 150, color: '#8fb7ff' },
  mini: { radius: 9, speed: 190, hp: 1, points: 30, color: '#ff9ecf' },
  golden: { radius: 13, speed: 260, hp: 1, points: 500, color: '#ffd94a' },
};

/** Waves: how many motes a wave sends, how fast they arrive, and what may appear in it. */
export const WAVE = {
  /** Motes in wave n (before the surge bonus). */
  quota: (n) => 6 + n * 3,
  /** Seconds between spawns at the start of wave n. */
  spawnInterval: (n) => Math.max(0.34, 1.15 - n * 0.07),
  /** Seconds the "WAVE N" banner holds before spawning starts. */
  bannerTime: 2.2,
  /** Every 5th wave is a surge: a dense ring of drifters closes in. */
  surgeEvery: 5,
  surgeBonus: 10,
  /** Wave-clear bonus, per wave. */
  clearBonus: (n) => 100 * n,
};

export const SPARK = {
  /** Score sparks each detonation throws out, and what one is worth. */
  perKill: 3,
  points: 10,
  life: 4.0,
  collectRadius: 30,
};

export const POWERUP = {
  /** A golden mote always drops one; a wave clear sometimes does too. */
  waveClearChance: 0.5,
  life: 10.0,
  wideRadiusMult: 1.6,
  wideTime: 15,
  slowFactor: 0.5,
  slowTime: 8,
  rapidCooldownMult: 0.5,
  rapidTime: 10,
  magnetTime: 12,
};

/** How many motes, sparks, rings, particles and popups can exist at once; pools are allocated once. */
export const POOL = { motes: 96, sparks: 320, rings: 24, particles: 512, popups: 48, powerups: 12 };

export const PALETTE = {
  backdrop: '#0a0a1e',
  nebulaA: '#1b1440',
  nebulaB: '#241a3d',
  star: '#dfe6ff',
  ship: '#ffd94a',
  shipFlame: '#ff9a3d',
  ring: '#ffb347',
  ringHot: '#fff3c4',
  text: '#f4f1ff',
  muted: '#9a94c2',
  panel: 'rgba(12, 12, 34, 0.72)',
  danger: '#ff5d73',
  graze: '#7df9ff',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'nova-bloom.best';
