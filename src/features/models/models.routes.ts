import { Router } from 'express';
import { config } from '../../config.js';
import { listReferenceCapableModels } from '../../lib/openrouter.js';

export function createModelsRouter(): Router {
  const router = Router();

  router.get('/', async (_req, res, next) => {
    try {
      const models = await listReferenceCapableModels();
      res.json({
        default_model: config.defaultModel,
        models,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
