import sharp from 'sharp';
import type { AnimationAction } from '../types.js';

/**
 * Stage 6 · Animate
 *
 * The image model draws every frame of a cycle in ONE image (a sprite strip / grid), which keeps
 * the character far more consistent than generating frames one by one. This module turns that
 * strip into clean, equally sized frames and encodes them as a looping GIF + a game-ready strip.
 */

export const FRAME_OPTIONS = [4, 6, 8, 12] as const;
export const DEFAULT_FRAMES = 8;

export interface AnimationPreset {
  label: string;
  fps: number;
  /**
   * baseline: feet are pinned to one ground line (stable walk/run cycles).
   * airborne: keeps each frame's height above the ground as drawn (so a jump actually rises).
   */
  anchor: 'baseline' | 'airborne';
  cycle: string;
}

export const ANIMATION_PRESETS: Record<AnimationAction, AnimationPreset> = {
  idle: {
    label: 'Idle',
    fps: 6,
    anchor: 'baseline',
    cycle:
      'a calm looping idle / breathing stance: feet planted, chest rises and falls, shoulders and head bob very slightly, cloth and hair sway gently. Movement is subtle.',
  },
  walk: {
    label: 'Walking',
    fps: 10,
    anchor: 'baseline',
    cycle:
      'a full looping walk cycle: contact, down, passing, up for the left leg, then the same for the right leg. Arms swing opposite to the legs, small vertical bob, relaxed upright posture.',
  },
  run: {
    label: 'Running',
    fps: 14,
    anchor: 'baseline',
    cycle:
      'a full looping run cycle: torso leans forward, long strides with a clear airborne phase between steps, knees driven high, arms pumping strongly opposite to the legs.',
  },
  fight: {
    label: 'Fighting',
    fps: 12,
    anchor: 'baseline',
    cycle:
      'a looping melee attack combo: ready stance, wind-up, fast strike with their weapon or fist (or casting with their staff/hands if they are a magic user), follow-through, then recover back to the ready stance.',
  },
  jump: {
    label: 'Jumping',
    fps: 10,
    anchor: 'airborne',
    cycle:
      'a complete jump in place: crouch to anticipate, push off, rise, peak of the jump with legs tucked, fall, land with knees bent to absorb impact, and return to standing. The character visibly leaves the ground in the middle frames.',
  },
};

export function gridFor(frames: number): { rows: number; cols: number } {
  const rows = frames <= 6 ? 1 : 2;
  return { rows, cols: Math.ceil(frames / rows) };
}

// ---------------------------------------------------------------------------
// Frame extraction
// ---------------------------------------------------------------------------

interface Span {
  start: number;
  end: number; // exclusive
}

interface RawImage {
  data: Buffer;
  width: number;
  height: number;
  bg: [number, number, number];
  mask: Uint8Array;
}

