import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// `npm run build:lite` (mode "lite"): a static, shareable build with no AI voice, relative paths and Google-hosted fonts.
const FONTS = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fredoka:wght@500..700&family=Chewy&family=Henny+Penny&family=Butterfly+Kids&display=swap">';

export default defineConfig(({ mode }) => {
  const lite = mode === 'lite';
  return {
    base: lite ? './' : '/',
    define: { 'import.meta.env.VITE_LITE': JSON.stringify(lite ? '1' : '') },
    plugins: [react(), lite && { name: 'lite-fonts', transformIndexHtml: (html: string) => html.replace('</title>', '</title>\n    ' + FONTS) }],
    resolve: lite ? { alias: { '@elevenlabs/react': '/src/lite/elevenlabs-stub.tsx' } } : {},
    server: { proxy: { '/api': 'http://localhost:8787' } },
  };
});
