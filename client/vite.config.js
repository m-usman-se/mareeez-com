import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';

const routes = JSON.parse(readFileSync(new URL('./vercel.json', import.meta.url), 'utf8'));
function clinicRoutes(server) {
  server.middlewares.use((req, res, next) => {
    const path = req.url.split('?')[0];
    const redirect = routes.redirects.find(rule => rule.source === path);
    if (redirect) {
      res.writeHead(308, { Location: redirect.destination });
      return res.end();
    }
    const target = routes.rewrites.find(rule => rule.source === path);
    if (target) req.url = target.destination + req.url.slice(path.length);
    next();
  });
}

export default defineConfig({
  plugins: [react(), { name: 'clinic-routes', configureServer: clinicRoutes, configurePreviewServer: clinicRoutes }],
  build: { rollupOptions: { input: ['index.html', 'clinic.html'] } },
});
