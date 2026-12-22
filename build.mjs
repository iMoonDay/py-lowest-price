import { build } from 'vite'
import { cp, mkdir } from 'node:fs/promises'
await mkdir('dist', { recursive: true })
for (const name of ['offscreen', 'background', 'steam', 'reader', 'bridge', 'token']) {
  await build({
    configFile: false,
    publicDir: false,
    build: {
      emptyOutDir: false,
      target: 'chrome120',
      minify: false,
      lib: {
        entry: 'src/' + name + '.ts',
        formats: ['iife'],
        name: 'PYLP',
        fileName: () => name + '.js',
      },
    },
  })
}
await cp('public', 'dist', { recursive: true })
