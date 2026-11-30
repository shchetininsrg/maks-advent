/* ==========================================================================
   КВАРТАЛ МАКС · Персональный доступ по телефону + сохранение прогресса по ссылке
   - Вход по номеру телефона (+7) с двумя обязательными согласиями (152-ФЗ и реклама)
   - Генерация персональной ссылки ?u=maks-XXXXXX&d=... (прогресс кодируется в ссылке и localStorage)
   - Готовая точка интеграции с бэкендом / SMS / CRM (API_ENDPOINT)
   ========================================================================== */

window.MaksAuth = (() => {
  // Когда подключите свой сервер/CRM для реальной отправки SMS и хранения в БД —
  // просто укажите URL эндпоинта (например, 'https://api.макс.рф/advent'):
  const API_ENDPOINT = null;

  const ACTIVE_USER_KEY = 'maks_advent_active_token_v1';
  const USER_PREFIX = 'maks_advent_profile_';

  function normalizePhoneDigits(raw) {
    let digits = String(raw || '').replace(/\D/g, '');
    if (!digits) return '';
    if (digits.startsWith('8') && digits.length >= 11) {
      digits = '7' + digits.slice(1);
    } else if (digits.startsWith('9') && digits.length === 10) {
      digits = '7' + digits;
    } else if (!digits.startsWith('7')) {
      digits = '7' + digits;
    }
    return digits.slice(0, 11);
  }

  function formatPhoneMask(raw) {
    const d = normalizePhoneDigits(raw);
    if (!d) return '';
    let out = '+7';
    if (d.length > 1) out += ' (' + d.slice(1, 4);
    if (d.length >= 4) out += ') ' + d.slice(4, 7);
    if (d.length >= 7) out += '-' + d.slice(7, 9);
    if (d.length >= 9) out += '-' + d.slice(9, 11);
    return out;
  }

  function maskPhoneForDisplay(phoneFormatted) {
    const d = normalizePhoneDigits(phoneFormatted);
    if (d.length !== 11) return phoneFormatted || 'Участник МАКС';
    return `+7 (${d.slice(1, 4)}) ***-**-${d.slice(9, 11)}`;
  }

  function isValidPhone(raw) {
    const d = normalizePhoneDigits(raw);
    return d.length === 11 && d.startsWith('79') || (d.length === 11 && d.startsWith('7'));
  }

  // Deterministic short token from phone digits (same phone -> same personal link)
  function computeToken(phoneDigits) {
    let h1 = 0x811c9dc5;
    let h2 = 0x01000193;
    const str = `MAKS2026:${phoneDigits}`;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      h1 ^= c;
      h1 = Math.imul(h1, 0x01000193);
      h2 = Math.imul(h2 ^ c, 0x85ebca6b);
    }
    const part = (((h1 >>> 0) ^ (h2 >>> 0)) >>> 0).toString(36).padStart(7, '0').slice(0, 7);
    return `maks-${part}`;
  }

  // Compact base36 bitmask for days 1..31 (so personal link carries progress across devices!)
  function encodeDaysMask(daysArr) {
    let mask = 0;
    (daysArr || []).forEach((d) => {
      const n = Number(d);
      if (n >= 1 && n <= 31) {
        mask = (mask | (1 << (n - 1))) >>> 0;
      }
    });
    return mask ? mask.toString(36) : '';
  }

  function decodeDaysMask(encoded) {
    if (!encoded) return [];
    const mask = parseInt(encoded, 36);
    if (!Number.isFinite(mask) || mask <= 0) return [];
    const days = [];
    for (let d = 1; d <= 31; d++) {
      if ((mask & (1 << (d - 1))) !== 0) days.push(d);
    }
    return days;
  }

  function buildPersonalUrl(token, openedDays = [], claimedDays = []) {
    const url = new URL(window.location.href);
    url.searchParams.set('u', token);
    const dMask = encodeDaysMask(openedDays);
    if (dMask) url.searchParams.set('d', dMask);
    else url.searchParams.delete('d');
    const cMask = encodeDaysMask(claimedDays);
    if (cMask) url.searchParams.set('c', cMask);
    else url.searchParams.delete('c');
    url.hash = '';
    return url.toString();
  }

  function syncBrowserUrl(token, openedDays = [], claimedDays = []) {
    try {
      const nextUrl = buildPersonalUrl(token, openedDays, claimedDays);
      window.history.replaceState(null, '', nextUrl);
      return nextUrl;
    } catch {
      return buildPersonalUrl(token, openedDays, claimedDays);
    }
  }

  function loadProfile(token) {
    if (!token) return null;
    try {
      const raw = localStorage.getItem(USER_PREFIX + token);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  function saveProfile(profile) {
    if (!profile || !profile.token) return;
    try {
      localStorage.setItem(USER_PREFIX + profile.token, JSON.stringify(profile));
      localStorage.setItem(ACTIVE_USER_KEY, profile.token);
    } catch {
      // Ignore storage quota errors
    }
  }

  function resolveInitialUser() {
    const params = new URLSearchParams(window.location.search);
    const urlToken = (params.get('u') || '').trim();
    const urlOpened = decodeDaysMask(params.get('d'));
    const urlClaimed = decodeDaysMask(params.get('c'));

    if (urlToken && /^maks-[a-z0-9]{4,12}$/i.test(urlToken)) {
      let profile = loadProfile(urlToken);
      if (!profile) {
        profile = {
          token: urlToken,
          phoneMasked: 'Персональный доступ',
          phoneFormatted: '',
          name: '',
          consents: { policy: true, marketing: true },
          createdAt: new Date().toISOString(),
          openedDays: urlOpened,
          claimedDays: urlClaimed
        };
      } else {
        // Merge any progress encoded in the shared personal link
        profile.openedDays = Array.from(new Set([...(profile.openedDays || []), ...urlOpened])).sort((a, b) => a - b);
        profile.claimedDays = Array.from(new Set([...(profile.claimedDays || []), ...urlClaimed])).sort((a, b) => a - b);
      }
      saveProfile(profile);
      return profile;
    }

    try {
      const savedToken = localStorage.getItem(ACTIVE_USER_KEY);
      if (savedToken) {
        const profile = loadProfile(savedToken);
        if (profile) {
          syncBrowserUrl(profile.token, profile.openedDays || [], profile.claimedDays || []);
          return profile;
        }
      }
    } catch {
      // Ignore
    }

    return null;
  }

  async function registerUser({ phone, name, policyAccepted, marketingAccepted }) {
    const digits = normalizePhoneDigits(phone);
    if (digits.length !== 11) {
      throw new Error('Введите корректный номер телефона (+7)');
    }
    if (!policyAccepted || !marketingAccepted) {
      throw new Error('Подтвердите оба согласия, чтобы получить персональную ссылку');
    }

    const token = computeToken(digits);
    const existing = loadProfile(token);
    const formatted = formatPhoneMask(digits);

    const profile = {
      token,
      phoneFormatted: formatted,
      phoneMasked: maskPhoneForDisplay(formatted),
      name: (name || '').trim() || (existing && existing.name) || '',
      consents: {
        policy: true,
        marketing: true,
        acceptedAt: new Date().toISOString()
      },
      createdAt: (existing && existing.createdAt) || new Date().toISOString(),
      openedDays: (existing && Array.isArray(existing.openedDays) ? existing.openedDays : []),
      claimedDays: (existing && Array.isArray(existing.claimedDays) ? existing.claimedDays : [])
    };

    saveProfile(profile);
    const personalUrl = syncBrowserUrl(profile.token, profile.openedDays, profile.claimedDays);

    // Optional real backend hook (for sending SMS/WhatsApp link & saving lead in CRM)
    if (API_ENDPOINT) {
      fetch(`${API_ENDPOINT}/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: `+${digits}`,
          name: profile.name,
          token,
          personalUrl,
          consents: profile.consents
        })
      }).catch(() => {});
    }

    return { profile, personalUrl };
  }

  function updateProgress(token, openedDays, claimedDays) {
    const profile = loadProfile(token);
    if (!profile) return null;
    profile.openedDays = Array.from(new Set(openedDays || [])).sort((a, b) => a - b);
    profile.claimedDays = Array.from(new Set(claimedDays || [])).sort((a, b) => a - b);
    profile.updatedAt = new Date().toISOString();
    saveProfile(profile);
    const personalUrl = syncBrowserUrl(profile.token, profile.openedDays, profile.claimedDays);

    if (API_ENDPOINT) {
      fetch(`${API_ENDPOINT}/progress`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          openedDays: profile.openedDays,
          claimedDays: profile.claimedDays
        })
      }).catch(() => {});
    }

    return { profile, personalUrl };
  }

  function logout() {
    try {
      localStorage.removeItem(ACTIVE_USER_KEY);
      const url = new URL(window.location.href);
      url.searchParams.delete('u');
      url.searchParams.delete('d');
      url.searchParams.delete('c');
      window.history.replaceState(null, '', url.toString());
    } catch {
      // Ignore
    }
  }

  return {
    formatPhoneMask,
    isValidPhone,
    resolveInitialUser,
    registerUser,
    updateProgress,
    buildPersonalUrl,
    logout
  };
})();
