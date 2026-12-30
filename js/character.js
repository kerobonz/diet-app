(function (global) {
  'use strict';

  const VALID_EMOTIONS = ['normal', 'happy', 'cheer', 'worry', 'surprised'];
  const CHARACTER_IMAGE_BASE = './images';
  const DEFAULT_IMAGE_VARIANT = 'main';

  // Extensible per-emotion asset map so additional variants/frames can be added under images/<emotion>/
  const EMOTION_IMAGE_FILES = {
    normal: { main: 'main.png' },
    happy: { main: 'main.png' },
    cheer: { main: 'main.png' },
    worry: { main: 'main.png' },
    surprised: { main: 'main.png' },
  };

  const EMOTION_META = {
    normal: {
      label: '通常',
      alt: '穏やかに微笑むキャラクター',
      sampleLine: '今日もいいペースだね。体重は毎日の小さな積み重ねだよ。',
    },
    happy: {
      label: 'うれしい',
      alt: 'うれしそうに笑うキャラクター',
      sampleLine: 'やったね！その調子だよ、努力がしっかり数字に出てる！',
    },
    cheer: {
      label: '応援',
      alt: '元気に応援するキャラクター',
      sampleLine: 'ファイト！今日も記録できただけで100点満点だよ！',
    },
    worry: {
      label: '心配',
      alt: '少し心配そうに寄り添うキャラクター',
      sampleLine: 'ちょっと増えたかな？水分や塩分でも変わるから、焦らずいこうね。',
    },
    surprised: {
      label: 'びっくり',
      alt: 'びっくりしているキャラクター',
      sampleLine: 'わっ、大きく動いたね！体調や食事に変化があったのかな？',
    },
  };

  // In-memory availability cache for the current page session ('available' | 'missing')
  const imageAvailability = Object.create(null);
  let renderCounter = 0;

  function normalizeEmotion(emotion) {
    if (typeof emotion === 'string' && VALID_EMOTIONS.includes(emotion.trim().toLowerCase())) {
      return emotion.trim().toLowerCase();
    }
    return 'normal';
  }

  /**
   * Resolves the image path for an emotion and optional variant (defaults to 'main' -> main.png).
   */
  function resolveCharacterImagePath(emotion, variant) {
    const e = normalizeEmotion(emotion);
    const variantKey =
      typeof variant === 'string' && variant.trim() ? variant.trim() : DEFAULT_IMAGE_VARIANT;
    const files = EMOTION_IMAGE_FILES[e] || {};
    const filename = files[variantKey] || `${variantKey}.png`;
    return `${CHARACTER_IMAGE_BASE}/${e}/${filename}`;
  }

  function buildMascotSvg(emotion) {
    const e = normalizeEmotion(emotion);

    // Base body & sprout shared across all 5 expressions
    const baseHeader = `
      <svg viewBox="0 0 160 160" width="100" height="100" role="img" aria-label="${EMOTION_META[e].alt}">
        <defs>
          <radialGradient id="bodyGrad-${e}" cx="45%" cy="35%" r="65%">
            <stop offset="0%" stop-color="#FFFFFF" />
            <stop offset="82%" stop-color="#F2FAF8" />
            <stop offset="100%" stop-color="#DFF2EC" />
          </radialGradient>
          <linearGradient id="leafGrad-${e}" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#5EEAD4" />
            <stop offset="100%" stop-color="#109B80" />
          </linearGradient>
        </defs>
        <!-- Soft floor shadow -->
        <ellipse cx="80" cy="144" rx="40" ry="7" fill="rgba(16, 155, 128, 0.14)" />
        <!-- Sprout leaves on top -->
        <path d="M80 42 C80 24, 96 15, 112 20 C110 37, 97 47, 80 42 Z" fill="url(#leafGrad-${e})" />
        <path d="M80 42 C76 28, 63 22, 52 27 C54 40, 66 47, 80 42 Z" fill="#34D399" />
        <!-- Main rounded body -->
        <circle cx="80" cy="90" r="50" fill="url(#bodyGrad-${e})" stroke="#109B80" stroke-width="3" />
    `;

    let face = '';

    if (e === 'normal') {
      face = `
        <!-- Cheeks -->
        <ellipse cx="52" cy="96" rx="7.5" ry="4.5" fill="#FDA4AF" opacity="0.55" />
        <ellipse cx="108" cy="96" rx="7.5" ry="4.5" fill="#FDA4AF" opacity="0.55" />
        <!-- Eyes -->
        <circle cx="63" cy="84" r="5.5" fill="#162B28" />
        <circle cx="97" cy="84" r="5.5" fill="#162B28" />
        <circle cx="61.2" cy="82.2" r="1.9" fill="#FFFFFF" />
        <circle cx="95.2" cy="82.2" r="1.9" fill="#FFFFFF" />
        <!-- Gentle smile -->
        <path d="M70 98 Q80 107 90 98" fill="none" stroke="#162B28" stroke-width="3.2" stroke-linecap="round" />
      `;
    } else if (e === 'happy') {
      face = `
        <!-- Sparkles -->
        <path d="M26 52 L29 44 L32 52 L40 55 L32 58 L29 66 L26 58 L18 55 Z" fill="#F59E0B" />
        <path d="M130 46 L132 40 L134 46 L140 48 L134 50 L132 56 L130 50 L124 48 Z" fill="#FBBF24" />
        <!-- Rosy cheeks -->
        <ellipse cx="50" cy="95" rx="8.5" ry="5" fill="#FB7185" opacity="0.6" />
        <ellipse cx="110" cy="95" rx="8.5" ry="5" fill="#FB7185" opacity="0.6" />
        <!-- Smiling arc eyes -->
        <path d="M55 86 Q63 76 71 86" fill="none" stroke="#162B28" stroke-width="3.5" stroke-linecap="round" />
        <path d="M89 86 Q97 76 105 86" fill="none" stroke="#162B28" stroke-width="3.5" stroke-linecap="round" />
        <!-- Big joyful mouth -->
        <path d="M68 97 Q80 114 92 97 Z" fill="#F472B6" stroke="#162B28" stroke-width="2.8" stroke-linejoin="round" />
      `;
    } else if (e === 'cheer') {
      face = `
        <!-- Energetic little arms -->
        <path d="M32 92 Q20 76 28 65" fill="none" stroke="#109B80" stroke-width="5.5" stroke-linecap="round" />
        <path d="M128 92 Q140 76 132 65" fill="none" stroke="#109B80" stroke-width="5.5" stroke-linecap="round" />
        <!-- Cheer dots -->
        <circle cx="24" cy="54" r="3.5" fill="#34D399" />
        <circle cx="136" cy="54" r="3.5" fill="#F59E0B" />
        <!-- Cheeks -->
        <ellipse cx="51" cy="96" rx="8" ry="4.8" fill="#FDA4AF" opacity="0.65" />
        <ellipse cx="109" cy="96" rx="8" ry="4.8" fill="#FDA4AF" opacity="0.65" />
        <!-- Wink + bright eye -->
        <circle cx="63" cy="84" r="5.6" fill="#162B28" />
        <circle cx="61.2" cy="82.2" r="2" fill="#FFFFFF" />
        <path d="M90 84 Q97 77 104 84" fill="none" stroke="#162B28" stroke-width="3.4" stroke-linecap="round" />
        <!-- Cheerful grin -->
        <path d="M69 97 Q80 110 91 97" fill="none" stroke="#162B28" stroke-width="3.4" stroke-linecap="round" />
      `;
    } else if (e === 'worry') {
      face = `
        <!-- Sweat drop -->
        <path d="M122 56 C122 56, 129 66, 129 70 A7 7 0 0 1 115 70 C115 66, 122 56, 122 56 Z" fill="#60A5FA" opacity="0.85" />
        <!-- Worried eyebrows -->
        <path d="M55 75 Q63 72 69 69" fill="none" stroke="#162B28" stroke-width="2.6" stroke-linecap="round" />
        <path d="M105 75 Q97 72 91 69" fill="none" stroke="#162B28" stroke-width="2.6" stroke-linecap="round" />
        <!-- Gentle eyes -->
        <circle cx="63" cy="86" r="5" fill="#162B28" />
        <circle cx="97" cy="86" r="5" fill="#162B28" />
        <circle cx="61.5" cy="84.5" r="1.7" fill="#FFFFFF" />
        <circle cx="95.5" cy="84.5" r="1.7" fill="#FFFFFF" />
        <!-- Soft wavy mouth -->
        <path d="M71 103 Q75.5 99 80 103 Q84.5 107 89 103" fill="none" stroke="#162B28" stroke-width="3" stroke-linecap="round" />
      `;
    } else if (e === 'surprised') {
      face = `
        <!-- Exclamation accents -->
        <line x1="28" y1="48" x2="36" y2="56" stroke="#F43F5E" stroke-width="3.5" stroke-linecap="round" />
        <line x1="132" y1="48" x2="124" y2="56" stroke="#F43F5E" stroke-width="3.5" stroke-linecap="round" />
        <line x1="136" y1="64" x2="127" y2="66" stroke="#F43F5E" stroke-width="3" stroke-linecap="round" />
        <!-- Cheeks -->
        <ellipse cx="50" cy="96" rx="7" ry="4.2" fill="#FDA4AF" opacity="0.55" />
        <ellipse cx="110" cy="96" rx="7" ry="4.2" fill="#FDA4AF" opacity="0.55" />
        <!-- Wide surprised eyes -->
        <circle cx="63" cy="83" r="7.2" fill="#162B28" />
        <circle cx="97" cy="83" r="7.2" fill="#162B28" />
        <circle cx="60.8" cy="80.5" r="2.4" fill="#FFFFFF" />
        <circle cx="94.8" cy="80.5" r="2.4" fill="#FFFFFF" />
        <!-- Round "o" mouth -->
        <ellipse cx="80" cy="102" rx="6.5" ry="7.8" fill="#FDA4AF" stroke="#162B28" stroke-width="2.8" />
      `;
    }

    return `${baseHeader}${face}</svg>`;
  }

  function mountImageElement(container, src, alt, emotion) {
    const img = document.createElement('img');
    img.src = src;
    img.alt = alt;
    img.className = 'character-image';
    img.onerror = function () {
      imageAvailability[src] = 'missing';
      container.innerHTML = buildMascotSvg(emotion);
    };
    container.innerHTML = '';
    container.appendChild(img);
  }

  /**
   * Renders the character statically (no bounce/scale animation).
   * Always prioritizes images/<emotion>/main.png (or requested variant) and falls back
   * gracefully to the built-in SVG mascot if the image is not placed or fails to load.
   */
  function renderCharacterVisual(container, emotion, options) {
    if (!container) return;
    const e = normalizeEmotion(emotion);
    const variant = options && typeof options === 'object' ? options.variant : DEFAULT_IMAGE_VARIANT;
    const src = resolveCharacterImagePath(e, variant);
    const alt = EMOTION_META[e].alt;

    renderCounter += 1;
    const token = String(renderCounter);
    container.dataset.renderToken = token;

    if (imageAvailability[src] === 'available') {
      mountImageElement(container, src, alt, e);
      return;
    }

    // Show fallback SVG immediately so layout and visual never break while probing
    container.innerHTML = buildMascotSvg(e);

    if (imageAvailability[src] === 'missing') {
      return;
    }

    if (typeof Image === 'undefined') {
      return;
    }

    const probe = new Image();
    probe.onload = function () {
      imageAvailability[src] = 'available';
      if (container.dataset.renderToken !== token) return;
      mountImageElement(container, src, alt, e);
    };
    probe.onerror = function () {
      imageAvailability[src] = 'missing';
    };
    probe.src = src;
  }

  function clearImageCache() {
    for (const key of Object.keys(imageAvailability)) {
      delete imageAvailability[key];
    }
  }

  const api = {
    VALID_EMOTIONS,
    CHARACTER_IMAGE_BASE,
    DEFAULT_IMAGE_VARIANT,
    EMOTION_IMAGE_FILES,
    EMOTION_META,
    normalizeEmotion,
    resolveCharacterImagePath,
    buildMascotSvg,
    renderCharacterVisual,
    clearImageCache,
  };

  global.DietApp = global.DietApp || {};
  global.DietApp.Character = api;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
