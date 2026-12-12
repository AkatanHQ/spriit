import crypto from 'node:crypto';
import sharp from 'sharp';
import { EventEmitter } from 'node:events';
import { config } from '../../config.js';
import {
  ANIMATION_PRESETS,
  DEFAULT_FRAMES,
  composeSpriteStrip,
  encodeGif,
  extractFrames,
  gridFor,
} from '../../lib/animator.js';
import { composeLabeledStrip, composeMasterSheet, type StripPanel } from '../../lib/compositor.js';
import { DemoImageGenerator } from '../../lib/demo-generator.js';
import { OpenRouterImageGenerator, type ImageGenerator } from '../../lib/openrouter.js';
import { extractPalette, renderPaletteImage } from '../../lib/palette.js';
import { SheetStorage } from '../../lib/storage.js';
import type {
  AnimationAction,
  CreateAnimationsInput,
  CreateSheetInput,
  MasterSheet,
  PaletteColor,
  PipelineStep,
  PipelineStepId,
  SheetAnimation,
  SheetEvent,
  StylePreset,
  TurnaroundAngle,
} from '../../types.js';

const STYLE_DIRECTIVES: Record<StylePreset, string> = {
  auto: 'preserve the exact art style described by the user prompt',
  'pixel-art': 'crisp 32-bit pixel art sprite style, clean pixel clusters, clear silhouette, no anti-aliased blur',
  anime: 'clean modern 2D anime character design cel-shading, crisp dark lineart, flat vibrant colors',
  '2d-cartoon': 'clean 2D vector animation character design, expressive silhouette, bold outlines, flat cel shading',
  '3d-render': 'stylized 3D animated film character model, clean matte PBR shading, soft studio lighting',
  watercolor: 'hand-painted storybook watercolor character illustration with delicate ink outlines',
  comic: 'modern graphic novel comic book character art, clean ink linework, cel shadows',
};

const TURNAROUND_ANGLES: Array<{
  angle: TurnaroundAngle;
  label: string;
  instruction: string;
}> = [
  {
    angle: 'front',
    label: 'Front View',
    instruction: 'strict straight-on front orthographic view, standing neutral A-pose, facing directly toward the camera',
  },
  {
    angle: 'three_quarter',
    label: '3/4 View',
    instruction: 'three-quarter 45-degree angle full-body orthographic view, standing neutral pose, turned slightly to the right',
  },
  {
    angle: 'side',
    label: 'Side Profile',
    instruction: 'strict 90-degree side profile full-body orthographic view, facing right, showing silhouette depth and accessories accurately',
  },
  {
    angle: 'back',
    label: 'Back View',
    instruction: 'strict 180-degree rear back orthographic view, facing directly away from the camera, showing the back of outfit, hat, hair, and gear',
  },
];

