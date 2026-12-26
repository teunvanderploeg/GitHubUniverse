import type { Profile } from './model'
import type { Stage } from './stage'
import { DURATION, summarize } from './recaps/stats'
import { paint, shot } from './recaps/film'

export { DURATION }

export function videoType(music = false) {
  if (!window.MediaRecorder?.isTypeSupported || !HTMLCanvasElement.prototype.captureStream) return
  const types = music
    ? ['video/webm;codecs=vp8,opus', 'video/mp4;codecs=avc1.42E01F,mp4a.40.2']
    : ['video/webm;codecs=vp8', 'video/mp4;codecs=avc1.42E01F', 'video/webm', 'video/mp4']
  return types.find((t) => MediaRecorder.isTypeSupported(t))
}

type Settings = { portrait?: boolean; music?: boolean; onSilent?: () => void }

// Resume during the click that starts recording. Route the score only to the
// media stream, keeping system playback and microphone capture out of the mix.
async function soundtrack(signal: AbortSignal) {
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(6000)])
  const audio = new AudioContext()
  try {
    const response = fetch('./soundtrack.mp3', { credentials: 'omit', signal: deadline })
    const [buffer] = await Promise.race([
      Promise.all([
        response
          .then((r) => {
            if (!r.ok) throw new Error('Score unavailable')
            return r.arrayBuffer()
          })
          .then((data) => audio.decodeAudioData(data)),
        audio.resume(),
      ]),
      new Promise<never>((_, reject) =>
        deadline.addEventListener('abort', () => reject(deadline.reason), { once: true }),
      ),
    ])
    const output = audio.createMediaStreamDestination()
    const source = audio.createBufferSource()
    const level = audio.createGain()
    source.buffer = buffer
    source.connect(level).connect(output)
    return {
      track: output.stream.getAudioTracks()[0],
      play() {
        const start = audio.currentTime
        level.gain.setValueAtTime(0, start)
        level.gain.linearRampToValueAtTime(0.9, start + 0.35)
        level.gain.setValueAtTime(0.9, start + DURATION - 1.6)
        level.gain.linearRampToValueAtTime(0, start + DURATION)
        source.start(start)
      },
      close() {
        output.stream.getTracks().forEach((t) => t.stop())
        void audio.close()
      },
    }
  } catch {
    void audio.close()
    return undefined
  }
}

export function record(
  stage: Stage,
  p: Profile,
  year: number,
  onTick: (at: number, done: number) => void,
  options: Settings = {},
) {
  const type = videoType()
  if (!type) throw new Error('Video recording unavailable')
  const summary = summarize(p, year)
  const canvas = document.createElement('canvas')
  const portrait = options.portrait ?? stage.w < stage.h
  canvas.width = portrait ? 720 : 1280
  canvas.height = portrait ? 1280 : 720
  const c = canvas.getContext('2d', { alpha: false })!
  const aborter = new AbortController()
  const signal = aborter.signal
  const stream = canvas.captureStream(30)
  const musicType = options.music && videoType(true)
  let score: Awaited<ReturnType<typeof soundtrack>>
  let recorder: MediaRecorder | undefined,
    id = 0

  function startEncoder(mimeType: string) {
    const encoder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: 6_000_000,
      audioBitsPerSecond: 160_000,
    })
    // Some devices report codec support but reject a particular stream
    // at start(). Handle that synchronously before proceeding with the film.
    encoder.start()
    return encoder
  }

  const result = (async () => {
    if (musicType) {
      try {
        score = await soundtrack(signal)
        if (signal.aborted) return
        if (score) {
          stream.addTrack(score.track)
          recorder = startEncoder(musicType)
        }
      } catch {
        if (score) {
          stream.removeTrack(score.track)
          score.close()
          score = undefined
        }
      }
    }
    if (signal.aborted) return
    if (options.music && !score) options.onSilent?.()
    const encoder = (recorder ??= startEncoder(type))
    return new Promise<Blob | undefined>((resolve, reject) => {
      const chunks: Blob[] = []
      encoder.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data)
      }
      encoder.onerror = () => reject(new Error('Encoder error'))
      encoder.onstop = () =>
        resolve(signal.aborted ? undefined : new Blob(chunks, { type: encoder.mimeType || type }))
      score?.play()
      const start = performance.now()
      let last = start - 34
      let focused: ReturnType<typeof shot>['focus']
      function frame(t: number) {
        if (signal.aborted || encoder.state === 'inactive') return
        const elapsed = (t - start) / 1000
        if (t - last < 31 && elapsed < DURATION) {
          id = requestAnimationFrame(frame)
          return
        }
        try {
          const next = shot(summary, elapsed)
          if (next.focus !== focused) {
            focused = next.focus
            stage.focus(focused)
          }
          onTick(next.at, Math.min(1, elapsed / DURATION))
          // WebGPU swapchain textures expire after presentation. Refresh even
          // throttled layers before compositing this frame into the recording.
          stage.frame((t - last) / 1000, true)
          paint(c, stage, summary, next)
          last = t
          if (elapsed >= DURATION) encoder.stop()
          else id = requestAnimationFrame(frame)
        } catch (error) {
          reject(error)
        }
      }
      frame(start)
    })
  })().finally(() => {
    cancelAnimationFrame(id)
    if (recorder && recorder.state !== 'inactive') recorder.stop()
    score?.close()
    stream.getTracks().forEach((track) => track.stop())
    stage.focus()
  })
  return {
    result,
    cancel() {
      aborter.abort()
      cancelAnimationFrame(id)
      if (recorder && recorder.state !== 'inactive') recorder.stop()
    },
  }
}
