// Fixed-seed, periodic value noise for the star atlas and three independent terrain fields.
import sharp from 'sharp'
let seed = 746932
const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
const table = Float32Array.from({ length: 1024 * 1024 }, () => rnd() * 2 - 1)
const mix = (a, b, t) => a + (b - a) * t
const clamp = (x) => Math.min(1, Math.max(0, x))
function noise(x, y, period = 1024) {
  const u = Math.floor(x),
    v = Math.floor(y),
    a = x - u,
    b = y - v
  const p = v & 1023,
    q = (v + 1) & 1023,
    r = u & (period - 1),
    s = (u + 1) & (period - 1)
  const t = a * a * (3 - 2 * a)
  return mix(
    mix(table[p * 1024 + r], table[p * 1024 + s], t),
    mix(table[q * 1024 + r], table[q * 1024 + s], t),
    b * b * (3 - 2 * b),
  )
}
function fb(x, y, n = 7, k = 0.56, period = 1024) {
  let sum = 0,
    w = 0.59
  for (let i = 0; i < n; i++) {
    sum += w * noise(x, y, period)
    w *= k
    x = x * 2 + 9.1
    y = y * 2 + 17.27
    period = Math.min(1024, period * 2)
  }
  return sum
}
async function terrain() {
  const width = 2048,
    height = 1024,
    data = Buffer.alloc(width * height * 3)
  for (let j = 0, i = 0; j < height; j++)
    for (let u = 0; u < width; u++) {
      const x = (u / width) * 8,
        y = (j / height) * 4
      const a = fb(x, y, 7, 0.54, 8),
        b = fb(x, y + 100, 7, 0.54, 8)
      const w = x * 2 + a * 1.6,
        v = y * 2 + b * 1.6
      const base = fb(w, v, 8, 0.6, 16)
      const clouds = fb(w * 2 + b * 2, v * 3 + a, 8, 0.61, 32)
      const ridge = fb(x * 8, y * 8, 6, 0.69, 64)
      data[i++] = 255 * clamp(0.5 + 0.46 * base + 0.27 * a + 0.075 * ridge)
      data[i++] = 255 * clamp(0.45 + clouds * 0.68)
      data[i++] = 255 * clamp(0.5 + ridge * 0.54)
    }
  await sharp(data, { raw: { width, height, channels: 3 } })
    .webp({ quality: 93, smartSubsample: true, effort: 5 })
    .toFile('public/terrain.webp')
}
async function galaxy() {
  const width = 2560,
    height = 1600
  const data = new Float32Array(width * height * 3)
  for (let j = 0, i = 0; j < height; j++)
    for (let u = 0; u < width; u++) {
      let x = (u - width / 2) / height,
        y = j / height - 0.49
      const t = y + 0.365 * x + 0.067 * Math.sin(x * 5 + 0.35)
      const a = fb(x * 4, t * 6, 7),
        b = fb(x * 5 + 55, t * 8, 7)
      const h = t + a * 0.075 + 0.032 * b
      const dust = fb(x * 9 + a * 1.8, h * 18 + b * 2, 8, 0.65)
      const detail = fb(45 * x + b, 46 * h + a, 6, 0.61)
      const gas =
        Math.exp(-Math.abs(h) * 9) *
        (0.35 + 0.75 * Math.abs(dust + 0.32) + 0.26 * detail) *
        (0.9 + 0.5 * b)
      const veil =
        Math.exp(-Math.abs(h + 0.034) * 24) * Math.pow(clamp((dust + 0.7) * 0.8), 2) * 0.84
      const shadow = 1 - 0.85 * Math.exp(-Math.abs(h + 0.012 + b * 0.04) * 42) * clamp(1 + dust)
      const blue = clamp(0.6 - x * 1.6 + a * 0.85)
      const intensity = (gas + veil) * shadow
      const halo = Math.exp(-Math.abs(h) * 4) * 0.75
      const glow = Math.exp(-9 * (x * x + y * y))
      const grain = (rnd() - 0.5) * 3
      data[i++] = 3 + grain + halo * 6 + intensity * mix(74, 17, blue) + glow * 6
      data[i++] = 5 + grain + halo * 12 + intensity * mix(42, 64, blue) + glow * 8
      data[i++] = 14 + grain + halo * 27 + intensity * mix(117, 121, blue) + glow * 16
    }
  for (let n = 0; n < 16800; n++) {
    const x = rnd() * width,
      y =
        n < 11000
          ? rnd() * height
          : height * 0.51 - 0.4 * (x - width / 2) + (rnd() + rnd() - 1) * 440
    const power = Math.pow(rnd(), 6),
      r = n < 42 ? 1.5 + rnd() : 0.26 + power * 0.86
    const br = (0.12 + power * 0.88) * (n < 42 ? 2.5 : 1)
    const hue = rnd(),
      c = hue < 0.14 ? [255, 200, 159] : hue < 0.7 ? [162, 204, 255] : [238, 241, 255]
    let area = Math.ceil(r * (n < 42 ? 13 : 5))
    for (let v = Math.floor(y) - area; v <= y + area; v++)
      for (let u = Math.floor(x) - area; u <= x + area; u++) {
        if (u < 0 || v < 0 || u >= width || v >= height) continue
        const dx = (u - x) / r,
          dy = (v - y) / r,
          d = dx * dx + dy * dy
        let lum = br * (Math.exp(-d) + 0.13 * Math.exp(-d / 8))
        if (n < 42)
          lum +=
            br *
            (0.052 * Math.exp(-d / 52) +
              0.27 * Math.exp(-0.19 * Math.sqrt(d) - Math.abs(dx * dy) * 2))
        for (let k = 0; k < 3; k++) data[(v * width + u) * 3 + k] += c[k] * lum
      }
  }
  await sharp(Buffer.from(data.map((x) => Math.min(x, 255))), {
    raw: { width, height, channels: 3 },
  })
    .webp({ quality: 93, effort: 5 })
    .toFile('public/sky.webp')
}
await Promise.all([galaxy(), terrain()])
