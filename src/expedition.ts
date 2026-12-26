import type { Profile, Repo } from './model'
import type { Get } from './data'
import type { Stage } from './stage'
import { $, icon, notify } from './ui'
import { tour } from './tour'

type Mode = 'flight' | 'surface' | 'connections' | 'tour'
type Options = {
  profile: Profile
  repo?: Repo
  at: number
  flat: boolean
  stage: Stage
  get: (signal: AbortSignal) => Get
  hasUpdate: (name: string) => boolean
  onChange: (mode: Mode, r?: Repo) => void
  onVisit: (r: Repo, at?: number) => void
  onExit: () => void
  onTravel: (login: string) => void
}
export function expedition(mode: Mode, options: Options) {
  const { profile, at, stage, flat, onVisit, onExit, onTravel } = options
  const host = $('expedition')
  const main = document.querySelector('main')!
  const trigger = document.activeElement
  main.inert = true
  host.hidden = false
  host.focus()
  let controller: AbortController
  function leave() {
    controller.abort()
    host.replaceChildren()
    host.hidden = true
    main.inert = false
    document.body.classList.remove('screening', 'travelling')
    onExit()
    if (trigger instanceof HTMLElement && trigger.isConnected)
      trigger.focus({ preventScroll: true })
  }
  async function enter(next: Mode, repo?: Repo, fromShip = false) {
    controller?.abort()
    controller = new AbortController()
    const { signal } = controller
    const motion = stage.motion
    const root = document.createElement('div')
    root.className = 'destination'
    root.tabIndex = -1
    host.dataset.mode = next
    options.onChange(next, repo)
    const wait = document.createElement('div')
    wait.className = 'transit'
    wait.innerHTML =
      '<img width="52" height="52" alt="" src="./mark.svg"><span role="status"></span><button class="pill">Cancel</button>'
    wait.querySelector('span')!.textContent =
      next === 'surface'
        ? 'Approaching ' + repo?.name + '…'
        : next === 'flight'
          ? 'Preparing ship…'
          : 'Charting connections…'
    wait.querySelector('button')!.onclick = leave
    host.replaceChildren(root, wait)
    document.body.classList.toggle('screening', next === 'tour')
    document.body.classList.toggle('travelling', next !== 'tour')
    const visit = (r: Repo, t?: number) => {
      if (!signal.aborted) {
        leave()
        onVisit(r, t)
      }
    }
    const cancel = (e: KeyboardEvent) => {
      if (e.key === 'Escape') leave()
    }
    document.addEventListener('keydown', cancel, { signal })
    try {
      const shared = { root, profile, at, flat, signal, motion, onExit: leave }
      const get = options.get(signal)
      const descent = next === 'surface' && motion && !fromShip
      const zoom = descent
        ? main.animate(
            [
              { transform: 'scale(1)' },
              { transform: 'scale(4.5)', filter: 'brightness(1.7)', opacity: 0 },
            ],
            { duration: 840, easing: 'cubic-bezier(.45,.02,.78,.9)', fill: 'forwards' },
          )
        : undefined
      if (zoom) wait.style.animationDelay = '.85s'
      if (zoom) signal.addEventListener('abort', () => zoom.cancel(), { once: true })
      if (next === 'tour') {
        tour(root, stage, profile, signal, (r, t) => (r ? visit(r, t) : leave()))
      } else if (next === 'flight') {
        const { fly } = await import('./flight')
        if (signal.aborted) return
        await fly({
          ...shared,
          repo,
          onVisit: visit,
          onLand: (r) => {
            if (!signal.aborted) void enter('surface', r, true)
          },
        })
      } else if (next === 'surface' && repo) {
        const { land } = await import('./surface')
        if (zoom) await zoom.finished
        if (signal.aborted) return
        const source =
          profile.mode === 'snapshot' && options.hasUpdate(repo.name)
            ? { ...profile, mode: 'live' as const }
            : profile
        await land({
          ...shared,
          profile: source,
          repo,
          get,
          onExit: () => {
            if (!signal.aborted) fromShip ? void enter('flight', repo) : leave()
          },
        })
      } else {
        const { network } = await import('./network')
        if (signal.aborted) return
        await network({
          ...shared,
          get,
          onTravel: (login) => {
            if (!signal.aborted) {
              leave()
              onTravel(login)
            }
          },
        })
      }
      if (signal.aborted) return
      wait.remove()
      document.removeEventListener('keydown', cancel)
      if (!root.contains(document.activeElement)) root.focus({ preventScroll: true })
      if (motion && next !== 'tour')
        root.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420 })
    } catch (error) {
      if (signal.aborted) return
      console.warn('Could not open ' + next, error)
      leave()
      notify('Could not open this view. Try the 2D map or reload.')
    }
  }
  void enter(mode, options.repo)
}
