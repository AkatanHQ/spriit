import type {
	AnimationAction,
	ApiKeyRecord,
	GenerationMode,
	HealthInfo,
	MasterSheet,
	OpenRouterModelInfo,
	SheetEvent,
	StylePreset
} from './types';

const OPENROUTER_KEY_STORAGE = 'spriite_openrouter_key';

export function getSavedOpenRouterKey(): string {
	if (typeof window === 'undefined') return '';
	return window.localStorage.getItem(OPENROUTER_KEY_STORAGE) ?? '';
}

export function saveOpenRouterKey(key: string): void {
	if (typeof window === 'undefined') return;
	const trimmed = key.trim();
	if (trimmed) {
		window.localStorage.setItem(OPENROUTER_KEY_STORAGE, trimmed);
	} else {
		window.localStorage.removeItem(OPENROUTER_KEY_STORAGE);
	}
}

function buildHeaders(extra?: Record<string, string>): Record<string, string> {
	const headers: Record<string, string> = { 'Content-Type': 'application/json', ...extra };
	const savedKey = getSavedOpenRouterKey();
	if (savedKey) {
		headers['X-OpenRouter-Key'] = savedKey;
	}
	return headers;
}

export async function fetchHealth(): Promise<HealthInfo> {
	const res = await fetch('/healthz');
	if (!res.ok) throw new Error('Unable to reach Spriite API');
	return (await res.json()) as HealthInfo;
}

export async function fetchModels(): Promise<{
	default_model: string;
	models: OpenRouterModelInfo[];
}> {
	const res = await fetch('/v1/models');
	if (!res.ok) throw new Error('Failed to load OpenRouter models');
	return (await res.json()) as { default_model: string; models: OpenRouterModelInfo[] };
}

export async function createSheetJob(payload: {
	prompt: string;
	character_name?: string;
	style: StylePreset;
	model: string;
	generation_mode: GenerationMode;
	expressions: string[];
	reference_image?: string;
	demo: boolean;
}): Promise<MasterSheet> {
	const res = await fetch('/v1/sheets', {
		method: 'POST',
		headers: buildHeaders(),
		body: JSON.stringify({ ...payload, wait: false })
	});

	if (!res.ok) {
		const errBody = await res.json().catch(() => null);
		throw new Error(errBody?.error?.message ?? `Request failed (${res.status})`);
	}

	return (await res.json()) as MasterSheet;
}

export function subscribeToSheet(
	sheetId: string,
	onEvent: (event: SheetEvent) => void,
	onError?: (err: Event) => void
): () => void {
	const source = new EventSource(`/v1/sheets/${encodeURIComponent(sheetId)}/events`);
	source.onmessage = (msg) => {
		try {
			const parsed = JSON.parse(msg.data) as SheetEvent;
			onEvent(parsed);
			if (parsed.type === 'completed' || parsed.type === 'failed') {
				source.close();
			}
		} catch {
			// Ignore malformed keepalive chunks
		}
	};
	source.onerror = (err) => {
		onError?.(err);
		source.close();
	};
	return () => source.close();
}

export async function listSheets(): Promise<MasterSheet[]> {
	const res = await fetch('/v1/sheets', { headers: buildHeaders() });
	if (!res.ok) throw new Error('Failed to list sheets');
	const data = (await res.json()) as { sheets: MasterSheet[] };
	return data.sheets;
}

export async function getSheet(id: string): Promise<MasterSheet> {
	const res = await fetch(`/v1/sheets/${encodeURIComponent(id)}`, { headers: buildHeaders() });
	if (!res.ok) throw new Error('Master sheet not found');
	return (await res.json()) as MasterSheet;
}

export async function createAnimations(
	sheetId: string,
	payload: { actions: AnimationAction[]; frames: number; fps?: number }
): Promise<MasterSheet> {
	const res = await fetch(`/v1/sheets/${encodeURIComponent(sheetId)}/animations`, {
		method: 'POST',
		headers: buildHeaders(),
		body: JSON.stringify({ ...payload, wait: false })
	});
	if (!res.ok) {
		const errBody = await res.json().catch(() => null);
		throw new Error(errBody?.error?.message ?? `Animate request failed (${res.status})`);
	}
	return (await res.json()) as MasterSheet;
}

export async function deleteSheet(id: string): Promise<void> {
	const res = await fetch(`/v1/sheets/${encodeURIComponent(id)}`, {
		method: 'DELETE',
		headers: buildHeaders()
	});
	if (!res.ok) throw new Error('Failed to delete sheet');
}

export async function listApiKeys(): Promise<ApiKeyRecord[]> {
	const res = await fetch('/v1/api-keys');
	if (!res.ok) throw new Error('Failed to list API keys');
	const data = (await res.json()) as { api_keys: ApiKeyRecord[] };
	return data.api_keys;
}

export async function createApiKey(
	name: string
): Promise<{ id: string; name: string; prefix: string; api_key: string; created_at: string }> {
	const res = await fetch('/v1/api-keys', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ name })
	});
	if (!res.ok) throw new Error('Failed to create API key');
	return (await res.json()) as {
		id: string;
		name: string;
		prefix: string;
		api_key: string;
		created_at: string;
	};
}

export async function revokeApiKey(id: string): Promise<void> {
	const res = await fetch(`/v1/api-keys/${encodeURIComponent(id)}`, { method: 'DELETE' });
	if (!res.ok) throw new Error('Failed to revoke API key');
}
