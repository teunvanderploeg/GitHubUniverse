import { itinerary } from './story'
import type { Stage } from './stage'
import { month, replayClock, type Profile, type Repo } from './model'
import { $, icon } from './ui'
import { DURATION } from './recap'

export function tour(
  root: HTMLElement,
  stage: Stage,
  p: Profile,
  signal: AbortSignal,
  exit: (repo?: Repo, at?: number) => void,
) {
  const stops = itinerary(p)
  if (!stops.length) return exit()
  const shots = stops.map((stop, i) => {
    const start = stops[i - 1]?.at ?? stop.at
    const approach = stop.repo ? Math.max(start, stop.repo.created) : start
    return {
      ...stop,
      start,
      approach,
      clock: stop.repo ? replayClock(stop.repo, approach, stop.at) : undefined,
    }
  })
  root.innerHTML = `<div class="movie">
    <div class="movie-bar"><span id="tour-id"></span>
    <button id="tour-audio" title="Soundtrack"></button><button id="tour-exit" aria-label="Exit tour">${icon('X')}</button></div>
    <div class="caption" aria-live="polite"><span id="tour-date"></span><h2 id="tour-title"></h2><p id="tour-text"></p>
    <button id="tour-visit"></button></div>
    <div class="movie-bar"><button id="tour-pause"></button><input id="tour-time" aria-label="Tour progress" type="range" min="0" max="${DURATION}" step="0.01"><button id="tour-next" aria-label="Next chapter">${icon('SkipForward')}</button></div>
  </div>`
  $('tour-id').textContent =
    (p.mode === 'demo' ? 'Offline demo' : '@' + p.login) + '  /  Guided tour'
  const audio = new Audio('./soundtrack.mp3')
  audio.volume = 0.55
  let paused = false,
    elapsed = 0,
    last = performance.now(),
    frame = 0,
    index = -1,
    when = 0
  const slider = $<HTMLInputElement>('tour-time')
  const span = DURATION / shots.length
  const audioState = () => {
    $('tour-audio').innerHTML = icon(audio.muted ? 'VolumeX' : 'Volume2')
    $('tour-audio').setAttribute('aria-label', audio.muted ? 'Play soundtrack' : 'Mute soundtrack')
  }
  function sound() {
    if (!paused && !audio.muted)
      void audio.play().catch(() => {
        if (!signal.aborted && !paused) {
          audio.muted = true
          audioState()
        }
      })
  }
  function pause(value: boolean) {
    paused = value
    $('tour-pause').innerHTML = icon(value ? 'Play' : 'Pause')
    $('tour-pause').setAttribute('aria-label', value ? 'Resume tour' : 'Pause tour')
    if (paused) audio.pause()
    else {
      last = performance.now()
      sound()
    }
  }
  function render(dt: number) {
    const i = Math.min(shots.length - 1, Math.floor(elapsed / span))
    const s = shots[i],
      k = elapsed / span - i
    const approach = Math.min(k / 0.24, 1)
    const travel = Math.max(0, Math.min(1, (k - 0.24) / 0.42))
    const moving = s.clock ? s.clock(travel) : s.start + (s.at - s.start) * Math.min(1, k * 1.6)
    when = s.clock && approach < 1 ? s.start + (s.approach - s.start) * approach : moving
    if (i !== index) {
      index = i
      $('tour-title').textContent = s.title
      $('tour-visit').textContent = 'Explore ' + s.repo?.name + '  ↗'
      $('tour-visit').hidden = !s.repo
      if (stage.motion)
        $('tour-title').parentElement!.animate(
          [
            { opacity: 0, translate: '0 10px' },
            { opacity: 1, translate: '0 0' },
          ],
          { duration: 380 },
        )
    }
    $('tour-date').textContent = String(i + 1).padStart(2, '0') + '   /   ' + month(when, true)
    $('tour-text').textContent =
      when < s.at && s.repo ? 'Following ' + s.repo.name + ' through time' : s.detail
    slider.value = String(elapsed)
    slider.setAttribute('aria-valuetext', month(when, true))
    stage.seek(when)
    stage.direct(s.repo, k)
    stage.frame(dt, true)
  }
  const jump = (t: number) => {
    elapsed = t
    if (t >= DURATION) return exit()
    audio.currentTime = elapsed
    render(0)
  }
  function tick(now: number) {
    const dt = Math.max(0, now - last) / 1000
    last = now
    if (!paused) {
      elapsed += dt
      if (elapsed >= DURATION) return exit()
      render(dt)
    } else if (stage.dirty) render(0)
    frame = requestAnimationFrame(tick)
  }
  slider.oninput = () => jump(Number(slider.value))
  $('tour-next').onclick = () => jump(span * (index + 1) + 0.0001)
  $('tour-exit').onclick = () => exit()
  $('tour-visit').onclick = () => exit(shots[index].repo, shots[index].at)
  $('tour-pause').onclick = () => pause(!paused)
  $('tour-audio').onclick = () => {
    audio.muted = !audio.muted
    audioState()
    sound()
  }
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape') exit()
      if (e.code === 'Space' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault()
        pause(!paused)
      }
    },
    { signal },
  )
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) pause(true)
    },
    { signal },
  )
  signal.addEventListener(
    'abort',
    () => {
      cancelAnimationFrame(frame)
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
      stage.direct()
    },
    { once: true },
  )
  audioState()
  pause(false)
  render(0)
  frame = requestAnimationFrame(tick)
}
