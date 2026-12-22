import { readFileSync, writeFileSync } from 'node:fs'
import { zipSync } from 'fflate'
const files = [
  'background.js',
  'offscreen.js',
  'offscreen.html',
  'token.js',
  'token.html',
  'reader.js',
  'bridge.js',
  'steam.js',
  'store.css',
  'manifest.json',
  '16.png',
  '32.png',
  '48.png',
  '128.png',
]
writeFileSync(
  'py-lowest-price.zip',
  zipSync(Object.fromEntries(files.map((path) => [path, readFileSync('dist/' + path)]))),
)
