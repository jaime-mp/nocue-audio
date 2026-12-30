import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Keeps the strict production CSP in index.html & dist/index.html while allowing
 * Vite's dev-server HMR WebSocket and @vitejs/plugin-react Fast Refresh preamble.
 */
function devCspRelaxPlugin(): Plugin {
  return {
    name: 'dev-csp-relax',
    apply: 'serve',
    transformIndexHtml(html) {
      return html.replace(
        /<meta\s+http-equiv="Content-Security-Policy"[\s\S]*?\/>/i,
        `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' ws: wss:; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'" />`
      );
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), devCspRelaxPlugin()],
  build: {
    target: 'es2022',
    sourcemap: false,
  },
});
