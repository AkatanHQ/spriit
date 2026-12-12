import { config } from '../config.js';
import type { OpenRouterModelInfo } from '../types.js';

const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';

export interface ReferenceImageInput {
  buffer: Buffer;
  mimeType?: string;
}

export interface GenerateImageParams {
  model: string;
  prompt: string;
  aspectRatio?: string;
  resolution?: string;
  references?: ReferenceImageInput[];
  apiKey?: string;
}

export interface GeneratedImageResult {
  buffer: Buffer;
  mimeType: string;
  costUsd: number;
  latencyMs: number;
}

export interface ImageGenerator {
  generateImage(params: GenerateImageParams): Promise<GeneratedImageResult>;
}

const RECOMMENDED_MODEL_IDS = [
  'google/gemini-nano-banana-3',
  'google/gemini-3.1-flash-image',
  'google/gemini-2.5-flash-image',
  'bytedance-seed/seedream-4.5',
  'openai/gpt-image-2',
  'black-forest-labs/flux-3-1-image',
  'google/gemini-3-pro-image',
];

const FALLBACK_MODELS: OpenRouterModelInfo[] = [
  {
    id: 'google/gemini-nano-banana-3',
    name: 'Google: Nano Banana 3',
    description: 'Latest Google image model, succeeding Nano Banana 2.1, with up to 14 reference images.',
    max_reference_images: 14,
    supported_aspect_ratios: ['1:1', '1:4', '1:8', '2:3', '3:2', '3:4', '4:1', '4:3', '4:5', '5:4', '8:1', '9:16', '16:9', '21:9'],
    supported_resolutions: ['1K', '2K', '4K', '8K'],
    recommended: true,
  },
  {
    id: 'google/gemini-3.1-flash-image',
    name: 'Google: Nano Banana 2 (Gemini 3.1 Flash Image)',
    description: 'Fast, high-consistency multimodal image generation with up to 14 reference images.',
    max_reference_images: 14,
    supported_aspect_ratios: ['1:1', '3:4', '4:3', '16:9', '2:1'],
    supported_resolutions: ['512', '1K', '2K', '4K'],
    recommended: true,
  },
  {
    id: 'google/gemini-2.5-flash-image',
    name: 'Google: Nano Banana (Gemini 2.5 Flash Image)',
    description: 'Lightweight, economical reference-guided character generation.',
    max_reference_images: 3,
    supported_aspect_ratios: ['1:1', '2:3', '3:2', '3:4', '4:3', '16:9'],
    supported_resolutions: ['1K'],
    recommended: true,
  },
  {
    id: 'bytedance-seed/seedream-4.5',
    name: 'ByteDance Seed: Seedream 4.5',
    description: 'Strong visual fidelity and style retention with up to 14 references.',
    max_reference_images: 14,
    supported_aspect_ratios: ['1:1', '2:1', '3:2', '2:3', '16:9'],
    supported_resolutions: ['1K', '2K', '4K'],
    recommended: true,
  },
  {
    id: 'openai/gpt-image-2',
    name: 'OpenAI: GPT Image 2',
    description: 'High prompt adherence and multi-reference editing up to 16 images.',
    max_reference_images: 16,
    supported_aspect_ratios: ['1:1', '3:2', '2:3', '4:3', '3:4', '16:9'],
    supported_resolutions: ['1K', '2K'],
    recommended: true,
  },
  {
    id: 'black-forest-labs/flux-3-1-image',
    name: 'Black Forest Labs: FLUX 3.1 Image',
    description: 'Crisp detail and multi-reference consistency up to 10 images.',
    max_reference_images: 10,
    supported_aspect_ratios: ['1:1', '3:2', '16:9', '2:1'],
    supported_resolutions: ['1K', '2K', '4K'],
    recommended: true,
  },
];

let cachedModels: { expiresAt: number; models: OpenRouterModelInfo[] } | null = null;

