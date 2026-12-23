import { defineConfig } from 'vite';

export default defineConfig({
  // three.js is one chunk, loaded after the text of the page
  build: { chunkSizeWarningLimit: 800 },
});
