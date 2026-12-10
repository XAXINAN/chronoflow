import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 生产环境把构建产物挂在 https://chronocloud.top/console/ 下。
export default defineConfig({
  base: '/console/',
  plugins: [react()],
  server: { proxy: { '/api': { target: 'http://localhost:8081', changeOrigin: true, rewrite: path => path.replace(/^\/api/, '') } } },
});
