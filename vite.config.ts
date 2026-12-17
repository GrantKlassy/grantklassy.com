import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  base: '/',
  plugins: [
    react(),
    {
      name: 'pages-domain',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'CNAME', source: readFileSync('CNAME') })
      },
    },
  ],
  build: {
    target: ['es2022', 'safari16.4'],
    // Cache the renderer and the physics WASM independently of scene edits.
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'rapier', test: /node_modules\/@dimforge\// },
            { name: 'three', test: /node_modules\/three\// },
          ],
        },
      },
    },
    license: { fileName: 'licenses.md' },
  },
})
