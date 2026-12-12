import type {
  AnimateOptions,
  CreateSheetOptions,
  MasterSheet,
  ModelInfo,
  SheetEvent,
  SpriiteConfig,
} from './types.js';

export class SpriiteError extends Error {
  public readonly statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.name = 'SpriiteError';
    this.statusCode = statusCode;
  }
}

export class Spriite {
  private readonly baseUrl: string;
  private readonly headers: Record<string, string>;

  public readonly sheets: SheetsResource;
  public readonly models: ModelsResource;

  constructor(config: SpriiteConfig = {}) {
    this.baseUrl = (config.baseUrl ?? 'http://localhost:3400').replace(/\/+$/, '');
    this.headers = { 'Content-Type': 'application/json' };
    if (config.apiKey) {
      this.headers.Authorization = `Bearer ${config.apiKey}`;
    }
    if (config.openRouterApiKey) {
      this.headers['X-OpenRouter-Key'] = config.openRouterApiKey;
    }
    this.sheets = new SheetsResource(this.baseUrl, this.headers);
    this.models = new ModelsResource(this.baseUrl, this.headers);
  }
}

class ModelsResource {
  constructor(
    private readonly baseUrl: string,
    private readonly headers: Record<string, string>
  ) {}

  async list(): Promise<{ default_model: string; models: ModelInfo[] }> {
    const res = await fetch(`${this.baseUrl}/v1/models`, {
      method: 'GET',
      headers: this.headers,
    });
    if (!res.ok) {
      throw new SpriiteError(res.status, `Failed to list models: ${await res.text()}`);
    }
    return (await res.json()) as { default_model: string; models: ModelInfo[] };
  }
}

class SheetsResource {
  constructor(
    private readonly baseUrl: string,
    private readonly headers: Record<string, string>
  ) {}

  async create(options: CreateSheetOptions): Promise<MasterSheet> {
    const res = await fetch(`${this.baseUrl}/v1/sheets`, {
      method: 'POST',
      headers: this.headers,
      body: JSON.stringify({
        ...options,
        wait: options.wait ?? true,
      }),
    });
    if (!res.ok) {
      throw new SpriiteError(res.status, `Failed to create master sheet: ${await res.text()}`);
    }
    return (await res.json()) as MasterSheet;
  }

  /** Stage 6 · Animate: render looping GIFs (+ sprite strips) from a completed master sheet. */
  async animate(sheetId: string, options: AnimateOptions): Promise<MasterSheet> {
    const res = await fetch(`${this.baseUrl}/v1/sheets/${encodeURIComponent(sheetId)}/animations`, {
      method: 'POST',
      headers: this.headers,
      body: JSON.stringify({ ...options, wait: options.wait ?? true }),
    });
    if (!res.ok) {
      throw new SpriiteError(res.status, `Failed to animate master sheet: ${await res.text()}`);
    }
    return (await res.json()) as MasterSheet;
  }

  async createAndStream(
    options: Omit<CreateSheetOptions, 'wait'>,
    onEvent: (event: SheetEvent) => void
  ): Promise<MasterSheet> {
    const started = await this.create({ ...options, wait: false });
    return this.stream(started.id, onEvent);
  }

  async stream(sheetId: string, onEvent: (event: SheetEvent) => void): Promise<MasterSheet> {
    const res = await fetch(`${this.baseUrl}/v1/sheets/${encodeURIComponent(sheetId)}/events`, {
      method: 'GET',
      headers: this.headers,
    });
    if (!res.ok || !res.body) {
      throw new SpriiteError(res.status, `Failed to stream sheet events: ${await res.text()}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let latestSheet: MasterSheet | null = null;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) continue;
        const json = line.slice(5).trim();
        if (!json) continue;
        const event = JSON.parse(json) as SheetEvent;
        latestSheet = event.sheet;
        onEvent(event);
      }
    }

    if (!latestSheet) {
      return this.get(sheetId);
    }
    return latestSheet;
  }

  async get(sheetId: string): Promise<MasterSheet> {
    const res = await fetch(`${this.baseUrl}/v1/sheets/${encodeURIComponent(sheetId)}`, {
      method: 'GET',
      headers: this.headers,
    });
    if (!res.ok) {
      throw new SpriiteError(res.status, `Failed to get sheet: ${await res.text()}`);
    }
    return (await res.json()) as MasterSheet;
  }

  async list(): Promise<{ sheets: MasterSheet[] }> {
    const res = await fetch(`${this.baseUrl}/v1/sheets`, {
      method: 'GET',
      headers: this.headers,
    });
    if (!res.ok) {
      throw new SpriiteError(res.status, `Failed to list sheets: ${await res.text()}`);
    }
    return (await res.json()) as { sheets: MasterSheet[] };
  }

  async delete(sheetId: string): Promise<void> {
    const res = await fetch(`${this.baseUrl}/v1/sheets/${encodeURIComponent(sheetId)}`, {
      method: 'DELETE',
      headers: this.headers,
    });
    if (!res.ok) {
      throw new SpriiteError(res.status, `Failed to delete sheet: ${await res.text()}`);
    }
  }
}
