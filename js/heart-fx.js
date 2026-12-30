/**
 * Animação de coração gigante pulsando e explodindo em dezenas de coraçõezinhos
 * desenhados via Canvas 2D (path Bézier próprio — zero emojis).
 */

const HEART_COLORS = [
  '#ff3b5c',
  '#ff5a36',
  '#ff6b8b',
  '#f4b942',
  '#ff85a1',
  '#f6f0e4'
];

function drawHeartPath(ctx, size) {
  const s = size;
  ctx.beginPath();
  ctx.moveTo(0, s * 0.34);
  ctx.bezierCurveTo(-s * 0.52, -s * 0.14, -s * 0.56, -s * 0.62, 0, -s * 0.24);
  ctx.bezierCurveTo(s * 0.56, -s * 0.62, s * 0.52, -s * 0.14, 0, s * 0.34);
  ctx.closePath();
}

export function giantHeartSvg() {
  return `<svg viewBox="0 0 220 200" width="210" height="190" aria-hidden="true">
    <defs>
      <radialGradient id="ghCore" cx="42%" cy="32%" r="68%">
        <stop offset="0%" stop-color="#ff99ab"/>
        <stop offset="38%" stop-color="#ff3b5c"/>
        <stop offset="82%" stop-color="#c9184a"/>
        <stop offset="100%" stop-color="#8b0f33"/>
      </radialGradient>
      <filter id="ghGlow" x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="8" result="b"/>
        <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
      </filter>
    </defs>
    <path d="M110 176 C32 124 18 66 56 40 C82 22 104 42 110 56 C116 42 138 22 164 40 C202 66 188 124 110 176 Z"
          fill="url(#ghCore)" stroke="#f4b942" stroke-width="4" filter="url(#ghGlow)"/>
    <path d="M70 60 C56 70 52 88 58 104" fill="none" stroke="rgba(255,255,255,0.48)" stroke-width="5" stroke-linecap="round"/>
  </svg>`;
}

export function launchHeartCelebration(canvas, giantEl, cardEl) {
  if (!canvas) return () => {};
  const ctx = canvas.getContext('2d');
  let rafId = 0;
  let stopped = false;
  let burstTimer = 0;
  let cardTimer = 0;
  let fountainTimer = 0;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();
  window.addEventListener('resize', resize);

  const particles = [];
  const rings = [];

  function spawnRadialBurst(cx, cy, count = 64) {
    rings.push({ x: cx, y: cy, r: 28, maxR: Math.max(window.innerWidth, window.innerHeight) * 0.45, alpha: 0.92, color: '#f4b942' });
    rings.push({ x: cx, y: cy, r: 16, maxR: Math.max(window.innerWidth, window.innerHeight) * 0.3, alpha: 0.85, color: '#ff3b5c' });
    for (let i = 0; i < count; i++) {
      const baseAngle = (Math.PI * 2 * i) / count;
      const angle = baseAngle + (Math.random() - 0.5) * 0.36;
      const speed = 150 + Math.random() * 420;
      const size = 12 + Math.random() * 24;
      particles.push({
        x: cx + Math.cos(angle) * 14,
        y: cy + Math.sin(angle) * 14,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 65,
        gravity: 210 + Math.random() * 140,
        drag: 0.968 + Math.random() * 0.015,
        size,
        rot: (Math.random() - 0.5) * 1.4,
        vrot: (Math.random() - 0.5) * 3.8,
        life: 0,
        maxLife: 1.5 + Math.random() * 1.35,
        color: HEART_COLORS[i % HEART_COLORS.length]
      });
    }
  }

  function spawnFountain(count = 26) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    for (let i = 0; i < count; i++) {
      const sideX = Math.random() < 0.5 ? Math.random() * w * 0.36 : w * 0.64 + Math.random() * w * 0.36;
      particles.push({
        x: sideX,
        y: h + 16 + Math.random() * 60,
        vx: (Math.random() - 0.5) * 70,
        vy: -(110 + Math.random() * 150),
        gravity: -18,
        drag: 0.992,
        size: 10 + Math.random() * 15,
        rot: (Math.random() - 0.5) * 0.8,
        vrot: (Math.random() - 0.5) * 1.6,
        life: 0,
        maxLife: 2.2 + Math.random() * 1.6,
        color: HEART_COLORS[Math.floor(Math.random() * HEART_COLORS.length)]
      });
    }
  }

  // Reinicia estados visuais
  if (giantEl) {
    giantEl.classList.remove('is-beating', 'is-exploding');
    giantEl.hidden = false;
    void giantEl.offsetWidth;
    giantEl.classList.add('is-beating');
  }
  if (cardEl) {
    cardEl.classList.remove('is-revealed');
  }

  let lastTs = performance.now();
  function tick(ts) {
    if (stopped) return;
    const dt = Math.min(0.04, (ts - lastTs) / 1000);
    lastTs = ts;

    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

    // Shockwave rings
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      r.r += (r.maxR - r.r) * Math.min(1, dt * 6.5);
      r.alpha -= dt * 1.6;
      if (r.alpha <= 0.02) {
        rings.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = r.alpha;
      ctx.lineWidth = 4 * r.alpha + 1;
      ctx.stroke();
      ctx.restore();
    }

    // Little hearts
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        particles.splice(i, 1);
        continue;
      }
      p.vx *= p.drag;
      p.vy = p.vy * p.drag + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;
      const t = p.life / p.maxLife;
      const alpha = t < 0.7 ? 1 : Math.max(0, 1 - (t - 0.7) / 0.3);
      const pulse = 1 + 0.08 * Math.sin(p.life * 10);

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.scale(pulse, pulse);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 10;
      drawHeartPath(ctx, p.size);
      ctx.fill();
      ctx.restore();
    }

    rafId = requestAnimationFrame(tick);
  }
  rafId = requestAnimationFrame(tick);

  // Momento da explosão do coração gigante (620ms)
  burstTimer = setTimeout(() => {
    if (stopped) return;
    if (giantEl) {
      giantEl.classList.remove('is-beating');
      giantEl.classList.add('is-exploding');
    }
    spawnRadialBurst(window.innerWidth / 2, window.innerHeight / 2, 64);
  }, 600);

  // Revela cartão "MISSÃO CUMPRIDA" logo após o estouro
  cardTimer = setTimeout(() => {
    if (stopped) return;
    if (giantEl) giantEl.hidden = true;
    if (cardEl) cardEl.classList.add('is-revealed');
  }, 820);

  // Segunda onda suave de coraçõezinhos subindo nas laterais
  fountainTimer = setTimeout(() => {
    if (stopped) return;
    spawnFountain(26);
  }, 1150);

  return function stop() {
    stopped = true;
    clearTimeout(burstTimer);
    clearTimeout(cardTimer);
    clearTimeout(fountainTimer);
    cancelAnimationFrame(rafId);
    window.removeEventListener('resize', resize);
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  };
}
