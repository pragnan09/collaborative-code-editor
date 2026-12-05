import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function classicScriptHtmlPlugin(): Plugin {
  return {
    name: 'classic-script-html',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml(html) {
      return html
        .replace(
          /<script\s+type="module"\s+crossorigin\s+src="([^"]+)"><\/script>/g,
          '<script defer src="$1"></script>',
        )
        .replace(
          /<link\s+rel="stylesheet"\s+crossorigin\s+href="([^"]+)">/g,
          '<link rel="stylesheet" href="$1">',
        );
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), classicScriptHtmlPlugin()],
  define: {
    global: 'globalThis',
  },
  build: {
    rollupOptions: {
      output: {
        format: 'iife',
        inlineDynamicImports: true,
        entryFileNames: 'assets/app.js',
        assetFileNames: 'assets/[name][extname]',
      },
    },
  },
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:4444',
        changeOrigin: true,
      },
    },
  },
});
