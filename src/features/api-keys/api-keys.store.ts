import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../../config.js';

export interface StoredApiKey {
  id: string;
  name: string;
  prefix: string;
  hash: string;
  created_at: string;
}

export interface PublicApiKey {
  id: string;
  name: string;
  prefix: string;
  created_at: string;
}

function hashKey(secret: string): string {
  return crypto.createHash('sha256').update(secret).digest('hex');
}

export class ApiKeyStore {
  private readonly filePath: string;

  constructor(dataDir = config.dataDir) {
    this.filePath = path.join(dataDir, 'api-keys.json');
  }

  private async readAll(): Promise<StoredApiKey[]> {
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      return JSON.parse(raw) as StoredApiKey[];
    } catch {
      return [];
    }
  }

  private async writeAll(keys: StoredApiKey[]): Promise<void> {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    await fs.writeFile(this.filePath, JSON.stringify(keys, null, 2), 'utf8');
  }

  async create(name: string): Promise<{ api_key: string; record: PublicApiKey }> {
    const rawSecret = `spr_live_${crypto.randomBytes(24).toString('hex')}`;
    const record: StoredApiKey = {
      id: `key_${crypto.randomBytes(6).toString('hex')}`,
      name: name.trim() || 'Default Key',
      prefix: `${rawSecret.slice(0, 14)}…`,
      hash: hashKey(rawSecret),
      created_at: new Date().toISOString(),
    };
    const keys = await this.readAll();
    keys.unshift(record);
    await this.writeAll(keys);

    return {
      api_key: rawSecret,
      record: {
        id: record.id,
        name: record.name,
        prefix: record.prefix,
        created_at: record.created_at,
      },
    };
  }

  async list(): Promise<PublicApiKey[]> {
    const keys = await this.readAll();
    return keys.map(({ id, name, prefix, created_at }) => ({ id, name, prefix, created_at }));
  }

  async verify(secret: string): Promise<boolean> {
    const keys = await this.readAll();
    const target = hashKey(secret);
    return keys.some((k) => k.hash === target);
  }

  async revoke(id: string): Promise<boolean> {
    const keys = await this.readAll();
    const filtered = keys.filter((k) => k.id !== id);
    if (filtered.length === keys.length) return false;
    await this.writeAll(filtered);
    return true;
  }
}
