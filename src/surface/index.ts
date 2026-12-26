import {
  createElement,
  ArrowUpToLine,
  Building2,
  FileCode2,
  Info,
  Play,
  Pause,
  Focus,
  Footprints,
  Orbit,
  ArrowUpRight,
  Search,
  X,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
} from 'lucide'
import { activity, month } from '../model'
import { loadCity, fileAt, type CityOptions } from '../citydata'
import { cityClock, clamp, projection, type Lot } from './layout'
import { fetchKit } from './skyline'
import { View } from './view'
import './style.css'

type Options = CityOptions & {
  root: HTMLElement
  motion: boolean
  flat: boolean
  at: number
  onExit: () => void
}
const svg = (icon: typeof Play) => createElement(icon, { 'aria-hidden': 'true' }).outerHTML
const plural = (n: number, name: string) =>
  n.toLocaleString('en-US') + ' ' + name + (n === 1 ? '' : 's')
const count = (lines: number, est: boolean) => (est ? '≈ ' : '') + plural(lines, 'line')
const markup = `
  <canvas class="surf-view" tabindex="0" aria-label="Repository city. Use arrow keys to look around and WASD to move. Select Files to inspect each building."></canvas>
  <div class="surf-vignette"></div>
  <div class="surf-top">
    <button class="surf-button" data-surface="exit" aria-label="Take off" title="Take off (Esc)">${svg(ArrowUpToLine)} <span>Take off</span></button>
    <div class="surf-identity"><h2 class="surf-name"></h2><div class="surf-stats"></div></div>
    <button data-surface="files" class="surf-button" aria-label="Files" aria-expanded="false">${svg(FileCode2)}<span>Files</span></button>
    <button data-surface="help" class="surf-button" aria-label="City guide" title="City guide" aria-expanded="false">${svg(Info)}</button>
  </div>
  <div class="surf-message" hidden></div>
  <div class="surf-tip" hidden></div>
  <section class="surf-panel" aria-label="City inspector" hidden>
    <button class="surf-close" aria-label="Close inspector">${svg(X)}</button>
    <div class="surf-catalog" hidden>
      <h3 class="surf-list-name">Files</h3>
      <label>${svg(Search)}<input type="search" aria-label="Search files" placeholder="Find a file…" autocomplete="off"></label>
      <div class="surf-list"></div>
    </div>
    <div class="surf-detail" hidden>
      <div class="surf-type">${svg(Building2)} <span></span></div>
      <h3></h3>
      <p class="surf-path"></p>
      <div class="surf-facts"></div>
      <div class="surf-record"></div>
      <div class="surf-versions" hidden>
        <button data-surface="older" aria-label="Previous file revision" title="Previous file revision">${svg(ArrowLeft)}</button>
        <svg viewBox="0 0 170 34" role="img" aria-label="File line count at each revision">
          <polyline fill="none" stroke="currentColor"/><circle r="3" fill="currentColor"/>
        </svg>
        <button data-surface="newer" aria-label="Next file revision" title="Next file revision">${svg(ArrowRight)}</button>
      </div>
      <a class="surf-button" data-surface="source" target="_blank" rel="noopener noreferrer">Open on GitHub ${svg(ArrowUpRight)}</a>
    </div>
    <div class="surf-guide" hidden>
      <h3>City guide</h3>
      <p class="surf-help"></p>
      <h4>Read the skyline</h4>
      <p class="surf-legend"></p>
      <p class="surf-activity"></p>
      <p class="surf-counts"></p>
      <h4>Survey coverage</h4>
      <p class="surf-coverage"></p>
      <div class="surf-issues"></div>
    </div>
  </section>
  <div class="surf-foot">
    <div class="surf-pad" hidden>
      <button data-key="a" aria-label="Step left">${svg(ArrowLeft)}</button>
      <button data-key="w" aria-label="Step forward">${svg(ArrowUp)}</button>
      <button data-key="s" aria-label="Step backward">${svg(ArrowDown)}</button>
      <button data-key="d" aria-label="Step right">${svg(ArrowRight)}</button>
    </div>
    <div class="surf-tools">
      <button data-surface="play" aria-label="Play city history">${svg(Play)}</button>
      <time class="surf-date"></time>
      <input data-surface="time" type="range" min="0" max="10000" value="10000" aria-label="City history">
      <button data-surface="fly" aria-label="Flyover" aria-pressed="false" title="Flyover">${svg(Orbit)}<span>Flyover</span></button>
      <button data-surface="walk" aria-label="Walk" aria-pressed="false" title="Walk the streets">${svg(Footprints)}<span>Walk</span></button>
      <button data-surface="reset" aria-label="Reset camera" title="Reset camera (R)">${svg(Focus)}</button>
    </div>
    <div class="surf-hint"></div>
  </div>`

