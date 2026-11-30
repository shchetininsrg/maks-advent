/* ==========================================================================
   КВАРТАЛ МАКС · Boutique Holiday Web Audio Engine
   - Continuous seamless pink-noise foil brush (zero stuttering/clicking!)
   - Lush warm Celesta / Harp Maj9 reveal chords with soft shimmer echo
   - Soft muted wooden tap for locked dates
   ========================================================================== */

window.MaksAudio = (() => {
  let ctx = null;
  let enabled = true;

  // Continuous scratch engine nodes (created once, smoothly modulated by speed)
  let scratchSource = null;
  let scratchFilter = null;
  let scratchGain = null;
  let scratchStopTimer = null;

  function ensureContext() {
    if (!enabled) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  // Generate a 2-second seamless soft pink-noise buffer (warm, velvety, zero harsh hiss)
  function createPinkNoiseBuffer(audio) {
    const length = audio.sampleRate * 2;
    const buffer = audio.createBuffer(1, length, audio.sampleRate);
    const out = buffer.getChannelData(0);

    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.08;
      b6 = white * 0.115926;
    }

    // Crossfade last 2048 samples with first 2048 samples so the loop is 100% click-free!
    const fade = 2048;
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      out[i] = out[i] * t + out[length - fade + i] * (1 - t);
    }
    return buffer;
  }

  function ensureScratchChain() {
    const audio = ensureContext();
    if (!audio) return null;
    if (scratchSource && scratchGain && scratchFilter) return audio;

    const buffer = createPinkNoiseBuffer(audio);
    scratchSource = audio.createBufferSource();
    scratchSource.buffer = buffer;
    scratchSource.loop = true;

    // Warm velvety foil-brush EQ: soft bandpass + smooth lowpass rolloff
    scratchFilter = audio.createBiquadFilter();
    scratchFilter.type = 'bandpass';
    scratchFilter.frequency.setValueAtTime(1250, audio.currentTime);
    scratchFilter.Q.setValueAtTime(0.85, audio.currentTime);

    const lowpass = audio.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(3200, audio.currentTime);

    scratchGain = audio.createGain();
    scratchGain.gain.setValueAtTime(0.0001, audio.currentTime);

    scratchSource.connect(scratchFilter);
    scratchFilter.connect(lowpass);
    lowpass.connect(scratchGain);
    scratchGain.connect(audio.destination);
    scratchSource.start();
    return audio;
  }

  // Smoothly modulate continuous scratch sound based on finger/mouse speed (0..1)
  function updateScratch(speedNorm = 0.5, progress = 0.3) {
    if (!enabled) return;
    const audio = ensureScratchChain();
    if (!audio || !scratchGain || !scratchFilter) return;

    const now = audio.currentTime;
    const clampedSpeed = Math.max(0.08, Math.min(1, speedNorm));
    const targetGain = 0.028 + clampedSpeed * 0.055;
    const targetFreq = 980 + clampedSpeed * 920 + progress * 350;

    scratchGain.gain.setTargetAtTime(targetGain, now, 0.035);
    scratchFilter.frequency.setTargetAtTime(targetFreq, now, 0.04);

    // Smoothly fade out to silence if finger pauses for >85ms
    clearTimeout(scratchStopTimer);
    scratchStopTimer = setTimeout(() => {
      stopScratch();
    }, 85);
  }

  function stopScratch() {
    clearTimeout(scratchStopTimer);
    if (!ctx || !scratchGain) return;
    try {
      scratchGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.045);
    } catch {
      // Ignore
    }
  }

  // Warm Boutique Celesta / Glass Harp Note (dual slightly-detuned harmonics + dreamy tail)
  function playCelestaNote(freq, delay, duration, volume = 0.065) {
    const audio = ensureContext();
    if (!audio) return;
    const start = audio.currentTime + delay;

    const master = audio.createGain();
    master.gain.setValueAtTime(0.0001, start);
    master.gain.linearRampToValueAtTime(volume, start + 0.014);
    master.gain.exponentialRampToValueAtTime(volume * 0.28, start + duration * 0.35);
    master.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    const filter = audio.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(5800, freq * 4.5), start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(900, freq * 1.4), start + duration);

    // Fundamental warm sine
    const osc1 = audio.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, start);

    // Subtle detuned bell overtone (+4 cents, 2x harmonic at low level)
    const osc2 = audio.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq * 2.002, start);

    const overtoneGain = audio.createGain();
    overtoneGain.gain.setValueAtTime(0.16, start);
    overtoneGain.gain.exponentialRampToValueAtTime(0.001, start + duration * 0.45);

    osc1.connect(filter);
    osc2.connect(overtoneGain);
    overtoneGain.connect(filter);
    filter.connect(master);
    master.connect(audio.destination);

    osc1.start(start);
    osc2.start(start);
    osc1.stop(start + duration + 0.05);
    osc2.stop(start + duration + 0.05);
  }

  // Soft warm bass bloom pad underneath grand reveals
  function playWarmPad(freq, delay, duration, volume = 0.055) {
    const audio = ensureContext();
    if (!audio) return;
    const start = audio.currentTime + delay;

    const osc = audio.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);

    const gain = audio.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.14);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(start);
    osc.stop(start + duration + 0.05);
  }

  function playDoorOpen(rarity = 'standard') {
    stopScratch();
    if (!enabled) return;

    if (rarity === 'finale') {
      // Cinematic New Year Maj9 Harp Cascade + Warm Bass Pad + Soft Echo
      playWarmPad(130.81, 0.0, 1.8, 0.065); // C3
      playWarmPad(196.0, 0.04, 1.6, 0.045); // G3
      const notes = [261.63, 329.63, 392.0, 493.88, 587.33, 783.99, 987.77, 1174.66];
      notes.forEach((n, i) => {
        playCelestaNote(n, 0.02 + i * 0.065, 1.35, 0.068);
        playCelestaNote(n, 0.24 + i * 0.065, 0.9, 0.022); // dreamy echo
      });
    } else if (rarity === 'legendary') {
      // Lush Festive Harp Sweep (Cmaj9)
      playWarmPad(196.0, 0.0, 1.3, 0.05);
      const notes = [392.0, 493.88, 587.33, 739.99, 880.0, 1174.66];
      notes.forEach((n, i) => {
        playCelestaNote(n, 0.015 + i * 0.06, 1.15, 0.062);
        playCelestaNote(n, 0.2 + i * 0.06, 0.75, 0.02);
      });
    } else if (rarity === 'special') {
      // Warm Sparkling Gmaj9 Chime
      const notes = [392.0, 493.88, 587.33, 880.0];
      notes.forEach((n, i) => {
        playCelestaNote(n, i * 0.065, 0.95, 0.058);
      });
    } else {
      // Cozy Velvety Fmaj9 Celesta Bloom
      const notes = [349.23, 440.0, 523.25, 659.25];
      notes.forEach((n, i) => {
        playCelestaNote(n, i * 0.06, 0.85, 0.054);
      });
    }
  }

  function playLocked() {
    stopScratch();
    if (!enabled) return;
    const audio = ensureContext();
    if (!audio) return;
    const now = audio.currentTime;

    // Gentle muted wooden knock
    const osc = audio.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(78, now + 0.07);

    const gain = audio.createGain();
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);

    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  function playCoinClink() {
    if (!enabled) return;
    playCelestaNote(2093.0, 0, 0.36, 0.055);
    playCelestaNote(3135.96, 0.015, 0.44, 0.042);
    playCelestaNote(4186.01, 0.03, 0.28, 0.025);
  }

  function playSparkle() {
    if (!enabled) return;
    playCelestaNote(587.33, 0, 0.45, 0.042);
    playCelestaNote(880.0, 0.055, 0.55, 0.04);
  }

  function setEnabled(val) {
    enabled = Boolean(val);
    if (!enabled) stopScratch();
    return enabled;
  }

  function isEnabled() {
    return enabled;
  }

  return {
    playDoorOpen,
    updateScratch,
    stopScratch,
    playLocked,
    playCoinClink,
    playSparkle,
    setEnabled,
    isEnabled
  };
})();