export async function listReferenceCapableModels(): Promise<OpenRouterModelInfo[]> {
  if (cachedModels && Date.now() < cachedModels.expiresAt) {
    return cachedModels.models;
  }

  try {
    const response = await fetch(`${OPENROUTER_BASE_URL}/images/models`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      return FALLBACK_MODELS;
    }

    const payload = (await response.json()) as {
      data?: Array<{
        id: string;
        name?: string;
        description?: string;
        supported_parameters?: {
          input_references?: { min?: number; max?: number };
          aspect_ratio?: { values?: string[] };
          resolution?: { values?: string[] };
        };
      }>;
    };

    const models: OpenRouterModelInfo[] = (payload.data ?? [])
      .filter((m) => {
        const refs = m.supported_parameters?.input_references;
        return refs && (refs.min ?? 0) === 0 && (refs.max ?? 0) >= 2;
      })
      .map((m) => ({
        id: m.id,
        name: m.name ?? m.id,
        description: m.description ?? '',
        max_reference_images: m.supported_parameters?.input_references?.max ?? 2,
        supported_aspect_ratios: m.supported_parameters?.aspect_ratio?.values ?? ['1:1'],
        supported_resolutions: m.supported_parameters?.resolution?.values ?? ['1K'],
        recommended: RECOMMENDED_MODEL_IDS.includes(m.id),
      }))
      .sort((a, b) => {
        const aRec = RECOMMENDED_MODEL_IDS.indexOf(a.id);
        const bRec = RECOMMENDED_MODEL_IDS.indexOf(b.id);
        if (aRec !== -1 && bRec !== -1) return aRec - bRec;
        if (aRec !== -1) return -1;
        if (bRec !== -1) return 1;
        return a.name.localeCompare(b.name);
      });

    if (models.length > 0) {
      cachedModels = { expiresAt: Date.now() + 10 * 60_000, models };
      return models;
    }
  } catch {
    // Fall back to curated reference-capable models if offline
  }

  return FALLBACK_MODELS;
}

export class OpenRouterError extends Error {
  public readonly statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.name = 'OpenRouterError';
    this.statusCode = statusCode;
  }
}

export class OpenRouterImageGenerator implements ImageGenerator {
  async generateImage(params: GenerateImageParams): Promise<GeneratedImageResult> {
    const apiKey = (params.apiKey ?? config.openRouterApiKey).trim();
    if (!apiKey) {
      throw new OpenRouterError(
        401,
        'OPENROUTER_API_KEY is not configured. Set it in .env, pass X-OpenRouter-Key, or enable demo mode.'
      );
    }

    const startedAt = Date.now();
    const body: Record<string, unknown> = {
      model: params.model,
      prompt: params.prompt,
      response_format: 'b64_json',
    };

    if (params.aspectRatio) {
      body.aspect_ratio = params.aspectRatio;
    }

    if (params.references && params.references.length > 0) {
      body.input_references = params.references.map((ref) => ({
        type: 'image_url',
        image_url: {
          url: `data:${ref.mimeType ?? 'image/png'};base64,${ref.buffer.toString('base64')}`,
        },
      }));
    }

    const response = await fetch(`${OPENROUTER_BASE_URL}/images`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://spriite.dev',
        'X-Title': 'Spriite Master Sheet Studio',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(150_000),
    });

    if (!response.ok) {
      let detail = '';
      try {
        const errBody = (await response.json()) as { error?: { message?: string } };
        if (errBody?.error?.message) {
          detail = `: ${errBody.error.message}`;
        }
      } catch {
        const text = await response.text().catch(() => '');
        if (text) detail = `: ${text.slice(0, 240)}`;
      }
      throw new OpenRouterError(
        response.status,
        `OpenRouter image generation failed (HTTP ${response.status})${detail}`
      );
    }

    const result = (await response.json()) as {
      data?: Array<{ b64_json?: string; url?: string; media_type?: string }>;
      usage?: { cost?: number };
    };

    const first = result.data?.[0];
    if (!first) {
      throw new OpenRouterError(502, 'OpenRouter returned an empty image payload.');
    }

    let buffer: Buffer;
    let mimeType = first.media_type ?? 'image/png';

    if (first.b64_json) {
      buffer = Buffer.from(first.b64_json, 'base64');
    } else if (first.url) {
      const imgRes = await fetch(first.url, { signal: AbortSignal.timeout(60_000) });
      if (!imgRes.ok) {
        throw new OpenRouterError(502, `Failed to download generated image (HTTP ${imgRes.status}).`);
      }
      const arr = await imgRes.arrayBuffer();
      buffer = Buffer.from(arr);
      mimeType = imgRes.headers.get('content-type') ?? mimeType;
    } else {
      throw new OpenRouterError(502, 'OpenRouter image entry had neither b64_json nor url.');
    }

    return {
      buffer,
      mimeType,
      costUsd: typeof result.usage?.cost === 'number' ? result.usage.cost : 0,
      latencyMs: Date.now() - startedAt,
    };
  }
}
