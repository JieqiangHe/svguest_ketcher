import { defineConfig } from 'vite';
import { createBaseViteConfig } from './vite.shared';

const baseConfig = createBaseViteConfig({
  modeName: 'web',
  structServiceEntry: 'src/structService.web.ts',
});

export default defineConfig({
  ...baseConfig,
  worker: {
    format: 'es',
  },
  build: {
    outDir: 'dist-web/v3.21',
    emptyOutDir: true,
    assetsInlineLimit: 4096,
    minify: 'esbuild',
    sourcemap: false,
    commonjsOptions: {
      transformMixedEsModules: true,
      include: [/node_modules/, /\.ketcher-upstream/],
    },
    modulePreload: {
      resolveDependencies(_filename, deps) {
        // Keep Miew 3D truly lazy-loaded (do not eagerly preload it on page load)
        return deps.filter((dep) => !dep.includes('miew-3d'));
      },
    },
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (
            id.includes('/node_modules/miew/') ||
            id.includes('/node_modules/miew-react/') ||
            id.includes('/node_modules/three/') ||
            id.includes('miew-react-bridge')
          ) {
            return 'miew-3d';
          }
          return undefined;
        },
      },
    },
  },
});
