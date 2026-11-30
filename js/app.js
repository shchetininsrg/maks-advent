/* ==========================================================================
   КВАРТАЛ МАКС · Interactive Metallic Foil Scratch-Off Advent Calendar
   - Real Canvas 2D scratch-off foil layer on all 31 asymmetric gift cubbies
   - Live coin/finger erasing (destination-out) with flying metallic foil dust
   - Crisp iPhone Taptic Engine & Android haptics + foil-scratch Web Audio
   - Auto-reveals with confetti/fireworks once >= 45% of foil is scratched off
   ========================================================================== */

(() => {
  const STORAGE_KEY = 'maks_advent_v3_stamp';

  // Exact V3 Reference Image Card Finishes & Silhouettes (7x8 Crimson Velvet & Champagne Gold)
  const GOLD_DAYS = new Set([5, 10, 15, 20]);
  const STAMP_DAYS = new Set([1, 3, 5, 6, 9, 13, 14, 15, 17, 18, 20, 22, 25, 27, 29, 30]);
  const LARGE_DAYS = new Set([5, 10, 14, 15, 20]);

  const TEXTURE_URLS = {};
  const loadedTextures = {};
  const scratchControllers = [];

  // Pre-generate a tiny 64x64 luxury matte paper grain pattern once (zero runtime cost)
  let paperGrainCanvas = null;
  function getPaperGrainPattern(ctx) {
    if (!paperGrainCanvas) {
      paperGrainCanvas = document.createElement('canvas');
      paperGrainCanvas.width = 64;
      paperGrainCanvas.height = 64;
      const gctx = paperGrainCanvas.getContext('2d');
      for (let i = 0; i < 420; i++) {
        const x = Math.random() * 64;
        const y = Math.random() * 64;
        gctx.fillStyle = i % 2 === 0 ? 'rgba(255, 244, 228, 0.045)' : 'rgba(28, 2, 5, 0.05)';
        gctx.fillRect(x, y, 1.2, 1.2);
      }
    }
    return ctx.createPattern(paperGrainCanvas, 'repeat');
  }

  function populateIOSSwitches(matrix) {
    if (!matrix || matrix.childElementCount > 0) return;
    const rect = matrix.getBoundingClientRect();
    const w = rect.width > 10 ? rect.width : 190;
    const h = rect.height > 10 ? rect.height : 195;
    // Exact 1:1 native iOS switches (~51x31px) covering 100% of the card area
    const cols = Math.max(3, Math.ceil(w / 51));
    const rows = Math.max(5, Math.ceil(h / 31));
    const total = Math.min(72, cols * rows);
    const frag = document.createDocumentFragment();
    for (let i = 0; i < total; i++) {
      const sw = document.createElement('input');
      sw.type = 'checkbox';
      sw.setAttribute('switch', '');
      sw.tabIndex = -1;
      sw.setAttribute('aria-hidden', 'true');
      frag.appendChild(sw);
    }
    matrix.appendChild(frag);
  }

  const COIN_ASSETS = {
    gold: { src: 'assets/images/coin-gold.svg', label: 'Золото МАКС' },
    ruby: { src: 'assets/images/coin-ruby.svg', label: 'Рубин ₽' },
    cat: { src: 'assets/images/coin-cat.svg', label: 'Кот МАКС' }
  };

  const defaultState = {
    mode: 'calendar',
    currentSimDay: 1,
    activeFilter: 'all',
    selectedCoin: 'gold',
    openedDays: [],
    claimedDays: []
  };

  let activeUser = null;
  let pendingUnlockDay = null;
  let state = loadState();
  let activeModalDay = null;

  // Coin Cursor DOM
  const coinCursorEl = document.getElementById('scratch-coin-cursor');
  const coinCursorImgEl = document.getElementById('scratch-coin-img');

  function applySelectedCoinUI() {
    if (coinCursorImgEl) coinCursorImgEl.src = 'assets/images/coin-gold.svg';
  }

  function moveFloatingCoin(clientX, clientY, tiltDeg = 0, pressing = false, isTouch = false) {
    if (!coinCursorEl || clientX == null || clientY == null) return;
    const offsetX = isTouch ? 34 : 32;
    const offsetY = isTouch ? 62 : 32;
    coinCursorEl.classList.add('is-active');
    coinCursorEl.classList.toggle('is-pressing', pressing);
    const tx = Math.round(clientX - offsetX);
    const ty = Math.round(clientY - offsetY);
    coinCursorEl.style.transform = isTouch
      ? `translate3d(${tx}px, ${ty}px, 0)`
      : `translate3d(${tx}px, ${ty}px, 0) rotate(${tiltDeg}deg)`;
  }

  function hideFloatingCoin() {
    if (!coinCursorEl) return;
    coinCursorEl.classList.remove('is-active', 'is-pressing');
  }

  // DOM References
  const gridEl = document.getElementById('advent-grid');
  const filterChipsEl = document.getElementById('category-chips');
  const modeTabsEl = document.getElementById('mode-tabs');
  const daySliderEl = document.getElementById('day-slider');
  const daySliderLabelEl = document.getElementById('day-slider-label');
  const gridCountEl = document.getElementById('grid-count-label');
  const modeHintEl = document.getElementById('mode-hint-label');

  // Progress & Counters
  const headerGiftCountEl = document.getElementById('header-gift-count');
  const openedCountEl = document.getElementById('opened-count');
  const claimedCountEl = document.getElementById('claimed-count');
  const progressFillEl = document.getElementById('progress-fill');

  // Modal Elements
  const modalBackdropEl = document.getElementById('prize-modal-backdrop');
  const modalImgEl = document.getElementById('modal-prize-img');
  const modalDayBadgeEl = document.getElementById('modal-day-badge');
  const modalValueTagEl = document.getElementById('modal-value-tag');
  const modalRarityEl = document.getElementById('modal-rarity-chip');
  const modalCatEl = document.getElementById('modal-cat-chip');
  const modalTitleEl = document.getElementById('modal-prize-title');
  const modalDescEl = document.getElementById('modal-prize-desc');
  const modalCondEl = document.getElementById('modal-prize-cond');
  const modalCodeEl = document.getElementById('modal-promo-code');
  const modalCopyBtnEl = document.getElementById('modal-copy-btn');
  const modalFormEl = document.getElementById('modal-claim-form');
  const modalSuccessEl = document.getElementById('modal-claim-success');

  // Drawer Elements
  const drawerBackdropEl = document.getElementById('drawer-backdrop');
  const drawerEl = document.getElementById('gifts-drawer');
  const drawerListEl = document.getElementById('drawer-gifts-list');
  const drawerStatsEl = document.getElementById('drawer-stats');

  // Toast Stack
  const toastStackEl = document.getElementById('toast-stack');

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...defaultState };
      const parsed = JSON.parse(raw);
      return {
        ...defaultState,
        ...parsed,
        openedDays: Array.isArray(parsed.openedDays) ? parsed.openedDays : [],
        claimedDays: Array.isArray(parsed.claimedDays) ? parsed.claimedDays : []
      };
    } catch {
      return { ...defaultState };
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
    if (activeUser && window.MaksAuth) {
      const updated = window.MaksAuth.updateProgress(activeUser.token, state.openedDays, state.claimedDays);
      if (updated && updated.profile) {
        activeUser = updated.profile;
        renderPersonalAccessUI(updated.personalUrl);
      }
    }
  }

  function renderPersonalAccessUI(explicitUrl) {
    const guestView = document.getElementById('access-guest-view');
    const userView = document.getElementById('access-user-view');
    const phoneEl = document.getElementById('access-user-phone');
    const urlEl = document.getElementById('access-personal-url');
    const tgBtn = document.getElementById('tg-personal-link-btn');
    if (!guestView || !userView) return;

    if (!activeUser) {
      guestView.hidden = false;
      userView.hidden = true;
      return;
    }

    guestView.hidden = true;
    userView.hidden = false;
    const personalUrl =
      explicitUrl ||
      (window.MaksAuth
        ? window.MaksAuth.buildPersonalUrl(activeUser.token, state.openedDays, state.claimedDays)
        : window.location.href);

    if (phoneEl) phoneEl.textContent = activeUser.phoneMasked || 'Персональный доступ';
    if (urlEl) urlEl.textContent = personalUrl;
    if (tgBtn) {
      const shareText = encodeURIComponent('Моя персональная ссылка на новогодний адвент-календарь Квартала МАКС:');
      tgBtn.href = `https://t.me/share/url?url=${encodeURIComponent(personalUrl)}&text=${shareText}`;
    }

    // Prefill prize booking & VIP forms with user's phone/name
    const claimPhone = document.getElementById('claim-phone');
    const claimName = document.getElementById('claim-name');
    const vipPhone = document.getElementById('vip-phone');
    const vipName = document.getElementById('vip-name');
    if (activeUser.phoneFormatted) {
      if (claimPhone && !claimPhone.value) claimPhone.value = activeUser.phoneFormatted;
      if (vipPhone && !vipPhone.value) vipPhone.value = activeUser.phoneFormatted;
    }
    if (activeUser.name) {
      if (claimName && !claimName.value) claimName.value = activeUser.name;
      if (vipName && !vipName.value) vipName.value = activeUser.name;
    }
  }

  function openAuthModal(targetDay = null) {
    pendingUnlockDay = targetDay;
    const backdrop = document.getElementById('auth-modal-backdrop');
    const form = document.getElementById('auth-phone-form');
    const successView = document.getElementById('auth-success-view');
    const errEl = document.getElementById('auth-form-error');
    if (!backdrop) return;
    if (form) form.hidden = false;
    if (successView) successView.hidden = true;
    if (errEl) errEl.textContent = '';
    backdrop.classList.add('is-open');
    document.body.style.overflow = 'hidden';
    setTimeout(() => {
      document.getElementById('auth-phone-input')?.focus();
    }, 120);
  }

  function closeAuthModal() {
    const backdrop = document.getElementById('auth-modal-backdrop');
    if (!backdrop) return;
    backdrop.classList.remove('is-open');
    document.body.style.overflow = '';
  }

  function showToast(message) {
    if (!toastStackEl) return;
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    toastStackEl.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(10px)';
      toast.style.transition = 'all 0.25s ease';
      setTimeout(() => toast.remove(), 260);
    }, 3400);
  }

  function padDay(n) {
    return n < 10 ? `0${n}` : `${n}`;
  }

  function getGiftByDay(day) {
    return (window.MAKS_ADVENT_GIFTS || []).find((g) => g.day === day) || null;
  }

  function isDayUnlocked(day) {
    const cfg = window.MAKS_ADVENT_CONFIG || { unlockedUntilDay: 1, extraUnlockedDays: [] };
    if (day <= (cfg.unlockedUntilDay || 1)) return true;
    return Array.isArray(cfg.extraUnlockedDays) && cfg.extraUnlockedDays.includes(day);
  }

  function isDayOpened(day) {
    return state.openedDays.includes(day);
  }

  function isDayClaimed(day) {
    return state.claimedDays.includes(day);
  }

  function matchesFilter(gift) {
    if (state.activeFilter === 'all') return true;
    if (state.activeFilter === 'opened') return isDayOpened(gift.day);
    return gift.category === state.activeFilter;
  }

  function preloadDoorTextures(onReady) {
    // V3 Crimson Stamp edition paints procedural luxury paper & brushed champagne foil directly
    onReady();
  }

  function drawScallopEdge(ctx, sx, sy, ex, ey, toothPitch, toothDepth) {
    const dx = ex - sx;
    const dy = ey - sy;
    const len = Math.hypot(dx, dy);
    if (len < 2) {
      ctx.lineTo(ex, ey);
      return;
    }
    const count = Math.max(1, Math.round(len / toothPitch));
    const tx = dx / len;
    const ty = dy / len;
    // Clockwise in screen coords (+y down) => inward normal is (-ty, tx)
    const nx = -ty;
    const ny = tx;
    const step = len / count;

    for (let i = 0; i < count; i++) {
      const mx = sx + tx * (i + 0.5) * step + nx * (toothDepth * 1.9);
      const my = sy + ty * (i + 0.5) * step + ny * (toothDepth * 1.9);
      const p1x = sx + tx * (i + 1) * step;
      const p1y = sy + ty * (i + 1) * step;
      ctx.quadraticCurveTo(mx, my, p1x, p1y);
    }
  }

  function buildCardSilhouettePath(ctx, x0, y0, w, h, isStamp) {
    ctx.beginPath();

    if (isStamp) {
      const toothPitch = Math.max(10, Math.min(13.5, Math.min(w, h) * 0.088));
      const toothDepth = Math.max(2.6, Math.min(3.8, toothPitch * 0.28));
      const cornerInset = Math.min(toothDepth * 0.5, 2);

      ctx.moveTo(x0 + cornerInset, y0);
      drawScallopEdge(ctx, x0 + cornerInset, y0, x0 + w - cornerInset, y0, toothPitch, toothDepth);
      drawScallopEdge(ctx, x0 + w, y0 + cornerInset, x0 + w, y0 + h - cornerInset, toothPitch, toothDepth);
      drawScallopEdge(ctx, x0 + w - cornerInset, y0 + h, x0 + cornerInset, y0 + h, toothPitch, toothDepth);
      drawScallopEdge(ctx, x0, y0 + h - cornerInset, x0, y0 + cornerInset, toothPitch, toothDepth);
    } else {
      const r = Math.max(6, Math.min(10, Math.min(w, h) * 0.075));
      ctx.moveTo(x0 + r, y0);
      ctx.lineTo(x0 + w - r, y0);
      ctx.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + r);
      ctx.lineTo(x0 + w, y0 + h - r);
      ctx.quadraticCurveTo(x0 + w, y0 + h, x0 + w - r, y0 + h);
      ctx.lineTo(x0 + r, y0 + h);
      ctx.quadraticCurveTo(x0, y0 + h, x0, y0 + h - r);
      ctx.lineTo(x0, y0 + r);
      ctx.quadraticCurveTo(x0, y0, x0 + r, y0);
    }
    ctx.closePath();
  }

  // Paint V3 Luxury 3D Embossed Crimson Matte Paper / Brushed Champagne-Gold Postage-Stamp Scratch Foil
  function paintScratchFoil(canvas, gift, unlocked, isToday) {
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(88, Math.round(rect.width));
    const cssH = Math.max(88, Math.round(rect.height));
    // Mobile 1x DPR + hardware GPU desynchronized Canvas 2D
    const dpr = window.innerWidth <= 780 ? 1 : Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);

    const ctx = canvas.getContext('2d', { desynchronized: true }) || canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, cssW, cssH);

    const isGold = GOLD_DAYS.has(gift.day);
    const isStamp = STAMP_DAYS.has(gift.day);
    const isLarge = LARGE_DAYS.has(gift.day);

    // Extra right/bottom margin so the baked 3D directional cast shadow never clips
    const padL = 3;
    const padT = 3;
    const padR = 7;
    const padB = 8;
    const w = cssW - padL - padR;
    const h = cssH - padT - padB;

    // 0. Baked Soft Directional 3D Cast Shadow (Zero runtime CSS filter lag, looks plush on desktop & mobile!)
    ctx.save();
    ctx.shadowColor = 'rgba(32, 1, 4, 0.56)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetX = 3;
    ctx.shadowOffsetY = 5;
    buildCardSilhouettePath(ctx, padL, padT, w, h, isStamp);
    ctx.fillStyle = isGold ? '#b28848' : '#58050a';
    ctx.fill();
    ctx.restore();

    // 0.5. Physical 1.5px Cardstock Thickness Extrusion (bottom-right rim)
    ctx.save();
    ctx.translate(1.4, 2);
    buildCardSilhouettePath(ctx, padL, padT, w, h, isStamp);
    ctx.fillStyle = isGold ? '#9e7538' : '#4a0408';
    ctx.fill();
    ctx.restore();

    ctx.save();
    buildCardSilhouettePath(ctx, padL, padT, w, h, isStamp);
    ctx.clip();

    // 1. Rich Directional Matte Crimson or Brushed Champagne Gold Foil Gradient
    const baseGrad = ctx.createLinearGradient(padL, padT, padL + w, padT + h);
    if (isGold) {
      baseGrad.addColorStop(0, '#faecc7');
      baseGrad.addColorStop(0.32, '#edd39e');
      baseGrad.addColorStop(0.68, '#d9b372');
      baseGrad.addColorStop(1, '#c39754');
    } else {
      baseGrad.addColorStop(0, '#ba1b22');
      baseGrad.addColorStop(0.42, '#991117');
      baseGrad.addColorStop(1, '#6f080d');
    }
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, cssW, cssH);

    // 2. Soft Warm Top-Left Studio Key Light + Subtle Bottom-Right Vignette
    const sheenGrad = ctx.createRadialGradient(
      padL + w * 0.2,
      padT + h * 0.16,
      4,
      padL + w * 0.35,
      padT + h * 0.35,
      Math.max(w, h) * 0.92
    );
    if (isGold) {
      sheenGrad.addColorStop(0, 'rgba(255, 253, 240, 0.52)');
      sheenGrad.addColorStop(0.48, 'rgba(255, 242, 206, 0.12)');
      sheenGrad.addColorStop(1, 'rgba(116, 72, 22, 0.2)');
    } else {
      sheenGrad.addColorStop(0, 'rgba(255, 204, 190, 0.2)');
      sheenGrad.addColorStop(0.55, 'rgba(160, 18, 24, 0.02)');
      sheenGrad.addColorStop(1, 'rgba(34, 1, 4, 0.34)');
    }
    ctx.fillStyle = sheenGrad;
    ctx.fillRect(0, 0, cssW, cssH);

    // 2.5. Diagonal Satin Metallic Highlight Band on Gold Cards
    if (isGold) {
      const bandGrad = ctx.createLinearGradient(padL, padT + h * 0.85, padL + w, padT + h * 0.15);
      bandGrad.addColorStop(0.22, 'rgba(255, 252, 238, 0)');
      bandGrad.addColorStop(0.48, 'rgba(255, 252, 238, 0.24)');
      bandGrad.addColorStop(0.74, 'rgba(255, 252, 238, 0)');
      ctx.fillStyle = bandGrad;
      ctx.fillRect(0, 0, cssW, cssH);
    }

    // 3. Fine Matte Cotton Paper Grain
    const grain = getPaperGrainPattern(ctx);
    if (grain) {
      ctx.fillStyle = grain;
      ctx.fillRect(0, 0, cssW, cssH);
    }

    // 3.5. Crisp 3D Inner Paper Bevels (top-left bright rim + bottom-right recessed shade)
    ctx.save();
    ctx.translate(1.2, 1.2);
    buildCardSilhouettePath(ctx, padL, padT, w, h, isStamp);
    ctx.lineWidth = 2;
    ctx.strokeStyle = isGold ? 'rgba(255, 253, 242, 0.72)' : 'rgba(255, 212, 200, 0.28)';
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.translate(-1.2, -1.2);
    buildCardSilhouettePath(ctx, padL, padT, w, h, isStamp);
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = isGold ? 'rgba(120, 78, 28, 0.34)' : 'rgba(36, 1, 4, 0.45)';
    ctx.stroke();
    ctx.restore();

    // 4. Subtle Locked Veil if Future Date in Calendar Mode
    if (!unlocked) {
      ctx.fillStyle = 'rgba(32, 2, 6, 0.42)';
      ctx.fillRect(0, 0, cssW, cssH);
    }

    // 5. Hot-Foil / Letterpress Centered Day Number
    const numSize = isGold
      ? Math.round(Math.max(30, Math.min(54, Math.min(w, h) * 0.24)))
      : isLarge
      ? Math.round(Math.max(20, Math.min(28, Math.min(w, h) * 0.13)))
      : Math.round(Math.max(15, Math.min(21, Math.min(w, h) * 0.165)));

    ctx.font = `${isGold ? 600 : 500} ${numSize}px Onest, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = isGold ? 'rgba(255, 250, 232, 0.55)' : 'rgba(34, 1, 4, 0.5)';
    ctx.shadowBlur = 1;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 1;
    ctx.fillStyle = isGold
      ? unlocked
        ? '#8c0d13'
        : 'rgba(140, 13, 19, 0.52)'
      : unlocked
      ? '#faeee0'
      : 'rgba(250, 238, 224, 0.48)';

    const textY = padT + h * 0.5;
    ctx.fillText(String(gift.day), padL + w / 2, textY);
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    // Tiny subtle indicator for today or locked day
    if (!unlocked) {
      ctx.font = '600 10px Onest, sans-serif';
      ctx.fillStyle = isGold ? 'rgba(120, 12, 18, 0.55)' : 'rgba(250, 238, 224, 0.55)';
      ctx.fillText('🔒', padL + w / 2, textY + numSize * 0.78);
    } else if (isToday && state.mode === 'calendar') {
      ctx.beginPath();
      ctx.arc(padL + w / 2, padT + h - 14, 3, 0, Math.PI * 2);
      ctx.fillStyle = isGold ? '#8c0d13' : '#f3dfb3';
      ctx.fill();
    }

    ctx.restore();
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function drawFestiveCanvasEmblem(ctx, cx, cy, gift, isLight) {
    ctx.save();
    ctx.translate(cx, cy);
    const accent = gift.rarity === 'finale' || gift.rarity === 'legendary' ? '#ffd166' : isLight ? '#ff0b17' : '#ffd166';
    ctx.fillStyle = accent;
    ctx.strokeStyle = isLight ? '#330219' : '#ffffff';
    ctx.lineWidth = 1.4;

    if (gift.rarity === 'finale' || gift.rarity === 'legendary') {
      // 4-point New Year Starburst
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const r = i % 2 === 0 ? 17 : 6;
        const a = (i * Math.PI) / 4;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (gift.day % 3 === 0) {
      // Festive Christmas Bauble
      ctx.beginPath();
      ctx.arc(0, 2, 12, 0, Math.PI * 2);
      ctx.fillStyle = '#ff0b17';
      ctx.fill();
      ctx.strokeStyle = '#ffd166';
      ctx.stroke();
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(-3.5, -13, 7, 4);
    } else if (gift.day % 3 === 1) {
      // Mini Christmas Tree
      ctx.fillStyle = '#186044';
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(12, 10);
      ctx.lineTo(-12, 10);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#ffd166';
      ctx.stroke();
      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      ctx.arc(0, -15, 3, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Crystal Snowflake
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.8;
      for (let i = 0; i < 4; i++) {
        ctx.rotate(Math.PI / 4);
        ctx.beginPath();
        ctx.moveTo(-12, 0);
        ctx.lineTo(12, 0);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function setupScratchCard(cell, gift) {
    const scratchLayer = cell.querySelector('.scratch-layer');
    const canvas = cell.querySelector('.scratch-canvas');
    const meterFill = cell.querySelector('.scratch-meter__fill');
    const quickBtn = cell.querySelector('.scratch-quick-btn');
    if (!canvas || !scratchLayer) return;

    const unlocked = isDayUnlocked(gift.day);
    const opened = isDayOpened(gift.day);
    const isToday = gift.day === state.currentSimDay;

    if (!opened) {
      paintScratchFoil(canvas, gift, unlocked, isToday);
    }

    const ctx = canvas.getContext('2d', { desynchronized: true }) || canvas.getContext('2d');
    let scratching = false;
    let lastPt = null;
    let moveCounter = 0;
    let clearedRatio = 0;
    let usingTouch = false;
    let scratchDistAccum = 0;
    let cachedRect = null;
    let pendingMove = null;
    let moveRafId = 0;

    // Ultra-fast zero-GPU-readback coverage tracker (24x18 grid = 432 bytes in RAM!)
    const GRID_W = 24;
    const GRID_H = 18;
    const coverageGrid = new Uint8Array(GRID_W * GRID_H);
    let coveredCells = 0;

    function markCoverage(x, y, radiusCss, rectW, rectH) {
      const gxMin = Math.max(0, Math.floor(((x - radiusCss) / rectW) * GRID_W));
      const gxMax = Math.min(GRID_W - 1, Math.floor(((x + radiusCss) / rectW) * GRID_W));
      const gyMin = Math.max(0, Math.floor(((y - radiusCss) / rectH) * GRID_H));
      const gyMax = Math.min(GRID_H - 1, Math.floor(((y + radiusCss) / rectH) * GRID_H));
      for (let gy = gyMin; gy <= gyMax; gy++) {
        for (let gx = gxMin; gx <= gxMax; gx++) {
          const idx = gy * GRID_W + gx;
          if (!coverageGrid[idx]) {
            coverageGrid[idx] = 1;
            coveredCells++;
          }
        }
      }
      return coveredCells / (GRID_W * GRID_H);
    }

    function eraseLine(x1, y1, x2, y2) {
      const rect = cachedRect || canvas.getBoundingClientRect();
      const rectW = Math.max(1, rect.width);
      const rectH = Math.max(1, rect.height);
      const scaleX = canvas.width / rectW;
      const scaleY = canvas.height / rectH;
      const brushCss = Math.max(16, Math.min(24, Math.min(rectW, rectH) * 0.105));
      const brushPx = brushCss * scaleX;

      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'destination-out';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = brushPx * 2;
      ctx.strokeStyle = 'rgba(0,0,0,1)';
      ctx.beginPath();
      ctx.moveTo(x1 * scaleX, y1 * scaleY);
      ctx.lineTo(x2 * scaleX, y2 * scaleY);
      ctx.stroke();
      ctx.restore();

      const steps = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / Math.max(8, brushCss * 0.7)));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        clearedRatio = markCoverage(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, brushCss * 0.92, rectW, rectH);
      }
    }

    function getLocalFromCoords(clientX, clientY) {
      const rect = cachedRect || canvas.getBoundingClientRect();
      return {
        x: clientX - rect.left,
        y: clientY - rect.top
      };
    }

    function startStroke(clientX, clientY) {
      if (isDayOpened(gift.day)) return false;
      if (!isDayUnlocked(gift.day)) {
        triggerLockedFeedback(cell, gift, clientX, clientY);
        return false;
      }
      if (!activeUser) {
        openAuthModal(gift.day);
        return false;
      }

      // Cache rect ONCE on stroke start -> ZERO synchronous layout reflows during touchmove!
      cachedRect = canvas.getBoundingClientRect();
      scratching = true;
      moveCounter = 0;
      cell.classList.add('is-scratching', 'is-scratched');
      if (window.MaksFX && window.MaksFX.setScratchingActive) {
        window.MaksFX.setScratchingActive(true);
      }
      const pt = getLocalFromCoords(clientX, clientY);
      lastPt = pt;

      eraseLine(pt.x, pt.y, pt.x + 0.5, pt.y + 0.5);
      moveFloatingCoin(clientX, clientY, -14, true, usingTouch);
      if (window.MaksHaptics) window.MaksHaptics.grab();
      if (window.MaksAudio) window.MaksAudio.updateScratch(0.35, clearedRatio);
      if (window.innerWidth > 780 && window.MaksFX) {
        window.MaksFX.spawnScratchDust(clientX, clientY, gift.doorTheme);
      }
      return true;
    }

    function flushPendingMove() {
      moveRafId = 0;
      if (!pendingMove || !scratching || isDayOpened(gift.day)) {
        pendingMove = null;
        return;
      }
      const { clientX, clientY } = pendingMove;
      pendingMove = null;

      const pt = getLocalFromCoords(clientX, clientY);
      if (!lastPt) lastPt = pt;

      const dx = pt.x - lastPt.x;
      const stepDist = Math.hypot(dx, pt.y - lastPt.y);
      scratchDistAccum += stepDist;

      moveFloatingCoin(clientX, clientY, Math.max(-30, Math.min(30, dx * 1.45)), true, usingTouch);
      eraseLine(lastPt.x, lastPt.y, pt.x, pt.y);
      lastPt = pt;
      moveCounter++;

      if (scratchDistAccum >= 26) {
        scratchDistAccum = 0;
        if (window.MaksHaptics) window.MaksHaptics.scratchTick();
      }

      if (window.MaksAudio) {
        const speedNorm = Math.min(1, stepDist / 26);
        window.MaksAudio.updateScratch(speedNorm, Math.min(1, clearedRatio * 1.3));
      }
      if (window.innerWidth > 780 && moveCounter % 4 === 0 && window.MaksFX) {
        window.MaksFX.spawnScratchDust(clientX, clientY, gift.doorTheme);
      }

      const revealScale = Math.min(1, clearedRatio / 0.72);
      if (meterFill) meterFill.style.transform = `scaleX(${revealScale.toFixed(3)})`;

      if (clearedRatio >= 0.72) {
        scratching = false;
        cachedRect = null;
        cell.classList.remove('is-scratching');
        hideFloatingCoin();
        if (window.MaksFX && window.MaksFX.setScratchingActive) {
          window.MaksFX.setScratchingActive(false);
        }
        if (window.MaksAudio) window.MaksAudio.stopScratch();
        completeReveal(gift, cell, clientX, clientY);
      }
    }

    function moveStroke(clientX, clientY) {
      if (!scratching || isDayOpened(gift.day)) return;
      // Coalesce high-frequency 120Hz mobile touchmove events into 1 silky rAF draw per frame!
      pendingMove = { clientX, clientY };
      if (!moveRafId) {
        moveRafId = requestAnimationFrame(flushPendingMove);
      }
    }

    function endStroke(clientX, clientY) {
      if (!scratching) return;
      if (moveRafId) {
        cancelAnimationFrame(moveRafId);
        flushPendingMove();
      }
      scratching = false;
      lastPt = null;
      cachedRect = null;
      pendingMove = null;
      cell.classList.remove('is-scratching');
      hideFloatingCoin();
      if (window.MaksFX && window.MaksFX.setScratchingActive) {
        window.MaksFX.setScratchingActive(false);
      }
      if (window.MaksAudio) window.MaksAudio.stopScratch();

      if (!isDayOpened(gift.day)) {
        const revealScale = Math.min(1, clearedRatio / 0.72);
        if (meterFill) meterFill.style.transform = `scaleX(${revealScale.toFixed(3)})`;
        if (clearedRatio >= 0.72) {
          completeReveal(gift, cell, clientX, clientY);
        }
      }
    }

    // Animated auto-scratch sweep (Quick-Scratch button, Double-click, or «Открыть сюрприз»)
    function animateAutoScratch() {
      if (isDayOpened(gift.day)) {
        openPrizeModal(gift);
        return;
      }
      if (!isDayUnlocked(gift.day)) {
        triggerLockedFeedback(cell, gift);
        return;
      }
      if (!activeUser) {
        openAuthModal(gift.day);
        return;
      }

      const rect = canvas.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      cell.classList.add('is-scratching', 'is-scratched');
      if (window.MaksHaptics) window.MaksHaptics.grab();

      const strokes = [
        [w * 0.12, h * 0.22, w * 0.88, h * 0.3],
        [w * 0.88, h * 0.3, w * 0.12, h * 0.54],
        [w * 0.12, h * 0.54, w * 0.88, h * 0.72],
        [w * 0.88, h * 0.72, w * 0.18, h * 0.85]
      ];
      let step = 0;
      const totalSteps = 16;

      function tick() {
        const sIdx = Math.min(strokes.length - 1, Math.floor((step / totalSteps) * strokes.length));
        const localT = ((step / totalSteps) * strokes.length) - sIdx;
        const [sx, sy, ex, ey] = strokes[sIdx];
        const prevT = Math.max(0, localT - 0.32);
        const px = sx + (ex - sx) * prevT;
        const py = sy + (ey - sy) * prevT;
        const nx = sx + (ex - sx) * localT;
        const ny = sy + (ey - sy) * localT;

        eraseLine(px, py, nx, ny);
        const ratio = Math.min(1, (step + 1) / totalSteps);
        if (meterFill) meterFill.style.transform = `scaleX(${ratio.toFixed(3)})`;

        if (window.MaksAudio) window.MaksAudio.updateScratch(0.65, ratio);
        if (window.innerWidth > 780 && window.MaksFX) {
          window.MaksFX.spawnScratchDust(rect.left + nx, rect.top + ny, gift.doorTheme);
        }

        step++;
        if (step < totalSteps) {
          requestAnimationFrame(tick);
        } else {
          cell.classList.remove('is-scratching');
          if (window.MaksAudio) window.MaksAudio.stopScratch();
          completeReveal(gift, cell, rect.left + w / 2, rect.top + h / 2);
        }
      }
      requestAnimationFrame(tick);
    }

    // On iPhone/iOS, populate pure 1:1 native switches directly on every unopened unlocked card
    // (no IntersectionObserver skipping, no synthetic .click() or transform cancelling WebKit!)
    if (window.MaksHaptics && window.MaksHaptics.isIOS && !opened && unlocked) {
      populateIOSSwitches(scratchLayer.querySelector('.ios-switch-matrix'));
    }

    // Native Touch Events (Critical for iOS Safari so direct 1:1 <input type="checkbox" switch>
    // overlay triggers real Apple Taptic Engine without pointercancel breaking scratch!)
    scratchLayer.addEventListener(
      'touchstart',
      (e) => {
        if (e.target.closest('.scratch-quick-btn')) return;
        const t = e.touches[0];
        if (!t) return;
        usingTouch = true;
        startStroke(t.clientX, t.clientY);
      },
      { passive: true }
    );

    scratchLayer.addEventListener(
      'touchmove',
      (e) => {
        if (!scratching || !usingTouch) return;
        const t = e.touches[0];
        if (!t) return;
        moveStroke(t.clientX, t.clientY);
      },
      { passive: true }
    );

    scratchLayer.addEventListener(
      'touchend',
      (e) => {
        if (!usingTouch) return;
        const t = e.changedTouches[0];
        endStroke(t ? t.clientX : null, t ? t.clientY : null);
        setTimeout(() => {
          usingTouch = false;
        }, 350);
      },
      { passive: true }
    );

    scratchLayer.addEventListener(
      'touchcancel',
      () => {
        if (!usingTouch) return;
        endStroke(null, null);
        usingTouch = false;
      },
      { passive: true }
    );

    // Mouse / Pen Pointer Events for Desktop (includes poised 3D branded МАКС coin cursor on hover!)
    scratchLayer.addEventListener('pointermove', (e) => {
      if (usingTouch || e.pointerType === 'touch') return;
      if (isDayOpened(gift.day) || !isDayUnlocked(gift.day)) {
        hideFloatingCoin();
        return;
      }
      if (scratching) {
        moveStroke(e.clientX, e.clientY);
      } else if (!e.target.closest('.scratch-quick-btn')) {
        moveFloatingCoin(e.clientX, e.clientY, -10, false, false);
      } else {
        hideFloatingCoin();
      }
    });

    scratchLayer.addEventListener('pointerleave', () => {
      if (!scratching) hideFloatingCoin();
    });

    scratchLayer.addEventListener('pointerdown', (e) => {
      if (usingTouch || e.pointerType === 'touch') return;
      if (e.target.closest('.scratch-quick-btn')) return;
      if (e.button && e.button !== 0) return;

      if (startStroke(e.clientX, e.clientY)) {
        try {
          scratchLayer.setPointerCapture(e.pointerId);
        } catch {
          // Ignore
        }
      }
    });

    const stopMouseScratch = (e) => {
      if (usingTouch || e.pointerType === 'touch') return;
      try {
        if (e && scratchLayer.hasPointerCapture(e.pointerId)) {
          scratchLayer.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
      endStroke(e ? e.clientX : null, e ? e.clientY : null);
    };

    scratchLayer.addEventListener('pointerup', stopMouseScratch);
    scratchLayer.addEventListener('pointercancel', stopMouseScratch);

    // Double-click convenience & accessible quick-scratch button
    scratchLayer.addEventListener('dblclick', (e) => {
      if (e.target.closest('.scratch-quick-btn')) return;
      animateAutoScratch();
    });
    if (quickBtn) {
      quickBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        animateAutoScratch();
      });
    }

    scratchControllers.push({
      day: gift.day,
      repaint: () => {
        if (!isDayOpened(gift.day)) {
          paintScratchFoil(canvas, gift, isDayUnlocked(gift.day), gift.day === state.currentSimDay);
        }
      },
      autoScratch: animateAutoScratch
    });
  }

  function triggerLockedFeedback(cell, gift, clientX, clientY) {
    const rect = cell ? cell.getBoundingClientRect() : null;
    const cx = clientX || (rect ? rect.left + rect.width / 2 : window.innerWidth / 2);
    const cy = clientY || (rect ? rect.top + rect.height / 2 : window.innerHeight / 2);

    if (cell) {
      cell.classList.remove('is-shaking');
      void cell.offsetWidth;
      cell.classList.add('is-shaking');
    }
    if (window.MaksHaptics) window.MaksHaptics.locked();
    window.MaksAudio.playLocked();
    window.MaksFX.spawnFrostTap(cx, cy);
    showToast(
      `Ячейка ${gift.dateLabel} пока закрыта — подарок откроется ${gift.dateLabel}!`
    );
  }

  function completeReveal(gift, cell, clientX, clientY) {
    if (isDayOpened(gift.day)) {
      openPrizeModal(gift);
      return;
    }

    state.openedDays.push(gift.day);
    saveState();

    const rect = cell ? cell.getBoundingClientRect() : null;
    const cx = clientX || (rect ? rect.left + rect.width / 2 : window.innerWidth / 2);
    const cy = clientY || (rect ? rect.top + rect.height / 2 : window.innerHeight / 2);

    if (cell) {
      const insideEl = cell.querySelector('.advent-cell__inside');
      if (insideEl) insideEl.setAttribute('tabindex', '0');
      const matrix = cell.querySelector('.ios-switch-matrix');
      if (matrix) matrix.innerHTML = '';
      cell.classList.add('is-opened');
    }

    if (window.MaksHaptics) window.MaksHaptics.pop(gift.rarity);
    window.MaksAudio.playDoorOpen(gift.rarity);
    window.MaksFX.spawnConfettiBurst(cx, cy, gift.rarity);
    updateProgressUI(true);

    const count = state.openedDays.length;
    if (count === 5) {
      showToast('🎉 Достижение открыто: «Сосед МАКС» (5 стёртых скретч-ячеек)!');
    } else if (count === 15) {
      showToast('☕ Достижение открыто: секретный бонус «Кофе в лобби на месяц» (15 ячеек)!');
    } else if (count === 31) {
      showToast('🏆 ВСЕ 31 СКРЕТЧ-ЯЧЕЙКА СТЁРТА! Золотой билет на розыгрыш 1 000 000 ₽ ваш!');
      window.MaksFX.spawnConfettiBurst(window.innerWidth / 2, window.innerHeight / 2, 'finale');
    }

    setTimeout(() => {
      openPrizeModal(gift);
    }, 480);
  }

  function buildCalendarGrid() {
    if (!gridEl || !Array.isArray(window.MAKS_ADVENT_GIFTS)) return;
    gridEl.innerHTML = '';
    scratchControllers.length = 0;

    const isAllView = state.activeFilter === 'all';
    gridEl.classList.toggle('is-filtered', !isAllView);

    let visibleCount = 0;

    window.MAKS_ADVENT_GIFTS.forEach((gift) => {
      const unlocked = isDayUnlocked(gift.day);
      const opened = isDayOpened(gift.day);
      const claimed = isDayClaimed(gift.day);
      const isToday = gift.day === state.currentSimDay;
      const visible = matchesFilter(gift);
      if (visible) visibleCount++;

      const cell = document.createElement('article');
      cell.className = [
        'advent-cell',
        GOLD_DAYS.has(gift.day) ? 'is-gold-card' : '',
        LARGE_DAYS.has(gift.day) ? 'is-large-card' : '',
        opened ? 'is-opened' : '',
        !unlocked && !opened ? 'is-locked' : '',
        isToday ? 'is-today' : '',
        !visible ? 'is-hidden-by-filter' : ''
      ]
        .filter(Boolean)
        .join(' ');
      cell.dataset.day = String(gift.day);

      cell.innerHTML = `
        <div class="advent-cell__stage">
          <div class="advent-cell__inside" role="button" tabindex="${opened ? '0' : '-1'}" aria-label="Посмотреть приз ${gift.dateLabel}">
            <div class="cubby-recess-frame" aria-hidden="true"></div>
            <div class="advent-cell__inside-glow"></div>
            <div class="advent-cell__inside-top">
              <span class="inside-day-tag">${padDay(gift.day)} ДЕК</span>
              <span class="inside-claimed-tag">${claimed ? '✓ БРОНЬ' : gift.rarityLabel}</span>
            </div>
            <div class="advent-cell__inside-thumb">
              <img src="${gift.image}" alt="${gift.title}" loading="lazy" />
            </div>
            <div class="advent-cell__inside-body">
              <span class="inside-prize-badge">${gift.badge}</span>
              <h3 class="inside-prize-title">${gift.shortTitle}</h3>
              <span class="inside-prize-action">● Промокод и приз →</span>
            </div>
          </div>

          <div class="scratch-layer">
            ${
              window.MaksHaptics && window.MaksHaptics.isIOS
                ? '<div class="ios-switch-matrix" aria-hidden="true"></div>'
                : ''
            }
            <canvas
              class="scratch-canvas"
              aria-label="Скретч-ячейка ${gift.dateLabel}. Стирайте защитный слой, чтобы открыть подарок."
            ></canvas>
            <div class="scratch-holo" aria-hidden="true"></div>
            <div class="scratch-sheen" aria-hidden="true"></div>
            <div class="scratch-meter" aria-hidden="true">
              <div class="scratch-meter__fill"></div>
            </div>
            <button type="button" class="scratch-quick-btn" aria-label="Стереть ячейку ${gift.dateLabel} сразу">
              ✨ Стереть
            </button>
          </div>
        </div>
      `;

      // Inside card click handler (re-open modal once scratched)
      const insideEl = cell.querySelector('.advent-cell__inside');
      insideEl.addEventListener('click', () => {
        if (isDayOpened(gift.day)) {
          openPrizeModal(gift);
        }
      });

      gridEl.appendChild(cell);
    });

    // Paint all visible scratch canvases on next frame so layout bounding boxes are exact
    requestAnimationFrame(() => {
      gridEl.querySelectorAll('.advent-cell').forEach((cell) => {
        const day = Number(cell.dataset.day);
        const gift = getGiftByDay(day);
        if (gift && !cell.classList.contains('is-hidden-by-filter')) {
          setupScratchCard(cell, gift);
        }
      });
    });

    if (gridCountEl) {
      gridCountEl.textContent = `${visibleCount} ${pluralize(visibleCount, 'ячейка', 'ячейки', 'ячеек')}`;
    }
  }

  function openPrizeModal(gift) {
    activeModalDay = gift.day;
    modalImgEl.src = gift.image;
    modalImgEl.alt = gift.title;
    modalDayBadgeEl.textContent = `${padDay(gift.day)} ДЕКАБРЯ`;
    modalValueTagEl.textContent = gift.valueText;
    modalRarityEl.textContent = gift.rarityLabel;
    modalRarityEl.className = `modal-rarity-chip modal-rarity-chip--${gift.rarity}`;
    modalCatEl.textContent = gift.categoryLabel;
    modalTitleEl.textContent = gift.title;
    modalDescEl.textContent = gift.description;
    modalCondEl.textContent = gift.conditions;
    modalCodeEl.textContent = gift.promoCode;

    const alreadyClaimed = isDayClaimed(gift.day);
    modalFormEl.style.display = alreadyClaimed ? 'none' : 'flex';
    modalSuccessEl.classList.toggle('is-visible', alreadyClaimed);
    if (alreadyClaimed) {
      modalSuccessEl.innerHTML = `<strong>Подарок «${gift.shortTitle}» закреплён за вами!</strong><br>Промокод <b>${gift.promoCode}</b> сохранён в разделе «Мои призы». Менеджер Квартала МАКС свяжется с вами для активации.`;
    }

    modalBackdropEl.classList.add('is-open');
    document.body.style.overflow = 'hidden';
  }

  function closePrizeModal() {
    modalBackdropEl.classList.remove('is-open');
    document.body.style.overflow = '';
    activeModalDay = null;
  }

  function updateProgressUI(animateBump = false) {
    const opened = state.openedDays.length;
    const claimed = state.claimedDays.length;
    const pct = Math.round((opened / 31) * 100);

    if (headerGiftCountEl) {
      headerGiftCountEl.textContent = `${opened}/31`;
      if (animateBump) {
        headerGiftCountEl.classList.remove('is-bump');
        void headerGiftCountEl.offsetWidth;
        headerGiftCountEl.classList.add('is-bump');
      }
    }
    if (openedCountEl) openedCountEl.textContent = `${opened} из 31`;
    if (claimedCountEl) claimedCountEl.textContent = `${claimed}`;
    if (progressFillEl) progressFillEl.style.width = `${pct}%`;

    document.querySelectorAll('.milestone-node').forEach((node) => {
      const target = Number(node.dataset.milestone || 0);
      node.classList.toggle('is-unlocked', opened >= target);
    });

    renderDrawer();
  }

  function renderDrawer() {
    if (!drawerListEl) return;
    const openedGifts = window.MAKS_ADVENT_GIFTS.filter((g) => isDayOpened(g.day)).sort(
      (a, b) => b.day - a.day
    );

    if (drawerStatsEl) {
      drawerStatsEl.textContent = `Открыто ${openedGifts.length} из 31 · Забронировано: ${state.claimedDays.length}`;
    }

    if (openedGifts.length === 0) {
      drawerListEl.innerHTML = `
        <div class="drawer-empty">
          <strong>Коллекция пока пуста</strong>
          Сотрите защитный слой на любой скретч-ячейке в шкатулке, чтобы получить свой первый новогодний подарок от Квартала МАКС.
        </div>
      `;
      return;
    }

    drawerListEl.innerHTML = '';
    openedGifts.forEach((gift) => {
      const item = document.createElement('div');
      item.className = 'drawer-gift-item';
      const claimed = isDayClaimed(gift.day);
      item.innerHTML = `
        <img src="${gift.image}" alt="${gift.shortTitle}" />
        <div>
          <div class="drawer-gift-item__day">${gift.dateLabel} ${claimed ? '· ✓ Забронирован' : ''}</div>
          <div class="drawer-gift-item__title">${gift.title}</div>
          <div class="drawer-gift-item__code">Промокод: ${gift.promoCode}</div>
        </div>
      `;
      item.addEventListener('click', () => {
        closeDrawer();
        openPrizeModal(gift);
      });
      drawerListEl.appendChild(item);
    });
  }

  function openDrawer() {
    renderDrawer();
    drawerBackdropEl.classList.add('is-open');
    drawerEl.classList.add('is-open');
    document.body.style.overflow = 'hidden';
  }

  function closeDrawer() {
    drawerBackdropEl.classList.remove('is-open');
    drawerEl.classList.remove('is-open');
    document.body.style.overflow = '';
  }

  function updateModeControlsUI() {
    if (modeTabsEl) {
      modeTabsEl.querySelectorAll('.segmented-tab').forEach((btn) => {
        btn.classList.toggle('is-active', btn.dataset.mode === state.mode);
      });
    }
    if (daySliderEl) {
      daySliderEl.value = String(state.currentSimDay);
    }
    if (daySliderLabelEl) {
      daySliderLabelEl.textContent = `${state.currentSimDay} декабря`;
    }
    if (modeHintEl) {
      modeHintEl.textContent =
        state.mode === 'demo'
          ? 'Демо-режим: можно стирать все 31 скретч-ячейку'
          : `По календарю: доступны дни с 1 по ${state.currentSimDay} декабря`;
    }
  }

  function updateFilterChipsUI() {
    if (!filterChipsEl) return;
    filterChipsEl.querySelectorAll('.maks-chip').forEach((chip) => {
      const isSelected = chip.dataset.filter === state.activeFilter;
      chip.classList.toggle('is-selected', isSelected);
      chip.classList.toggle('is-dimmed', state.activeFilter !== 'all' && !isSelected);
    });
  }

  function startCountdown() {
    const dEl = document.getElementById('cd-days');
    const hEl = document.getElementById('cd-hours');
    const mEl = document.getElementById('cd-mins');
    const sEl = document.getElementById('cd-secs');
    if (!dEl) return;

    function tick() {
      const now = new Date();
      const targetYear = now.getFullYear() + 1;
      const target = new Date(targetYear, 0, 1, 0, 0, 0);
      let diff = Math.max(0, target.getTime() - now.getTime());

      const days = Math.floor(diff / (1000 * 60 * 60 * 24));
      diff -= days * 86400000;
      const hours = Math.floor(diff / (1000 * 60 * 60));
      diff -= hours * 3600000;
      const mins = Math.floor(diff / (1000 * 60));
      diff -= mins * 60000;
      const secs = Math.floor(diff / 1000);

      dEl.textContent = padDay(days);
      hEl.textContent = padDay(hours);
      mEl.textContent = padDay(mins);
      sEl.textContent = padDay(secs);
    }

    tick();
    setInterval(tick, 1000);
  }

  function pluralize(n, one, few, many) {
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return one;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
    return many;
  }

  function bindEvents() {
    // Collectible Branded МАКС Coin Tray Selector
    document.getElementById('coin-tray')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.coin-pick-btn');
      if (!btn) return;
      const coinKey = btn.dataset.coin;
      if (!COIN_ASSETS[coinKey]) return;
      state.selectedCoin = coinKey;
      saveState();
      applySelectedCoinUI();
      btn.classList.remove('is-flipping');
      void btn.offsetWidth;
      btn.classList.add('is-flipping');
      if (window.MaksAudio && window.MaksAudio.playCoinClink) {
        window.MaksAudio.playCoinClink();
      }
      showToast(`🪙 Выбрана фирменная монетка «${COIN_ASSETS[coinKey].label}»!`);
    });

    // Top ribbon dismiss
    const ribbonClose = document.getElementById('ribbon-close-btn');
    const ribbonEl = document.getElementById('top-ribbon');
    if (ribbonClose && ribbonEl) {
      ribbonClose.addEventListener('click', () => {
        ribbonEl.classList.add('is-dismissed');
        document.body.classList.add('ribbon-dismissed');
      });
    }

    // Snow & Sound toggles
    const snowToggleBtn = document.getElementById('toggle-snow-btn');
    if (snowToggleBtn) {
      snowToggleBtn.addEventListener('click', () => {
        const next = !window.MaksFX.isSnowEnabled();
        window.MaksFX.setSnowEnabled(next);
        snowToggleBtn.classList.toggle('is-muted', !next);
        showToast(next ? '❄️ Снегопад включён' : 'Снегопад поставлен на паузу');
      });
    }

    const soundToggleBtn = document.getElementById('toggle-sound-btn');
    if (soundToggleBtn) {
      soundToggleBtn.addEventListener('click', () => {
        const next = !window.MaksAudio.isEnabled();
        window.MaksAudio.setEnabled(next);
        soundToggleBtn.classList.toggle('is-muted', !next);
        if (next) window.MaksAudio.playSparkle();
        showToast(next ? '🔔 Звуковые эффекты включены' : '🔇 Звук выключен');
      });
    }

    const hapticToggleLabel = document.getElementById('toggle-haptic-btn');
    const hapticToggleInput = document.getElementById('header-haptic-input');
    if (hapticToggleInput && hapticToggleLabel && window.MaksHaptics) {
      hapticToggleInput.addEventListener('change', () => {
        const next = Boolean(hapticToggleInput.checked);
        window.MaksHaptics.setEnabled(next);
        hapticToggleLabel.classList.toggle('is-muted', !next);
        if (next) window.MaksHaptics.grab();
        showToast(next ? '📳 Вибрация включена' : 'Вибрация выключена');
      });
    }

    // Mode segmented tabs
    if (modeTabsEl) {
      modeTabsEl.addEventListener('click', (e) => {
        const btn = e.target.closest('.segmented-tab');
        if (!btn) return;
        state.mode = btn.dataset.mode;
        saveState();
        updateModeControlsUI();
        buildCalendarGrid();
        window.MaksAudio.playSparkle();
      });
    }

    // Simulated December day slider
    if (daySliderEl) {
      daySliderEl.addEventListener('input', (e) => {
        state.currentSimDay = Number(e.target.value);
        if (state.mode === 'demo') {
          state.mode = 'calendar';
        }
        saveState();
        updateModeControlsUI();
        buildCalendarGrid();
      });
    }

    // Category pill chips
    if (filterChipsEl) {
      filterChipsEl.addEventListener('click', (e) => {
        const chip = e.target.closest('.maks-chip');
        if (!chip) return;
        state.activeFilter = chip.dataset.filter;
        saveState();
        updateFilterChipsUI();
        buildCalendarGrid();
      });
    }

    // Open random available unopened day (runs animated scratch sweep!)
    const openRandomDay = () => {
      const candidates = window.MAKS_ADVENT_GIFTS.filter(
        (g) => isDayUnlocked(g.day) && !isDayOpened(g.day)
      );
      if (candidates.length === 0) {
        showToast('Все доступные скретч-ячейки уже стёрты! Загляните в «Мои призы».');
        openDrawer();
        return;
      }
      const pick = candidates[Math.floor(Math.random() * candidates.length)];
      if (state.activeFilter !== 'all') {
        state.activeFilter = 'all';
        updateFilterChipsUI();
        buildCalendarGrid();
      }
      setTimeout(() => {
        const targetCell = gridEl.querySelector(`.advent-cell[data-day="${pick.day}"]`);
        const ctrl = scratchControllers.find((c) => c.day === pick.day);
        if (targetCell) {
          targetCell.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        setTimeout(() => {
          if (ctrl) ctrl.autoScratch();
        }, 420);
      }, 60);
    };

    document.getElementById('hero-random-btn')?.addEventListener('click', openRandomDay);
    document.getElementById('filter-random-btn')?.addEventListener('click', openRandomDay);

    // Reset progress button
    document.getElementById('reset-progress-btn')?.addEventListener('click', () => {
      state.openedDays = [];
      state.claimedDays = [];
      state.activeFilter = 'all';
      saveState();
      updateFilterChipsUI();
      updateProgressUI();
      buildCalendarGrid();
      showToast('Защитный слой восстановлен — можно стирать скретч-ячейки заново!');
    });

    // Modal controls
    document.getElementById('modal-close-btn')?.addEventListener('click', closePrizeModal);
    modalBackdropEl?.addEventListener('click', (e) => {
      if (e.target === modalBackdropEl) closePrizeModal();
    });

    modalCopyBtnEl?.addEventListener('click', () => {
      const code = modalCodeEl.textContent;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(code).catch(() => {});
      }
      window.MaksAudio.playSparkle();
      showToast(`Промокод ${code} скопирован!`);
    });

    modalFormEl?.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!activeModalDay) return;
      if (!isDayClaimed(activeModalDay)) {
        state.claimedDays.push(activeModalDay);
        saveState();
      }
      const gift = getGiftByDay(activeModalDay);
      window.MaksAudio.playDoorOpen('legendary');
      window.MaksFX.spawnConfettiBurst(window.innerWidth / 2, window.innerHeight / 2, 'special');
      updateProgressUI(true);
      buildCalendarGrid();
      if (gift) openPrizeModal(gift);
      showToast('Заявка принята! Подарок закреплён за вашим номером.');
    });

    // Drawer triggers
    document.getElementById('open-drawer-btn')?.addEventListener('click', openDrawer);
    document.getElementById('nav-my-prizes')?.addEventListener('click', (e) => {
      e.preventDefault();
      openDrawer();
    });
    document.getElementById('close-drawer-btn')?.addEventListener('click', closeDrawer);
    drawerBackdropEl?.addEventListener('click', closeDrawer);

    // Bottom VIP Consultation Form
    const vipForm = document.getElementById('vip-booking-form');
    const vipSuccess = document.getElementById('vip-booking-success');
    if (vipForm && vipSuccess) {
      vipForm.addEventListener('submit', (e) => {
        e.preventDefault();
        vipForm.style.display = 'none';
        vipSuccess.classList.add('is-visible');
        window.MaksAudio.playDoorOpen('legendary');
        window.MaksFX.spawnConfettiBurst(window.innerWidth * 0.65, window.innerHeight * 0.6, 'legendary');
        showToast('Менеджер Квартала МАКС уже готовит для вас подборку с максимальной выгодой!');
      });
    }

    // Footer accordions
    document.querySelectorAll('.footer-acc__trigger').forEach((btn) => {
      btn.addEventListener('click', () => {
        const parent = btn.closest('.footer-acc');
        if (parent) parent.classList.toggle('is-open');
      });
    });

    // Repaint unopened scratch canvases cleanly on any grid resize or orientation change
    let resizeTimer = null;
    const scheduleRepaint = () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        scratchControllers.forEach((c) => c.repaint());
      }, 120);
    };
    window.addEventListener('resize', scheduleRepaint);
    if (typeof ResizeObserver !== 'undefined' && gridEl) {
      new ResizeObserver(scheduleRepaint).observe(gridEl);
    }

    // Phone Registration & Personal Link Events
    document.getElementById('open-auth-modal-btn')?.addEventListener('click', () => openAuthModal(null));
    document.getElementById('auth-modal-close-btn')?.addEventListener('click', closeAuthModal);
    document.getElementById('auth-modal-backdrop')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) closeAuthModal();
    });

    const authPhoneInput = document.getElementById('auth-phone-input');
    if (authPhoneInput && window.MaksAuth) {
      authPhoneInput.addEventListener('input', () => {
        authPhoneInput.value = window.MaksAuth.formatPhoneMask(authPhoneInput.value);
      });
    }

    const copyLinkHelper = () => {
      if (!activeUser || !window.MaksAuth) return;
      const url = window.MaksAuth.buildPersonalUrl(activeUser.token, state.openedDays, state.claimedDays);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).catch(() => {});
      }
      window.MaksAudio.playSparkle();
      showToast('Персональная ссылка скопирована! Сохраните её, чтобы следить за прогрессом.');
    };

    document.getElementById('copy-personal-link-btn')?.addEventListener('click', copyLinkHelper);
    document.getElementById('auth-success-copy-btn')?.addEventListener('click', copyLinkHelper);

    document.getElementById('logout-user-btn')?.addEventListener('click', () => {
      if (window.MaksAuth) window.MaksAuth.logout();
      activeUser = null;
      state.openedDays = [];
      state.claimedDays = [];
      renderPersonalAccessUI();
      updateProgressUI();
      buildCalendarGrid();
      openAuthModal(null);
    });

    document.getElementById('auth-continue-btn')?.addEventListener('click', () => {
      closeAuthModal();
      const dayToFocus = pendingUnlockDay || 1;
      pendingUnlockDay = null;
      const targetCell = gridEl?.querySelector(`.advent-cell[data-day="${dayToFocus}"]`);
      if (targetCell) {
        targetCell.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });

    const authForm = document.getElementById('auth-phone-form');
    if (authForm && window.MaksAuth) {
      authForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const errEl = document.getElementById('auth-form-error');
        const phone = document.getElementById('auth-phone-input')?.value || '';
        const name = document.getElementById('auth-name-input')?.value || '';
        const policyAccepted = Boolean(document.getElementById('auth-consent-policy')?.checked);
        const marketingAccepted = Boolean(document.getElementById('auth-consent-marketing')?.checked);

        try {
          if (errEl) errEl.textContent = '';
          const { profile, personalUrl } = await window.MaksAuth.registerUser({
            phone,
            name,
            policyAccepted,
            marketingAccepted
          });
          activeUser = profile;
          state.openedDays = Array.isArray(profile.openedDays) ? [...profile.openedDays] : [];
          state.claimedDays = Array.isArray(profile.claimedDays) ? [...profile.claimedDays] : [];

          renderPersonalAccessUI(personalUrl);
          updateProgressUI();
          buildCalendarGrid();

          authForm.hidden = true;
          const successView = document.getElementById('auth-success-view');
          const successUrlEl = document.getElementById('auth-success-url');
          const successTgBtn = document.getElementById('auth-success-tg-btn');
          if (successUrlEl) successUrlEl.textContent = personalUrl;
          if (successTgBtn) {
            const shareText = encodeURIComponent('Моя персональная ссылка на новогодний адвент-календарь Квартала МАКС:');
            successTgBtn.href = `https://t.me/share/url?url=${encodeURIComponent(personalUrl)}&text=${shareText}`;
          }
          if (successView) successView.hidden = false;
          window.MaksAudio.playSparkle();
          showToast('Доступ открыт! Персональная ссылка создана и сохранена в адресной строке.');
        } catch (err) {
          if (errEl) errEl.textContent = err.message || 'Проверьте номер телефона и согласия';
        }
      });
    }

    // Keyboard Escape close
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closePrizeModal();
        closeDrawer();
        closeAuthModal();
      }
    });
  }

  function init() {
    // Resolve existing participant from personal URL (?u=...) or saved session
    if (window.MaksAuth) {
      activeUser = window.MaksAuth.resolveInitialUser();
      if (activeUser) {
        state.openedDays = Array.isArray(activeUser.openedDays) ? [...activeUser.openedDays] : [];
        state.claimedDays = Array.isArray(activeUser.claimedDays) ? [...activeUser.claimedDays] : [];
      } else {
        state.openedDays = [];
        state.claimedDays = [];
      }
    }

    window.MaksFX.init();
    if (window.MaksGyro) window.MaksGyro.init();
    applySelectedCoinUI();
    renderPersonalAccessUI();
    updateModeControlsUI();
    updateFilterChipsUI();
    updateProgressUI();
    startCountdown();
    bindEvents();

    // Preload generated foil textures first so canvases paint crisply with artwork!
    preloadDoorTextures(() => {
      buildCalendarGrid();
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
