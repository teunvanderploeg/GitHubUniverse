// npm run capture records independent takes at production resolution. Use the
// measured timeline of each recording to trim off loading and setup frames.
import sharp from 'sharp'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
const root = '.local/reel/'
const out = 'docs/media/'
const takes = JSON.parse(readFileSync(root + 'takes.json'))
mkdirSync(out, { recursive: true })
const svg = (w, h, content) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${content}</svg>`)
for (const name of ['galaxy', 'planet', 'ocean', 'phone', 'flight', 'city', 'connections']) {
  await sharp(root + name + '.png')
    .resize(name === 'phone' ? 680 : 1600)
    .webp({ quality: 89, effort: 5, smartSubsample: true })
    .toFile(out + name + '.webp')
}
const shots = [
  ['launch', 3.8, 'Fly through GitHub Universe'],
  ['growth', 4, 'Seven years. 47 repositories.'],
  ['settlement', 3.6, 'Replay 138 commits on BureauProfiel'],
  ['descent', 4.5, 'Land on the codebase'],
  ['construction', 4.2, 'Watch files grow into buildings'],
  ['links', 2.4, 'Follow contributors and forks'],
  ['final', 3.5, 'Explore any public profile'],
]
const duration = shots.reduce((n, s) => n + s[1], 0)
const poster = svg(
  1600,
  900,
  `
  <defs><linearGradient id="fade" x2="0" y2="1"><stop stop-color="#020718" stop-opacity="0"/><stop offset="1" stop-color="#020718"/></linearGradient></defs>
  <rect x="0" y="630" width="1600" height="270" fill="url(#fade)"/>
  <rect x="542" y="753" width="516" height="102" rx="51" fill="#85f3df"/>
  <path d="M602 785L602 823L634 804Z" fill="#061622"/>
  <text x="664" y="817" fill="#061622" font-size="36" font-weight="bold" font-family="Arial,sans-serif">Watch trailer  /  0:${Math.round(duration)}</text>`,
)
await sharp(root + 'flight.png')
  .composite([{ input: poster }])
  .webp({ quality: 91, effort: 6 })
  .toFile(out + 'poster.webp')
const ff = (args) =>
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], {
    stdio: 'inherit',
  })
const pieces = []
for (const [i, [name, target, caption]] of shots.entries()) {
  const take = takes[name]
  // Include the approach to each action. Browser recording has a short
  // buffered tail. Enter the descent directly in the cloud deck.
  const lead = name === 'descent' ? 0.58 : -1.08
  const start = Math.max(0, take.start + lead)
  const length = Math.min(take.duration - start - 0.12, take.elapsed - Math.max(0, lead))
  const title = svg(
    638,
    80,
    `<rect width="638" height="80" rx="20" y="-2" fill="#050916" />
    <text x="319" y="49" fill="#85f3df" font-size="28" font-weight="bold" text-anchor="middle" font-family="Arial,sans-serif">${caption}</text>`,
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
    String(length),
    '-threads',
    '4',
    '-i',
    root + name + '.webm',
    '-i',
    root + 'title.png',
    '-filter_complex',
    '[0:v]setpts=(PTS-STARTPTS)*' +
      (target / length).toFixed(7) +
      ',fps=30,scale=1536:864:flags=lanczos:out_range=tv,setsar=1,tpad=stop_mode=clone:stop_duration=0.25[shot];[shot][1:v]overlay=449:0:repeatlast=1,format=yuv420p',
    '-frames:v',
    String(Math.round(target * 30)),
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
    '22',
    '-maxrate',
    '4200k',
    '-bufsize',
    '5000k',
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
  '-i',
  'public/soundtrack.mp3',
  '-map',
  '0:v',
  '-map',
  '1:a',
  '-c:v',
  'copy',
  '-c:a',
  'aac',
  '-b:a',
  '160k',
  '-t',
  String(duration),
  '-movflags',
  '+faststart',
  '-map_metadata',
  '-1',
  out + 'trailer.mp4',
])
