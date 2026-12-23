import { defineConfig } from 'vite';
// HMR off: several authors edit at once; reload manually.
// main.js uses import.meta.glob: re-transform it on every request so newly added systems are always picked up.
const freshGlob = { name: 'fresh-glob', apply: 'serve', configureServer(server) { server.middlewares.use((req, _res, next) => { if (req.url?.startsWith('/src/main.js')) { delete req.headers['if-none-match']; for (const env of Object.values(server.environments ?? {})) env.moduleGraph?.getModulesByFile(server.config.root + '/src/main.js')?.forEach(m => env.moduleGraph.invalidateModule(m)); } next(); }); } };
export default defineConfig({ base: './', plugins: [freshGlob], server: { hmr: false, host: '127.0.0.1' }, build: { target: 'esnext', chunkSizeWarningLimit: 4000 } });
