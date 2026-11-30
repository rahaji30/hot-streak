import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Dev: phones load the app from Vite (port 5173); socket traffic is proxied to the game server.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
    proxy: { '/socket.io': { target: 'http://localhost:3000', ws: true }, '/api': 'http://localhost:3000' },
  },
});
