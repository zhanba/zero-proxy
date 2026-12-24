import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { documentBody } from './scripts/documents.ts'
import { manifest } from './src/manifest.ts'

export default defineConfig({
  base: './',
  plugins: [
    react(),
    {
      name: 'ziglane-privacy',
      transformIndexHtml(html) {
        if (html.includes('<!-- privacy-content -->'))
          return html.replace('<!-- privacy-content -->', () => documentBody('PRIVACY'))
      },
    },
    {
      name: 'ziglane-manifest',
      apply: 'build',
      generateBundle(_, bundle) {
        // A stable worker URL can keep the old script after an unpacked upgrade.
        const worker = Object.values(bundle).find(
          (entry) => entry.type === 'chunk' && entry.isEntry && entry.name === 'background',
        )
        if (!worker) this.error('Missing extension worker')
        this.emitFile({
          type: 'asset',
          fileName: 'manifest.json',
          source: JSON.stringify(manifest(worker.fileName), null, 2),
        })
      },
    },
  ],
  build: {
    target: 'chrome125',
    license: { fileName: 'THIRD-PARTY.md' },
    modulePreload: { polyfill: false },
    rolldownOptions: {
      input: {
        options: 'index.html',
        popup: 'popup.html',
        privacy: 'privacy.html',
        background: 'src/background.ts',
      },
      output: {
        charset: 'ascii',
        entryFileNames: ({ name }) =>
          name === 'background' ? '[name]-[hash].js' : 'assets/[name]-[hash].js',
      },
    },
  },
  test: { include: ['tests/**/*.test.ts'] },
})
