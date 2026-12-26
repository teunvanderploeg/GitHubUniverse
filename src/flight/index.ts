import './flight.css'
import * as T from 'three'
import {
  ArrowLeft,
  ChevronDown,
  createElement,
  Crosshair,
  Eye,
  Keyboard,
  LocateFixed,
  Navigation,
  PlaneLanding,
  Rocket,
  Telescope,
  X,
  Zap,
} from 'lucide'
import type { Profile, Repo } from '../model'
import { biome } from '../palette'
import { Pilot, detailRange, stick, system, type World } from './navigation'
import { chart } from './chart'
import { design } from './ship'
import { Space } from './space'

type Options = {
  root: HTMLElement
  profile: Profile
  repo?: Repo
  at: number
  motion: boolean
  flat: boolean
  signal: AbortSignal
  onExit: () => void
  onLand: (repo: Repo) => void
  onVisit: (repo: Repo) => void
}
type View = {
  draw: (dt: number, cockpit: boolean, cameraScale: number) => void
  dispose: () => void
  resize: (w: number, h: number) => void
}
const { clamp } = T.MathUtils
const icon = (node: typeof Rocket) => createElement(node, { 'aria-hidden': 'true' }).outerHTML
const markup = `
  <canvas class="f-space" aria-label="Flight view. Click a planet to fly to it or hold W and move the pointer to steer."></canvas>
  <div class="f-helm" hidden><i></i></div>
  <div class="f-tags"></div>
  <div class="f-spark"></div>
  <div class="f-top">
    <button data-fly="exit" aria-label="Exit flight">${icon(ArrowLeft)}<span>Exit flight</span></button>
    <div class="f-select">
      ${icon(LocateFixed)}
      <select aria-label="Flight destination" data-fly="target"></select>
      ${icon(ChevronDown)}
    </div>
    <div class="f-options">
      <button data-fly="camera" aria-label="Switch to cockpit">${icon(Eye)}<span>Cockpit</span></button>
      <button data-fly="help" aria-label="Flight controls">${icon(Keyboard)}<span>Controls</span></button>
    </div>
  </div>

  <svg class="f-sight" viewBox="0 0 94 44" aria-hidden="true">
    <path d="M1 22H24l6 7h8M93 22H70l-6 7h-8M47 4V14" fill="none" stroke="currentColor" stroke-width="1.5"/>
    <circle cx="47" cy="22" r="2" fill="currentColor"/>
  </svg>
  <div class="f-lock" aria-hidden="true">
    <svg viewBox="0 0 100 100" fill="none">
      <circle cx="50" cy="50" r="48" stroke="currentColor" stroke-opacity=".16" stroke-width=".34"/>
      <circle cx="50" cy="50" r="48" stroke="currentColor" stroke-width=".56" pathLength="100" stroke-dasharray="4.3 20.7" stroke-dashoffset="2.15"/>
    </svg>
  </div>
  <div class="f-arrow" aria-hidden="true">${icon(Navigation)}</div>
  <div class="f-base">
    <div class="f-gauge">
      <div class="f-status"><span class="f-id"></span><span class="f-mode" role="status"></span></div>
      <div class="f-amount"><strong class="f-speed">0</strong><small>km/s</small></div>
      <div class="f-meter"><div></div></div>
    </div>
    <div class="f-mid">
      <div class="f-actions">
        <button data-fly="pilot">${icon(Crosshair)}<span>Autopilot</span></button>
        <button data-fly="jump" title="Hyperspace jump">${icon(Zap)}<span>Jump</span></button>
        <button data-fly="land">${icon(PlaneLanding)}<span>Land</span></button>
      </div>
      <div class="f-keys"></div>
    </div>
    <div class="f-destination">
      <div class="f-caption f-target"></div>
      <div class="f-amount"><strong class="f-range"></strong><small>km</small></div>
      <button data-fly="inspect">${icon(Telescope)}Inspect</button>
    </div>
  </div>
  <div class="f-touch">
    <button data-fly="reverse">Reverse</button>
    <span>Tap a planet to fly</span>
    <button data-fly="forward">${icon(Rocket)}Thrust</button>
  </div>
  <dialog class="f-help" aria-label="Flight controls">
    <div class="f-help-top"><h2>Flight controls</h2><button data-fly="close" aria-label="Close controls">${icon(X)}</button></div>
    <p>Pick a planet or its name to fly into orbit. Tap open space to turn. Hold W and move the pointer to steer, or hold on the sky to fly. Return to the center to level out.</p>
    <dl>
      <dt>Thrust and reverse</dt><dd>W / S</dd>
      <dt>Turn left or right</dt><dd>A / D</dd>
      <dt>Pitch up or down</dt><dd>↑ / ↓</dd>
      <dt>Boost</dt><dd>Shift + W</dd>
      <dt>Brake and cancel</dt><dd>Space</dd>
      <dt>Autopilot</dt><dd>P</dd>
      <dt>Hyperspace jump</dt><dd>H</dd>
      <dt>Approach and land</dt><dd>L</dd>
      <dt>Switch camera</dt><dd>C</dd>
      <dt>Exit flight</dt><dd>Esc</dd>
    </dl>
    <p>On touchscreens, hold Thrust to boost. Distances use a fictional scale.</p><button data-fly="resume">Resume flight</button>
  </dialog>
`

