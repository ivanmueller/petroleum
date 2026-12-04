import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Connect, type Plugin } from 'vite';

// The fixture view (F-451): the real app on made-up records, with no server behind it. Its own
// entry (gallery.html) and its own output folder; the production build (vite.config.ts) reads
// neither. Nothing here is passed on to an API.

/** Every page address answers with the fixture entry, as the Worker answers with index.html. */
const fixtureEntry = (): Plugin => {
  const rewrite: Connect.NextHandleFunction = (req, _res, next) => {
    if (req.headers.accept?.includes('text/html')) req.url = '/gallery.html';
    next();
  };
  return {
    name: 'fixture-entry',
    configureServer: (server) => {
      server.middlewares.use(rewrite);
    },
    configurePreviewServer: (server) => {
      server.middlewares.use(rewrite);
    },
  };
};

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  if (env.VITE_MAPBOX_TOKEN?.trim().startsWith('sk.')) {
    throw new Error(
      'VITE_MAPBOX_TOKEN is a Mapbox secret token (sk.); use a public token (pk.) instead.',
    );
  }
  return {
    plugins: [react(), tailwindcss(), fixtureEntry()],
    // Only this configuration sets the mark the fixture entry refuses to start without.
    define: { 'import.meta.env.VITE_FIXTURE_VIEW': JSON.stringify('yes') },
    build: { outDir: 'dist-gallery', rolldownOptions: { input: 'gallery.html' } },
  };
});
