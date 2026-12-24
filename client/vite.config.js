import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

function clinicRoutes(server) {
  server.middlewares.use((req, res, next) => {
    const path = req.url.split('?')[0];
    if (['/welcome', '/welcome.html'].includes(path)) {
      res.writeHead(308, { Location: '/' });
      return res.end();
    }
    if (path !== '/' && !path.includes('.') && req.headers.accept?.includes('text/html')) {
      req.url = '/clinic.html';
    }
    next();
  });
}

export default defineConfig({
  plugins: [react(), { name: 'clinic-routes', configureServer: clinicRoutes, configurePreviewServer: clinicRoutes }],
  build: { rollupOptions: { input: ['index.html', 'clinic.html'] } },
});
