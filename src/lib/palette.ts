import sharp from 'sharp';
import type { PaletteColor } from '../types.js';

type RGB = [number, number, number];

function rgbToHex([r, g, b]: RGB): string {
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

function colorDistance(a: RGB, b: RGB): number {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function rgbToHsl([r, g, b]: RGB): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
  else if (max === gn) h = ((bn - rn) / d + 2) * 60;
  else h = ((rn - gn) / d + 4) * 60;
  return [h, s, l];
}

function describeColor(rgb: RGB): string {
  const [h, s, l] = rgbToHsl(rgb);
  if (l < 0.14) return 'Obsidian';
  if (l > 0.9 && s < 0.15) return 'Ivory';
  if (s < 0.12) {
    if (l < 0.35) return 'Charcoal';
    if (l < 0.65) return 'Slate Gray';
    return 'Silver';
  }

  const tone = l < 0.3 ? 'Deep ' : l > 0.7 ? 'Pale ' : s > 0.65 ? 'Vivid ' : '';
  if (h < 18 || h >= 342) return `${tone}Crimson`;
  if (h < 42) return `${tone}Amber`;
  if (h < 68) return `${tone}Gold`;
  if (h < 150) return `${tone}Emerald`;
  if (h < 195) return `${tone}Teal`;
  if (h < 250) return `${tone}Cobalt`;
  if (h < 292) return `${tone}Violet`;
  return `${tone}Rose`;
}

function assignRoles(colors: Array<{ rgb: RGB; ratio: number }>): PaletteColor[] {
  const roles = ['Primary', 'Secondary', 'Accent', 'Trim', 'Detail', 'Shadow', 'Highlight', 'Base'];
  return colors.map((entry, idx) => {
    const [, s, l] = rgbToHsl(entry.rgb);
    let role = roles[idx] ?? `Swatch ${idx + 1}`;
    if (idx === 0) role = 'Primary';
    else if (idx === 1) role = 'Secondary';
    else if (l < 0.22) role = 'Shadow';
    else if (l > 0.78) role = 'Highlight';
    else if (s > 0.55) role = 'Accent';

    return {
      hex: rgbToHex(entry.rgb),
      rgb: [Math.round(entry.rgb[0]), Math.round(entry.rgb[1]), Math.round(entry.rgb[2])],
      ratio: Number(entry.ratio.toFixed(3)),
      role,
      name: describeColor(entry.rgb),
    };
  });
}

function detectBackground(pixels: Uint8Array, width: number, height: number): RGB {
  const borderSamples: RGB[] = [];
  const stepX = Math.max(1, Math.floor(width / 16));
  const stepY = Math.max(1, Math.floor(height / 16));

  const pushPixel = (x: number, y: number) => {
    const idx = (y * width + x) * 4;
    if ((pixels[idx + 3] ?? 255) < 128) return;
    borderSamples.push([pixels[idx] ?? 255, pixels[idx + 1] ?? 255, pixels[idx + 2] ?? 255]);
  };

  for (let x = 0; x < width; x += stepX) {
    pushPixel(x, 0);
    pushPixel(x, height - 1);
  }
  for (let y = 0; y < height; y += stepY) {
    pushPixel(0, y);
    pushPixel(width - 1, y);
  }

  if (borderSamples.length === 0) return [255, 255, 255];

  const sum: RGB = [0, 0, 0];
  for (const s of borderSamples) {
    sum[0] += s[0];
    sum[1] += s[1];
    sum[2] += s[2];
  }
  return [
    sum[0] / borderSamples.length,
    sum[1] / borderSamples.length,
    sum[2] / borderSamples.length,
  ];
}

export async function extractPalette(
  imageBuffer: Buffer,
  swatchCount = 6
): Promise<PaletteColor[]> {
  const targetSize = 128;
  const { data, info } = await sharp(imageBuffer)
    .resize(targetSize, targetSize, { fit: 'inside', withoutEnlargement: true })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const bg = detectBackground(data, info.width, info.height);
  const foreground: RGB[] = [];

  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3] ?? 255;
    if (alpha < 140) continue;
    const rgb: RGB = [data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0];
    if (colorDistance(rgb, bg) < 28) continue;
    foreground.push(rgb);
  }

  const samples = foreground.length >= 40 ? foreground : [];
  if (samples.length === 0) {
    for (let i = 0; i < data.length; i += 4) {
      if ((data[i + 3] ?? 255) < 128) continue;
      samples.push([data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0]);
    }
  }

  if (samples.length === 0) {
    return assignRoles([
      { rgb: [34, 139, 94], ratio: 0.4 },
      { rgb: [45, 58, 74], ratio: 0.3 },
      { rgb: [232, 184, 74], ratio: 0.2 },
      { rgb: [244, 240, 232], ratio: 0.1 },
    ]);
  }

  // Deterministic k-means clustering initialized with farthest-point seeding
  const k = Math.min(Math.max(swatchCount + 2, 8), samples.length);
  const centroids: RGB[] = [samples[Math.floor(samples.length / 2)]!];

  while (centroids.length < k) {
    let bestPixel = samples[0]!;
    let bestDist = -1;
    const stride = Math.max(1, Math.floor(samples.length / 500));
    for (let i = 0; i < samples.length; i += stride) {
      const p = samples[i]!;
      let minD = Infinity;
      for (const c of centroids) {
        const d = colorDistance(p, c);
        if (d < minD) minD = d;
      }
      if (minD > bestDist) {
        bestDist = minD;
        bestPixel = p;
      }
    }
    centroids.push([bestPixel[0], bestPixel[1], bestPixel[2]]);
  }

  let counts = new Array<number>(k).fill(0);
  const stride = Math.max(1, Math.floor(samples.length / 2500));

  for (let iter = 0; iter < 10; iter++) {
    const sums: RGB[] = Array.from({ length: k }, () => [0, 0, 0]);
    counts = new Array<number>(k).fill(0);

    for (let i = 0; i < samples.length; i += stride) {
      const p = samples[i]!;
      let nearest = 0;
      let minDist = Infinity;
      for (let j = 0; j < k; j++) {
        const d = colorDistance(p, centroids[j]!);
        if (d < minDist) {
          minDist = d;
          nearest = j;
        }
      }
      const bucket = sums[nearest]!;
      bucket[0] += p[0];
      bucket[1] += p[1];
      bucket[2] += p[2];
      counts[nearest] = (counts[nearest] ?? 0) + 1;
    }

    for (let j = 0; j < k; j++) {
      const count = counts[j] ?? 0;
      if (count > 0) {
        const bucket = sums[j]!;
        centroids[j] = [bucket[0] / count, bucket[1] / count, bucket[2] / count];
      }
    }
  }

  const totalCount = counts.reduce((acc, n) => acc + n, 0) || 1;
  const ranked = centroids
    .map((rgb, idx) => ({ rgb, ratio: (counts[idx] ?? 0) / totalCount }))
    .filter((item) => item.ratio > 0.01)
    .sort((a, b) => b.ratio - a.ratio);

  // Deduplicate very close colors while keeping visually distinct swatches
  const distinct: Array<{ rgb: RGB; ratio: number }> = [];
  for (const item of ranked) {
    if (distinct.every((existing) => colorDistance(existing.rgb, item.rgb) >= 34)) {
      distinct.push(item);
    }
    if (distinct.length >= swatchCount) break;
  }

  const finalList = distinct.length >= 3 ? distinct : ranked.slice(0, swatchCount);
  const ratioTotal = finalList.reduce((acc, item) => acc + item.ratio, 0) || 1;
  const normalized = finalList.map((item) => ({
    rgb: item.rgb,
    ratio: item.ratio / ratioTotal,
  }));

  return assignRoles(normalized);
}

