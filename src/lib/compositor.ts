import sharp from 'sharp';
import type { PaletteColor, SheetRegion, StylePreset } from '../types.js';

export interface StripPanel {
  id: string;
  label: string;
  buffer: Buffer;
}

export interface ComposeMasterSheetInput {
  sheetId: string;
  characterName: string;
  prompt: string;
  style: StylePreset;
  model: string;
  heroBuffer: Buffer;
  palette: PaletteColor[];
  turnaroundPanels: StripPanel[];
  turnaroundStripFallback?: Buffer;
  expressionPanels: StripPanel[];
  expressionStripFallback?: Buffer;
}

export interface ComposedMasterSheet {
  buffer: Buffer;
  width: number;
  height: number;
  regions: SheetRegion[];
}

function escapeXml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function truncate(input: string, max: number): string {
  if (input.length <= max) return input;
  return input.slice(0, max - 1).trimEnd() + '…';
}

function contrastText(rgb: [number, number, number]): string {
  const luminance = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
  return luminance > 0.62 ? '#141816' : '#FFFFFF';
}

async function fitImageIntoBox(
  buffer: Buffer,
  boxWidth: number,
  boxHeight: number,
  background = { r: 255, g: 255, b: 255, alpha: 1 }
): Promise<Buffer> {
  return sharp(buffer)
    .resize(boxWidth, boxHeight, {
      fit: 'contain',
      background,
    })
    .png()
    .toBuffer();
}

