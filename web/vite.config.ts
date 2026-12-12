import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [sveltekit()],
	server: {
		port: 5178,
		strictPort: true,
		proxy: {
			'/v1': 'http://localhost:3400',
			'/assets': 'http://localhost:3400',
			'/healthz': 'http://localhost:3400'
		}
	}
});
