import sharp from 'sharp';
import type { GeneratedImageResult, GenerateImageParams, ImageGenerator } from './openrouter.js';

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

interface DemoTheme {
  primary: string;
  secondary: string;
  accent: string;
  skin: string;
  outline: string;
  hasHat: boolean;
  hasStaff: boolean;
  isPixel: boolean;
}

function themeFromPrompt(prompt: string): DemoTheme {
  const lower = prompt.toLowerCase();
  const h = hashString(lower);

  const primaryHexMatch = prompt.match(/Primary\s+(#[0-9A-Fa-f]{6})/);
  const accentHexMatch = prompt.match(/Accent\s+(#[0-9A-Fa-f]{6})/);

  const primary = primaryHexMatch?.[1]
    ? primaryHexMatch[1]
    : /\bgreen\b|\bemerald\b/.test(lower)
      ? '#1F8A5B'
      : /\bred\b|\bcrimson\b/.test(lower)
        ? '#C0392B'
        : /\bblue\b|\bcobalt\b/.test(lower)
          ? '#2563EB'
          : /\bpurple\b|\bviolet\b/.test(lower)
            ? '#7C3AED'
            : /\borange\b|\bfox\b/.test(lower)
              ? '#EA580C'
              : ['#1F8A5B', '#2563EB', '#7C3AED', '#D97706'][h % 4]!;

  const secondary = /\bgold\b|\byellow\b/.test(lower)
    ? '#EAB308'
    : /\bdark\b|\bshadow\b/.test(lower)
      ? '#1E293B'
      : '#2B3A4A';

  const accent = accentHexMatch?.[1]
    ? accentHexMatch[1]
    : /\bgold\b|\bstaff\b|\bwizard\b/.test(lower)
      ? '#F59E0B'
      : '#38BDF8';

  return {
    primary,
    secondary,
    accent,
    skin: '#F3C9A6',
    outline: '#161B19',
    hasHat: /\bwizard\b|\bhat\b|\bwitch\b/.test(lower),
    hasStaff: /\bstaff\b|\bwand\b|\bwizard\b/.test(lower),
    isPixel: /\bpixel\b/.test(lower),
  };
}

function renderCharacterSvg(
  theme: DemoTheme,
  variant: 'hero' | 'front' | 'three_quarter' | 'side' | 'back' | 'happy' | 'sad' | 'angry' | 'surprised' | 'turnaround_sheet' | 'expressions_sheet',
  width = 512,
  height = 512
): string {
  const isFace = ['happy', 'sad', 'angry', 'surprised'].includes(variant);

  if (variant === 'turnaround_sheet') {
    const angles: Array<'front' | 'three_quarter' | 'side' | 'back'> = ['front', 'three_quarter', 'side', 'back'];
    const parts = angles.map((angle, i) => {
      const inner = renderBodyGroup(theme, angle);
      return `<g transform="translate(${i * 256}, 0) scale(0.5)">${inner}</g>`;
    });
    return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="512" viewBox="0 0 1024 512"><rect width="1024" height="512" fill="#FFFFFF"/>${parts.join('')}</svg>`;
  }

  if (variant === 'expressions_sheet') {
    const faces: Array<'happy' | 'sad' | 'angry' | 'surprised'> = ['happy', 'sad', 'angry', 'surprised'];
    const parts = faces.map((expr, i) => {
      const inner = renderFaceGroup(theme, expr);
      return `<g transform="translate(${i * 256}, 0) scale(0.5)">${inner}</g>`;
    });
    return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="512" viewBox="0 0 1024 512"><rect width="1024" height="512" fill="#FFFFFF"/>${parts.join('')}</svg>`;
  }

  const content = isFace
    ? renderFaceGroup(theme, variant as 'happy' | 'sad' | 'angry' | 'surprised')
    : renderBodyGroup(theme, variant as 'hero' | 'front' | 'three_quarter' | 'side' | 'back');

  return `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 512 512" shape-rendering="${theme.isPixel ? 'crispEdges' : 'geometricPrecision'}">
      <rect width="512" height="512" fill="#FFFFFF" />
      <ellipse cx="256" cy="456" rx="92" ry="16" fill="#E6EAE7" />
      ${content}
    </svg>
  `;
}

function renderBodyGroup(
  theme: DemoTheme,
  angle: 'hero' | 'front' | 'three_quarter' | 'side' | 'back'
): string {
  const isSide = angle === 'side';
  const isBack = angle === 'back';
  const shiftX = angle === 'three_quarter' ? 10 : isSide ? 18 : 0;
  const torsoW = isSide ? 86 : 132;
  const torsoX = 256 - torsoW / 2;

  const hat = theme.hasHat
    ? `
      <polygon points="256,42 ${172 + shiftX},152 ${340 + shiftX},152" fill="${theme.primary}" stroke="${theme.outline}" stroke-width="6" />
      <rect x="${152 + shiftX}" y="144" width="208" height="22" rx="10" fill="${theme.primary}" stroke="${theme.outline}" stroke-width="6" />
      <rect x="${192 + shiftX}" y="130" width="128" height="16" fill="${theme.accent}" stroke="${theme.outline}" stroke-width="4" />
    `
    : `<rect x="${200 + shiftX}" y="116" width="112" height="36" rx="14" fill="${theme.secondary}" stroke="${theme.outline}" stroke-width="6" />`;

  const face = isBack
    ? `<rect x="${204}" y="158" width="104" height="90" rx="22" fill="${theme.secondary}" stroke="${theme.outline}" stroke-width="6" />`
    : `
      <rect x="${204}" y="158" width="104" height="90" rx="22" fill="${theme.skin}" stroke="${theme.outline}" stroke-width="6" />
      ${
        isSide
          ? `<circle cx="282" cy="198" r="7" fill="${theme.outline}" />
             <path d="M 272 222 Q 286 228 296 220" stroke="${theme.outline}" stroke-width="5" fill="none" stroke-linecap="round" />`
          : `<circle cx="${234 + shiftX}" cy="198" r="7" fill="${theme.outline}" />
             <circle cx="${278 + shiftX}" cy="198" r="7" fill="${theme.outline}" />
             <path d="M ${242 + shiftX} 222 Q ${256 + shiftX} 232 ${270 + shiftX} 222" stroke="${theme.outline}" stroke-width="5" fill="none" stroke-linecap="round" />`
      }
    `;

  const staff = theme.hasStaff
    ? `
      <rect x="${isBack ? 132 : 362}" y="148" width="14" height="296" rx="6" fill="#7C4A27" stroke="${theme.outline}" stroke-width="5" />
      <circle cx="${isBack ? 139 : 369}" cy="136" r="24" fill="${theme.accent}" stroke="${theme.outline}" stroke-width="5" />
      <circle cx="${isBack ? 133 : 363}" cy="128" r="7" fill="#FFFBEB" />
    `
    : '';

  return `
    ${staff}
    <!-- Cloak / Robe -->
    <path d="M ${torsoX} 252 L ${torsoX + torsoW} 252 L ${torsoX + torsoW + 24} 422 L ${torsoX - 24} 422 Z" fill="${theme.primary}" stroke="${theme.outline}" stroke-width="6" />
    <!-- Belt / Trim -->
    <rect x="${torsoX - 4}" y="318" width="${torsoW + 8}" height="22" rx="4" fill="${theme.secondary}" stroke="${theme.outline}" stroke-width="5" />
    <rect x="${244 + Math.round(shiftX / 2)}" y="314" width="24" height="30" rx="4" fill="${theme.accent}" stroke="${theme.outline}" stroke-width="4" />
    <!-- Boots -->
    <rect x="208" y="420" width="38" height="34" rx="8" fill="${theme.secondary}" stroke="${theme.outline}" stroke-width="5" />
    <rect x="266" y="420" width="38" height="34" rx="8" fill="${theme.secondary}" stroke="${theme.outline}" stroke-width="5" />
    <!-- Arms -->
    <rect x="${torsoX - 28}" y="264" width="30" height="92" rx="12" fill="${theme.primary}" stroke="${theme.outline}" stroke-width="5" />
    <rect x="${torsoX + torsoW - 2}" y="264" width="30" height="92" rx="12" fill="${theme.primary}" stroke="${theme.outline}" stroke-width="5" />
    ${face}
    ${hat}
  `;
}

function renderFaceGroup(
  theme: DemoTheme,
  expr: 'happy' | 'sad' | 'angry' | 'surprised'
): string {
  const hat = theme.hasHat
    ? `
      <polygon points="256,22 104,166 408,166" fill="${theme.primary}" stroke="${theme.outline}" stroke-width="8" />
      <rect x="86" y="154" width="340" height="30" rx="14" fill="${theme.primary}" stroke="${theme.outline}" stroke-width="8" />
      <rect x="144" y="136" width="224" height="22" fill="${theme.accent}" stroke="${theme.outline}" stroke-width="5" />
    `
    : `<rect x="134" y="96" width="244" height="72" rx="30" fill="${theme.secondary}" stroke="${theme.outline}" stroke-width="8" />`;

  let eyes = '';
  let mouth = '';
  if (expr === 'happy') {
    eyes = `
      <path d="M 184 256 Q 204 234 224 256" stroke="${theme.outline}" stroke-width="9" fill="none" stroke-linecap="round" />
      <path d="M 288 256 Q 308 234 328 256" stroke="${theme.outline}" stroke-width="9" fill="none" stroke-linecap="round" />
    `;
    mouth = `<path d="M 206 310 Q 256 364 306 310 Z" fill="#FFFFFF" stroke="${theme.outline}" stroke-width="7" />`;
  } else if (expr === 'sad') {
    eyes = `
      <circle cx="204" cy="260" r="13" fill="${theme.outline}" />
      <circle cx="308" cy="260" r="13" fill="${theme.outline}" />
      <line x1="176" y1="234" x2="226" y2="218" stroke="${theme.outline}" stroke-width="7" stroke-linecap="round" />
      <line x1="336" y1="234" x2="286" y2="218" stroke="${theme.outline}" stroke-width="7" stroke-linecap="round" />
      <circle cx="192" cy="290" r="8" fill="#38BDF8" />
    `;
    mouth = `<path d="M 212 342 Q 256 308 300 342" stroke="${theme.outline}" stroke-width="8" fill="none" stroke-linecap="round" />`;
  } else if (expr === 'angry') {
    eyes = `
      <circle cx="204" cy="262" r="13" fill="${theme.outline}" />
      <circle cx="308" cy="262" r="13" fill="${theme.outline}" />
      <line x1="174" y1="220" x2="232" y2="242" stroke="${theme.outline}" stroke-width="9" stroke-linecap="round" />
      <line x1="338" y1="220" x2="280" y2="242" stroke="${theme.outline}" stroke-width="9" stroke-linecap="round" />
    `;
    mouth = `<path d="M 212 338 L 236 322 L 256 336 L 276 322 L 300 338" stroke="${theme.outline}" stroke-width="8" fill="none" stroke-linecap="round" stroke-linejoin="round" />`;
  } else {
    eyes = `
      <circle cx="204" cy="256" r="22" fill="#FFFFFF" stroke="${theme.outline}" stroke-width="7" />
      <circle cx="204" cy="256" r="9" fill="${theme.outline}" />
      <circle cx="308" cy="256" r="22" fill="#FFFFFF" stroke="${theme.outline}" stroke-width="7" />
      <circle cx="308" cy="256" r="9" fill="${theme.outline}" />
    `;
    mouth = `<ellipse cx="256" cy="332" rx="26" ry="32" fill="${theme.outline}" />`;
  }

  return `
    <!-- Shoulders -->
    <path d="M 110 474 Q 140 384 256 384 Q 372 384 402 474 Z" fill="${theme.primary}" stroke="${theme.outline}" stroke-width="8" />
    <!-- Head -->
    <rect x="136" y="168" width="240" height="224" rx="54" fill="${theme.skin}" stroke="${theme.outline}" stroke-width="8" />
    <!-- Cheeks -->
    <ellipse cx="174" cy="298" rx="16" ry="9" fill="#E88B84" opacity="0.45" />
    <ellipse cx="338" cy="298" rx="16" ry="9" fill="#E88B84" opacity="0.45" />
    ${eyes}
    ${mouth}
    ${hat}
  `;
}

/**
 * Demo sprite strip: the side-view body posed per frame (bob, lean, lunge, jump arc) so the
 * Animate stage can be exercised end-to-end without an OpenRouter key.
 */
function renderAnimationStripSvg(theme: DemoTheme, action: string, frames: number, rows: number, cols: number): string {
  const cellW = 300;
  const cellH = 340;
  const width = cols * cellW;
  const height = rows * cellH;
  const parts: string[] = [];
  for (let i = 0; i < frames; i++) {
    const t = i / frames;
    const wave = Math.sin(t * Math.PI * 2);
    let dx = 0;
    let dy = 0;
    let rot = 0;
    let sy = 1;
    if (action === 'idle') {
      dy = wave * 4;
      sy = 1 - (wave + 1) * 0.01;
    } else if (action === 'walk') {
      dy = -Math.abs(wave) * 8;
      rot = wave * 4;
    } else if (action === 'run') {
      dy = -Math.abs(wave) * 18;
      rot = 10 + wave * 5;
    } else if (action === 'fight') {
      const strike = Math.max(0, Math.sin(t * Math.PI * 2 - 0.6));
      dx = strike * 38 - (1 - strike) * 6;
      rot = strike * 16 - 4;
    } else if (action === 'jump') {
      const air = Math.sin(t * Math.PI);
      dy = -Math.pow(air, 0.8) * 70;
      sy = i === 0 || i === frames - 1 ? 0.9 : 1;
    }
    const col = i % cols;
    const row = Math.floor(i / cols);
    const ox = col * cellW + 22 + dx;
    const oy = row * cellH + 90 + dy;
    parts.push(
      `<g transform="translate(${ox}, ${oy}) rotate(${rot}, 128, 227) translate(0, ${227 * (1 - sy)}) scale(0.5, ${0.5 * sy})">${renderBodyGroup(theme, 'side')}</g>`
    );
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" fill="#FFFFFF"/>${parts.join('')}</svg>`;
}

export class DemoImageGenerator implements ImageGenerator {
  private readonly delayMs: number;

  constructor(delayMs = 350) {
    this.delayMs = delayMs;
  }

  async generateImage(params: GenerateImageParams): Promise<GeneratedImageResult> {
    const startedAt = Date.now();
    if (this.delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, this.delayMs));
    }

    const theme = themeFromPrompt(params.prompt);
    const p = params.prompt.toLowerCase();

    if (p.includes('sprite sheet animation strip')) {
      const frames = Number(p.match(/exactly (\d+) animation frames/)?.[1] ?? 8);
      const grid = p.match(/(\d+) row\(s\) of (\d+)/);
      const rows = Number(grid?.[1] ?? 1);
      const cols = Number(grid?.[2] ?? frames);
      const action = p.match(/action: (\w+)/)?.[1] ?? 'idle';
      const svg = renderAnimationStripSvg(theme, action, frames, rows, cols);
      const buffer = await sharp(Buffer.from(svg)).png().toBuffer();
      return { buffer, mimeType: 'image/png', costUsd: 0, latencyMs: Date.now() - startedAt };
    }

    let variant: Parameters<typeof renderCharacterSvg>[1] = 'hero';
    if (p.includes('4-view') || p.includes('four-view')) variant = 'turnaround_sheet';
    else if (p.includes('expression sheet') || p.includes('facial expression grid')) variant = 'expressions_sheet';
    else if (p.includes('rear back') || p.includes('back view') || p.includes('180-degree')) variant = 'back';
    else if (p.includes('side profile')) variant = 'side';
    else if (p.includes('3/4') || p.includes('three-quarter')) variant = 'three_quarter';
    else if (p.includes('front orthographic')) variant = 'front';
    else if (p.includes('expression: happy') || p.includes('happy facial expression')) variant = 'happy';
    else if (p.includes('expression: sad') || p.includes('sad facial expression')) variant = 'sad';
    else if (p.includes('expression: angry') || p.includes('angry facial expression')) variant = 'angry';
    else if (p.includes('expression: surprised') || p.includes('surprised facial expression')) variant = 'surprised';

    const svg = renderCharacterSvg(theme, variant);
    const buffer = await sharp(Buffer.from(svg)).png().toBuffer();

    return {
      buffer,
      mimeType: 'image/png',
      costUsd: 0,
      latencyMs: Date.now() - startedAt,
    };
  }
}
