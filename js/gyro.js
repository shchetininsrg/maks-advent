/* ==========================================================================
   КВАРТАЛ МАКС · Zero-Lag Gyroscope & Shake Controller
   - Desktop mouse drives holographic foil sheen (throttled to ~20fps so zero jank)
   - Mobile phones: NEVER mutates :root CSS vars during scratching (avoids 31-card
     Android GPU style recalc storm!); drives snow tilt & Shake-to-Blizzard cleanly
   ========================================================================== */

window.MaksGyro = (() => {
  let gyroActive = false;
  let lastShakeTime = 0;
  let lastStyleUpdate = 0;
  let onBlizzardCallback = () => {};

  const isCoarsePointer =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(hover: none), (pointer: coarse)').matches;

  function applyTilt(normX, normY) {
    const cx = Math.max(-1, Math.min(1, normX));
    const cy = Math.max(-1, Math.min(1, normY));

    if (window.MaksFX && typeof window.MaksFX.setTiltWind === 'function') {
      window.MaksFX.setTiltWind(cx);
    }

    // Skip :root CSS variable updates on touch devices (huge GPU speedup on Android/iOS!)
    if (isCoarsePointer) return;

    const now = performance.now();
    if (now - lastStyleUpdate < 50) return;
    lastStyleUpdate = now;

    const pctX = (50 + cx * 48).toFixed(1);
    const pctY = (50 + cy * 48).toFixed(1);
    const angle = Math.round(115 + cx * 55 + cy * 25);

    const root = document.documentElement.style;
    root.setProperty('--holo-x', `${pctX}%`);
    root.setProperty('--holo-y', `${pctY}%`);
    root.setProperty('--holo-angle', `${angle}deg`);
  }

  function handleOrientation(e) {
    if (e.gamma == null || e.beta == null) return;
    gyroActive = true;
    const nx = Math.max(-1, Math.min(1, e.gamma / 32));
    const ny = Math.max(-1, Math.min(1, (e.beta - 45) / 32));
    applyTilt(nx, ny);
  }

  function handleMotion(e) {
    const acc = e.accelerationIncludingGravity || e.acceleration;
    if (!acc) return;
    const mag = Math.hypot(acc.x || 0, acc.y || 0, acc.z || 0);
    if (mag > 24.5) {
      const now = performance.now();
      if (now - lastShakeTime > 3800) {
        lastShakeTime = now;
        onBlizzardCallback('shake');
      }
    }
  }

  let sensorsBound = false;
  function attachSensorListeners() {
    if (sensorsBound) return;
    sensorsBound = true;
    window.addEventListener('deviceorientation', handleOrientation, { passive: true });
    window.addEventListener('devicemotion', handleMotion, { passive: true });
  }

  async function requestPermissions() {
    let granted = true;
    try {
      if (
        typeof DeviceOrientationEvent !== 'undefined' &&
        typeof DeviceOrientationEvent.requestPermission === 'function'
      ) {
        const res = await DeviceOrientationEvent.requestPermission();
        if (res !== 'granted') granted = false;
      }
      if (
        typeof DeviceMotionEvent !== 'undefined' &&
        typeof DeviceMotionEvent.requestPermission === 'function'
      ) {
        const res = await DeviceMotionEvent.requestPermission();
        if (res !== 'granted') granted = false;
      }
    } catch {
      granted = false;
    }
    attachSensorListeners();
    return granted;
  }

  function init(opts = {}) {
    if (typeof opts.onBlizzard === 'function') {
      onBlizzardCallback = opts.onBlizzard;
    }

    if (!isCoarsePointer) {
      window.addEventListener(
        'pointermove',
        (e) => {
          if (gyroActive || e.pointerType === 'touch') return;
          const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
          const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
          applyTilt(nx, ny);
        },
        { passive: true }
      );
    }

    const needsIOSPerm =
      typeof DeviceOrientationEvent !== 'undefined' &&
      typeof DeviceOrientationEvent.requestPermission === 'function';
    if (!needsIOSPerm) {
      attachSensorListeners();
    }
  }

  return {
    init,
    requestPermissions,
    needsPermission: () =>
      typeof DeviceOrientationEvent !== 'undefined' &&
      typeof DeviceOrientationEvent.requestPermission === 'function'
  };
})();