function escapeXml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function contrastText(rgb: RGB): string {
  const luminance = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
  return luminance > 0.62 ? '#1C0C0C' : '#FFFFFF';
}

export async function renderPaletteImage(
  colors: PaletteColor[],
  characterName: string
): Promise<{ buffer: Buffer; width: number; height: number }> {
  const width = 1280;
  const height = 280;
  const padding = 28;
  const gap = 16;
  const count = Math.max(colors.length, 1);
  const cardWidth = Math.floor((width - padding * 2 - gap * (count - 1)) / count);
  const cardTop = 64;
  const cardHeight = 188;

  const cardsSvg = colors
    .map((color, i) => {
      const x = padding + i * (cardWidth + gap);
      const textOnSwatch = contrastText(color.rgb);
      const pct = Math.round(color.ratio * 100);
      return `
        <g transform="translate(${x}, ${cardTop})">
          <rect x="0" y="0" width="${cardWidth}" height="${cardHeight}" rx="12" fill="#FFFFFF" stroke="#E6E1DD" stroke-width="1.5" />
          <rect x="8" y="8" width="${cardWidth - 16}" height="104" rx="8" fill="${color.hex}" />
          <text x="18" y="34" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12" font-weight="700" fill="${textOnSwatch}" opacity="0.9">${escapeXml(color.role.toUpperCase())}</text>
          <text x="18" y="98" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11" font-weight="600" fill="${textOnSwatch}" opacity="0.85">${pct}%</text>
          <text x="14" y="138" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="16" font-weight="700" fill="#1C0C0C">${color.hex}</text>
          <text x="14" y="160" font-family="system-ui, -apple-system, sans-serif" font-size="12" fill="#6E6358">${escapeXml(color.name)}</text>
          <text x="14" y="177" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="10" fill="#9A8E83">RGB ${color.rgb.join(', ')}</text>
        </g>
      `;
    })
    .join('\n');

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <rect width="${width}" height="${height}" fill="#F5F5F5" />
      <text x="${padding}" y="38" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13" font-weight="700" letter-spacing="1.8" fill="#B8001F">COLOR PALETTE</text>
      <text x="${padding + 148}" y="38" font-family="system-ui, -apple-system, sans-serif" font-size="13" fill="#6E6358">${escapeXml(characterName)} · ${colors.length} Locked Swatches</text>
      ${cardsSvg}
    </svg>
  `;

  const buffer = await sharp(Buffer.from(svg)).png().toBuffer();
  return { buffer, width, height };
}
