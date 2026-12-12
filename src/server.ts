import { createApp } from './app.js';
import { config } from './config.js';

const app = createApp();

app.listen(config.port, () => {
  console.log(`Spriite API listening on http://localhost:${config.port}`);
  console.log(
    `OpenRouter key: ${config.openRouterApiKey ? 'configured' : 'not set (pass X-OpenRouter-Key or use demo mode)'}`
  );
  console.log(`Default model: ${config.defaultModel}`);
});