export async function composeLabeledStrip(
  panels: StripPanel[],
  sectionTitle: string,
  cellWidth = 420,
  cellHeight = 460
): Promise<{ buffer: Buffer; width: number; height: number }> {
  const pad = 24;
  const gap = 16;
  const headerH = 54;
  const labelH = 38;
  const count = Math.max(panels.length, 1);
  const width = pad * 2 + count * cellWidth + (count - 1) * gap;
  const height = headerH + pad + cellHeight + labelH + pad;

  const frameRects = panels
    .map((panel, idx) => {
      const x = pad + idx * (cellWidth + gap);
      const y = headerH;
      return `
        <rect x="${x}" y="${y}" width="${cellWidth}" height="${cellHeight + labelH}" rx="12" fill="#FFFFFF" stroke="#DFE3DF" stroke-width="1.5" />
        <rect x="${x}" y="${y + cellHeight}" width="${cellWidth}" height="${labelH}" rx="0" fill="#F2F4F2" />
        <line x1="${x}" y1="${y + cellHeight}" x2="${x + cellWidth}" y2="${y + cellHeight}" stroke="#DFE3DF" stroke-width="1" />
        <text x="${x + 14}" y="${y + cellHeight + 24}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13" font-weight="700" letter-spacing="1" fill="#141816">${String(idx + 1).padStart(2, '0')} · ${escapeXml(panel.label.toUpperCase())}</text>
      `;
    })
    .join('\n');

  const bgSvg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <rect width="${width}" height="${height}" fill="#F6F7F5" />
      <text x="${pad}" y="34" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13" font-weight="700" letter-spacing="1.8" fill="#0F9D68">${escapeXml(sectionTitle.toUpperCase())}</text>
      ${frameRects}
    </svg>
  `;

  const overlays: sharp.OverlayOptions[] = [];
  for (let idx = 0; idx < panels.length; idx++) {
    const panel = panels[idx]!;
    const x = pad + idx * (cellWidth + gap) + 8;
    const y = headerH + 8;
    const fitted = await fitImageIntoBox(panel.buffer, cellWidth - 16, cellHeight - 16);
    overlays.push({ input: fitted, left: x, top: y });
  }

  const buffer = await sharp(Buffer.from(bgSvg)).composite(overlays).png().toBuffer();
  return { buffer, width, height };
}

export async function composeMasterSheet(
  input: ComposeMasterSheetInput
): Promise<ComposedMasterSheet> {
  const width = 2400;
  const height = 1600;
  const pad = 36;
  const headerH = 96;
  const colGap = 28;
  const rowGap = 24;

  const leftColX = pad;
  const leftColY = headerH + 24;
  const leftColW = 680;
  const leftColH = height - leftColY - 56;

  const rightColX = leftColX + leftColW + colGap;
  const rightColW = width - rightColX - pad;

  const paletteY = leftColY;
  const paletteH = 212;

  const turnaroundY = paletteY + paletteH + rowGap;
  const turnaroundH = 602;

  const expressionsY = turnaroundY + turnaroundH + rowGap;
  const expressionsH = leftColY + leftColH - expressionsY;

  const regions: SheetRegion[] = [];
  const overlays: sharp.OverlayOptions[] = [];

  // Hero region
  const heroInnerX = leftColX + 20;
  const heroInnerY = leftColY + 54;
  const heroInnerW = leftColW - 40;
  const heroInnerH = leftColH - 134;
  const heroFitted = await fitImageIntoBox(input.heroBuffer, heroInnerW, heroInnerH);
  overlays.push({ input: heroFitted, left: heroInnerX, top: heroInnerY });
  regions.push({
    id: 'hero',
    section: 'hero',
    label: 'Hero Character',
    x: heroInnerX,
    y: heroInnerY,
    width: heroInnerW,
    height: heroInnerH,
  });

  // Palette swatches SVG
  const swatchCount = Math.max(input.palette.length, 1);
  const swatchPad = 20;
  const swatchGap = 14;
  const swatchW = Math.floor((rightColW - swatchPad * 2 - swatchGap * (swatchCount - 1)) / swatchCount);
  const swatchY = paletteY + 52;
  const swatchH = paletteH - 72;

  const paletteSvg = input.palette
    .map((color, idx) => {
      const sx = rightColX + swatchPad + idx * (swatchW + swatchGap);
      const fg = contrastText(color.rgb);
      regions.push({
        id: `palette_${idx}`,
        section: 'palette',
        label: `${color.role} (${color.hex})`,
        x: sx,
        y: swatchY,
        width: swatchW,
        height: swatchH,
      });
      return `
        <g transform="translate(${sx}, ${swatchY})">
          <rect x="0" y="0" width="${swatchW}" height="${swatchH}" rx="10" fill="#FAFBFA" stroke="#E2E6E2" stroke-width="1.2" />
          <rect x="6" y="6" width="${swatchW - 12}" height="${swatchH - 56}" rx="7" fill="${color.hex}" />
          <text x="14" y="27" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11" font-weight="700" fill="${fg}" opacity="0.92">${escapeXml(color.role.toUpperCase())}</text>
          <text x="12" y="${swatchH - 28}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="14" font-weight="700" fill="#141816">${color.hex}</text>
          <text x="12" y="${swatchH - 11}" font-family="system-ui, -apple-system, sans-serif" font-size="11" fill="#637069">${escapeXml(color.name)}</text>
        </g>
      `;
    })
    .join('\n');

  // Turnaround section
  let turnaroundCellsSvg = '';
  const cellPad = 20;
  const cellGap = 16;
  const cellTop = turnaroundY + 52;
  const cellTotalH = turnaroundH - 70;

  if (input.turnaroundPanels.length > 0) {
    const count = input.turnaroundPanels.length;
    const cellW = Math.floor((rightColW - cellPad * 2 - cellGap * (count - 1)) / count);
    const imgH = cellTotalH - 36;

    for (let i = 0; i < count; i++) {
      const panel = input.turnaroundPanels[i]!;
      const cx = rightColX + cellPad + i * (cellW + cellGap);
      const fitted = await fitImageIntoBox(panel.buffer, cellW - 16, imgH - 16);
      overlays.push({ input: fitted, left: cx + 8, top: cellTop + 8 });

      regions.push({
        id: `turnaround_${panel.id}`,
        section: 'turnaround',
        label: panel.label,
        x: cx,
        y: cellTop,
        width: cellW,
        height: cellTotalH,
      });

      turnaroundCellsSvg += `
        <rect x="${cx}" y="${cellTop}" width="${cellW}" height="${cellTotalH}" rx="10" fill="#FFFFFF" stroke="#E2E6E2" stroke-width="1.2" />
        <line x1="${cx}" y1="${cellTop + imgH}" x2="${cx + cellW}" y2="${cellTop + imgH}" stroke="#E7EBE7" stroke-width="1" />
        <text x="${cx + 12}" y="${cellTop + imgH + 23}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12" font-weight="700" letter-spacing="0.9" fill="#141816">${String(i + 1).padStart(2, '0')} · ${escapeXml(panel.label.toUpperCase())}</text>
      `;
    }
  } else if (input.turnaroundStripFallback) {
    const stripX = rightColX + cellPad;
    const stripW = rightColW - cellPad * 2;
    const fitted = await fitImageIntoBox(input.turnaroundStripFallback, stripW - 16, cellTotalH - 16);
    overlays.push({ input: fitted, left: stripX + 8, top: cellTop + 8 });
    regions.push({
      id: 'turnaround_sheet',
      section: 'turnaround',
      label: 'Turnaround Sheet (Front / 3/4 / Side / Back)',
      x: stripX,
      y: cellTop,
      width: stripW,
      height: cellTotalH,
    });
    turnaroundCellsSvg += `<rect x="${stripX}" y="${cellTop}" width="${stripW}" height="${cellTotalH}" rx="10" fill="#FFFFFF" stroke="#E2E6E2" stroke-width="1.2" />`;
  }

  // Expressions section
  let expressionCellsSvg = '';
  const exprTop = expressionsY + 52;
  const exprTotalH = expressionsH - 70;

  if (input.expressionPanels.length > 0) {
    const count = input.expressionPanels.length;
    const cellW = Math.floor((rightColW - cellPad * 2 - cellGap * (count - 1)) / count);
    const imgH = exprTotalH - 36;

    for (let i = 0; i < count; i++) {
      const panel = input.expressionPanels[i]!;
      const cx = rightColX + cellPad + i * (cellW + cellGap);
      const fitted = await fitImageIntoBox(panel.buffer, cellW - 16, imgH - 16);
      overlays.push({ input: fitted, left: cx + 8, top: exprTop + 8 });

      regions.push({
        id: `expression_${panel.id}`,
        section: 'expression',
        label: panel.label,
        x: cx,
        y: exprTop,
        width: cellW,
        height: exprTotalH,
      });

      expressionCellsSvg += `
        <rect x="${cx}" y="${exprTop}" width="${cellW}" height="${exprTotalH}" rx="10" fill="#FFFFFF" stroke="#E2E6E2" stroke-width="1.2" />
        <line x1="${cx}" y1="${exprTop + imgH}" x2="${cx + cellW}" y2="${exprTop + imgH}" stroke="#E7EBE7" stroke-width="1" />
        <text x="${cx + 12}" y="${exprTop + imgH + 23}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12" font-weight="700" letter-spacing="0.9" fill="#141816">${escapeXml(panel.label.toUpperCase())}</text>
      `;
    }
  } else if (input.expressionStripFallback) {
    const stripX = rightColX + cellPad;
    const stripW = rightColW - cellPad * 2;
    const fitted = await fitImageIntoBox(input.expressionStripFallback, stripW - 16, exprTotalH - 16);
    overlays.push({ input: fitted, left: stripX + 8, top: exprTop + 8 });
    regions.push({
      id: 'expressions_sheet',
      section: 'expression',
      label: 'Core Expressions Sheet',
      x: stripX,
      y: exprTop,
      width: stripW,
      height: exprTotalH,
    });
    expressionCellsSvg += `<rect x="${stripX}" y="${exprTop}" width="${stripW}" height="${exprTotalH}" rx="10" fill="#FFFFFF" stroke="#E2E6E2" stroke-width="1.2" />`;
  }

  // Height reference dashed guide lines across turnaround strip
  const guideY1 = cellTop + Math.round((cellTotalH - 36) * 0.14);
  const guideY2 = cellTop + Math.round((cellTotalH - 36) * 0.52);
  const guideY3 = cellTop + Math.round((cellTotalH - 36) * 0.88);

  const canvasSvg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <defs>
        <pattern id="dotGrid" width="24" height="24" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1" fill="#D8DDD8" />
        </pattern>
      </defs>

      <!-- Background -->
      <rect width="${width}" height="${height}" fill="#F3F5F2" />
      <rect width="${width}" height="${height}" fill="url(#dotGrid)" opacity="0.7" />

      <!-- Top Header -->
      <rect x="0" y="0" width="${width}" height="${headerH}" fill="#111614" />
      <rect x="${pad}" y="27" width="42" height="42" rx="10" fill="#0F9D68" />
      <rect x="${pad + 10}" y="37" width="8" height="8" rx="1.5" fill="#FFFFFF" />
      <rect x="${pad + 24}" y="37" width="8" height="8" rx="1.5" fill="#FFFFFF" />
      <rect x="${pad + 10}" y="51" width="22" height="8" rx="2" fill="#A7F3D0" />

      <text x="${pad + 58}" y="46" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13" font-weight="700" letter-spacing="2.2" fill="#34D399">SPRIITE // MASTER CHARACTER SHEET</text>
      <text x="${pad + 58}" y="73" font-family="system-ui, -apple-system, sans-serif" font-size="24" font-weight="700" fill="#FFFFFF">${escapeXml(truncate(input.characterName, 44))}</text>

      <!-- Header Metadata Pills -->
      <g transform="translate(${width - pad - 560}, 28)">
        <rect x="0" y="0" width="160" height="40" rx="8" fill="#1D2622" stroke="#2D3A34" />
        <text x="14" y="16" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="9" fill="#8A9C93">STYLE</text>
        <text x="14" y="32" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12" font-weight="700" fill="#E6EFEA">${escapeXml(input.style.toUpperCase())}</text>

        <rect x="172" y="0" width="248" height="40" rx="8" fill="#1D2622" stroke="#2D3A34" />
        <text x="186" y="16" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="9" fill="#8A9C93">OPENROUTER MODEL</text>
        <text x="186" y="32" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12" font-weight="700" fill="#E6EFEA">${escapeXml(truncate(input.model, 28))}</text>

        <rect x="432" y="0" width="128" height="40" rx="8" fill="#0B3D2C" stroke="#0F9D68" />
        <text x="446" y="16" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="9" fill="#6EE7B7">ANIMATION</text>
        <text x="446" y="32" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12" font-weight="700" fill="#ECFDF5">READY</text>
      </g>

      <!-- Left Hero Card -->
      <rect x="${leftColX}" y="${leftColY}" width="${leftColW}" height="${leftColH}" rx="16" fill="#FFFFFF" stroke="#D8DFDA" stroke-width="1.5" />
      <text x="${leftColX + 22}" y="${leftColY + 34}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13" font-weight="700" letter-spacing="1.6" fill="#0F9D68">01 // HERO CHARACTER REFERENCE</text>
      <rect x="${heroInnerX}" y="${heroInnerY}" width="${heroInnerW}" height="${heroInnerH}" rx="12" fill="#FFFFFF" stroke="#EAEEEB" stroke-width="1.2" />
      <line x1="${leftColX + 20}" y1="${leftColY + leftColH - 64}" x2="${leftColX + leftColW - 20}" y2="${leftColY + leftColH - 64}" stroke="#EAEEEB" stroke-width="1" />
      <text x="${leftColX + 22}" y="${leftColY + leftColH - 40}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="10" font-weight="700" letter-spacing="1" fill="#7A8780">SOURCE PROMPT</text>
      <text x="${leftColX + 22}" y="${leftColY + leftColH - 20}" font-family="system-ui, -apple-system, sans-serif" font-size="13" fill="#2A332E">${escapeXml(truncate(input.prompt, 76))}</text>

      <!-- Palette Card -->
      <rect x="${rightColX}" y="${paletteY}" width="${rightColW}" height="${paletteH}" rx="16" fill="#FFFFFF" stroke="#D8DFDA" stroke-width="1.5" />
      <text x="${rightColX + 22}" y="${paletteY + 34}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13" font-weight="700" letter-spacing="1.6" fill="#0F9D68">02 // LOCKED COLOR PALETTE</text>
      <text x="${rightColX + rightColW - 22}" y="${paletteY + 34}" text-anchor="end" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11" fill="#7A8780">${input.palette.length} EXTRACTED SWATCHES</text>
      ${paletteSvg}

      <!-- Turnaround Card -->
      <rect x="${rightColX}" y="${turnaroundY}" width="${rightColW}" height="${turnaroundH}" rx="16" fill="#FFFFFF" stroke="#D8DFDA" stroke-width="1.5" />
      <text x="${rightColX + 22}" y="${turnaroundY + 34}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13" font-weight="700" letter-spacing="1.6" fill="#0F9D68">03 // ORTHOGRAPHIC TURNAROUND VIEWS</text>
      <text x="${rightColX + rightColW - 22}" y="${turnaroundY + 34}" text-anchor="end" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11" fill="#7A8780">FRONT · 3/4 · SIDE · BACK</text>
      ${turnaroundCellsSvg}
      <line x1="${rightColX + cellPad}" y1="${guideY1}" x2="${rightColX + rightColW - cellPad}" y2="${guideY1}" stroke="#0F9D68" stroke-opacity="0.18" stroke-dasharray="6 6" />
      <line x1="${rightColX + cellPad}" y1="${guideY2}" x2="${rightColX + rightColW - cellPad}" y2="${guideY2}" stroke="#0F9D68" stroke-opacity="0.18" stroke-dasharray="6 6" />
      <line x1="${rightColX + cellPad}" y1="${guideY3}" x2="${rightColX + rightColW - cellPad}" y2="${guideY3}" stroke="#0F9D68" stroke-opacity="0.18" stroke-dasharray="6 6" />

      <!-- Expressions Card -->
      <rect x="${rightColX}" y="${expressionsY}" width="${rightColW}" height="${expressionsH}" rx="16" fill="#FFFFFF" stroke="#D8DFDA" stroke-width="1.5" />
      <text x="${rightColX + 22}" y="${expressionsY + 34}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13" font-weight="700" letter-spacing="1.6" fill="#0F9D68">04 // CORE FACIAL EXPRESSIONS</text>
      <text x="${rightColX + rightColW - 22}" y="${expressionsY + 34}" text-anchor="end" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11" fill="#7A8780">CONSISTENT IDENTITY ANCHORS</text>
      ${expressionCellsSvg}

      <!-- Footer -->
      <text x="${pad}" y="${height - 18}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11" fill="#6F7C75">SHEET ID: ${escapeXml(input.sheetId)} · GENERATED WITH SPRIITE CHARACTER ENGINE · CONSISTENT VIDEO / ANIMATION REFERENCE</text>
      <text x="${width - pad}" y="${height - 18}" text-anchor="end" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11" fill="#6F7C75">${width} × ${height} PX</text>
    </svg>
  `;

  const buffer = await sharp(Buffer.from(canvasSvg)).composite(overlays).png().toBuffer();
  return { buffer, width, height, regions };
}
