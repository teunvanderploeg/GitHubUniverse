// Post-production only. The inputs are raw 16:9 screen recordings and PNG captures.
import sharp from 'sharp'
import { execFileSync } from 'node:child_process'
import { writeFileSync, mkdirSync } from 'node:fs'
const root = '.local/'
const out = 'docs/media/'
mkdirSync(out, { recursive: true })
const svg = (w, h, content) =>
  Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
      w +
      '" height="' +
      h +
      '">' +
      content +
      '</svg>',
  )
for (const name of ['galaxy', 'planet', 'ocean', 'phone']) {
  await sharp(root + name + '.png')
    .resize(name === 'phone' ? 680 : 1760)
    .webp({ quality: 89, effort: 5, smartSubsample: true })
    .toFile(out + name + '.webp')
}
const shots = [
  ['intro', 0.15, 4.76, 3.6, '47 repositories in one galaxy'],
  ['growth', 0.63, 13.34, 6.6, 'Travel from 2019 to 2026'],
  ['settlement', 0.42, 9.82, 6.5, 'Watch 138 commits build a city'],
  ['moons', 0.23, 4.52, 3.1, 'Each release adds a moon'],
  ['moons', 4.52, 7.99, 2.5, 'Rust lights the night side'],
  ['moons', 7.99, 11.67, 2.7, 'TypeScript spins up storms'],
  ['moons', 11.67, 15.48, 3.5, 'Save your year in code'],
]
const duration = shots.reduce((n, s) => n + s[3], 0)
const poster = svg(
  1760,
  990,
  `
  <defs><linearGradient id="fade" x2="0" y2="1"><stop stop-color="#020718" stop-opacity="0"/><stop offset="1" stop-color="#020718"/></linearGradient></defs>
  <rect x="0" y="630" width="1760" height="360" fill="url(#fade)"/>
  <rect x="660" y="832" width="440" height="94" rx="47" fill="#85f3df"/>
  <path d="M715 862L715 896L745 879Z" fill="#061622"/>
  <text x="770" y="890" fill="#061622" font-size="32" font-weight="bold" font-family="Arial,sans-serif">Play trailer  /  0:${Math.round(duration)}</text>`,
)
await sharp(root + 'galaxy.png')
  .resize(1760)
  .composite([{ input: poster }])
  .webp({ quality: 90, effort: 5 })
  .toFile(out + 'poster.webp')
const ff = (args) =>
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], {
    stdio: 'inherit',
  })
const pieces = []
for (const [i, [name, start, finish, target, caption]] of shots.entries()) {
  const title = svg(
    680,
    80,
    `<rect width="680" height="80" fill="#050916"/>
   <text x="340" y="51" fill="#85f3df" font-size="29" font-family="Arial,sans-serif" font-weight="bold" text-anchor="middle">${caption}</text>`,
  )
  await sharp(title)
    .png()
    .toFile(root + 'title.png')
  const piece = 'cut-' + i + '.mp4'
  console.log(caption)
  ff([
    '-ss',
    String(start),
    '-t',
    String(finish - start),
    '-threads',
    '4',
    '-i',
    root + name + '.mp4',
    '-i',
    root + 'title.png',
    '-filter_complex',
    '[0:v]setpts=(PTS-STARTPTS)*' +
      (target / (finish - start)).toFixed(7) +
      ',fps=30,scale=1536:864:flags=lanczos:out_range=tv,setsar=1[shot];[shot][1:v]overlay=428:0:repeatlast=1,format=yuv420p',
    '-an',
    '-map_metadata',
    '-1',
    '-c:v',
    'libx264',
    '-preset',
    'fast',
    '-threads',
    '4',
    '-crf',
    '19',
    '-color_range',
    'tv',
    '-colorspace',
    'bt709',
    '-color_primaries',
    'bt709',
    '-color_trc',
    'bt709',
    root + piece,
  ])
  pieces.push("file '" + piece + "'")
}
writeFileSync(root + 'shots.txt', pieces.join('\n'))
ff([
  '-f',
  'concat',
  '-safe',
  '0',
  '-i',
  root + 'shots.txt',
  '-c',
  'copy',
  '-movflags',
  '+faststart',
  '-map_metadata',
  '-1',
  out + 'trailer.mp4',
])
