import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { config } from '../config.js';
import type { ImageAsset, MasterSheet } from '../types.js';

export class SheetStorage {
  private readonly baseDir: string;

  constructor(baseDir = config.dataDir) {
    this.baseDir = baseDir;
  }

  private sheetsRoot(): string {
    return path.join(this.baseDir, 'sheets');
  }

  sheetDir(sheetId: string): string {
    return path.join(this.sheetsRoot(), sheetId);
  }

  assetFilePath(sheetId: string, filename: string): string {
    const safeName = path.basename(filename);
    return path.join(this.sheetDir(sheetId), safeName);
  }

  async ensureDir(sheetId: string): Promise<void> {
    await fs.mkdir(this.sheetDir(sheetId), { recursive: true });
  }

  async saveImage(params: {
    sheetId: string;
    id: string;
    label: string;
    filename: string;
    buffer: Buffer;
    prompt?: string;
    costUsd?: number;
    latencyMs?: number;
    publicBaseUrl?: string;
  }): Promise<ImageAsset> {
    await this.ensureDir(params.sheetId);
    const pngBuffer = await sharp(params.buffer).png().toBuffer();
    const meta = await sharp(pngBuffer).metadata();
    const filePath = this.assetFilePath(params.sheetId, params.filename);
    await fs.writeFile(filePath, pngBuffer);

    const baseUrl = (params.publicBaseUrl ?? config.publicBaseUrl).replace(/\/+$/, '');
    return {
      id: params.id,
      label: params.label,
      filename: path.basename(params.filename),
      url: `${baseUrl}/assets/${encodeURIComponent(params.sheetId)}/${encodeURIComponent(path.basename(params.filename))}`,
      width: meta.width ?? 1024,
      height: meta.height ?? 1024,
      mime_type: 'image/png',
      prompt: params.prompt,
      cost_usd: params.costUsd,
      latency_ms: params.latencyMs,
    };
  }

  /** Stores an already-encoded file (e.g. an animated GIF) without re-encoding it to PNG. */
  async saveFile(params: {
    sheetId: string;
    id: string;
    label: string;
    filename: string;
    buffer: Buffer;
    mimeType: string;
    width: number;
    height: number;
    publicBaseUrl?: string;
  }): Promise<ImageAsset> {
    await this.ensureDir(params.sheetId);
    const name = path.basename(params.filename);
    await fs.writeFile(this.assetFilePath(params.sheetId, name), params.buffer);
    const baseUrl = (params.publicBaseUrl ?? config.publicBaseUrl).replace(/\/+$/, '');
    return {
      id: params.id,
      label: params.label,
      filename: name,
      url: `${baseUrl}/assets/${encodeURIComponent(params.sheetId)}/${encodeURIComponent(name)}`,
      width: params.width,
      height: params.height,
      mime_type: params.mimeType,
    };
  }

  async readAssetBuffer(sheetId: string, filename: string): Promise<Buffer> {
    return fs.readFile(this.assetFilePath(sheetId, filename));
  }

  async saveSheet(sheet: MasterSheet): Promise<void> {
    await this.ensureDir(sheet.id);
    const manifestPath = path.join(this.sheetDir(sheet.id), 'sheet.json');
    await fs.writeFile(manifestPath, JSON.stringify(sheet, null, 2), 'utf8');
  }

  async loadSheet(sheetId: string): Promise<MasterSheet | null> {
    const manifestPath = path.join(this.sheetDir(sheetId), 'sheet.json');
    try {
      const raw = await fs.readFile(manifestPath, 'utf8');
      return JSON.parse(raw) as MasterSheet;
    } catch {
      return null;
    }
  }

  async listSheets(): Promise<MasterSheet[]> {
    try {
      const entries = await fs.readdir(this.sheetsRoot(), { withFileTypes: true });
      const sheets: MasterSheet[] = [];
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const sheet = await this.loadSheet(entry.name);
        if (sheet) sheets.push(sheet);
      }
      return sheets.sort((a, b) => b.created_at.localeCompare(a.created_at));
    } catch {
      return [];
    }
  }

  async deleteSheet(sheetId: string): Promise<boolean> {
    const dir = this.sheetDir(sheetId);
    try {
      await fs.access(dir);
      await fs.rm(dir, { recursive: true, force: true });
      return true;
    } catch {
      return false;
    }
  }
}
