import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { config } from './config.js';
import { createApiKeysRouter } from './features/api-keys/api-keys.routes.js';
import { ApiKeyStore } from './features/api-keys/api-keys.store.js';
import { createModelsRouter } from './features/models/models.routes.js';
import { createSheetsRouter } from './features/sheets/sheets.routes.js';
import { SheetsService } from './features/sheets/sheets.service.js';
import { OpenRouterError } from './lib/openrouter.js';
import { SheetStorage } from './lib/storage.js';

export interface AppDependencies {
  sheetsService?: SheetsService;
  apiKeyStore?: ApiKeyStore;
  requireApiKey?: boolean;
  webDistDir?: string;
}

export function createApp(deps: AppDependencies = {}) {
  const app = express();
  const storage = deps.sheetsService?.getStorage() ?? new SheetStorage();
  const sheetsService = deps.sheetsService ?? new SheetsService({ storage });
  const apiKeyStore = deps.apiKeyStore ?? new ApiKeyStore();
  const requireApiKey = deps.requireApiKey ?? config.requireApiKey;

  app.use(
    cors({
      origin: config.corsOrigin === '*' ? true : config.corsOrigin,
      credentials: false,
    })
  );
  app.use(express.json({ limit: '16mb' }));

  app.get('/healthz', (_req, res) => {
    res.json({
      ok: true,
      service: 'spriite',
      openrouter_configured: Boolean(config.openRouterApiKey),
      default_model: config.defaultModel,
      require_api_key: requireApiKey,
    });
  });

  // Optional OpenPixl-style Bearer API key auth
  const requireAuth = async (req: Request, res: Response, next: NextFunction) => {
    if (!requireApiKey) {
      next();
      return;
    }
    const header = req.get('authorization') ?? '';
    const match = header.match(/^Bearer\s+(.+)$/i);
    const token = match?.[1]?.trim();
    if (!token) {
      res.status(401).json({
        error: { code: 'unauthorized', message: 'Missing Authorization: Bearer <api-key> header' },
      });
      return;
    }
    const valid = await apiKeyStore.verify(token);
    if (!valid) {
      res.status(401).json({
        error: { code: 'unauthorized', message: 'Invalid or revoked Spriite API key' },
      });
      return;
    }
    next();
  };

  app.use('/v1/models', createModelsRouter());
  app.use('/v1/api-keys', createApiKeysRouter(apiKeyStore));
  app.use('/v1/sheets', requireAuth, createSheetsRouter(sheetsService));

  // Serve generated sheet image assets
  app.get('/assets/:sheetId/:filename', (req, res) => {
    const sheetId = path.basename(String(req.params.sheetId));
    const filename = path.basename(String(req.params.filename));
    const filePath = storage.assetFilePath(sheetId, filename);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: { code: 'not_found', message: 'Asset not found' } });
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(filePath);
  });

  // Serve built SvelteKit web tool when available
  const webDistDir = deps.webDistDir ?? path.resolve(process.cwd(), 'web/dist');
  if (fs.existsSync(webDistDir)) {
    app.use(express.static(webDistDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/v1') || req.path.startsWith('/assets') || req.path === '/healthz') {
        next();
        return;
      }
      res.sendFile(path.join(webDistDir, 'index.html'));
    });
  }

  // Error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof OpenRouterError) {
      res.status(err.statusCode).json({
        error: { code: 'openrouter_error', message: err.message },
      });
      return;
    }
    // Body-parser errors (e.g. 413 payload too large, 400 bad JSON) carry their own status.
    const status = (err as { status?: unknown })?.status;
    if (typeof status === 'number' && status >= 400 && status < 500) {
      res.status(status).json({
        error: {
          code: status === 413 ? 'payload_too_large' : 'bad_request',
          message: status === 413 ? 'Request too large: keep reference images under ~10 MB.' : (err as Error).message,
        },
      });
      return;
    }
    const message = err instanceof Error ? err.message : 'Internal server error';
    res.status(500).json({
      error: { code: 'internal_error', message },
    });
  });

  return app;
}
