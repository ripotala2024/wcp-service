import { defineConfig } from 'vite';

// Development only. Route only to the loopback default-deny candidate edge.
export default defineConfig({
  server: {
    host: '127.0.0.1',
    proxy: {
      '/jeecg-boot/sys/randomImage': 'http://127.0.0.1:18081',
      '/jeecg-boot/sys/login': 'http://127.0.0.1:18081',
      '/api/v1/session': 'http://127.0.0.1:18081',
      '/api/v1/projects': 'http://127.0.0.1:18081',
      '/api/v1/sections': 'http://127.0.0.1:18081',
      '/api/v1/standards': 'http://127.0.0.1:18081',
      '/api/v1/calculations': 'http://127.0.0.1:18081',
    },
  },
});
