/* ==========================================================================
   КВАРТАЛ МАКС · Zero-Interference Tactile Haptics (iPhone Safari & Android)
   - iOS Safari: NEVER calls synthetic .click() during touchstart/touchmove
     so WebKit's real native 1:1 <input type="checkbox" switch> overlay on each
     scratch card stays 100% uninterrupted and fires Apple Taptic Engine cleanly
   - Android: Full native navigator.vibrate() patterns
   ========================================================================== */

window.MaksHaptics = (() => {
  let enabled = true;

  const hasVibrate =
    typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';

  const isIOS =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ||
    (navigator.maxTouchPoints > 0 && !hasVibrate);

  let lastVibrateMs = 0;

  function vibrate(pattern, minGapMs = 0) {
    if (!enabled || !hasVibrate) return;
    if (minGapMs > 0) {
      const now = performance.now();
      if (now - lastVibrateMs < minGapMs) return;
      lastVibrateMs = now;
    }
    try {
      navigator.vibrate(pattern);
    } catch {
      // Ignore
    }
  }

  function grab() {
    vibrate(14, 0);
  }

  function tick() {
    vibrate(10, 110);
  }

  function scratchTick() {
    // Throttled >= 115ms on Android so VibratorService IPC never stutters touch frames!
    vibrate(10, 115);
  }

  function pop(rarity = 'standard') {
    if (rarity === 'finale' || rarity === 'legendary') {
      vibrate([24, 24, 28, 24, 56]);
    } else if (rarity === 'special') {
      vibrate([20, 24, 40]);
    } else {
      vibrate([16, 22, 32]);
    }
  }

  function locked() {
    vibrate([22, 40, 22]);
  }

  function snapBack() {
    vibrate(12);
  }

  function setEnabled(val) {
    enabled = Boolean(val);
    document.body.classList.toggle('haptics-disabled', !enabled);
    return enabled;
  }

  function isEnabled() {
    return enabled;
  }

  return {
    isIOS,
    grab,
    tick,
    scratchTick,
    pop,
    locked,
    snapBack,
    setEnabled,
    isEnabled
  };
})();
