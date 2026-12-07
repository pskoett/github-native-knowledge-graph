import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import { resolve } from 'node:path';

function normalizeBasePath(value: string | undefined): string {
  if (!value || value === '/') return '/';
  const withLeading = value.startsWith('/') || value.startsWith('./') ? value : `/${value}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

const base = normalizeBasePath(process.env.VITE_BASE_PATH);

export default defineConfig({
  base,
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': resolve(__dirname, './src')
    }
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/react-dom') || id.includes('node_modules/react/') || id.includes('node_modules/scheduler')) {
            return 'vendor-react';
          }
          if (id.includes('node_modules/cytoscape') || id.includes('cytoscape-fcose')) {
            return 'vendor-cytoscape';
          }
          if (
            id.includes('node_modules/@base-ui') ||
            id.includes('node_modules/@tanstack') ||
            id.includes('node_modules/lucide-react')
          ) {
            return 'vendor-ui';
          }
          return undefined;
        }
      }
    }
  }
});
