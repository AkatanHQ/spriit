import { Router } from 'express';
import { z } from 'zod';
import { ApiKeyStore } from './api-keys.store.js';

const createKeySchema = z.object({
  name: z.string().trim().min(1).max(80).default('API Key'),
});

export function createApiKeysRouter(store: ApiKeyStore): Router {
  const router = Router();

  router.get('/', async (_req, res, next) => {
    try {
      const keys = await store.list();
      res.json({ api_keys: keys });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const parsed = createKeySchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(422).json({
          error: {
            code: 'validation_error',
            message: parsed.error.issues[0]?.message ?? 'Invalid request body',
          },
        });
        return;
      }
      const created = await store.create(parsed.data.name);
      res.status(201).json({
        id: created.record.id,
        name: created.record.name,
        prefix: created.record.prefix,
        api_key: created.api_key,
        created_at: created.record.created_at,
      });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    try {
      const deleted = await store.revoke(req.params.id);
      if (!deleted) {
        res.status(404).json({ error: { code: 'not_found', message: 'API key not found' } });
        return;
      }
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  return router;
}
