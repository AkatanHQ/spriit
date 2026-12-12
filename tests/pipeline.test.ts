import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import sharp from 'sharp';
import { createApp } from '../src/app.js';
import { ApiKeyStore } from '../src/features/api-keys/api-keys.store.js';
import { SheetsService } from '../src/features/sheets/sheets.service.js';
import { DemoImageGenerator } from '../src/lib/demo-generator.js';
import type { GenerateImageParams, GeneratedImageResult, ImageGenerator } from '../src/lib/openrouter.js';
import { extractPalette, renderPaletteImage } from '../src/lib/palette.js';
import { SheetStorage } from '../src/lib/storage.js';
import { Spriite } from '../sdk/src/client.js';

class SpyImageGenerator implements ImageGenerator {
  public readonly calls: GenerateImageParams[] = [];
  private readonly inner = new DemoImageGenerator(0);

  async generateImage(params: GenerateImageParams): Promise<GeneratedImageResult> {
    this.calls.push(params);
    return this.inner.generateImage(params);
  }
}

describe('Spriite Master Sheet Pipeline & API', () => {
  let tmpDir: string;
  let server: http.Server;
  let baseUrl: string;
  let spyGenerator: SpyImageGenerator;

  before(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'spriite-test-'));
    spyGenerator = new SpyImageGenerator();
    const storage = new SheetStorage(tmpDir);
    const service = new SheetsService({
      storage,
      liveGenerator: spyGenerator,
      demoGenerator: new DemoImageGenerator(0),
    });
    const keyStore = new ApiKeyStore(tmpDir);
    const app = createApp({
      sheetsService: service,
      apiKeyStore: keyStore,
      requireApiKey: false,
      webDistDir: path.join(tmpDir, 'nonexistent-web-dist'),
    });

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('extracts a character color palette excluding white studio background', async () => {
    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" width="256" height="256">
        <rect width="256" height="256" fill="#FFFFFF" />
        <rect x="64" y="40" width="128" height="100" fill="#1F8A5B" />
        <rect x="80" y="140" width="96" height="80" fill="#F59E0B" />
        <rect x="110" y="170" width="36" height="36" fill="#2B3A4A" />
      </svg>
    `;
    const buf = await sharp(Buffer.from(svg)).png().toBuffer();
    const palette = await extractPalette(buf, 4);

    assert.ok(palette.length >= 3, 'Should extract at least 3 distinct character colors');
    assert.ok(
      palette.every((c) => c.hex !== '#FFFFFF'),
      'Should exclude pure white background'
    );

    const visual = await renderPaletteImage(palette, 'Wizard');
    assert.equal(visual.width, 1280);
    assert.equal(visual.height, 280);
    assert.ok(visual.buffer.length > 1000);
  });

  it('runs the full 5-stage detailed pipeline passing Stage 1 to Turnaround and BOTH Hero + Turnaround to Expressions', async () => {
    spyGenerator.calls.length = 0;

    const spriite = new Spriite({ baseUrl });
    const sheet = await spriite.sheets.create({
      prompt: 'create a wizard with a green hat and a staff in pixel art',
      style: 'pixel-art',
      expressions: ['happy', 'sad', 'angry', 'surprised'],
      generation_mode: 'detailed',
      wait: true,
    });

    assert.equal(sheet.status, 'completed');
    assert.equal(sheet.style, 'pixel-art');
    assert.equal(sheet.steps.length, 6);
    assert.ok(sheet.steps.slice(0, 5).every((s) => s.status === 'completed'));
    // Stage 6 Animate is on demand
    assert.equal(sheet.steps[5]?.id, 'animate');
    assert.equal(sheet.steps[5]?.status, 'pending');

    // 1 hero + 4 turnaround views + 4 expressions = 9 calls
    assert.equal(spyGenerator.calls.length, 9);
    // Stage 1: Hero has 0 references
    assert.equal(spyGenerator.calls[0]?.references?.length ?? 0, 0);
    // Stage 3: Turnaround views each receive Stage 1 Hero reference (1 ref)
    for (let i = 1; i <= 4; i++) {
      assert.equal(spyGenerator.calls[i]?.references?.length, 1);
    }
    // Stage 4: Core Expressions each receive BOTH Hero + Turnaround Strip (2 refs)
    for (let i = 5; i <= 8; i++) {
      assert.equal(spyGenerator.calls[i]?.references?.length, 2);
    }

    // Master Sheet image & layout regions
    assert.ok(sheet.assets.character);
    assert.ok(sheet.assets.palette && sheet.assets.palette.colors.length >= 3);
    assert.ok(sheet.assets.turnaround.views.front);
    assert.ok(sheet.assets.turnaround.views.three_quarter);
    assert.ok(sheet.assets.turnaround.views.side);
    assert.ok(sheet.assets.turnaround.views.back);
    assert.ok(sheet.assets.expressions.faces.happy);
    assert.ok(sheet.assets.expressions.faces.sad);
    assert.ok(sheet.assets.expressions.faces.angry);
    assert.ok(sheet.assets.expressions.faces.surprised);
    assert.ok(sheet.assets.master_sheet);
    assert.equal(sheet.assets.master_sheet?.width, 2400);
    assert.equal(sheet.assets.master_sheet?.height, 1600);
    assert.equal(sheet.animation_manifest.ready, true);
    assert.ok((sheet.layout?.regions.length ?? 0) >= 10);

    // Direct Master Sheet PNG endpoint works
    const imgRes = await fetch(`${baseUrl}/v1/sheets/${sheet.id}/image`);
    assert.equal(imgRes.status, 200);
    assert.equal(imgRes.headers.get('content-type'), 'image/png');
    const imgMeta = await sharp(Buffer.from(await imgRes.arrayBuffer())).metadata();
    assert.equal(imgMeta.width, 2400);
    assert.equal(imgMeta.height, 1600);
  });

  it('streams intermediate step updates via SSE in fast mode', async () => {
    const spriite = new Spriite({ baseUrl });
    const seenEvents: string[] = [];

    const sheet = await spriite.sheets.createAndStream(
      {
        prompt: 'a red fox adventurer wearing a blue scarf',
        generation_mode: 'fast',
        demo: true,
      },
      (event) => {
        seenEvents.push(`${event.type}:${event.step ?? ''}:${event.asset_key ?? ''}`);
      }
    );

    assert.equal(sheet.status, 'completed');
    assert.equal(sheet.usage.total_images, 3);
    assert.ok(seenEvents.some((e) => e.startsWith('asset_ready:character:character')));
    assert.ok(seenEvents.some((e) => e.startsWith('asset_ready:palette:palette')));
    assert.ok(seenEvents.some((e) => e.startsWith('asset_ready:turnaround:turnaround.strip')));
    assert.ok(seenEvents.some((e) => e.startsWith('asset_ready:expressions:expressions.strip')));
    assert.ok(seenEvents.some((e) => e.startsWith('completed:master_sheet:master_sheet')));
  });

  it('animates a completed master sheet into looping GIFs using the master sheet as reference', async () => {
    const spriite = new Spriite({ baseUrl });
    const sheet = await spriite.sheets.create({
      prompt: 'create a wizard with a blue hat and a staff',
      generation_mode: 'fast',
      demo: true,
      wait: true,
    });
    assert.equal(sheet.status, 'completed');

    spyGenerator.calls.length = 0;
    const animated = await spriite.sheets.animate(sheet.id, { actions: ['walk', 'jump'], frames: 8 });

    assert.equal(animated.steps.find((s) => s.id === 'animate')?.status, 'completed');
    for (const action of ['walk', 'jump'] as const) {
      const anim = animated.animations?.[action];
      assert.ok(anim, `${action} animation missing`);
      assert.equal(anim.status, 'completed', anim.error ?? '');
      assert.equal(anim.frames, 8);
      assert.ok(anim.gif && anim.spritesheet && anim.source);

      const gifRes = await fetch(anim.gif.url);
      assert.equal(gifRes.status, 200);
      const meta = await sharp(Buffer.from(await gifRes.arrayBuffer()), { animated: true }).metadata();
      assert.equal(meta.format, 'gif');
      assert.equal(meta.pages, 8);
      assert.equal(meta.loop, 0);
      assert.equal(meta.pageHeight, anim.frame_size?.height);

      const stripMeta = await sharp(Buffer.from(await (await fetch(anim.spritesheet.url)).arrayBuffer())).metadata();
      assert.equal(stripMeta.width, anim.frame_size!.width * 8);
    }

    // Demo sheets render with the demo generator, so the live spy sees nothing
    assert.equal(spyGenerator.calls.length, 0);

    // Unknown actions and frame counts are rejected
    const bad = await fetch(`${baseUrl}/v1/sheets/${sheet.id}/animations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actions: ['dance'], frames: 7 }),
    });
    assert.equal(bad.status, 422);
  });

  it('passes the master sheet + hero + side view as references when animating a live sheet', async () => {
    const spriite = new Spriite({ baseUrl });
    const sheet = await spriite.sheets.create({ prompt: 'a knight with a red cape', wait: true });
    spyGenerator.calls.length = 0;
    const animated = await spriite.sheets.animate(sheet.id, { actions: ['idle'], frames: 4, fps: 8 });
    assert.equal(spyGenerator.calls.length, 1);
    assert.equal(spyGenerator.calls[0]?.references?.length, 3);
    assert.match(spyGenerator.calls[0]!.prompt, /exactly 4 animation frames/);
    assert.equal(animated.animations?.idle?.fps, 8);
    assert.equal(animated.animations?.idle?.status, 'completed');
  });

  it('redraws the hero from a reference image and accepts an empty prompt with one', async () => {
    const refPng = await sharp({
      create: { width: 2400, height: 1800, channels: 4, background: { r: 200, g: 40, b: 60, alpha: 1 } },
    })
      .png()
      .toBuffer();

    spyGenerator.calls.length = 0;
    const res = await fetch(`${baseUrl}/v1/sheets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        style: 'pixel-art',
        generation_mode: 'fast',
        reference_image: `data:image/png;base64,${refPng.toString('base64')}`,
        wait: true,
      }),
    });
    assert.equal(res.status, 201);
    const sheet = (await res.json()) as { status: string; character_name: string; assets: { reference?: { url: string; width: number } } };
    assert.equal(sheet.status, 'completed');
    assert.equal(sheet.character_name, 'Reference Character');

    // Stored, and downscaled to ≤1536px
    assert.ok(sheet.assets.reference);
    assert.equal(sheet.assets.reference.width, 1536);
    assert.equal((await fetch(sheet.assets.reference.url)).status, 200);

    // Stage 1 receives the reference; later stages still anchor on the hero
    const hero = spyGenerator.calls[0]!;
    assert.equal(hero.references?.length, 1);
    assert.match(hero.prompt, /Redraw the character from the attached reference image/);
    assert.match(hero.prompt, /pixel art/);
  });

  it('rejects sheets with neither prompt nor reference, and unreadable reference images', async () => {
    const empty = await fetch(`${baseUrl}/v1/sheets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: '', demo: true }),
    });
    assert.equal(empty.status, 422);

    const junk = await fetch(`${baseUrl}/v1/sheets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'a knight', demo: true, reference_image: `data:image/png;base64,${Buffer.from('not an image at all, honestly').toString('base64')}` }),
    });
    assert.equal(junk.status, 422);
    assert.equal(((await junk.json()) as { error: { code: string } }).error.code, 'invalid_reference_image');
  });

  it('creates, lists, and revokes API keys', async () => {
    const createRes = await fetch(`${baseUrl}/v1/api-keys`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Test Worker' }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as { id: string; api_key: string };
    assert.ok(created.api_key.startsWith('spr_live_'));

    const listRes = await fetch(`${baseUrl}/v1/api-keys`);
    const listed = (await listRes.json()) as { api_keys: Array<{ id: string }> };
    assert.ok(listed.api_keys.some((k) => k.id === created.id));

    const delRes = await fetch(`${baseUrl}/v1/api-keys/${created.id}`, { method: 'DELETE' });
    assert.equal(delRes.status, 204);
  });
});
