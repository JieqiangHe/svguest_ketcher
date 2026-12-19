import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { createBaseViteConfig } from './vite.shared';

const baseConfig = createBaseViteConfig({
  modeName: 'offline-plugin',
  structServiceEntry: 'src/structService.offline.ts',
});

export default defineConfig({
  ...baseConfig,
  plugins: [
    ...(baseConfig.plugins || []),
    viteSingleFile({
      removeViteModuleLoader: false,
      useRecommendedBuildConfig: true,
    }),
  ],
  build: {
    outDir: 'dist-offline/_singlefile',
    emptyOutDir: true,
    assetsInlineLimit: 100_000_000,
    cssCodeSplit: false,
    minify: 'esbuild',
    sourcemap: false,
    commonjsOptions: {
      transformMixedEsModules: true,
      include: [/node_modules/, /\.ketcher-upstream/],
    },
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
});
