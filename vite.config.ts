import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  // @ts-ignore - process is polyfilled or types are missing in some setups, safe to ignore for config
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [react()],
    define: {
      'process.env.API_KEY': JSON.stringify(env.API_KEY),
      // Prevent crash when libs access process.env
      'process.env': {} 
    },
    resolve: {
      alias: {
        stream: 'stream-browserify',
        util: 'util',
        process: 'process/browser',
        buffer: 'buffer'
      },
    },
    optimizeDeps: {
      esbuildOptions: {
        define: {
          global: 'globalThis'
        }
      }
    }
  }
})