function inferCharacterName(prompt: string): string {
  const cleaned = prompt
    .replace(/^(create|generate|draw|make|design)\s+(a|an|the)\s+/i, '')
    .replace(/\s+in\s+(pixel\s*art|anime|cartoon|3d|watercolor|comic).*$/i, '')
    .trim();
  const words = cleaned.split(/\s+/).slice(0, 5).join(' ');
  if (!words) return 'Untitled Character';
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function inferStyleFromPrompt(prompt: string, requested?: StylePreset): StylePreset {
  if (requested && requested !== 'auto') return requested;
  const lower = prompt.toLowerCase();
  if (lower.includes('pixel art') || lower.includes('pixel-art') || lower.includes('8-bit') || lower.includes('16-bit')) {
    return 'pixel-art';
  }
  if (lower.includes('anime') || lower.includes('manga')) return 'anime';
  if (lower.includes('3d') || lower.includes('pixar') || lower.includes('blender')) return '3d-render';
  if (lower.includes('watercolor')) return 'watercolor';
  if (lower.includes('comic')) return 'comic';
  return 'auto';
}

/**
 * Accepts a data URL or bare base64 image, verifies it really is an image, and normalizes it to a
 * PNG of at most 1536px on the long side (plenty for a reference, and keeps OpenRouter payloads small).
 */
async function decodeReferenceImage(input: string): Promise<Buffer> {
  const match = input.match(/^data:image\/[a-z0-9.+-]+;base64,(.*)$/is);
  const raw = Buffer.from((match?.[1] ?? input).replace(/\s+/g, ''), 'base64');
  try {
    return await sharp(raw, { animated: false })
      .rotate()
      .resize(1536, 1536, { fit: 'inside', withoutEnlargement: true })
      .png()
      .toBuffer();
  } catch {
    throw new SheetRequestError(422, 'invalid_reference_image', 'reference_image is not a readable PNG, JPEG, WebP or GIF image.');
  }
}

function createAnimateStep(): PipelineStep {
  return {
    id: 'animate',
    title: '6. Animate',
    description: 'On demand: turn the master sheet into looping GIFs (idle, walk, run, fight, jump).',
    status: 'pending',
    started_at: null,
    completed_at: null,
    duration_ms: null,
    error: null,
  };
}

function createInitialSteps(): PipelineStep[] {
  return [
    {
      id: 'character',
      title: '1. Hero Character',
      description: 'Generate the canonical full-body character design from your prompt.',
      status: 'pending',
      started_at: null,
      completed_at: null,
      duration_ms: null,
      error: null,
    },
    {
      id: 'palette',
      title: '2. Color Palette',
      description: 'Extract locked HEX swatches from the hero character for downstream consistency.',
      status: 'pending',
      started_at: null,
      completed_at: null,
      duration_ms: null,
      error: null,
    },
    {
      id: 'turnaround',
      title: '3. Turnaround Views',
      description: 'Generate Front, 3/4, Side, and Back views anchored to the hero image & palette.',
      status: 'pending',
      started_at: null,
      completed_at: null,
      duration_ms: null,
      error: null,
    },
    {
      id: 'expressions',
      title: '4. Core Expressions',
      description: 'Generate facial expressions using both the hero character and turnaround sheet.',
      status: 'pending',
      started_at: null,
      completed_at: null,
      duration_ms: null,
      error: null,
    },
    {
      id: 'master_sheet',
      title: '5. Master Sheet Assembly',
      description: 'Merge hero, color palette, turnaround views, and expressions into one production sheet.',
      status: 'pending',
      started_at: null,
      completed_at: null,
      duration_ms: null,
      error: null,
    },
    createAnimateStep(),
  ];
}

function formatPaletteInstruction(colors: PaletteColor[]): string {
  return colors.map((c) => `${c.role} ${c.hex} (${c.name})`).join(', ');
}

export interface RunOptions {
  openRouterApiKey?: string;
  publicBaseUrl?: string;
  generatorOverride?: ImageGenerator;
}

export class SheetsService {
  private readonly storage: SheetStorage;
  private readonly liveGenerator: ImageGenerator;
  private readonly demoGenerator: ImageGenerator;
  private readonly emitter = new EventEmitter();
  private readonly activeJobs = new Map<string, Promise<MasterSheet>>();
  private readonly liveSheets = new Map<string, MasterSheet>();

  constructor(options?: {
    storage?: SheetStorage;
    liveGenerator?: ImageGenerator;
    demoGenerator?: ImageGenerator;
  }) {
    this.storage = options?.storage ?? new SheetStorage();
    this.liveGenerator = options?.liveGenerator ?? new OpenRouterImageGenerator();
    this.demoGenerator = options?.demoGenerator ?? new DemoImageGenerator();
    this.emitter.setMaxListeners(100);
  }

  getStorage(): SheetStorage {
    return this.storage;
  }

  subscribe(sheetId: string, listener: (event: SheetEvent) => void): () => void {
    const channel = `sheet:${sheetId}`;
    this.emitter.on(channel, listener);
    return () => this.emitter.off(channel, listener);
  }

  private emit(
    sheet: MasterSheet,
    type: SheetEvent['type'],
    extra?: { step?: PipelineStepId; asset_key?: string; message?: string }
  ): void {
    const event: SheetEvent = {
      type,
      sheet: structuredClone(sheet),
      step: extra?.step,
      asset_key: extra?.asset_key,
      message: extra?.message,
      timestamp: new Date().toISOString(),
    };
    this.emitter.emit(`sheet:${sheet.id}`, event);
  }

  private setStep(
    sheet: MasterSheet,
    stepId: PipelineStepId,
    status: PipelineStep['status'],
    error?: string
  ): void {
    const step = sheet.steps.find((s) => s.id === stepId);
    if (!step) return;
    const now = new Date().toISOString();
    if (status === 'running') {
      step.started_at = now;
      step.error = null;
    } else if (status === 'completed' || status === 'failed') {
      step.completed_at = now;
      if (step.started_at) {
        step.duration_ms = Date.now() - Date.parse(step.started_at);
      }
      step.error = error ?? null;
    }
    step.status = status;
    sheet.updated_at = now;
    this.emit(sheet, 'step_update', { step: stepId, message: error });
  }

  async createSheet(input: CreateSheetInput, options: RunOptions = {}): Promise<MasterSheet> {
    const id = `sht_${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date().toISOString();
    const referenceBuffer = input.reference_image ? await decodeReferenceImage(input.reference_image) : null;
    input = { ...input, prompt: input.prompt?.trim() ?? '' };
    const style = inferStyleFromPrompt(input.prompt, input.style);
    const characterName =
      input.character_name?.trim() ||
      (input.prompt ? inferCharacterName(input.prompt) : 'Reference Character');
    const model = input.model?.trim() || config.defaultModel;
    const generationMode = input.generation_mode ?? 'detailed';
    const expressions = (input.expressions?.length ? input.expressions : ['happy', 'sad', 'angry', 'surprised']).map((e) =>
      e.trim().toLowerCase()
    );

    const facesMap: Record<string, null> = {};
    for (const expr of expressions) {
      facesMap[expr] = null;
    }

    const sheet: MasterSheet = {
      id,
      status: 'queued',
      demo_mode: Boolean(input.demo),
      prompt: input.prompt,
      character_name: characterName,
      style,
      model: input.demo ? `${model} (demo)` : model,
      generation_mode: generationMode,
      requested_expressions: expressions,
      steps: createInitialSteps(),
      assets: {
        character: null,
        palette: null,
        turnaround: {
          views: {
            front: null,
            three_quarter: null,
            side: null,
            back: null,
          },
          strip: null,
        },
        expressions: {
          faces: facesMap,
          strip: null,
        },
        master_sheet: null,
      },
      layout: null,
      animation_manifest: {
        ready: false,
        master_sheet_url: null,
        character_reference_url: null,
        palette_hex: [],
        angles: ['front', 'three_quarter', 'side', 'back'],
        expressions,
        recommended_prompt_prefix: `Keep exact character identity, outfit, proportions, and art style from the Spriite master sheet for "${characterName}".`,
      },
      usage: {
        total_cost_usd: 0,
        total_images: 0,
        total_latency_ms: 0,
      },
      error: null,
      created_at: now,
      updated_at: now,
    };

    if (referenceBuffer) {
      sheet.assets.reference = await this.storage.saveImage({
        sheetId: id,
        id: 'reference',
        label: 'Reference Image',
        filename: 'reference.png',
        buffer: referenceBuffer,
        publicBaseUrl: options.publicBaseUrl ?? config.publicBaseUrl,
      });
    }

    this.liveSheets.set(id, sheet);
    await this.storage.saveSheet(sheet);

    const job = this.runPipeline(sheet, model, options, referenceBuffer).finally(() => {
      this.activeJobs.delete(id);
    });
    this.activeJobs.set(id, job);

    if (input.wait) {
      return job;
    }

    return structuredClone(sheet);
  }

  async getSheet(sheetId: string): Promise<MasterSheet | null> {
    const live = this.liveSheets.get(sheetId);
    if (live) return structuredClone(live);
    return this.storage.loadSheet(sheetId);
  }

  async listSheets(): Promise<MasterSheet[]> {
    const stored = await this.storage.listSheets();
    const byId = new Map<string, MasterSheet>();
    for (const s of stored) byId.set(s.id, s);
    for (const [id, live] of this.liveSheets.entries()) {
      byId.set(id, structuredClone(live));
    }
    return [...byId.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  async deleteSheet(sheetId: string): Promise<boolean> {
    this.liveSheets.delete(sheetId);
    return this.storage.deleteSheet(sheetId);
  }

  // ==================================================================
  // STAGE 6: Animate — master sheet → looping GIFs per action
  // ==================================================================

  private readonly saveChains = new Map<string, Promise<void>>();

  /** Serializes manifest writes so parallel animation jobs never interleave on sheet.json. */
  private persist(sheet: MasterSheet): Promise<void> {
    const prev = this.saveChains.get(sheet.id) ?? Promise.resolve();
    const next = prev.catch(() => undefined).then(() => this.storage.saveSheet(sheet));
    this.saveChains.set(sheet.id, next);
    return next;
  }

  async createAnimations(
    sheetId: string,
    input: CreateAnimationsInput,
    options: RunOptions = {}
  ): Promise<MasterSheet | null> {
    const sheet = this.liveSheets.get(sheetId) ?? (await this.storage.loadSheet(sheetId));
    if (!sheet) return null;

    if (sheet.status !== 'completed' || !sheet.assets.master_sheet || !sheet.assets.character) {
      throw new SheetRequestError(409, 'not_ready', 'Animate needs a completed master sheet first.');
    }
    sheet.animations ??= {};
    if (Object.values(sheet.animations).some((a) => a?.status === 'running')) {
      throw new SheetRequestError(409, 'busy', 'Animations for this sheet are already being generated.');
    }
    if (!sheet.steps.some((s) => s.id === 'animate')) {
      sheet.steps.push(createAnimateStep());
    }

    const actions = [...new Set(input.actions)];
    const frames = input.frames ?? DEFAULT_FRAMES;
    const now = new Date().toISOString();
    for (const action of actions) {
      sheet.animations[action] = {
        action,
        label: ANIMATION_PRESETS[action].label,
        status: 'running',
        frames,
        fps: input.fps ?? ANIMATION_PRESETS[action].fps,
        gif: null,
        spritesheet: null,
        source: null,
        frame_size: null,
        error: null,
        started_at: now,
        completed_at: null,
        cost_usd: 0,
      };
    }

    this.liveSheets.set(sheet.id, sheet);
    this.setStep(sheet, 'animate', 'running');
    await this.persist(sheet);

    const job = this.runAnimations(sheet, actions, input, options);
    if (input.wait) {
      await job;
    } else {
      job.catch(() => undefined);
    }
    return structuredClone(sheet);
  }

  private async runAnimations(
    sheet: MasterSheet,
    actions: AnimationAction[],
    input: CreateAnimationsInput,
    options: RunOptions
  ): Promise<void> {
    const generator = options.generatorOverride ?? (sheet.demo_mode ? this.demoGenerator : this.liveGenerator);
    const publicBaseUrl = options.publicBaseUrl ?? config.publicBaseUrl;
    const model = input.model?.trim() || sheet.model.replace(/\s*\(demo\)$/, '');
    const styleDirective = STYLE_DIRECTIVES[sheet.style];
    const paletteDesc = formatPaletteInstruction(sheet.assets.palette?.colors ?? []);

    const references = [
      { buffer: await this.storage.readAssetBuffer(sheet.id, sheet.assets.master_sheet!.filename), mimeType: 'image/png' },
      { buffer: await this.storage.readAssetBuffer(sheet.id, sheet.assets.character!.filename), mimeType: 'image/png' },
    ];
    const side = sheet.assets.turnaround.views.side;
    if (side) {
      references.push({ buffer: await this.storage.readAssetBuffer(sheet.id, side.filename), mimeType: 'image/png' });
    }

    await Promise.all(
      actions.map(async (action) => {
        const entry = sheet.animations![action]!;
        const preset = ANIMATION_PRESETS[action];
        const { rows, cols } = gridFor(entry.frames);
        // Fresh filenames on every run: /assets is served with immutable caching.
        const tag = crypto.randomBytes(3).toString('hex');

        try {
          const prompt = [
            `Create a 2D game sprite sheet animation strip of the EXACT same character shown in the reference images (the master character sheet, hero render${side ? ' and side profile' : ''}) — "${sheet.character_name}".`,
            `Action: ${action}. Animate ${preset.cycle}`,
            `Layout: exactly ${entry.frames} animation frames arranged in a grid of ${rows} row(s) of ${cols}, read left-to-right then top-to-bottom, in chronological order. Each frame occupies an equal cell with generous empty white space between frames so no two poses touch or overlap.`,
            'Every frame shows the FULL body head-to-toe in a side view facing right, at the identical scale, on one shared invisible ground line. The last frame must flow seamlessly back into the first so the animation loops.',
            `Keep the exact face, proportions, outfit, accessories and art style from the master sheet. Style: ${styleDirective}.`,
            paletteDesc ? `Strict color lock — use ONLY these colors: ${paletteDesc}.` : '',
            'Solid pure white background (#FFFFFF) everywhere. No ground shadows, no motion lines, no speed effects, no text, no frame numbers, no borders, no grid lines.',
          ]
            .filter(Boolean)
            .join(' ');

          const res = await generator.generateImage({
            model,
            prompt,
            aspectRatio: '16:9',
            references,
            apiKey: options.openRouterApiKey,
          });
          sheet.usage.total_cost_usd = Number((sheet.usage.total_cost_usd + res.costUsd).toFixed(6));
          sheet.usage.total_images += 1;
          sheet.usage.total_latency_ms += res.latencyMs;
          entry.cost_usd = res.costUsd;

          entry.source = await this.storage.saveImage({
            sheetId: sheet.id,
            id: `anim_${action}_source`,
            label: `${preset.label} · raw strip`,
            filename: `anim-${action}-source-${tag}.png`,
            buffer: res.buffer,
            prompt,
            costUsd: res.costUsd,
            latencyMs: res.latencyMs,
            publicBaseUrl,
          });

          const extracted = await extractFrames(res.buffer, {
            frames: entry.frames,
            anchor: preset.anchor,
            pixelArt: sheet.style === 'pixel-art',
          });

          const gif = await encodeGif(extracted.frames, entry.fps);
          entry.gif = await this.storage.saveFile({
            sheetId: sheet.id,
            id: `anim_${action}_gif`,
            label: `${preset.label} · ${extracted.frames.length} frames @ ${entry.fps}fps`,
            filename: `anim-${action}-${tag}.gif`,
            buffer: gif,
            mimeType: 'image/gif',
            width: extracted.width,
            height: extracted.height,
            publicBaseUrl,
          });

          const strip = await composeSpriteStrip(extracted.frames, extracted.width, extracted.height);
          entry.spritesheet = await this.storage.saveImage({
            sheetId: sheet.id,
            id: `anim_${action}_spritesheet`,
            label: `${preset.label} · sprite strip (${extracted.frames.length}×${extracted.width}×${extracted.height})`,
            filename: `anim-${action}-strip-${tag}.png`,
            buffer: strip,
            publicBaseUrl,
          });

          entry.frames = extracted.frames.length;
          entry.frame_size = { width: extracted.width, height: extracted.height };
          entry.status = 'completed';
        } catch (err) {
          entry.status = 'failed';
          entry.error = err instanceof Error ? err.message : 'Animation failed';
        }
        entry.completed_at = new Date().toISOString();
        sheet.updated_at = entry.completed_at;
        this.emit(sheet, 'asset_ready', { step: 'animate', asset_key: `animations.${action}` });
        await this.persist(sheet);
      })
    );

    const results = actions.map((a) => sheet.animations![a]!);
    const failed = results.filter((r) => r.status === 'failed');
    if (failed.length === results.length) {
      this.setStep(sheet, 'animate', 'failed', failed.map((f) => `${f.label}: ${f.error}`).join(' · '));
    } else {
      this.setStep(sheet, 'animate', 'completed');
    }
    await this.persist(sheet);
  }

  private async runPipeline(
    sheet: MasterSheet,
    model: string,
    options: RunOptions,
    referenceBuffer: Buffer | null = null
  ): Promise<MasterSheet> {
    const generator = options.generatorOverride ?? (sheet.demo_mode ? this.demoGenerator : this.liveGenerator);
    const styleDirective = STYLE_DIRECTIVES[sheet.style];
    const publicBaseUrl = options.publicBaseUrl ?? config.publicBaseUrl;

    sheet.status = 'running';
    sheet.updated_at = new Date().toISOString();
    await this.storage.saveSheet(sheet);

    const recordUsage = (costUsd: number, latencyMs: number) => {
      sheet.usage.total_cost_usd = Number((sheet.usage.total_cost_usd + costUsd).toFixed(6));
      sheet.usage.total_images += 1;
      sheet.usage.total_latency_ms += latencyMs;
    };

    let currentStep: PipelineStepId = 'character';

    try {
      // ================================================================
      // STEP 1: Generate Canonical Hero Character
      // ================================================================
      currentStep = 'character';
      this.setStep(sheet, 'character', 'running');

      const heroPrompt = [
        referenceBuffer
          ? `Redraw the character from the attached reference image as character design concept art for "${sheet.character_name}"${sheet.prompt ? `: ${sheet.prompt}` : ''}. Keep their identity, face, silhouette, outfit, accessories and colours recognisable from the reference, but fully re-render them in the target style (do not copy the reference's background, framing or rendering).`
          : `Character design concept art for "${sheet.character_name}": ${sheet.prompt}.`,
        `Style: ${styleDirective}.`,
        'Full-body standing character from head to toe, neutral standing pose, facing forward, centered cleanly on a solid pure white studio background (#FFFFFF).',
        'Crisp silhouette, consistent lighting, production animation model sheet quality, no text, no labels, no watermark, no extra props floating in background.',
      ].join(' ');

      const heroResult = await generator.generateImage({
        model,
        prompt: heroPrompt,
        aspectRatio: '3:4',
        references: referenceBuffer ? [{ buffer: referenceBuffer, mimeType: 'image/png' }] : undefined,
        apiKey: options.openRouterApiKey,
      });
      recordUsage(heroResult.costUsd, heroResult.latencyMs);

      const heroAsset = await this.storage.saveImage({
        sheetId: sheet.id,
        id: 'character',
        label: 'Hero Character',
        filename: 'character.png',
        buffer: heroResult.buffer,
        prompt: heroPrompt,
        costUsd: heroResult.costUsd,
        latencyMs: heroResult.latencyMs,
        publicBaseUrl,
      });

      sheet.assets.character = heroAsset;
      sheet.animation_manifest.character_reference_url = heroAsset.url;
      this.setStep(sheet, 'character', 'completed');
      this.emit(sheet, 'asset_ready', { step: 'character', asset_key: 'character' });
      await this.storage.saveSheet(sheet);

      // ================================================================
      // STEP 2: Extract Color Palette from Hero Character
      // ================================================================
      currentStep = 'palette';
      this.setStep(sheet, 'palette', 'running');

      const paletteColors = await extractPalette(heroResult.buffer, 6);
      const paletteVisual = await renderPaletteImage(paletteColors, sheet.character_name);
      const paletteAsset = await this.storage.saveImage({
        sheetId: sheet.id,
        id: 'palette',
        label: 'Color Palette',
        filename: 'palette.png',
        buffer: paletteVisual.buffer,
        publicBaseUrl,
      });

      sheet.assets.palette = {
        colors: paletteColors,
        image: paletteAsset,
      };
      sheet.animation_manifest.palette_hex = paletteColors.map((c) => c.hex);
      this.setStep(sheet, 'palette', 'completed');
      this.emit(sheet, 'asset_ready', { step: 'palette', asset_key: 'palette' });
      await this.storage.saveSheet(sheet);

      const paletteDesc = formatPaletteInstruction(paletteColors);

      // ================================================================
      // STEP 3: Generate Front / 3/4 / Side / Back Turnaround Views
      // ================================================================
      currentStep = 'turnaround';
      this.setStep(sheet, 'turnaround', 'running');

      const turnaroundPanels: StripPanel[] = [];
      let turnaroundReferenceBuffer: Buffer;
      let turnaroundStripFallback: Buffer | undefined;

      if (sheet.generation_mode === 'fast') {
        const fastTurnaroundPrompt = [
          `Create a clean 4-view orthographic character turnaround sheet of the EXACT same character shown in the reference image (${sheet.character_name}).`,
          'Arrange 4 full-body views horizontally in a single even row on a pure white background (#FFFFFF): Front view, 3/4 view, Side profile view, and Back view.',
          `Match exact proportions, outfit, accessories, style (${styleDirective}), and locked color palette: ${paletteDesc}.`,
          'Identical head height and foot baseline across all 4 views. No text, no labels, no borders.',
        ].join(' ');

        const turnaroundRes = await generator.generateImage({
          model,
          prompt: fastTurnaroundPrompt,
          aspectRatio: '16:9',
          references: [{ buffer: heroResult.buffer, mimeType: 'image/png' }],
          apiKey: options.openRouterApiKey,
        });
        recordUsage(turnaroundRes.costUsd, turnaroundRes.latencyMs);

        turnaroundReferenceBuffer = turnaroundRes.buffer;
        turnaroundStripFallback = turnaroundRes.buffer;

        const stripAsset = await this.storage.saveImage({
          sheetId: sheet.id,
          id: 'turnaround_strip',
          label: 'Turnaround Sheet (Front · 3/4 · Side · Back)',
          filename: 'turnaround-strip.png',
          buffer: turnaroundRes.buffer,
          prompt: fastTurnaroundPrompt,
          costUsd: turnaroundRes.costUsd,
          latencyMs: turnaroundRes.latencyMs,
          publicBaseUrl,
        });

        sheet.assets.turnaround.strip = stripAsset;
        this.emit(sheet, 'asset_ready', { step: 'turnaround', asset_key: 'turnaround.strip' });
      } else {
        const generatedViews = await Promise.all(
          TURNAROUND_ANGLES.map(async (item) => {
            const viewPrompt = [
              `Draw the EXACT same character from the reference image ("${sheet.character_name}") in a ${item.instruction}.`,
              `Style: ${styleDirective}.`,
              `Strict color lock — use ONLY these exact colors from the character palette: ${paletteDesc}.`,
              'Full body head-to-toe, identical proportions, clothing, hat, accessories, and scale as the reference image, centered on a solid pure white background (#FFFFFF). No text, no labels, no extra objects.',
            ].join(' ');

            const res = await generator.generateImage({
              model,
              prompt: viewPrompt,
              aspectRatio: '3:4',
              references: [{ buffer: heroResult.buffer, mimeType: 'image/png' }],
              apiKey: options.openRouterApiKey,
            });
            recordUsage(res.costUsd, res.latencyMs);

            const asset = await this.storage.saveImage({
              sheetId: sheet.id,
              id: `turnaround_${item.angle}`,
              label: item.label,
              filename: `turnaround-${item.angle}.png`,
              buffer: res.buffer,
              prompt: viewPrompt,
              costUsd: res.costUsd,
              latencyMs: res.latencyMs,
              publicBaseUrl,
            });

            sheet.assets.turnaround.views[item.angle] = asset;
            this.emit(sheet, 'asset_ready', {
              step: 'turnaround',
              asset_key: `turnaround.views.${item.angle}`,
            });

            return { id: item.angle, label: item.label, buffer: res.buffer };
          })
        );

        turnaroundPanels.push(...generatedViews);
        const strip = await composeLabeledStrip(turnaroundPanels, 'Orthographic Turnaround Views');
        turnaroundReferenceBuffer = strip.buffer;

        const stripAsset = await this.storage.saveImage({
          sheetId: sheet.id,
          id: 'turnaround_strip',
          label: 'Turnaround Strip',
          filename: 'turnaround-strip.png',
          buffer: strip.buffer,
          publicBaseUrl,
        });
        sheet.assets.turnaround.strip = stripAsset;
      }

      this.setStep(sheet, 'turnaround', 'completed');
      await this.storage.saveSheet(sheet);

      // ================================================================
      // STEP 4: Generate Core Expressions using BOTH Hero + Turnaround
      // ================================================================
      currentStep = 'expressions';
      this.setStep(sheet, 'expressions', 'running');

      const expressionPanels: StripPanel[] = [];
      let expressionStripFallback: Buffer | undefined;

      const dualReferences = [
        { buffer: heroResult.buffer, mimeType: 'image/png' },
        { buffer: turnaroundReferenceBuffer, mimeType: 'image/png' },
      ];

      if (sheet.generation_mode === 'fast') {
        const exprListText = sheet.requested_expressions.join(', ');
        const fastExprPrompt = [
          `Create a clean facial expression grid for the EXACT same character shown in the hero reference and turnaround reference images ("${sheet.character_name}").`,
          `Show ${sheet.requested_expressions.length} head-and-shoulders close-up portraits arranged horizontally in one row showing these expressions in order: ${exprListText}.`,
          `Style: ${styleDirective}. Color palette lock: ${paletteDesc}.`,
          'Solid pure white background (#FFFFFF), identical character face structure, hat/hair, and outfit collar across every expression. No text or labels.',
        ].join(' ');

        const exprRes = await generator.generateImage({
          model,
          prompt: fastExprPrompt,
          aspectRatio: '16:9',
          references: dualReferences,
          apiKey: options.openRouterApiKey,
        });
        recordUsage(exprRes.costUsd, exprRes.latencyMs);
        expressionStripFallback = exprRes.buffer;

        const exprStripAsset = await this.storage.saveImage({
          sheetId: sheet.id,
          id: 'expressions_strip',
          label: `Core Expressions (${exprListText})`,
          filename: 'expressions-strip.png',
          buffer: exprRes.buffer,
          prompt: fastExprPrompt,
          costUsd: exprRes.costUsd,
          latencyMs: exprRes.latencyMs,
          publicBaseUrl,
        });
        sheet.assets.expressions.strip = exprStripAsset;
        this.emit(sheet, 'asset_ready', { step: 'expressions', asset_key: 'expressions.strip' });
      } else {
        const generatedFaces = await Promise.all(
          sheet.requested_expressions.map(async (expr) => {
            const niceLabel = expr.charAt(0).toUpperCase() + expr.slice(1);
            const facePrompt = [
              `Close-up head-and-shoulders portrait of the EXACT same character from the two reference images ("${sheet.character_name}"), showing a clear ${expr} facial expression (Expression: ${expr}).`,
              `Style: ${styleDirective}.`,
              `Strict color lock: ${paletteDesc}.`,
              'Keep the exact face shape, eyes, hair, headwear, collar, and art style from the hero and turnaround references, centered on a solid pure white background (#FFFFFF). Expressive, animation-ready readability. No text, no labels.',
            ].join(' ');

            const res = await generator.generateImage({
              model,
              prompt: facePrompt,
              aspectRatio: '1:1',
              references: dualReferences,
              apiKey: options.openRouterApiKey,
            });
            recordUsage(res.costUsd, res.latencyMs);

            const safeKey = expr.replace(/[^a-z0-9_-]/gi, '_');
            const asset = await this.storage.saveImage({
              sheetId: sheet.id,
              id: `expression_${safeKey}`,
              label: niceLabel,
              filename: `expression-${safeKey}.png`,
              buffer: res.buffer,
              prompt: facePrompt,
              costUsd: res.costUsd,
              latencyMs: res.latencyMs,
              publicBaseUrl,
            });

            sheet.assets.expressions.faces[expr] = asset;
            this.emit(sheet, 'asset_ready', {
              step: 'expressions',
              asset_key: `expressions.faces.${expr}`,
            });

            return { id: safeKey, label: niceLabel, buffer: res.buffer };
          })
        );

        expressionPanels.push(...generatedFaces);
        const strip = await composeLabeledStrip(expressionPanels, 'Core Facial Expressions', 380, 380);
        const stripAsset = await this.storage.saveImage({
          sheetId: sheet.id,
          id: 'expressions_strip',
          label: 'Expressions Strip',
          filename: 'expressions-strip.png',
          buffer: strip.buffer,
          publicBaseUrl,
        });
        sheet.assets.expressions.strip = stripAsset;
      }

      this.setStep(sheet, 'expressions', 'completed');
      await this.storage.saveSheet(sheet);

      // ================================================================
      // STEP 5: Merge Everything into One Production Master Sheet
      // ================================================================
      currentStep = 'master_sheet';
      this.setStep(sheet, 'master_sheet', 'running');

      const composed = await composeMasterSheet({
        sheetId: sheet.id,
        characterName: sheet.character_name,
        prompt: sheet.prompt,
        style: sheet.style,
        model: sheet.model,
        heroBuffer: heroResult.buffer,
        palette: paletteColors,
        turnaroundPanels,
        turnaroundStripFallback,
        expressionPanels,
        expressionStripFallback,
      });

      const masterAsset = await this.storage.saveImage({
        sheetId: sheet.id,
        id: 'master_sheet',
        label: 'Master Character Sheet',
        filename: 'master-sheet.png',
        buffer: composed.buffer,
        publicBaseUrl,
      });

      sheet.assets.master_sheet = masterAsset;
      sheet.layout = {
        width: composed.width,
        height: composed.height,
        regions: composed.regions,
      };
      sheet.animation_manifest = {
        ready: true,
        master_sheet_url: masterAsset.url,
        character_reference_url: heroAsset.url,
        palette_hex: paletteColors.map((c) => c.hex),
        angles: ['front', 'three_quarter', 'side', 'back'],
        expressions: sheet.requested_expressions,
        recommended_prompt_prefix: `Use the Spriite Master Sheet (${sheet.id}) for "${sheet.character_name}" with locked colors [${paletteColors.map((c) => c.hex).join(', ')}] to preserve exact face, silhouette, and wardrobe across every animation frame.`,
      };
      sheet.status = 'completed';
      this.setStep(sheet, 'master_sheet', 'completed');
      await this.storage.saveSheet(sheet);
      this.emit(sheet, 'completed', { step: 'master_sheet', asset_key: 'master_sheet' });

      return structuredClone(sheet);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown pipeline error';
      sheet.status = 'failed';
      sheet.error = message;
      this.setStep(sheet, currentStep, 'failed', message);
      await this.storage.saveSheet(sheet);
      this.emit(sheet, 'failed', { step: currentStep, message });
      return structuredClone(sheet);
    }
  }
}

export class SheetRequestError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = 'SheetRequestError';
  }
}
