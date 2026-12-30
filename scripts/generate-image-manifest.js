#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const EMOTIONS = ['normal', 'happy', 'cheer', 'worry', 'surprised'];
const ALLOWED_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp']);

function scanEmotionImages(imagesRoot) {
  const manifest = {};

  for (const emotion of EMOTIONS) {
    const dirPath = path.join(imagesRoot, emotion);
    if (!fs.existsSync(dirPath)) {
      manifest[emotion] = [];
      continue;
    }

    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    const files = entries
      .filter((entry) => {
        if (!entry.isFile()) return false;
        if (entry.name.startsWith('.')) return false;
        const ext = path.extname(entry.name).toLowerCase();
        return ALLOWED_EXTENSIONS.has(ext);
      })
      .map((entry) => entry.name)
      .sort((a, b) => a.localeCompare(b, 'en'));

    manifest[emotion] = files;
  }

  return manifest;
}

function writeManifest(repoRoot) {
  const root = repoRoot || path.resolve(__dirname, '..');
  const imagesRoot = path.join(root, 'images');
  const outputPath = path.join(imagesRoot, 'manifest.json');

  fs.mkdirSync(imagesRoot, { recursive: true });
  const manifest = scanEmotionImages(imagesRoot);
  const content = JSON.stringify(manifest, null, 2) + '\n';
  fs.writeFileSync(outputPath, content, 'utf8');
  return { outputPath, manifest };
}

if (require.main === module) {
  const { outputPath, manifest } = writeManifest();
  const total = Object.values(manifest).reduce((sum, list) => sum + list.length, 0);
  console.log(`Generated ${outputPath} (${total} image(s) across ${EMOTIONS.length} emotions).`);
}

module.exports = {
  EMOTIONS,
  ALLOWED_EXTENSIONS,
  scanEmotionImages,
  writeManifest,
};
