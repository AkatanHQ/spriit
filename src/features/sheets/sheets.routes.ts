import type { Request, Response, NextFunction } from 'express';
import { Router } from 'express';
import { createAnimationsSchema, createSheetSchema } from './sheets.schema.js';
import { SheetRequestError, type SheetsService } from './sheets.service.js';

function resolvePublicBaseUrl(req: Request): string {
  const host = req.get('host');
  if (!host) return '';
  const proto = req.get('x-forwarded-proto') ?? req.protocol;
  return `${proto}://${host}`;
}

export function createSheetsRouter(service: SheetsService): Router {
  const router = Router();

  router.get('/', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const sheets = await service.listSheets();
      res.json({ sheets });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = createSheetSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(422).json({
          error: {
            code: 'validation_error',
            message: parsed.error.issues[0]?.message ?? 'Invalid sheet request',
            issues: parsed.error.issues,
          },
        });
        return;
      }

      const headerOpenRouterKey = req.get('x-openrouter-key')?.trim();
      const publicBaseUrl = resolvePublicBaseUrl(req);
      let sheet;
      try {
        sheet = await service.createSheet(parsed.data, {
          openRouterApiKey: headerOpenRouterKey || undefined,
          publicBaseUrl: publicBaseUrl || undefined,
        });
      } catch (err) {
        if (err instanceof SheetRequestError) {
          res.status(err.statusCode).json({ error: { code: err.code, message: err.message } });
          return;
        }
        throw err;
      }

      const status = parsed.data.wait
        ? sheet.status === 'failed'
          ? 502
          : 201
        : 202;

      res.status(status).json(sheet);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const sheet = await service.getSheet(String(req.params.id));
      if (!sheet) {
        res.status(404).json({ error: { code: 'not_found', message: 'Master sheet not found' } });
        return;
      }
      res.json(sheet);
    } catch (err) {
      next(err);
    }
  });

  // Stage 6 · Animate: turn a completed master sheet into looping GIFs per action
  router.post('/:id/animations', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = createAnimationsSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(422).json({
          error: {
            code: 'validation_error',
            message: parsed.error.issues[0]?.message ?? 'Invalid animation request',
            issues: parsed.error.issues,
          },
        });
        return;
      }
      const headerOpenRouterKey = req.get('x-openrouter-key')?.trim();
      const publicBaseUrl = resolvePublicBaseUrl(req);
      const sheet = await service.createAnimations(String(req.params.id), parsed.data, {
        openRouterApiKey: headerOpenRouterKey || undefined,
        publicBaseUrl: publicBaseUrl || undefined,
      });
      if (!sheet) {
        res.status(404).json({ error: { code: 'not_found', message: 'Master sheet not found' } });
        return;
      }
      res.status(parsed.data.wait ? 201 : 202).json(sheet);
    } catch (err) {
      if (err instanceof SheetRequestError) {
        res.status(err.statusCode).json({ error: { code: err.code, message: err.message } });
        return;
      }
      next(err);
    }
  });

  router.get('/:id/image', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const sheetId = String(req.params.id);
      const sheet = await service.getSheet(sheetId);
      if (!sheet) {
        res.status(404).json({ error: { code: 'not_found', message: 'Master sheet not found' } });
        return;
      }
      if (!sheet.assets.master_sheet) {
        res.status(409).json({
          error: {
            code: 'not_ready',
            message: `Master sheet is currently "${sheet.status}" and image is not ready yet.`,
          },
        });
        return;
      }
      const buffer = await service.getStorage().readAssetBuffer(sheetId, sheet.assets.master_sheet.filename);
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Content-Disposition', `inline; filename="${sheetId}-master-sheet.png"`);
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/events', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const sheetId = String(req.params.id);
      const sheet = await service.getSheet(sheetId);
      if (!sheet) {
        res.status(404).json({ error: { code: 'not_found', message: 'Master sheet not found' } });
        return;
      }

      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      const writeEvent = (payload: unknown) => {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      };

      writeEvent({
        type: 'snapshot',
        sheet,
        timestamp: new Date().toISOString(),
      });

      if (sheet.status === 'completed' || sheet.status === 'failed') {
        res.end();
        return;
      }

      const heartbeat = setInterval(() => {
        res.write(': keepalive\n\n');
      }, 15_000);

      const unsubscribe = service.subscribe(sheetId, (event) => {
        writeEvent(event);
        if (event.type === 'completed' || event.type === 'failed') {
          clearInterval(heartbeat);
          unsubscribe();
          res.end();
        }
      });

      req.on('close', () => {
        clearInterval(heartbeat);
        unsubscribe();
      });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const deleted = await service.deleteSheet(String(req.params.id));
      if (!deleted) {
        res.status(404).json({ error: { code: 'not_found', message: 'Master sheet not found' } });
        return;
      }
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  return router;
}