export async function land(options: Options) {
  const { root, repo, profile, signal, motion, onExit } = options
  const [survey, kit] = await Promise.all([
    loadCity(options),
    options.flat ? undefined : fetchKit(signal).catch(() => undefined),
  ])
  if (signal.aborted) return
  const city = projection(repo, survey),
    markers = city.mode === 'fallback',
    demo = city.mode === 'demo'
  root.classList.add('surf')
  root.innerHTML = markup
  const el = <T extends HTMLElement = HTMLElement>(selector: string) =>
    root.querySelector<T>(selector)!
  const button = (name: string) => el<HTMLButtonElement>('[data-surface="' + name + '"]')
  const canvas = el<HTMLCanvasElement>('canvas')
  const view = new View(canvas, repo, city, kit, motion, onExit)
  const { flat } = view
  const clock = cityClock(repo, city, profile.asOf)
  const panel = el('.surf-panel'),
    catalog = el('.surf-catalog'),
    detail = el('.surf-detail'),
    guide = el('.surf-guide')
  const date = el<HTMLTimeElement>('.surf-date'),
    slider = el<HTMLInputElement>('[data-surface="time"]')
  const tip = el('.surf-tip'),
    message = el('.surf-message'),
    hint = el('.surf-hint')
  const search = el<HTMLInputElement>('.surf-catalog input')
  const files = button('files'),
    help = button('help'),
    walk = button('walk'),
    play = button('play'),
    fly = button('fly')
  const signalOpts = { signal }
  let selected: Lot | undefined, hover: Lot | undefined
  let at = options.at,
    progress = clock.position(at),
    last = 0,
    raf = 0,
    playing = false,
    leaving = false
  const term = markers ? 'commit' : 'file'
  const { lots } = view.plan
  let active: Lot[] = []
  el('.surf-name').textContent = repo.name
  walk.hidden = fly.hidden = flat
  if (markers) {
    el('.surf-list-name').textContent = 'Commit markers'
    search.placeholder = 'Find a commit…'
    search.setAttribute('aria-label', 'Find a commit')
    files.setAttribute('aria-label', 'Commit markers')
    el('[data-surface="files"] span').textContent = 'Commits'
  }
  play.disabled = slider.disabled = !clock.span
  function reportControls() {
    walk.setAttribute('aria-pressed', String(view.walking))
    fly.setAttribute('aria-pressed', String(view.fly))
    el('.surf-pad').hidden = !view.walking
    const touch = matchMedia('(pointer:coarse)').matches
    hint.textContent = view.walking
      ? touch
        ? 'Drag to look around  ·  Hold arrows to walk'
        : 'Drag to look around  ·  WASD to walk  ·  R to return'
      : (flat
          ? 'Drag to pan'
          : touch
            ? 'Drag to orbit  ·  Pinch to zoom'
            : 'Drag to orbit  ·  Scroll to zoom  ·  WASD to move') +
        '  ·  ' +
        (touch ? 'Tap' : 'Select') +
        (flat ? ' a block' : ' a building')
  }
  function show(section?: HTMLElement) {
    panel.hidden = !section
    panel.scrollTop = 0
    catalog.hidden = section !== catalog
    guide.hidden = section !== guide
    detail.hidden = section !== detail
    files.setAttribute('aria-expanded', String(section === catalog))
    help.setAttribute('aria-expanded', String(section === guide))
    if (section !== detail) {
      selected = undefined
      view.invalidate()
    }
    if (!section) canvas.focus({ preventScroll: true })
  }
  function showDetail(lot: Lot) {
    const file = lot.file,
      state = fileAt(file, at)
    if (!state) {
      show()
      return
    }
    const title = file.path.split('/').pop()!
    el('.surf-type span').textContent = markers ? 'Commit marker' : file.directory
    el('.surf-detail h3').textContent = title
    el('.surf-path').textContent = markers ? state.sha : file.path
    el('.surf-facts').textContent = markers
      ? 'File data unavailable'
      : count(state.lines, state.estimated ?? file.estimated) +
        '   ·   ' +
        plural(file.changes.filter((c) => c.at <= at).length, 'observed revision')
    el('.surf-record').textContent =
      (demo ? 'Demo' : state.sha.slice(0, 8)) + '   /   ' + month(state.at, true)
    const revisions = el('.surf-versions')
    const keys = file.changes.filter(
      (c, i, all) => c.at >= repo.created && c.at <= profile.asOf && c.at !== all[i + 1]?.at,
    )
    revisions.hidden = keys.length < 2
    if (!revisions.hidden) {
      const current = keys.findLastIndex((c) => c.at <= at)
      const scale = 24 / Math.max(1, ...keys.map((k) => k.lines))
      const points = keys.map((k, i) => [5 + (i * 160) / (keys.length - 1), 29 - k.lines * scale])
      revisions
        .querySelector('polyline')!
        .setAttribute('points', points.map((p) => p.join(',')).join(' '))
      const dot = revisions.querySelector('circle')!
      dot.setAttribute('cx', String(points[current]?.[0] ?? -10))
      dot.setAttribute('cy', String(points[current]?.[1] ?? 0))
      for (const [name, index] of [
        ['older', current - 1],
        ['newer', current + 1],
      ] as const) {
        const control = button(name)
        control.disabled = !keys[index]
        control.onclick = () => {
          togglePlay(false)
          surveyAt(clock.position(keys[index].at))
          view.focus(lot)
          reportControls()
        }
      }
    }
    const source = el<HTMLAnchorElement>('[data-surface="source"]')
    source.hidden = !state.url
    if (state.url) source.href = state.url
    else source.removeAttribute('href')
  }
  function select(lot?: Lot) {
    if (!lot) {
      show()
      return
    }
    selected = lot
    view.focus(lot)
    show(detail)
    showDetail(lot)
    unhover()
    reportControls()
    el('.surf-close').focus({ preventScroll: true })
  }
  function list() {
    const filter = search.value.toLowerCase().trim()
    const rows = document.createDocumentFragment()
    for (const lot of active) {
      const file = lot.file
      if (!file.path.toLowerCase().includes(filter)) continue
      const state = fileAt(file, at)!
      const row = document.createElement('button')
      row.className = 'surf-pick'
      const name = document.createElement('span'),
        size = document.createElement('small')
      name.textContent = file.path
      size.textContent = markers
        ? month(state.at, true)
        : count(state.lines, state.estimated ?? file.estimated)
      row.append(name, size)
      row.onclick = () => select(lot)
      rows.append(row)
    }
    if (!rows.childElementCount)
      rows.append(active.length ? 'No matches' : 'No ' + term + 's at this date')
    el('.surf-list').replaceChildren(rows)
  }
  function showGuide() {
    el('.surf-help').textContent = flat
      ? 'Drag to pan, scroll or pinch to zoom. Select a block or search the list.'
      : 'Drag or use arrows to orbit. Scroll or pinch to zoom. Shift-drag or use WASD to pan. Q and E change altitude. Walk explores the streets. R resets the view.'
    el('.surf-legend').textContent = markers
      ? 'Source data unavailable. Each tower represents a recorded commit. Towers grow taller with each recorded commit on the same UTC day.'
      : 'Each building is a file. Height follows line count on a logarithmic scale, and window colors group directories. ≈ marks an estimate. Replay steps through observed changes.'
    el('.surf-activity').textContent = flat
      ? 'Select a block to inspect its history.'
      : 'Contributors walk the roads. Imports add maglev stations. Open issues bring cranes, merged pulls fly in, and releases launch ships. Dormant cities dim and become overgrown.'
    const history = repo.history
    const people = new Set(
      history?.commits.filter((c) => c.date <= at && c.author).map((c) => c.author),
    )
    const issuesNow = city.issues.filter((i) => i.at <= at && (!i.closed || at < i.closed))
    el('.surf-counts').textContent = [
      plural(people.size, 'contributor'),
      plural(issuesNow.length, 'open issue'),
      plural(
        history?.pulls.filter((p) => p.merged && p.closed && p.closed <= at).length ?? 0,
        'merged pull',
      ),
      plural(history?.releases.filter((r) => r.at <= at).length ?? 0, 'release'),
    ].join(' · ')
    el('.surf-coverage').textContent = [
      demo
        ? 'Fictional offline demo.'
        : markers
          ? 'Commit projection.'
          : city.mode === 'live'
            ? 'Live public survey.'
            : 'Public snapshot.',
      month(city.asOf, true) + '.',
      ...city.gaps,
    ].join(' ')
    const imports = city.dependencies.length
      ? 'Imports at survey time · ' + city.dependencies.join(', ')
      : ''
    const issues = el('.surf-issues')
    issues.replaceChildren(imports)
    for (const issue of issuesNow.filter((i) => i.url)) {
      const link = document.createElement('a')
      link.href = issue.url
      link.target = '_blank'
      link.rel = 'noopener noreferrer'
      link.textContent = 'Open issue #' + issue.number + ' ↗'
      issues.append(link)
    }
  }
  function surveyAt(value: number) {
    progress = clamp(value, 0, 1)
    at = clock.time(progress)
    slider.value = String(progress * 10000)
    slider.style.setProperty('--pos', progress * 100 + '%')
    date.textContent = month(at, true)
    date.dateTime = new Date(at).toISOString()
    slider.setAttribute('aria-valuetext', date.textContent)
    view.survey(at)
    active = lots.filter((l) => fileAt(l.file, at))
    const districts = new Set(active.map((l) => l.file.directory)).size
    const dormant = activity(repo, at).dormant
    const info = [
      flat ? '2D map' : '',
      demo ? 'Offline demo' : '',
      markers ? 'Projection' : '',
      plural(active.length, term),
      markers ? '' : plural(districts, 'district'),
      dormant ? 'Dormant' : '',
    ]
    el('.surf-stats').textContent = info.filter(Boolean).join(' · ')
    message.hidden = active.length > 0
    if (!active.length)
      message.textContent = lots.length
        ? 'No ' + term + 's at this date. Move forward in history.'
        : 'No file or commit history available.'
    walk.disabled = !active.length
    if (!active.length && view.walking) {
      view.reset()
      reportControls()
    }
    if (!catalog.hidden) list()
    if (!guide.hidden) showGuide()
    if (selected) showDetail(selected)
    unhover()
  }
  function togglePlay(yes: boolean) {
    playing = yes
    if (yes && progress >= 0.9999) {
      if (selected || view.walking) {
        view.reset()
        reportControls()
      }
      surveyAt(0)
    }
    play.innerHTML = svg(yes ? Pause : Play)
    play.setAttribute('aria-label', yes ? 'Pause city history' : 'Play city history')
  }
  function unhover() {
    hover = undefined
    tip.hidden = true
    view.invalidate()
    canvas.style.cursor = ''
  }
  function leave() {
    if (leaving) return
    leaving = true
    root.classList.add('surf-leaving')
    view.leave()
  }
  button('exit').onclick = leave
  el('.surf-close').onclick = () => show()
  button('reset').onclick = () => {
    show()
    view.reset()
    reportControls()
  }
  files.onclick = () => {
    if (!catalog.hidden) {
      show()
      return
    }
    show(catalog)
    list()
    search.focus({ preventScroll: true })
  }
  help.onclick = () => {
    if (!guide.hidden) show()
    else {
      show(guide)
      showGuide()
    }
  }
  search.oninput = list
  walk.onclick = () => {
    show()
    view.street()
    reportControls()
  }
  fly.onclick = () => {
    if (view.walking) view.reset()
    view.fly = !view.fly
    reportControls()
  }
  play.onclick = () => togglePlay(!playing)
  slider.oninput = () => {
    togglePlay(false)
    surveyAt(slider.valueAsNumber / 10000)
  }

  const held = new Map<number, { x: number; y: number }>()
  let dragged = false
  const pinch = () => {
    const [a, b] = [...held.values()]
    return Math.hypot(a.x - b.x, a.y - b.y)
  }
  const manual = () => {
    if (view.fly) {
      view.fly = false
      reportControls()
    }
  }
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId)
    held.set(e.pointerId, { x: e.clientX, y: e.clientY })
    dragged = held.size > 1 || e.button !== 0
    unhover()
  }
  canvas.onpointermove = (e) => {
    const point = held.get(e.pointerId)
    if (point) {
      const dx = e.clientX - point.x,
        dy = e.clientY - point.y
      if (!dragged && Math.hypot(dx, dy) < 4) return
      dragged = true
      manual()
      const prev = held.size === 2 ? pinch() : 0
      point.x = e.clientX
      point.y = e.clientY
      if (prev > 0) view.zoom((prev - pinch()) * 5)
      view.drag(dx, dy, e.shiftKey || e.buttons === 2 || held.size > 1)
      return
    }
    if (e.pointerType !== 'mouse' || !view.ready) return
    const lot = view.pick(e.clientX, e.clientY)
    if (!lot) {
      if (hover) unhover()
      return
    }
    hover = lot
    view.invalidate()
    tip.hidden = false
    tip.textContent = lot.file.path.split('/').pop()!
    tip.style.left = Math.min(e.clientX + 15, innerWidth - tip.offsetWidth - 12) + 'px'
    tip.style.top = Math.max(6, e.clientY - 39) + 'px'
    canvas.style.cursor = 'pointer'
  }
  canvas.onpointerup = (e) => {
    held.delete(e.pointerId)
    if (!dragged && view.ready) select(view.pick(e.clientX, e.clientY))
  }
  canvas.onpointercancel = (e) => held.delete(e.pointerId)
  canvas.onpointerleave = unhover
  canvas.oncontextmenu = (e) => e.preventDefault()
  canvas.onwheel = (e) => {
    e.preventDefault()
    manual()
    view.zoom(e.deltaY * (e.deltaMode === 1 ? 18 : 1))
  }
  for (const arrow of root.querySelectorAll<HTMLButtonElement>('.surf-pad button')) {
    const key = arrow.dataset.key!
    arrow.onpointerdown = (e) => {
      arrow.setPointerCapture(e.pointerId)
      view.key(key, true)
    }
    arrow.onlostpointercapture = () => view.key(key, false)
  }
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || leaving) return
      if (e.key === 'Escape') {
        e.preventDefault()
        if (!panel.hidden) show()
        else leave()
        return
      }
      const key = e.key.toLowerCase()
      if (e.target instanceof HTMLInputElement || panel.contains(e.target as Node)) return
      if (key === 'r') button('reset').click()
      if (key === ' ' && e.target === canvas) {
        e.preventDefault()
        play.click()
      }
      if (
        [
          'w',
          'a',
          's',
          'd',
          'q',
          'e',
          '+',
          '=',
          '-',
          'arrowup',
          'arrowdown',
          'arrowleft',
          'arrowright',
          'shift',
        ].includes(key)
      ) {
        e.preventDefault()
        manual()
        view.key(key, true)
      }
    },
    signalOpts,
  )
  document.addEventListener('keyup', (e) => view.key(e.key.toLowerCase(), false), signalOpts)
  window.addEventListener('blur', () => view.clear(), signalOpts)
  signal.addEventListener(
    'abort',
    () => {
      cancelAnimationFrame(raf)
      view.dispose()
    },
    { once: true },
  )
  canvas.addEventListener(
    'webglcontextlost',
    () => {
      if (!signal.aborted) onExit()
    },
    signalOpts,
  )
  function frame(ms: number) {
    if (signal.aborted) return
    if (playing && last && ms > last) {
      surveyAt(progress + Math.min(ms - last, 150) / 16000)
      if (progress >= 1) togglePlay(false)
    }
    last = ms
    view.draw(ms, selected ?? hover)
    if (!signal.aborted) raf = requestAnimationFrame(frame)
  }
  reportControls()
  surveyAt(progress)
  frame(performance.now())
}