export async function fly(options: Options): Promise<void> {
  const { root, profile, at, signal, motion } = options
  if (signal.aborted) return
  const screen = document.createElement('section')
  screen.setAttribute('aria-label', 'Spaceflight')
  screen.className = 'voyage'
  screen.innerHTML = markup
  root.append(screen)
  const find = <T extends HTMLElement = HTMLElement>(selector: string) =>
    screen.querySelector<T>(selector)!
  const button = (key: string) => find<HTMLButtonElement>('[data-fly="' + key + '"]')
  const worlds = system(profile.repos, at)
  if (!worlds.length) {
    screen.innerHTML =
      '<div class="f-empty"><h2>No planets at this date</h2><button data-fly="exit">Exit flight</button></div>'
    button('exit').onclick = options.onExit
    window.addEventListener(
      'keydown',
      (event) => {
        if (event.key === 'Escape') options.onExit()
      },
      { signal },
    )
    signal.addEventListener('abort', () => screen.remove(), { once: true })
    return
  }
  const pilot = new Pilot(worlds, motion, options.repo)
  const camera = new T.PerspectiveCamera(54, 1, 0.04, 6000)
  let canvas = find<HTMLCanvasElement>('canvas')
  let view: View
  let flat = options.flat
  if (flat) view = chart(canvas, camera, pilot, profile.login)
  else
    try {
      view = new Space(canvas, camera, pilot, profile.login, at)
    } catch {
      const copy = canvas.cloneNode() as HTMLCanvasElement
      canvas.replaceWith(copy)
      canvas = copy
      flat = true
      view = chart(canvas, camera, pilot, profile.login)
    }
  const picker = find<HTMLSelectElement>('select')
  const lock = find('.f-lock'),
    arrow = find('.f-arrow'),
    tags = find('.f-tags'),
    mode = find('.f-mode')
  const speed = find('.f-speed'),
    range = find('.f-range'),
    meter = find('.f-meter div'),
    flash = find('.f-spark')
  const help = find<HTMLDialogElement>('.f-help')
  const callsign = 'GU–' + design(profile.login).id
  const shipId = find('.f-id')
  shipId.textContent = callsign + (flat ? ' · 2D' : '')
  const destination = find('.f-target')
  const keys = new Set<string>()
  let thrustStarted = 0
  let cockpit = false,
    w = 0,
    h = 0,
    frame = 0,
    last = 0,
    done = false
  const buttons = Array.from({ length: 6 }, () => {
    const b = document.createElement('button')
    tags.append(b)
    return b
  })
  function end(fn: () => void) {
    if (!done) {
      done = true
      keys.clear()
      fn()
    }
  }
  function select(world: World) {
    pilot.flyTo(world)
    updateTarget()
  }
  function updateTarget() {
    const repo = pilot.target.repo
    picker.value = repo.name
    destination.textContent = repo.name
    destination.title = repo.name
    screen.style.setProperty('--hull', biome(repo.language).tint)
    screen.dataset.destination = repo.name
  }
  for (const world of worlds) picker.add(new Option(world.repo.name, world.repo.name))
  updateTarget()
  picker.onchange = () => {
    select(worlds[picker.selectedIndex])
    picker.blur()
  }
  function toggleCamera() {
    cockpit = !cockpit
    button('camera').querySelector('span')!.textContent = cockpit ? 'Chase' : 'Cockpit'
    button('camera').setAttribute(
      'aria-label',
      cockpit ? 'Switch to chase camera' : 'Switch to cockpit',
    )
    screen.dataset.camera = cockpit ? 'cockpit' : 'chase'
  }
  screen.dataset.camera = 'chase'
  button('camera').onclick = toggleCamera
  button('pilot').onclick = () => pilot.autopilot()
  button('jump').onclick = () => pilot.jump()
  button('land').onclick = () => pilot.land()
  button('inspect').onclick = () => end(() => options.onVisit(pilot.target.repo))
  button('exit').onclick = () => end(options.onExit)
  button('help').onclick = () => {
    releaseControls()
    help.showModal()
  }
  button('close').onclick = button('resume').onclick = () => help.close()
  for (const [which, key] of [
    ['forward', 'KeyW'],
    ['reverse', 'KeyS'],
  ]) {
    const b = button(which)
    b.onpointerdown = (e) => {
      e.preventDefault()
      b.setPointerCapture(e.pointerId)
      keys.add(key)
      if (which === 'forward') thrustStarted = performance.now()
    }
    b.onlostpointercapture =
      b.onpointerup =
      b.onpointercancel =
        () => {
          keys.delete(key)
          if (which === 'forward') thrustStarted = 0
        }
  }
  const action: Record<string, string> = {
    KeyC: 'camera',
    KeyH: 'jump',
    KeyL: 'land',
    KeyP: 'pilot',
    Escape: 'exit',
    KeyF: 'help',
  }
  const valid = new Set([
    'ArrowLeft',
    'ArrowRight',
    'ArrowUp',
    'ArrowDown',
    'KeyW',
    'KeyS',
    'KeyA',
    'KeyD',
    'ShiftLeft',
    'ShiftRight',
    'Space',
  ])
  window.addEventListener(
    'keydown',
    (e) => {
      if (help.open || done || e.target === picker || e.altKey || e.metaKey || e.ctrlKey) return
      if (
        e.code === 'Space' &&
        e.target instanceof HTMLButtonElement &&
        e.target.matches(':focus-visible') &&
        !pilot.transit &&
        !pilot.auto &&
        Math.abs(pilot.speed) < 0.04
      )
        return
      if (action[e.code]) {
        e.preventDefault()
        if (!e.repeat && !button(action[e.code]).disabled) button(action[e.code]).click()
      } else if (valid.has(e.code)) {
        e.preventDefault()
        if (!e.repeat && !contact && (e.code === 'KeyW' || e.code === 'KeyS')) pointer = undefined
        keys.add(e.code)
      }
    },
    { signal },
  )
  window.addEventListener('keyup', (e) => keys.delete(e.code), { signal })
  const helm = find('.f-helm')
  let contact:
    { id: number; start: number; x: number; y: number; touch: boolean; held: boolean } | undefined
  let pointer: { x: number; y: number } | undefined
  function releaseControls() {
    keys.clear()
    thrustStarted = 0
    contact = pointer = undefined
    helm.hidden = true
  }
  window.addEventListener('blur', releaseControls, { signal })
  document.addEventListener('visibilitychange', releaseControls, { signal })
  const ray = new T.Raycaster()
  const sphere = new T.Sphere()
  const aim = new T.Vector2()
  function pick(x: number, y: number) {
    aim.set((2 * x) / w - 1, 1 - (2 * y) / h)
    ray.setFromCamera(aim, camera)
    let nearest = Infinity
    let destination: World | undefined
    for (const world of worlds) {
      if (
        world !== pilot.target &&
        world.center.distanceToSquared(camera.position) > detailRange ** 2
      )
        continue
      sphere.set(world.center, world.radius)
      if (!ray.ray.intersectSphere(sphere, point)) continue
      const d = camera.position.distanceToSquared(point)
      if (d < nearest) {
        nearest = d
        destination = world
      }
    }
    return destination
  }
  function bindSky() {
    canvas.onpointerdown = (e) => {
      if (contact || e.button !== 0 || pilot.transit) return
      canvas.setPointerCapture(e.pointerId)
      pointer = { x: e.clientX, y: e.clientY }
      contact = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        touch: e.pointerType === 'touch',
        start: performance.now(),
        held: false,
      }
    }
    // Keep the stick engaged across floating labels and the flight instruments.
    screen.onpointermove = (e) => {
      if (contact && contact.id !== e.pointerId) return
      if (!contact && e.pointerType === 'touch') return
      pointer = { x: e.clientX, y: e.clientY }
      if (contact && Math.hypot(e.clientX - contact.x, e.clientY - contact.y) > 8)
        contact.held = true
      if (!contact && e.target === canvas && !pilot.transit)
        canvas.style.cursor = pick(e.clientX, e.clientY) ? 'pointer' : 'crosshair'
    }
    canvas.onpointerup = (e) => {
      if (contact?.id !== e.pointerId) return
      const tap = !contact.held
      contact = pointer = undefined
      if (!tap || pilot.transit) return
      const target = pick(e.clientX, e.clientY)
      if (target) select(target)
      else {
        const dir = ray.ray.direction
        pilot.steer(
          Math.atan2(dir.x, -dir.z) - pilot.yaw,
          Math.asin(clamp(dir.y, -1, 1)) - pilot.pitch,
        )
      }
    }
    screen.onpointerleave = () => {
      if (!contact) pointer = undefined
    }
    canvas.onpointercancel = canvas.onlostpointercapture = (e) => {
      if (contact?.id === e.pointerId) contact = pointer = undefined
    }
  }
  bindSky()
  if (!flat) {
    canvas.addEventListener(
      'webglcontextlost',
      () => {
        releaseControls()
        const copy = canvas.cloneNode() as HTMLCanvasElement
        canvas.replaceWith(copy)
        canvas = copy
        bindSky()
        flat = true
        view.dispose()
        view = chart(canvas, camera, pilot, profile.login)
        shipId.textContent = callsign + ' · 2D'
        resize()
      },
      { signal, once: true },
    )
  }
  function resize() {
    w = Math.max(1, screen.clientWidth)
    h = Math.max(1, screen.clientHeight)
    camera.aspect = w / h
    view.resize(w, h)
  }
  const observer = new ResizeObserver(resize)
  observer.observe(screen)
  resize()

  const point = new T.Vector3(),
    offset = new T.Vector3()
  const transform = (el: HTMLElement, x: number, y: number) => {
    el.style.transform =
      'translate(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px) translate(-50%,-50%)'
  }
  const markers: { world: World; x: number; y: number; r: number }[] = []
  function labels() {
    const lower = h - (h <= 560 ? 90 : w < 700 ? (h < 740 ? 165 : 220) : 142),
      top = h <= 560 ? 78 : 92
    let used = 0
    markers.length = 0
    lock.hidden = true
    arrow.hidden = true
    for (const world of worlds) {
      const target = world === pilot.target
      point.copy(world.center).applyMatrix4(camera.matrixWorldInverse)
      const depth = -point.z
      const r = (world.radius * h * camera.projectionMatrix.elements[5]) / Math.max(depth * 2, 0.1)
      if (!target && (depth < 0 || r < 13 || point.lengthSq() > detailRange ** 2)) continue
      const dx =
        (point.x * h * camera.projectionMatrix.elements[5] * 0.5) / Math.max(0.001, Math.abs(depth))
      const dy =
        (-point.y * h * camera.projectionMatrix.elements[5] * 0.5) /
        Math.max(0.001, Math.abs(depth))
      const x = w / 2 + dx,
        y = h / 2 + dy
      if (depth < 0 || x < 25 || x > w - 25 || y < top || y > lower) {
        if (target) {
          const angle = Math.atan2(dy, dx)
          const limit = Math.min(
            (w * 0.41) / Math.max(0.001, Math.abs(Math.cos(angle))),
            (h * 0.2) / Math.max(0.001, Math.abs(Math.sin(angle))),
          )
          arrow.hidden = false
          const X = w / 2 + Math.cos(angle) * limit,
            Y = h / 2 + Math.sin(angle) * limit
          arrow.style.transform =
            'translate(' +
            X +
            'px,' +
            Y +
            'px) translate(-50%,-50%) rotate(' +
            (angle + Math.PI * 0.25) +
            'rad)'
        }
        continue
      }
      if (target) {
        const d = Math.min(Math.max(46, r * 2.35 + 10), h * 0.88)
        lock.hidden = false
        lock.style.width = d + 'px'
        transform(lock, x, y)
      }
      markers.push({ world, x, y, r })
    }
    const placements: { x: number; y: number }[] = []
    markers.sort((a, b) =>
      a.world === pilot.target ? -1 : b.world === pilot.target ? 1 : b.r - a.r,
    )
    for (const mark of markers) {
      if (used >= (w < 700 ? 2 : 6)) break
      const { world, r, x, y } = mark
      const selected = world === pilot.target
      const below = y + r * 1.19 + 19
      const above = y - r * 1.19 - 19
      const inFrontOfShip = !cockpit && Math.abs(x - w / 2) < h * 0.36 && below > h * 0.6
      const yy = below > lower || (inFrontOfShip && above > top) ? above : below
      if (
        yy < top ||
        yy > lower ||
        x < 64 ||
        x > w - 64 ||
        (!selected &&
          markers.some(
            (other) =>
              other !== mark && other.r > r && Math.hypot(x - other.x, yy - other.y) < other.r + 10,
          )) ||
        placements.some((p) => Math.abs(p.x - x) < 155 && Math.abs(p.y - yy) < 32)
      )
        continue
      if (!cockpit && Math.abs(x - w / 2) < h * 0.34 && Math.abs(yy - h * 0.72) < h * 0.135)
        continue
      const tag = buttons[used++]
      if (tag.textContent !== world.repo.name) {
        tag.textContent = world.repo.name
        tag.setAttribute('aria-label', 'Target ' + world.repo.name)
        tag.onclick = () => select(world)
      }
      tag.style.setProperty('--dot', biome(world.repo.language).tint)
      tag.hidden = false
      tag.classList.toggle('selected', selected)
      transform(tag, x, yy)
      placements.push({ x, y: yy })
    }
    for (; used < buttons.length; used++) buttons[used].hidden = true
  }
  const held = (...codes: string[]) => Number(codes.some((key) => keys.has(key)))
  function updateHud() {
    speed.textContent = Math.round(pilot.speed).toString()
    range.textContent =
      pilot.altitude < 100
        ? pilot.altitude.toFixed(1)
        : Math.floor(pilot.altitude).toLocaleString('en-US')
    meter.style.transform = 'scaleX(' + clamp(Math.abs(pilot.speed) / 105, 0, 1) + ')'
    flash.style.opacity = String(Math.max(pilot.warp ** 5, pilot.approach ** 7))
    if (mode.textContent !== pilot.mode) {
      mode.textContent = pilot.mode
      screen.dataset.mode = pilot.mode
      button('pilot').setAttribute('aria-pressed', String(pilot.auto && !pilot.landing))
      button('pilot').querySelector('span')!.textContent =
        pilot.auto && !pilot.landing ? 'Disengage' : 'Autopilot'
      button('land').querySelector('span')!.textContent = pilot.landing
        ? 'Cancel'
        : pilot.nearby
          ? 'Land now'
          : 'Land'
      picker.disabled = button('jump').disabled = button('pilot').disabled = pilot.transit
      find('.f-keys').innerHTML = pilot.auto
        ? '<kbd>Space</kbd> to brake or steer to take over'
        : pilot.nearby
          ? 'Choose Land to explore the surface'
          : 'Click a planet to fly there or hold <kbd>W</kbd> and point to steer'
      find('.f-touch span').textContent = pilot.auto
        ? 'Tap to change course'
        : pilot.nearby
          ? 'Ready to land'
          : 'Tap a planet to fly'
    }
    labels()
  }
  let chaseYaw = pilot.yaw,
    chasePitch = pilot.pitch
  function render(now: number) {
    if (signal.aborted || done) return
    frame = requestAnimationFrame(render)
    const dt = last ? clamp((now - last) / 1000, 0, 0.4) : 1 / 60
    last = now
    if (help.open || document.hidden) return
    if (contact && now - contact.start > 230) contact.held = true
    const thrust = held('KeyW') - held('KeyS') || Number(!!contact?.held)
    const brake = !!held('Space')
    const steering = pointer && thrust && !pilot.transit && !brake
    const originX = contact?.touch ? contact.x : w / 2,
      originY = contact?.touch ? contact.y : h / 2
    const radius = contact?.touch ? 73 : Math.min(w, h) * 0.42
    const dx = steering ? pointer!.x - originX : 0,
      dy = steering ? pointer!.y - originY : 0
    const deflection = stick(dx / radius, -dy / radius)
    const command = {
      yaw: held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft') || deflection.yaw,
      pitch: held('ArrowUp') - held('ArrowDown') || deflection.pitch,
      thrust,
      boost: !!held('ShiftLeft', 'ShiftRight') || (thrustStarted > 0 && now - thrustStarted > 820),
      brake,
    }
    helm.hidden = !steering || Math.hypot(dx, dy) < radius * 0.105
    if (!helm.hidden) {
      helm.style.left = originX + 'px'
      helm.style.top = originY + 'px'
      helm.style.width = Math.hypot(dx, dy) + 'px'
      helm.style.transform = 'rotate(' + Math.atan2(dy, dx) + 'rad)'
    }
    // Break long frames into collision-safe steps without stretching transit times.
    for (let remaining = dt; remaining > 0; remaining -= 1 / 30) {
      if (pilot.step(Math.min(remaining, 1 / 30), command)) {
        end(() => options.onLand(pilot.target.repo))
        return
      }
    }
    const distance =
      (cockpit ? 0.02 : Math.max(6.7, Math.min(11.6, (4.7 * h) / w))) * (1 - pilot.approach)
    // The hull leads a short, damped camera arm. Keep the cockpit rigid and
    // snap under the warp flash so it never sweeps through an entire turn.
    const follow = cockpit || !motion || pilot.transit ? 1 : 1 - Math.exp(-12 * dt)
    const delta = pilot.yaw - chaseYaw
    chaseYaw += Math.atan2(Math.sin(delta), Math.cos(delta)) * follow
    chasePitch += (pilot.pitch - chasePitch) * follow
    camera.rotation.set(
      chasePitch + (cockpit ? 0 : 0.033) * (1 - pilot.approach),
      -chaseYaw,
      pilot.bank * (cockpit ? 0.38 : 0.23),
      'YXZ',
    )
    offset.set(0, distance * 0.203, distance).applyQuaternion(camera.quaternion)
    const cameraScale = pilot.cameraClearance(offset)
    camera.position.copy(pilot.position).addScaledVector(offset, cameraScale)
    camera.fov =
      (w < h ? 64 : 53) +
      pilot.warp * 26 +
      (motion ? Math.min(7, Math.abs(pilot.speed) * 0.075) : 0) -
      pilot.approach * 12
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    view.draw(dt, cockpit, cameraScale)
    updateHud()
  }
  signal.addEventListener(
    'abort',
    () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      if (help.open) help.close()
      view.dispose()
      screen.remove()
    },
    { once: true },
  )
  render(performance.now())
}
