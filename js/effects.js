/* ==========================================================================
   КВАРТАЛ МАКС · Ultra-Smooth Mobile-Optimized Canvas 2D Special Effects
   - Mobile dpr=1 + lightweight snowflake count (4x less GPU fillrate!)
   - Pauses snowfall redraw while actively scratching for locked 60 FPS
   - Skips fx-canvas clear/draw completely when idle (0 particles)
   ========================================================================== */

window.MaksFX = (() => {
  const snowCanvas = document.getElementById('snow-canvas');
  const fxCanvas = document.getElementById('fx-canvas');
  const snowCtx = snowCanvas ? snowCanvas.getContext('2d') : null;
  const fxCtx = fxCanvas ? fxCanvas.getContext('2d') : null;

  let width = window.innerWidth;
  let height = window.innerHeight;
  let dpr = 1;

  let snowEnabled = true;
  let scratchingActive = false;
  let fxWasDirty = false;
  let pointerX = width * 0.5;
  let pointerY = height * 0.5;
  let tiltWind = 0;
  let blizzardUntil = 0;

  const snowflakes = [];
  const particles = [];
  const shockwaves = [];

  const PALETTE = {
    red: '#ff0b17',
    burgundy: '#330219',
    amber: '#f59a23',
    gold: '#ffd166',
    white: '#ffffff',
    frost: '#d9ecff'
  };

  function resize() {
    width = window.innerWidth;
    height = window.innerHeight;
    // Use dpr=1 on phones/tablets for 4x faster full-screen GPU compositing!
    dpr = width <= 900 ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);

    [snowCanvas, fxCanvas].forEach((c) => {
      if (!c) return;
      c.width = Math.floor(width * dpr);
      c.height = Math.floor(height * dpr);
      c.style.width = `${width}px`;
      c.style.height = `${height}px`;
    });

    if (snowCtx) snowCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (fxCtx) fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function initSnow() {
    snowflakes.length = 0;
    const isMobile = width <= 780;
    const count = isMobile ? 28 : Math.min(72, Math.max(40, Math.floor(width / 20)));
    for (let i = 0; i < count; i++) {
      const layer = Math.random();
      snowflakes.push({
        x: Math.random() * width,
        y: Math.random() * height,
        r: 1.3 + layer * 2.8,
        vy: 0.45 + layer * 1.1,
        vx: (Math.random() - 0.5) * 0.4,
        wobble: Math.random() * Math.PI * 2,
        wobbleSpeed: 0.01 + Math.random() * 0.018,
        alpha: 0.28 + layer * 0.5,
        crystal: !isMobile && layer > 0.84
      });
    }
  }

  function renderSnow() {
    if (!snowCtx || !snowEnabled || scratchingActive) return;
    snowCtx.clearRect(0, 0, width, height);

    const now = performance.now();
    const isBlizzard = now < blizzardUntil;
    const speedMult = isBlizzard ? 3.2 : 1;
    const baseWind = ((pointerX / Math.max(width, 1)) - 0.5) * 0.75 + tiltWind * 2.2;
    const wind = isBlizzard ? baseWind * 2.2 + 3.0 : baseWind;

    snowCtx.fillStyle = '#ffffff';
    for (let i = 0; i < snowflakes.length; i++) {
      const f = snowflakes[i];
      f.wobble += f.wobbleSpeed * speedMult;
      f.x += (f.vx + Math.sin(f.wobble) * 0.4 + wind) * (isBlizzard ? 1.5 : 1);
      f.y += f.vy * speedMult;

      if (f.y > height + 10) {
        f.y = -10;
        f.x = Math.random() * width;
      }
      if (f.x > width + 10) f.x = -10;
      if (f.x < -10) f.x = width + 10;

      snowCtx.globalAlpha = f.alpha;
      snowCtx.beginPath();
      snowCtx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      snowCtx.fill();
    }
    snowCtx.globalAlpha = 1;
  }

  function spawnConfettiBurst(x, y, rarity = 'standard') {
    const isMobile = width <= 780;
    const countMap = isMobile
      ? { standard: 28, special: 42, legendary: 64, finale: 88 }
      : { standard: 44, special: 68, legendary: 100, finale: 140 };
    const count = countMap[rarity] || 36;
    const colors =
      rarity === 'finale' || rarity === 'legendary'
        ? [PALETTE.red, PALETTE.gold, PALETTE.amber, PALETTE.white, PALETTE.burgundy]
        : [PALETTE.red, PALETTE.burgundy, PALETTE.white, PALETTE.amber];

    shockwaves.push({
      x,
      y,
      r: 14,
      maxR: rarity === 'finale' ? 280 : rarity === 'legendary' ? 200 : 140,
      color: rarity === 'finale' ? PALETTE.gold : PALETTE.red,
      alpha: 0.85,
      lineWidth: rarity === 'finale' ? 3.5 : 2.2
    });

    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const speed = (rarity === 'finale' ? 4.2 : 3.0) + Math.random() * (rarity === 'finale' ? 9.5 : 7.5);
      const isSpark = Math.random() > 0.55;
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (2 + Math.random() * 2.5),
        gravity: isSpark ? 0.14 : 0.22,
        drag: 0.975,
        size: isSpark ? 2.4 + Math.random() * 3.0 : 5 + Math.random() * 6,
        w: 6 + Math.random() * 6,
        h: 3 + Math.random() * 3.5,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.25,
        color: colors[Math.floor(Math.random() * colors.length)],
        life: 1,
        decay: 0.013 + Math.random() * 0.012,
        kind: isSpark ? 'star' : 'ribbon'
      });
    }

    if (rarity === 'legendary' || rarity === 'finale') {
      const volleys = rarity === 'finale' ? (isMobile ? 2 : 3) : 1;
      for (let v = 1; v <= volleys; v++) {
        setTimeout(() => {
          spawnFireworkVolley(width * (0.22 + Math.random() * 0.56), height * (0.2 + Math.random() * 0.3));
        }, v * 300);
      }
    }
  }

  function spawnFireworkVolley(x, y) {
    const colors = [PALETTE.red, PALETTE.gold, PALETTE.amber, PALETTE.white];
    const n = width <= 780 ? 26 : 38;
    for (let i = 0; i < n; i++) {
      const angle = (Math.PI * 2 * i) / n + (Math.random() - 0.5) * 0.15;
      const speed = 2.5 + Math.random() * 6.8;
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        gravity: 0.12,
        drag: 0.96,
        size: 3 + Math.random() * 3,
        w: 5,
        h: 5,
        rot: Math.random() * Math.PI,
        vRot: 0.12,
        color: colors[i % colors.length],
        life: 1,
        decay: 0.018 + Math.random() * 0.01,
        kind: 'star'
      });
    }
  }

  function spawnScratchDust(x, y, theme = 'burgundy') {
    if (particles.length > 48) return; // Cap active dust particles so mobile stays locked at 60 FPS!
    const themeCols = {
      red: ['#ff0b17', '#ffd166', '#ffffff'],
      burgundy: ['#7a1d48', '#ffd166', '#ff0b17'],
      ochre: ['#ffd166', '#f59a23', '#ffffff'],
      frost: ['#ffffff', '#d9ecff', '#ff0b17'],
      finale: ['#ffd166', '#ff0b17', '#ffffff']
    };
    const cols = themeCols[theme] || themeCols.burgundy;
    const count = width <= 780 ? 2 : 3;

    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 0.8 + Math.random() * 2.2;
      particles.push({
        x: x + (Math.random() - 0.5) * 12,
        y: y + (Math.random() - 0.5) * 12,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed + 0.5,
        gravity: 0.16,
        drag: 0.94,
        size: 2 + Math.random() * 2,
        w: 3.5 + Math.random() * 2.5,
        h: 2 + Math.random() * 2,
        rot: Math.random() * Math.PI,
        vRot: (Math.random() - 0.5) * 0.3,
        color: cols[Math.floor(Math.random() * cols.length)],
        life: 0.9,
        decay: 0.045 + Math.random() * 0.02,
        kind: 'ribbon'
      });
    }
  }

  function spawnFrostTap(x, y) {
    for (let i = 0; i < 14; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.4 + Math.random() * 3.5;
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 0.8,
        gravity: 0.08,
        drag: 0.95,
        size: 2 + Math.random() * 2.5,
        w: 4,
        h: 4,
        rot: Math.random() * Math.PI,
        vRot: 0.1,
        color: i % 2 === 0 ? PALETTE.white : PALETTE.frost,
        life: 1,
        decay: 0.032 + Math.random() * 0.015,
        kind: 'ribbon'
      });
    }
  }

  function drawStar(ctx, size) {
    ctx.beginPath();
    ctx.moveTo(0, -size * 1.4);
    ctx.lineTo(size * 0.35, -size * 0.35);
    ctx.lineTo(size * 1.4, 0);
    ctx.lineTo(size * 0.35, size * 0.35);
    ctx.lineTo(0, size * 1.4);
    ctx.lineTo(-size * 0.35, size * 0.35);
    ctx.lineTo(-size * 1.4, 0);
    ctx.lineTo(-size * 0.35, -size * 0.35);
    ctx.closePath();
    ctx.fill();
  }

  function renderFX() {
    if (!fxCtx) return;
    if (particles.length === 0 && shockwaves.length === 0) {
      if (fxWasDirty) {
        fxCtx.clearRect(0, 0, width, height);
        fxWasDirty = false;
      }
      return;
    }

    fxWasDirty = true;
    fxCtx.clearRect(0, 0, width, height);

    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const s = shockwaves[i];
      s.r += (s.maxR - s.r) * 0.13 + 3;
      s.alpha *= 0.9;
      if (s.alpha < 0.02 || s.r >= s.maxR) {
        shockwaves.splice(i, 1);
        continue;
      }
      fxCtx.save();
      fxCtx.globalAlpha = s.alpha;
      fxCtx.strokeStyle = s.color;
      fxCtx.lineWidth = s.lineWidth;
      fxCtx.beginPath();
      fxCtx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      fxCtx.stroke();
      fxCtx.restore();
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.vx *= p.drag;
      p.vy = p.vy * p.drag + p.gravity;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vRot;
      p.life -= p.decay;

      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }

      fxCtx.save();
      fxCtx.translate(p.x, p.y);
      fxCtx.rotate(p.rot);
      fxCtx.globalAlpha = Math.max(0, Math.min(1, p.life));
      fxCtx.fillStyle = p.color;
      if (p.kind === 'star') drawStar(fxCtx, p.size);
      else fxCtx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      fxCtx.restore();
    }
  }

  function loop() {
    renderSnow();
    renderFX();
    requestAnimationFrame(loop);
  }

  function setSnowEnabled(val) {
    snowEnabled = Boolean(val);
    if (snowCanvas) snowCanvas.classList.toggle('is-hidden', !snowEnabled);
    return snowEnabled;
  }

  function setScratchingActive(active) {
    scratchingActive = Boolean(active);
  }

  function setTiltWind(val) {
    tiltWind = Math.max(-1.5, Math.min(1.5, Number(val) || 0));
  }

  function triggerBlizzard(durationMs = 4000) {
    setSnowEnabled(true);
    blizzardUntil = performance.now() + durationMs;
    const n = width <= 780 ? 32 : 55;
    for (let i = 0; i < n; i++) {
      particles.push({
        x: Math.random() * width,
        y: -10 - Math.random() * 100,
        vx: 2.2 + Math.random() * 4.2,
        vy: 3.0 + Math.random() * 4.2,
        gravity: 0.04,
        drag: 0.995,
        size: 2.6 + Math.random() * 3.2,
        w: 5,
        h: 5,
        rot: Math.random() * Math.PI,
        vRot: 0.14,
        color: i % 3 === 0 ? '#ffd166' : '#ffffff',
        life: 1.3,
        decay: 0.01 + Math.random() * 0.006,
        kind: 'ribbon'
      });
    }
  }

  function init() {
    resize();
    initSnow();
    window.addEventListener('resize', () => {
      resize();
      initSnow();
    });
    window.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerType === 'touch') return;
        pointerX = e.clientX;
        pointerY = e.clientY;
      },
      { passive: true }
    );
    requestAnimationFrame(loop);
  }

  return {
    init,
    spawnConfettiBurst,
    spawnScratchDust,
    spawnFrostTap,
    setScratchingActive,
    setTiltWind,
    triggerBlizzard,
    setSnowEnabled,
    isSnowEnabled: () => snowEnabled
  };
})();
