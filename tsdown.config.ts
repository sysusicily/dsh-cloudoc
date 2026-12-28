/// <reference types="node" />
/**
 * Web client bundle for DeepSeek Harness (`lib/client/index.js`).
 */
import { readFileSync } from 'node:fs'
import { defineConfig } from 'tsdown'

const manifest = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { name: string }
const id = manifest.name

export default defineConfig({
  entry: { index: 'src/shell/index.ts' },
  outDir: 'lib/client',
  format: 'cjs',
  platform: 'browser',
  dts: false,
  minify: true,
  sourcemap: true,
  clean: false,
  checks: { legacyCjs: false },
  deps: {
    neverBundle: ['react', 'react/jsx-runtime', 'react-dom', 'react-dom/client'],
  },
  outputOptions: {
    entryFileNames: 'index.js',
    banner(chunk) {
      const chunkName = chunk.isEntry ? '' : `chunk: ${JSON.stringify(chunk.fileName)}, `
      return `window.__ModuleLoader__.load({ id: ${JSON.stringify(id)}, ${chunkName}factory: (require) => {`
    },
    intro: 'var module = { exports: {} }; var exports = module.exports;',
    footer: 'return module.exports; } });',
  },
})
