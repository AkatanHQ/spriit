import 'dotenv/config';
import path from 'node:path';

export const config = {
  port: Number(process.env.PORT ?? 3400),
  corsOrigin: process.env.CORS_ORIGIN ?? '*',
  publicBaseUrl: (process.env.SPRIITE_PUBLIC_BASE_URL ?? `http://localhost:${process.env.PORT ?? 3400}`).replace(/\/+$/, ''),
  dataDir: path.resolve(process.env.SPRIITE_DATA_DIR ?? './data'),
  openRouterApiKey: process.env.OPENROUTER_API_KEY?.trim() ?? '',
  defaultModel: process.env.SPRIITE_DEFAULT_MODEL?.trim() || 'google/gemini-3.1-flash-image',
  requireApiKey: process.env.SPRIITE_REQUIRE_API_KEY === 'true',
};
