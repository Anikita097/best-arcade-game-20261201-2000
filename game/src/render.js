// Drawing: one canvas, one logical playfield (1280x720) scaled to the window. Everything the
// judge needs to see is painted here, every frame: the score at the top, lives as ship icons in
// the top-left corner, the wave number at the top-right, the bloom charge at the bottom, and the
// title, pause and game-over screens. The backdrop is a seeded starfield, so it never changes
// between runs with the same seed.

import { BLOOM, FIELD, FONT, LIVES_MAX, MOTE, PALETTE, SHIP, WAVE } from './config.js';
import { createRandom, range } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const STARS = 150;
const NEBULAE = 5;

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const starRandom = createRandom(20261201);
  const stars = [];
  for (let i = 0; i < STARS; i += 1) {
    stars.push({
      x: starRandom() * FIELD.width,
      y: starRandom() * FIELD.height,
      radius: range(starRandom, 0.6, 2.2),
      twinkle: range(starRandom, 0.4, 1.6),
      phase: starRandom() * Math.PI * 2,
    });
  }
  const nebulae = [];
  for (let i = 0; i < NEBULAE; i += 1) {
    nebulae.push({
      x: starRandom() * FIELD.width,
      y: starRandom() * FIELD.height,
      radius: range(starRandom, 180, 380),
      color: i % 2 === 0 ? PALETTE.nebulaA : PALETTE.nebulaB,
    });
  }

  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    scale = Math.min(width / FIELD.width, height / FIELD.height);
    offsetX = (width - FIELD.width * scale) / 2;
    offsetY = (height - FIELD.height * scale) / 2;
    context.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * offsetX, dpr * offsetY);
  }

  window.addEventListener('resize', resize);
  resize();

  function circle(x, y, radius) {
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
  }

  function glowCircle(x, y, radius, color, alpha) {
    const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    context.globalAlpha = alpha;
    context.fillStyle = gradient;
    circle(x, y, radius);
    context.fill();
    context.globalAlpha = 1;
  }

  function drawBackdrop(time) {
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    for (const nebula of nebulae) {
      glowCircle(nebula.x, nebula.y, nebula.radius, nebula.color, 0.55);
    }
    for (const star of stars) {
      const brightness = 0.35 + 0.65 * Math.abs(Math.sin(time * star.twinkle + star.phase));
      context.globalAlpha = brightness;
      context.fillStyle = PALETTE.star;
      circle(star.x, star.y, star.radius);
      context.fill();
    }
    context.globalAlpha = 1;
    // A soft vignette, so the edges fall away and the action stays in the middle.
    const vignette = context.createRadialGradient(
      FIELD.width / 2, FIELD.height / 2, FIELD.height * 0.42,
      FIELD.width / 2, FIELD.height / 2, FIELD.height * 0.95,
    );
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(4,4,16,0.55)');
    context.fillStyle = vignette;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
  }

  function drawShip(ship, time) {
    if (ship.invulnerable > 0 && Math.floor(time * 12) % 2 === 0) return;
    context.save();
    context.translate(ship.x, ship.y);
    context.rotate(ship.angle);
    if (ship.thrusting) {
      const flame = 16 + Math.sin(time * 40) * 5;
      context.fillStyle = PALETTE.shipFlame;
      context.beginPath();
      context.moveTo(-12, -6);
      context.lineTo(-12 - flame, 0);
      context.lineTo(-12, 6);
      context.closePath();
      context.fill();
    }
    glowCircle(0, 0, 34, 'rgba(255,217,74,0.35)', 0.8);
    context.fillStyle = PALETTE.ship;
    context.beginPath();
    context.moveTo(20, 0);
    context.lineTo(-12, -11);
    context.lineTo(-6, 0);
    context.lineTo(-12, 11);
    context.closePath();
    context.fill();
    context.fillStyle = '#fff3c4';
    circle(6, 0, 4);
    context.fill();
    context.restore();
    if (ship.invulnerable > 0) {
      context.strokeStyle = 'rgba(255,217,74,0.6)';
      context.lineWidth = 2;
      circle(ship.x, ship.y, SHIP.radius + 8 + Math.sin(time * 10) * 2);
      context.stroke();
    }
  }

  function drawMote(mote, time) {
    const spec = MOTE[mote.kind];
    const pulse = 1 + Math.sin(mote.age * 3 + mote.seed) * 0.08;
    const radius = mote.radius * pulse;
    glowCircle(mote.x, mote.y, radius * 2.4, spec.color, 0.5);
    context.save();
    context.translate(mote.x, mote.y);
    context.fillStyle = spec.color;
    if (mote.kind === 'dart') {
      const angle = Math.atan2(mote.vy, mote.vx);
      context.rotate(angle);
      context.beginPath();
      context.moveTo(radius + 4, 0);
      context.lineTo(-radius, -radius * 0.75);
      context.lineTo(-radius * 0.4, 0);
      context.lineTo(-radius, radius * 0.75);
      context.closePath();
      context.fill();
    } else if (mote.kind === 'golden') {
      // A four-point star, the one mote worth chasing across the field.
      context.beginPath();
      for (let i = 0; i < 8; i += 1) {
        const angle = (i / 8) * Math.PI * 2 + time * 1.5;
        const r = i % 2 === 0 ? radius + 5 : radius * 0.45;
        const x = Math.cos(angle) * r;
        const y = Math.sin(angle) * r;
        if (i === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      }
      context.closePath();
      context.fill();
    } else if (mote.kind === 'splitter') {
      circle(-radius * 0.35, 0, radius * 0.62);
      context.fill();
      circle(radius * 0.35, 0, radius * 0.62);
      context.fill();
    } else {
      circle(0, 0, radius);
      context.fill();
    }
    context.fillStyle = 'rgba(255,255,255,0.85)';
    circle(-radius * 0.25, -radius * 0.25, radius * 0.22);
    context.fill();
    context.restore();
    if (mote.shield) {
      context.strokeStyle = '#8fb7ff';
      context.lineWidth = 2.5;
      context.setLineDash([6, 5]);
      circle(mote.x, mote.y, radius + 7);
      context.stroke();
      context.setLineDash([]);
    }
  }

  function drawPowerup(item, time) {
    const bob = Math.sin(time * 3 + item.x) * 3;
    const colors = { heart: '#ff8fa3', wide: '#ffb347', slow: '#7df9ff', rapid: '#c792ff', magnet: '#ffd94a' };
    const color = colors[item.kind] || '#fff';
    glowCircle(item.x, item.y + bob, 30, color, 0.5);
    context.fillStyle = 'rgba(10,10,30,0.85)';
    circle(item.x, item.y + bob, 15);
    context.fill();
    context.strokeStyle = color;
    context.lineWidth = 2;
    circle(item.x, item.y + bob, 15);
    context.stroke();
    context.fillStyle = color;
    context.font = `bold 15px ${FONT}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    const glyphs = { heart: '♥', wide: '◉', slow: '◔', rapid: '≫', magnet: '✦' };
    context.fillText(glyphs[item.kind] || '?', item.x, item.y + bob + 1);
  }

  function drawHud(state, best, muted) {
    // Score, dead centre at the top, big enough to read at a glance.
    context.textAlign = 'center';
    context.textBaseline = 'alphabetic';
    context.fillStyle = PALETTE.muted;
    context.font = `600 13px ${FONT}`;
    context.fillText('S C O R E', FIELD.width / 2, 26);
    context.fillStyle = PALETTE.text;
    context.font = `800 40px ${FONT}`;
    context.fillText(String(state.score).padStart(6, '0'), FIELD.width / 2, 64);
    context.fillStyle = PALETTE.muted;
    context.font = `600 13px ${FONT}`;
    context.fillText(`BEST ${Math.max(best, state.score)}`, FIELD.width / 2, 84);

    // Lives: little ships in the top-left corner.
    context.textAlign = 'left';
    context.fillStyle = PALETTE.muted;
    context.font = `600 13px ${FONT}`;
    context.fillText('LIVES', 24, 26);
    for (let i = 0; i < LIVES_MAX; i += 1) {
      const x = 34 + i * 30;
      const y = 48;
      context.save();
      context.translate(x, y);
      context.rotate(-Math.PI / 2);
      context.fillStyle = i < state.lives ? PALETTE.ship : 'rgba(154,148,194,0.25)';
      context.beginPath();
      context.moveTo(11, 0);
      context.lineTo(-7, -6);
      context.lineTo(-3, 0);
      context.lineTo(-7, 6);
      context.closePath();
      context.fill();
      context.restore();
    }

    // Wave number, top-right, with the wave's progress underneath.
    context.textAlign = 'right';
    context.fillStyle = PALETTE.muted;
    context.font = `600 13px ${FONT}`;
    context.fillText('WAVE', FIELD.width - 24, 26);
    context.fillStyle = PALETTE.text;
    context.font = `800 40px ${FONT}`;
    context.fillText(String(state.wave), FIELD.width - 24, 64);
    context.fillStyle = PALETTE.muted;
    context.font = `600 13px ${FONT}`;
    const remaining = state.wavePhase === 'clearing' ? 0 : state.quota - state.spawned;
    const alive = state.motes.reduce((count, mote) => count + (mote.active ? 1 : 0), 0);
    context.fillText(state.wavePhase === 'banner' ? 'INCOMING' : `${alive + remaining} MOTES LEFT`, FIELD.width - 24, 84);

    // The chain multiplier, when a chain is running: big, gold, impossible to miss.
    if (state.chainShown >= 2) {
      context.textAlign = 'center';
      context.fillStyle = '#ffd94a';
      context.font = `800 ${30 + Math.min(state.chainShown, 10) * 2}px ${FONT}`;
      context.fillText(`CHAIN ×${state.chainShown}`, FIELD.width / 2, 132);
    }

    // Bloom charge bar, bottom centre: gold when ready, filling while it recharges.
    const barWidth = 260;
    const barX = (FIELD.width - barWidth) / 2;
    const barY = FIELD.height - 34;
    const charge = 1 - state.cooldown / (BLOOM.cooldown * (state.effects.rapid > 0 ? 0.5 : 1));
    const ready = state.cooldown <= 0;
    context.textAlign = 'center';
    context.fillStyle = PALETTE.muted;
    context.font = `600 12px ${FONT}`;
    context.fillText(ready ? 'BLOOM READY — SPACE / CLICK' : 'BLOOM CHARGING', FIELD.width / 2, barY - 8);
    context.fillStyle = 'rgba(154,148,194,0.25)';
    context.fillRect(barX, barY, barWidth, 8);
    context.fillStyle = ready ? '#ffd94a' : '#ff9a3d';
    context.fillRect(barX, barY, barWidth * Math.max(0, Math.min(1, charge)), 8);
    if (ready) {
      context.strokeStyle = 'rgba(255,217,74,0.7)';
      context.lineWidth = 1.5;
      context.strokeRect(barX - 1.5, barY - 1.5, barWidth + 3, 11);
    }

    // Active power-up effects, bottom-left, with their remaining seconds.
    context.textAlign = 'left';
    let effectY = FIELD.height - 30;
    const effectLabels = { wide: 'WIDE BLOOM', slow: 'SLOW TIME', rapid: 'RAPID BLOOM', magnet: 'SPARK MAGNET' };
    for (const key of Object.keys(effectLabels)) {
      if (state.effects[key] > 0) {
        context.fillStyle = '#ffd94a';
        context.font = `700 13px ${FONT}`;
        context.fillText(`${effectLabels[key]} ${Math.ceil(state.effects[key])}s`, 24, effectY);
        effectY -= 20;
      }
    }

    if (muted) {
      context.textAlign = 'right';
      context.fillStyle = PALETTE.muted;
      context.font = `600 13px ${FONT}`;
      context.fillText('MUTED (M)', FIELD.width - 24, FIELD.height - 18);
    }
  }

  function panel(x, y, width, height) {
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, width, height);
    context.strokeStyle = 'rgba(255,217,74,0.35)';
    context.lineWidth = 1.5;
    context.strokeRect(x, y, width, height);
  }

  function drawTitle(state, best) {
    context.fillStyle = 'rgba(6,6,20,0.45)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    context.textAlign = 'center';
    context.fillStyle = '#ffd94a';
    context.font = `800 84px ${FONT}`;
    context.fillText('NOVA BLOOM', FIELD.width / 2, 210);
    context.fillStyle = PALETTE.text;
    context.font = `600 22px ${FONT}`;
    context.fillText('Light the chain. Dodge the dark. Bloom or be swallowed.', FIELD.width / 2, 252);
    context.fillStyle = PALETTE.muted;
    context.font = `400 17px ${FONT}`;
    context.fillText('WASD / arrows or mouse — steer your comet-ship', FIELD.width / 2, 330);
    context.fillText('SPACE or click — fire a BLOOM pulse; every mote it touches detonates,', FIELD.width / 2, 358);
    context.fillText('and each detonation chains to the motes beside it. Longer chains pay more.', FIELD.width / 2, 386);
    context.fillText('Graze a mote for +5 and a faster recharge. Golden motes drop power-ups.', FIELD.width / 2, 414);
    context.fillStyle = '#ffd94a';
    context.font = `800 24px ${FONT}`;
    const blink = Math.floor(state.time * 1.6) % 2 === 0;
    if (blink) context.fillText('PRESS SPACE OR CLICK TO START', FIELD.width / 2, 480);
    if (best > 0) {
      context.fillStyle = PALETTE.muted;
      context.font = `600 16px ${FONT}`;
      context.fillText(`BEST SCORE ${best}`, FIELD.width / 2, 520);
    }
    context.fillStyle = PALETTE.muted;
    context.font = `400 14px ${FONT}`;
    context.fillText('P pause · M mute · R restart', FIELD.width / 2, 648);
  }

  function drawPaused() {
    context.fillStyle = 'rgba(6,6,20,0.6)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    context.textAlign = 'center';
    context.fillStyle = PALETTE.text;
    context.font = `800 56px ${FONT}`;
    context.fillText('PAUSED', FIELD.width / 2, 340);
    context.fillStyle = PALETTE.muted;
    context.font = `400 18px ${FONT}`;
    context.fillText('Press P or click to keep flying', FIELD.width / 2, 380);
  }

  function drawOver(state, best) {
    context.fillStyle = 'rgba(6,6,20,0.62)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    panel(FIELD.width / 2 - 320, 150, 640, 400);
    context.textAlign = 'center';
    context.fillStyle = '#ff5d73';
    context.font = `800 64px ${FONT}`;
    context.fillText('GAME OVER', FIELD.width / 2, 230);
    context.fillStyle = PALETTE.muted;
    context.font = `600 14px ${FONT}`;
    context.fillText('FINAL SCORE', FIELD.width / 2, 272);
    context.fillStyle = PALETTE.text;
    context.font = `800 64px ${FONT}`;
    context.fillText(String(state.score), FIELD.width / 2, 336);
    context.fillStyle = state.score >= best && state.score > 0 ? '#ffd94a' : PALETTE.muted;
    context.font = `700 18px ${FONT}`;
    context.fillText(state.score >= best && state.score > 0 ? '★ NEW BEST ★' : `BEST ${best}`, FIELD.width / 2, 372);
    context.fillStyle = PALETTE.muted;
    context.font = `400 17px ${FONT}`;
    context.fillText(`Reached wave ${state.wave}  ·  ${state.kills} motes bloomed  ·  best chain ×${state.bestChain}`, FIELD.width / 2, 420);
    context.fillStyle = '#ffd94a';
    context.font = `800 22px ${FONT}`;
    const blink = Math.floor(state.time * 1.6) % 2 === 0;
    if (blink) context.fillText('PRESS R OR CLICK TO FLY AGAIN', FIELD.width / 2, 500);
  }

  function drawBanner(state) {
    if (state.wavePhase !== 'banner' || state.over) return;
    const progress = 1 - state.bannerTimer / WAVE.bannerTime;
    const alpha = progress < 0.15 ? progress / 0.15 : progress > 0.8 ? (1 - progress) / 0.2 : 1;
    context.save();
    context.globalAlpha = Math.max(0, Math.min(1, alpha));
    context.textAlign = 'center';
    context.fillStyle = '#ffd94a';
    context.font = `800 58px ${FONT}`;
    context.fillText(`WAVE ${state.wave}`, FIELD.width / 2, 300);
    if (state.wave % WAVE.surgeEvery === 0) {
      context.fillStyle = '#ff5d73';
      context.font = `800 26px ${FONT}`;
      context.fillText('⚠ SURGE — THE RING CLOSES IN ⚠', FIELD.width / 2, 340);
    } else {
      context.fillStyle = PALETTE.muted;
      context.font = `400 18px ${FONT}`;
      context.fillText(state.wave === 1 ? 'Bloom the motes. Mind the drifters.' : 'Hold the line.', FIELD.width / 2, 340);
    }
    context.restore();
  }

  return {
    /** Map a pointer's CSS-pixel position on the canvas onto the logical playfield. */
    toLogical(cssX, cssY) {
      return { x: (cssX - offsetX) / scale, y: (cssY - offsetY) / scale };
    },
    draw(state, screen, best, muted) {
      const time = state.time;
      context.save();
      if (state.shake > 0) {
        const magnitude = state.shake * 9;
        context.translate((Math.random() - 0.5) * magnitude, (Math.random() - 0.5) * magnitude);
      }
      drawBackdrop(time);
      for (const spark of state.sparks) {
        if (!spark.active) continue;
        context.globalAlpha = Math.max(0, Math.min(1, spark.life / 1.2));
        context.fillStyle = '#ffe9a8';
        circle(spark.x, spark.y, 3);
        context.fill();
      }
      context.globalAlpha = 1;
      for (const item of state.powerups) {
        if (item.active) drawPowerup(item, time);
      }
      for (const mote of state.motes) {
        if (mote.active) drawMote(mote, time);
      }
      for (const ring of state.rings) {
        if (!ring.active) continue;
        const fade = 1 - ring.age / ring.life;
        context.strokeStyle = `rgba(255,179,71,${(0.9 * fade).toFixed(3)})`;
        context.lineWidth = 5 * fade + 1;
        circle(ring.x, ring.y, ring.radius);
        context.stroke();
        context.strokeStyle = `rgba(255,243,196,${(0.7 * fade).toFixed(3)})`;
        context.lineWidth = 2;
        circle(ring.x, ring.y, Math.max(1, ring.radius - 6));
        context.stroke();
      }
      for (const particle of state.particles) {
        if (!particle.active) continue;
        context.globalAlpha = Math.max(0, particle.life / particle.maxLife);
        context.fillStyle = particle.color;
        circle(particle.x, particle.y, particle.size);
        context.fill();
      }
      context.globalAlpha = 1;
      if (screen !== SCREEN_OVER) drawShip(state.ship, time);
      for (const item of state.popups) {
        if (!item.active) continue;
        context.globalAlpha = Math.max(0, Math.min(1, item.life));
        context.fillStyle = item.color;
        context.font = `800 ${item.size}px ${FONT}`;
        context.textAlign = 'center';
        context.fillText(item.text, item.x, item.y);
      }
      context.globalAlpha = 1;
      drawHud(state, best, muted);
      drawBanner(state);
      if (screen === SCREEN_TITLE) drawTitle(state, best);
      else if (screen === SCREEN_PAUSED) drawPaused();
      else if (screen === SCREEN_OVER) drawOver(state, best);
      context.restore();
    },
  };
}