async function loadRaw(buffer: Buffer): Promise<RawImage> {
  const { data, info } = await sharp(buffer)
    .flatten({ background: '#FFFFFF' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height } = info;

  // Background colour = average of the four 6×6 corner patches (models rarely hit pure #FFFFFF).
  const sum: [number, number, number] = [0, 0, 0];
  let n = 0;
  const patch = Math.max(2, Math.min(6, Math.floor(Math.min(width, height) / 20)));
  for (const [cx, cy] of [
    [0, 0],
    [width - patch, 0],
    [0, height - patch],
    [width - patch, height - patch],
  ] as const) {
    for (let y = cy; y < cy + patch; y++) {
      for (let x = cx; x < cx + patch; x++) {
        const i = (y * width + x) * 3;
        sum[0] += data[i]!;
        sum[1] += data[i + 1]!;
        sum[2] += data[i + 2]!;
        n++;
      }
    }
  }
  const bg: [number, number, number] = [
    Math.round(sum[0]! / n),
    Math.round(sum[1]! / n),
    Math.round(sum[2]! / n),
  ];

  const mask = new Uint8Array(width * height);
  for (let p = 0, i = 0; p < mask.length; p++, i += 3) {
    const d = Math.max(
      Math.abs(data[i]! - bg[0]),
      Math.abs(data[i + 1]! - bg[1]),
      Math.abs(data[i + 2]! - bg[2])
    );
    mask[p] = d > 38 ? 1 : 0;
  }

  return { data, width, height, bg, mask };
}

function equalSpans(total: number, count: number, offset = 0): Span[] {
  return Array.from({ length: count }, (_, i) => ({
    start: offset + Math.round((i * total) / count),
    end: offset + Math.round(((i + 1) * total) / count),
  }));
}

/**
 * Finds `expected` content blobs along one axis from a projection profile and returns cell spans
 * that cover the whole axis (cut in the middle of each gap). Returns null if the drawing doesn't
 * separate cleanly, so the caller can fall back to an even grid.
 */
function segmentProfile(counts: number[], expected: number, offset: number): Span[] | null {
  const total = counts.length;
  const mass = counts.reduce((a, b) => a + b, 0);
  if (mass === 0) return null;

  const runs: Array<Span & { mass: number }> = [];
  let cur: (Span & { mass: number }) | null = null;
  for (let i = 0; i < total; i++) {
    if (counts[i]! > 0) {
      if (!cur) cur = { start: i, end: i + 1, mass: 0 };
      cur.end = i + 1;
      cur.mass += counts[i]!;
    } else if (cur) {
      runs.push(cur);
      cur = null;
    }
  }
  if (cur) runs.push(cur);

  // Drop specks (stray pixels, dust) — but keep anything with real mass, it'll get merged.
  const kept = runs.filter((r) => r.mass >= mass * 0.004);

  // Detached parts (a staff, a sword slash, a hat brim) form extra runs: merge across the smallest gaps.
  while (kept.length > expected) {
    let best = 0;
    let bestGap = Infinity;
    for (let i = 0; i < kept.length - 1; i++) {
      const gap = kept[i + 1]!.start - kept[i]!.end;
      if (gap < bestGap) {
        bestGap = gap;
        best = i;
      }
    }
    const a = kept[best]!;
    const b = kept[best + 1]!;
    kept.splice(best, 2, { start: a.start, end: b.end, mass: a.mass + b.mass });
  }

  if (kept.length < expected) return null;

  // Sanity: blobs should be roughly similar in size; a wildly uneven split means the model
  // overlapped figures and the even grid is the safer guess.
  const widths = kept.map((r) => r.end - r.start);
  if (Math.max(...widths) > (total / expected) * 1.9) return null;

  const spans: Span[] = [];
  let cursor = 0;
  for (let i = 0; i < kept.length; i++) {
    const next = kept[i + 1];
    const end = next ? Math.round((kept[i]!.end + next.start) / 2) : total;
    spans.push({ start: offset + cursor, end: offset + end });
    cursor = end;
  }
  return spans;
}

interface FrameBox {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  /** Horizontal centre of mass of the upper body — a steadier anchor than the bbox centre while legs swing. */
  cx: number;
  row: number;
}

function measureCell(img: RawImage, cellX: Span, cellY: Span, row: number): FrameBox | null {
  let x0 = Infinity;
  let x1 = -1;
  let y0 = Infinity;
  let y1 = -1;
  for (let y = cellY.start; y < cellY.end; y++) {
    const rowOff = y * img.width;
    for (let x = cellX.start; x < cellX.end; x++) {
      if (img.mask[rowOff + x]) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return null;

  const upperLimit = y0 + Math.max(1, Math.round((y1 - y0) * 0.6));
  let sx = 0;
  let n = 0;
  for (let y = y0; y <= upperLimit; y++) {
    const rowOff = y * img.width;
    for (let x = x0; x <= x1; x++) {
      if (img.mask[rowOff + x]) {
        sx += x;
        n++;
      }
    }
  }
  return { x0, x1: x1 + 1, y0, y1: y1 + 1, cx: n ? sx / n : (x0 + x1) / 2, row };
}

export interface ExtractedFrames {
  frames: Buffer[];
  width: number;
  height: number;
  /** True when content-aware splitting worked; false means we fell back to an even grid. */
  detected: boolean;
}

export async function extractFrames(
  stripBuffer: Buffer,
  options: { frames: number; anchor: AnimationPreset['anchor']; maxHeight?: number; pixelArt?: boolean }
): Promise<ExtractedFrames> {
  const img = await loadRaw(stripBuffer);
  const { rows, cols } = gridFor(options.frames);
  let detected = true;

  // 1) rows
  const rowCounts = new Array<number>(img.height).fill(0);
  for (let y = 0; y < img.height; y++) {
    let c = 0;
    const off = y * img.width;
    for (let x = 0; x < img.width; x++) c += img.mask[off + x]!;
    rowCounts[y] = c;
  }
  let rowSpans = rows === 1 ? [{ start: 0, end: img.height }] : segmentProfile(rowCounts, rows, 0);
  if (!rowSpans) {
    rowSpans = equalSpans(img.height, rows);
    detected = false;
  }

  // 2) columns within each row
  const cells: Array<{ x: Span; y: Span; row: number }> = [];
  rowSpans.forEach((rowSpan, r) => {
    const colCounts = new Array<number>(img.width).fill(0);
    for (let y = rowSpan.start; y < rowSpan.end; y++) {
      const off = y * img.width;
      for (let x = 0; x < img.width; x++) colCounts[x]! += img.mask[off + x]!;
    }
    let colSpans = segmentProfile(colCounts, cols, 0);
    if (!colSpans) {
      colSpans = equalSpans(img.width, cols);
      detected = false;
    }
    for (const x of colSpans) cells.push({ x, y: rowSpan, row: r });
  });

  const boxes = cells
    .slice(0, options.frames)
    .map((c) => measureCell(img, c.x, c.y, c.row))
    .filter((b): b is FrameBox => b !== null);

  if (boxes.length === 0) {
    throw new Error('Animation strip appears to be empty — no character pixels were found.');
  }

  // 3) common canvas: centre on upper-body mass, pin feet to the ground line
  const groundByRow = new Map<number, number>();
  for (const b of boxes) groundByRow.set(b.row, Math.max(groundByRow.get(b.row) ?? 0, b.y1));
  const lift = (b: FrameBox) => (options.anchor === 'airborne' ? groundByRow.get(b.row)! - b.y1 : 0);

  const halfW = Math.max(...boxes.map((b) => Math.max(b.cx - b.x0, b.x1 - b.cx)));
  const contentH = Math.max(...boxes.map((b) => b.y1 - b.y0 + lift(b)));
  const pad = Math.max(4, Math.round(contentH * 0.06));
  let width = Math.ceil(halfW * 2) + pad * 2;
  let height = contentH + pad * 2;
  width += width % 2;
  height += height % 2;

  const background = { r: img.bg[0], g: img.bg[1], b: img.bg[2], alpha: 1 };
  const source = sharp(img.data, { raw: { width: img.width, height: img.height, channels: 3 } });

  let frames = await Promise.all(
    boxes.map(async (b) => {
      const crop = await source
        .clone()
        .extract({ left: b.x0, top: b.y0, width: b.x1 - b.x0, height: b.y1 - b.y0 })
        .png()
        .toBuffer();
      const left = Math.round(width / 2 - (b.cx - b.x0));
      const top = height - pad - lift(b) - (b.y1 - b.y0);
      return sharp({ create: { width, height, channels: 3, background } })
        .composite([{ input: crop, left: Math.max(0, left), top: Math.max(0, top) }])
        .png()
        .toBuffer();
    })
  );

  const maxHeight = options.maxHeight ?? 360;
  if (height > maxHeight) {
    const scale = maxHeight / height;
    const newW = Math.max(2, Math.round(width * scale));
    frames = await Promise.all(
      frames.map((f) =>
        sharp(f)
          .resize(newW, maxHeight, { kernel: options.pixelArt ? 'nearest' : 'lanczos3', fit: 'fill' })
          .png()
          .toBuffer()
      )
    );
    width = newW;
    height = maxHeight;
  }

  return { frames, width, height, detected };
}

// ---------------------------------------------------------------------------
// Encoding
// ---------------------------------------------------------------------------

export async function encodeGif(frames: Buffer[], fps: number): Promise<Buffer> {
  const delay = Math.max(20, Math.round(1000 / fps));
  return sharp(frames, { join: { animated: true } })
    .gif({ delay: frames.map(() => delay), loop: 0, effort: 8, dither: 0.6 })
    .toBuffer();
}

export async function composeSpriteStrip(frames: Buffer[], width: number, height: number): Promise<Buffer> {
  return sharp({
    create: { width: width * frames.length, height, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } },
  })
    .composite(frames.map((input, i) => ({ input, left: i * width, top: 0 })))
    .png()
    .toBuffer();
}
