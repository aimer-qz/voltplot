import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// base 使用 './' 以便直接部署到 GitHub Pages 或任意子路径
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
});
