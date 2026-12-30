(function (global) {
  'use strict';

  const VALID_EMOTIONS = ['normal', 'happy', 'cheer', 'worry', 'surprised'];
  const CHARACTER_IMAGE_BASE = './images';
  const IMAGE_MANIFEST_URL = './images/manifest.json';
  const ALLOWED_IMAGE_EXT = /\.(png|jpe?g|webp)$/i;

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

  function createEmptyManifest() {
    const out = {};
    for (const emo of VALID_EMOTIONS) {
      out[emo] = [];
    }
    return out;
  }

  let imageManifest = createEmptyManifest();
  const imageAvailability = Object.create(null); // url -> 'available' | 'missing'
  const imageLoadPromises = Object.create(null); // url -> Promise<boolean>
  const preloadedImages = Object.create(null); // url -> Image (keeps bitmap warm in memory)
  const lastSelectedByEmotion = Object.create(null); // emotion -> url
  let renderCounter = 0;

  function normalizeEmotion(emotion) {
    if (typeof emotion === 'string' && VALID_EMOTIONS.includes(emotion.trim().toLowerCase())) {
      return emotion.trim().toLowerCase();
    }
    return 'normal';
  }

  function encodeRelativePath(relPath) {
    return relPath
      .split('/')
      .filter((seg) => seg.length > 0 && seg !== '.')
      .map((seg) => encodeURIComponent(seg))
      .join('/');
  }

  /**
   * Resolves a manifest entry (filename or relative path) into a safe URL under ./images/.
   */
  function resolveCharacterImageUrl(emotion, entry) {
    if (typeof entry !== 'string') return '';
    const trimmed = entry.trim();
    if (!trimmed) return '';

    const e = normalizeEmotion(emotion);
    if (trimmed.startsWith('./images/') || trimmed.startsWith('images/')) {
      const normalized = trimmed.replace(/^\.\//, '');
      return `./${encodeRelativePath(normalized)}`;
    }
    return `${CHARACTER_IMAGE_BASE}/${e}/${encodeURIComponent(trimmed)}`;
  }

  /**
   * Parses and validates raw images/manifest.json data into normalized URL arrays per emotion.
   */
  function parseImageManifest(rawData) {
    const parsed = createEmptyManifest();
    if (!rawData || typeof rawData !== 'object') {
      return parsed;
    }

    for (const emo of VALID_EMOTIONS) {
      const rawList = rawData[emo];
      if (!Array.isArray(rawList)) continue;

      const seen = new Set();
      for (const item of rawList) {
        if (typeof item !== 'string') continue;
        const trimmed = item.trim();
        if (!trimmed || !ALLOWED_IMAGE_EXT.test(trimmed)) continue;
        const url = resolveCharacterImageUrl(emo, trimmed);
        if (!url || seen.has(url)) continue;
        seen.add(url);
        parsed[emo].push(url);
      }
    }

    return parsed;
  }

  function setImageManifest(rawData) {
    imageManifest = parseImageManifest(rawData);
    return imageManifest;
  }

  function getImageManifest() {
    const copy = {};
    for (const emo of VALID_EMOTIONS) {
      copy[emo] = imageManifest[emo].slice();
    }
    return copy;
  }

  /**
   * Fetches images/manifest.json with cache: 'no-cache'.
   * Never throws: logs errors and falls back to an empty manifest (SVG fallback).
   */
  async function loadImageManifest(url) {
    const targetUrl = url || IMAGE_MANIFEST_URL;
    try {
      const response = await fetch(targetUrl, { cache: 'no-cache' });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} (${response.statusText || 'Fetch error'})`);
      }
      const data = await response.json();
      imageManifest = parseImageManifest(data);
      return { ok: true, manifest: getImageManifest() };
    } catch (err) {
      console.error(
        '[かるログ] images/manifest.json の読み込みに失敗したため、SVG表示にフォールバックします:',
        err
      );
      imageManifest = createEmptyManifest();
      return {
        ok: false,
        manifest: getImageManifest(),
        error: err && err.message ? err.message : String(err),
      };
    }
  }

  /**
   * Loads a single image URL via Image() and deduplicates in-flight requests.
   * Resolves to true when loaded (and decoded if supported), or false on explicit onerror.
   */
  function ensureImageLoaded(src) {
    if (!src) return Promise.resolve(false);
    if (imageAvailability[src] === 'available') return Promise.resolve(true);
    if (imageAvailability[src] === 'missing') return Promise.resolve(false);
    if (imageLoadPromises[src]) return imageLoadPromises[src];

    if (typeof Image === 'undefined') {
      imageAvailability[src] = 'missing';
      return Promise.resolve(false);
    }

    const promise = new Promise((resolve) => {
      const probe = new Image();
      probe.decoding = 'async';

      const finishSuccess = () => {
        imageAvailability[src] = 'available';
        preloadedImages[src] = probe;
        delete imageLoadPromises[src];
        resolve(true);
      };

      const finishError = () => {
        imageAvailability[src] = 'missing';
        delete imageLoadPromises[src];
        resolve(false);
      };

      probe.onload = () => {
        if (typeof probe.decode === 'function') {
          probe.decode().then(finishSuccess, finishSuccess);
        } else {
          finishSuccess();
        }
      };
      probe.onerror = finishError;
      probe.src = src;
    });

    imageLoadPromises[src] = promise;
    return promise;
  }

  /**
   * Preloads registered character images in the background so switching emotions is instant.
   * Loads the priority emotion (and normal) first so initial display is never starved for bandwidth.
   */
  function preloadImages(priorityEmotion) {
    if (typeof Image === 'undefined') return Promise.resolve();

    const orderedEmotions = [];
    if (priorityEmotion) {
      orderedEmotions.push(normalizeEmotion(priorityEmotion));
    }
    for (const emo of VALID_EMOTIONS) {
      if (!orderedEmotions.includes(emo)) {
        orderedEmotions.push(emo);
      }
    }

    const priorityUrls = [];
    const backgroundUrls = [];
    const seen = new Set();

    orderedEmotions.forEach((emo, emoIdx) => {
      const urls = imageManifest[emo] || [];
      for (const url of urls) {
        if (seen.has(url) || imageAvailability[url] === 'available' || imageAvailability[url] === 'missing') {
          continue;
        }
        seen.add(url);
        if (emoIdx === 0) {
          priorityUrls.push(url);
        } else {
          backgroundUrls.push(url);
        }
      }
    });

    // Wait for priority emotion first, then preload remaining emotions sequentially in background
    const loadPriority = Promise.all(priorityUrls.map((url) => ensureImageLoaded(url)));
    return loadPriority.then(async () => {
      for (const url of backgroundUrls) {
        await ensureImageLoaded(url);
      }
    });
  }

  /**
   * Selects an image URL for the given emotion:
   * - 0 images -> null (caller falls back to SVG)
   * - 1 image -> that image
   * - 2+ images -> random image (avoiding immediate repeat when possible)
   */
  function selectImageForEmotion(emotion, options) {
    const e = normalizeEmotion(emotion);
    const opts = options || {};
    const excludeSet = opts.exclude instanceof Set ? opts.exclude : new Set();
    const rand = typeof opts.randomFn === 'function' ? opts.randomFn : Math.random;

    const candidates = (imageManifest[e] || []).filter(
      (url) => imageAvailability[url] !== 'missing' && !excludeSet.has(url)
    );

    if (candidates.length === 0) return null;

    if (opts.keepCurrent && lastSelectedByEmotion[e] && candidates.includes(lastSelectedByEmotion[e])) {
      return lastSelectedByEmotion[e];
    }

    if (candidates.length === 1) {
      return candidates[0];
    }

    const lastUrl = lastSelectedByEmotion[e];
    const pool =
      lastUrl && candidates.length >= 2
        ? candidates.filter((url) => url !== lastUrl)
        : candidates;
    const effectivePool = pool.length > 0 ? pool : candidates;
    const idx = Math.min(effectivePool.length - 1, Math.floor(rand() * effectivePool.length));
    return effectivePool[idx];
  }

  function buildMascotSvg(emotion) {
    const e = normalizeEmotion(emotion);

    // Base body & sprout shared across all 5 expressions
    const baseHeader = `
      <svg viewBox="0 0 160 160" width="160" height="160" role="img" aria-label="${EMOTION_META[e].alt}">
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

  function setLoadingState(container, isLoading) {
    if (!container || !container.classList) return;
    container.classList.toggle('is-loading', Boolean(isLoading));
  }

  function mountFallbackSvg(container, emotion) {
    setLoadingState(container, false);
    container.innerHTML = buildMascotSvg(emotion);
  }

  function mountImageElement(container, src, alt, emotion, onBroken) {
    setLoadingState(container, false);
    const img = document.createElement('img');
    img.src = src;
    img.alt = alt;
    img.className = 'character-image';
    img.onerror = function () {
      imageAvailability[src] = 'missing';
      if (typeof onBroken === 'function') {
        onBroken();
      } else {
        mountFallbackSvg(container, emotion);
      }
    };
    container.innerHTML = '';
    container.appendChild(img);
  }

  /**
   * Renders the character statically (no bounce/scale animation) without flashing
   * the default SVG while a real image is still downloading.
   * Fallback SVG is shown ONLY when no image is registered for the emotion or all
   * registered candidates fail with an explicit load error.
   */
  function renderCharacterVisual(container, emotion, options) {
    if (!container) return;
    const e = normalizeEmotion(emotion);
    const opts = options || {};
    const alt = EMOTION_META[e].alt;

    renderCounter += 1;
    const token = String(renderCounter);
    container.dataset.renderToken = token;

    const tried = new Set();

    function tryNext(keepCurrentFlag) {
      if (container.dataset.renderToken !== token) return;

      const src = selectImageForEmotion(e, {
        keepCurrent: keepCurrentFlag,
        exclude: tried,
        randomFn: opts.randomFn,
      });

      // Fallback SVG ONLY when no images are registered or all candidates errored
      if (!src) {
        mountFallbackSvg(container, e);
        return;
      }

      tried.add(src);

      if (imageAvailability[src] === 'available') {
        lastSelectedByEmotion[e] = src;
        mountImageElement(container, src, alt, e, () => tryNext(false));
        return;
      }

      // While downloading: NEVER flash default SVG. Keep subtle loading state (or existing image).
      setLoadingState(container, true);

      ensureImageLoaded(src).then((ok) => {
        if (container.dataset.renderToken !== token) return;
        if (ok) {
          lastSelectedByEmotion[e] = src;
          mountImageElement(container, src, alt, e, () => tryNext(false));
        } else {
          tryNext(false);
        }
      });
    }

    tryNext(Boolean(opts.keepCurrent));
  }

  function clearImageCache() {
    for (const key of Object.keys(imageAvailability)) {
      delete imageAvailability[key];
    }
    for (const key of Object.keys(imageLoadPromises)) {
      delete imageLoadPromises[key];
    }
    for (const key of Object.keys(preloadedImages)) {
      delete preloadedImages[key];
    }
    for (const key of Object.keys(lastSelectedByEmotion)) {
      delete lastSelectedByEmotion[key];
    }
  }

  const api = {
    VALID_EMOTIONS,
    CHARACTER_IMAGE_BASE,
    IMAGE_MANIFEST_URL,
    EMOTION_META,
    normalizeEmotion,
    resolveCharacterImageUrl,
    parseImageManifest,
    setImageManifest,
    getImageManifest,
    loadImageManifest,
    ensureImageLoaded,
    preloadImages,
    selectImageForEmotion,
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
