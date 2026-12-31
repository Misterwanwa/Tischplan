import react from '@vitejs/plugin-react'

export default {
  plugins: [react()],
  server: { port: 5173, open: true },
  build: {
    target: 'es2022',
  },
  optimizeDeps: {
    esbuildOptions: {
      target: 'es2022',
    },
  },
}
