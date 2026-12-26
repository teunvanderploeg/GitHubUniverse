import { countAt, month, type Profile } from './model'
import type { Stage } from './stage'
import { number } from './ui'
export function videoType() {
  if (!('MediaRecorder' in window) || !HTMLCanvasElement.prototype.captureStream) return
  return ['video/webm;codecs=vp8', 'video/mp4;codecs=avc1.42E01E', 'video/webm', 'video/mp4'].find(
    (t) => MediaRecorder.isTypeSupported(t),
  )
}
export function record(
  stage: Stage,
  p: Profile,
  year: number,
  onTick: (at: number, done: number) => void,
) {
  const type = videoType()
  if (!type) throw new Error('Video recording unavailable')
  const canvas = document.createElement('canvas')
  const vertical = stage.w < stage.h
  const w = (canvas.width = vertical ? 720 : 1280),
    h = (canvas.height = vertical ? 1280 : 720)
  const c = canvas.getContext('2d')!
  const start = Date.UTC(year, 0, 1),
    end = Math.min(Date.UTC(year + 1, 0, 1) - 1, p.asOf)
  const stream = canvas.captureStream(30)
  const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 6000000 })
  let cancelled = false,
    id = 0
  const chunks: Blob[] = []
  const result = new Promise<Blob | undefined>((resolve, reject) => {
    recorder.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data)
    }
    recorder.onerror = () => reject(new Error('Encoder error'))
    recorder.onstop = () => resolve(cancelled ? undefined : new Blob(chunks, { type }))
    recorder.start()
    const begin = performance.now()
    function frame(t: number) {
      const seconds = (t - begin) / 1000,
        amount = Math.min(1, Math.max(0, seconds - 0.4) / 10)
      const now = Math.round(start + (end - start) * amount)
      onTick(now, Math.min(1, seconds / 12))
      stage.frame(1 / 30, true)
      c.fillStyle = '#030715'
      c.fillRect(0, 0, w, h)
      if (stage.sky.naturalWidth) {
        const size = Math.max(w / stage.sky.width, h / stage.sky.height)
        const x = stage.sky.width * size,
          y = stage.sky.height * size
        c.drawImage(stage.sky, (w - x) / 2, (h - y) / 2, x, y)
      }
      const scale = Math.min(w / stage.w, h / stage.h)
      const layers = stage.gpu ? [stage.lines, stage.space] : [stage.lines]
      for (const image of layers)
        c.drawImage(
          image,
          (w - stage.w * scale) / 2,
          (h - stage.h * scale) / 2,
          stage.w * scale,
          stage.h * scale,
        )
      const gradient = c.createLinearGradient(0, 0, 0, h)
      gradient.addColorStop(0, '#020718ca')
      gradient.addColorStop(0.34, '#02071800')
      gradient.addColorStop(0.68, '#02071800')
      gradient.addColorStop(1, '#020718f5')
      c.fillStyle = gradient
      c.fillRect(0, 0, w, h)
      const newRepos = p.repos.filter((r) => r.created >= start && r.created <= now)
      const count = p.repos.reduce(
        (n, r) => n + (r.created <= now ? countAt(r, now) - countAt(r, start - 1) : 0),
        0,
      )
      c.font = '600 25px "DM Sans Variable",sans-serif'
      c.fillStyle = '#85f3df'
      c.fillText(
        'GitHub Universe   /   ' + year + (p.mode === 'demo' ? '   ·   Offline demo' : ''),
        44,
        59,
      )
      c.font = '650 52px "Space Grotesk Variable",sans-serif'
      c.fillStyle = '#f8fcff'
      c.fillText('@' + p.login, 42, 121, w - 84)
      c.font = '600 41px "Space Grotesk Variable",sans-serif'
      c.fillText(month(now), 42, h - 109)
      c.fillStyle = '#d5e0f9'
      c.font = '500 26px "DM Sans Variable",sans-serif'
      c.fillText(
        number(count) + ' observed commits    ·    ' + newRepos.length + ' new repositories',
        44,
        h - 65,
        w - 88,
      )
      c.fillStyle = '#85f3df'
      c.fillRect(44, h - 34, (w - 88) * amount, 4)
      if (seconds >= 12) recorder.stop()
      else id = requestAnimationFrame(frame)
    }
    id = requestAnimationFrame(frame)
  }).finally(() => {
    cancelAnimationFrame(id)
    stream.getTracks().forEach((t) => t.stop())
  })
  return {
    result,
    cancel() {
      cancelled = true
      cancelAnimationFrame(id)
      if (recorder.state !== 'inactive') recorder.stop()
    },
  }
}
