import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: '/nightshift-041-debatekit/',
  plugins: [react()],
});
