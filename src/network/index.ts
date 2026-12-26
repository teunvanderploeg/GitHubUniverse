import {
  ArrowLeft,
  ArrowUpRight,
  Building2,
  UserRound,
  ChevronLeft,
  ChevronRight,
  GitFork,
  Orbit,
  Radar,
  Search,
  Users,
  createElement,
  type IconNode,
} from 'lucide'
import { Quota, type Get } from '../data'
import { HOME, month, type Profile } from '../model'
import {
  connections,
  kinds,
  matches,
  provenance,
  surveyPublic,
  type Filter,
  type Neighbor,
  type Survey,
} from './graph'
import { hue, Starfield } from './starfield'
import './network.css'
export { watchLive, type LiveEvent, type WatchOptions } from './live'

export type NetworkOptions = {
  root: HTMLElement
  profile: Profile
  signal: AbortSignal
  get: Get
  motion: boolean
  onExit: () => void
  onTravel: (login: string) => void
}

const surveys = new Map<string, Survey>()
const icon = (node: IconNode) => createElement(node, { 'aria-hidden': 'true' }).outerHTML
const palette = ['#ffc177', '#80f6dc', '#8dbeff', '#d8adff']
const sum = (n: Neighbor) => n.contributions.reduce((count, row) => count + row.count, 0)
const plural = (n: number, s: string, many = s + 's') =>
  n.toLocaleString('en-US') + ' ' + (n === 1 ? s : many)
const historyCount = (p: Profile) => p.repos.reduce((n, r) => n + Number(!!r.history), 0)
let lastHop: { from: string; to: string } | undefined

export function network(options: NetworkOptions) {
  const { root, profile: p, signal, get, motion, onExit, onTravel } = options
  if (signal.aborted) return
  const demo = p.mode === 'demo'
  const snapshot = p.mode === 'snapshot' && p.login === HOME
  const elem = document.createElement('section')
  elem.className = 'net'
  elem.dataset.network = ''
  elem.setAttribute('aria-label', 'Connected systems')
  elem.innerHTML = `
    <div class="net-head">
      <button data-net-exit class="net-back" aria-label="Return to galaxy">${icon(ArrowLeft)} <span>Galaxy</span></button>
      <h2>Connected systems</h2>
      <button data-net-scan class="net-scan" title="Check public members and forks with up to 8 anonymous GitHub requests" hidden>${icon(Radar)} <span>Scan GitHub</span></button>
    </div>
    <div class="net-main">
      <div class="net-left">
        <div class="net-filters" role="group" aria-label="Connection types"></div>
        <div class="net-chart" role="group" aria-label="Neighboring systems">
          <canvas aria-hidden="true"></canvas>
          <div class="net-center"></div>
          <div class="net-nodes"></div>
        </div>
        <div class="net-pages">
          <button data-net-prev aria-label="Previous systems">${icon(ChevronLeft)}</button>
          <span data-net-page></span>
          <button data-net-next aria-label="Next systems">${icon(ChevronRight)}</button>
        </div>
      </div>
      <section class="net-info" aria-label="Selected connection">
        <label class="net-find">${icon(Search)}<input data-net-search type="search" autocomplete="off" placeholder="Find a person or repository" aria-label="Search connections" /></label>
        <div class="net-inspect"></div>
        <button data-net-travel class="net-travel">${icon(Orbit)}<span></span></button>
        <button class="net-return" hidden></button>
      </section>
    </div>
    <div class="net-foot"><span data-net-status role="status"></span></div>
  `
  root.append(elem)
  const q = <T extends HTMLElement = HTMLElement>(selector: string) =>
    elem.querySelector<T>(selector)!
  const chart = q('.net-chart'),
    center = q('.net-center'),
    nodes = q('.net-nodes')
  const field = new Starfield(q<HTMLCanvasElement>('canvas'))
  const status = q('[data-net-status]'),
    info = q('.net-inspect')
  const exit = q<HTMLButtonElement>('[data-net-exit]')
  const scan = q<HTMLButtonElement>('[data-net-scan]')
  const travel = q<HTMLButtonElement>('[data-net-travel]')
  const previous = q<HTMLButtonElement>('[data-net-prev]'),
    next = q<HTMLButtonElement>('[data-net-next]')
  const query = q<HTMLInputElement>('[data-net-search]')
  const back = q<HTMLButtonElement>('.net-return')
  const key = p.login.toLowerCase()
  const cached = surveys.get(key)
  let survey =
    cached && p.mode === 'live' && Date.now() - cached.asOf < 1800000 ? cached : undefined
  let peers = connections(p, survey)
  let filter: Filter = 'All'
  let scanning = false,
    page = 0,
    limit = 8,
    refreshCount = historyCount(p)
  let current: Neighbor | undefined,
    visible: Neighbor[] = []
  let raf = 0,
    t = 0,
    last = 0,
    warpStart = 0,
    destination = '',
    busy = false
  center.textContent = '@' + p.login
  scan.hidden = p.mode !== 'live'
  function coverage(note = '') {
    const description = demo
      ? 'Offline demo · fictional connections'
      : snapshot
        ? 'Snapshot · ' + month(p.asOf, true)
        : 'Public history'
    const facts = survey
      ? ' · ' +
        plural(survey.branches.length, 'fork link') +
        (survey.limited ? ' · Partial scan' : '')
      : ''
    status.textContent =
      note ||
      description +
        ' · ' +
        refreshCount +
        ' of ' +
        p.repos.length +
        ' histories loaded' +
        (p.more ? ' · More repositories available' : '') +
        facts
  }
  function evidence(label: string, detail: string, href: string, type: IconNode) {
    const row = document.createElement(demo ? 'div' : 'a')
    row.className = 'net-evidence'
    if (row instanceof HTMLAnchorElement) {
      row.href = 'https://github.com/' + href
      row.target = '_blank'
      row.rel = 'noopener noreferrer'
    }
    const text = document.createElement('span')
    const name = document.createElement('strong')
    name.textContent = label
    text.append(name, document.createTextNode(detail))
    row.append(createElement(type, { 'aria-hidden': 'true' }), text)
    if (!demo) row.append(createElement(ArrowUpRight, { 'aria-hidden': 'true' }))
    info.append(row)
  }
  function inspect() {
    const n = current
    info.replaceChildren()
    travel.hidden = !n
    if (!n) {
      const title = document.createElement('h3')
      title.textContent = peers.length ? 'No matching systems' : 'No linked accounts yet'
      const text = document.createElement('p')
      text.textContent = peers.length
        ? 'Try a different filter or search.'
        : p.mode === 'live'
          ? 'Scan GitHub for public organizations and forks, or open repositories in the galaxy to load more authors.'
          : 'No public connections were found in this history.'
      info.append(title, text)
      return
    }
    for (const node of nodes.querySelectorAll<HTMLButtonElement>('[data-net-star]')) {
      node.setAttribute('aria-pressed', String(node.dataset.netStar === n.login))
    }
    elem.style.setProperty('--net-color', hue(n))
    const label = document.createElement('div')
    label.className = 'net-provenance'
    label.textContent = provenance(n)
    const title = document.createElement('h3')
    title.textContent = '@' + n.login
    const details = document.createElement('p')
    const knownShared = n.contributions.filter((c) => c.common)
    const count = sum(n)
    const summary = []
    if (knownShared.length)
      summary.push(
        'Both accounts contributed to ' +
          plural(knownShared.length, 'original repository', 'original repositories') +
          '.',
      )
    else if (n.member)
      summary.push(
        survey?.organization
          ? 'Listed as a public member of this organization.'
          : 'This profile publicly lists membership in the organization.',
      )
    else if (n.organization) summary.push('A public fork links this profile to the organization.')
    else if (n.contributions.length && !n.contributions.some((c) => !c.inherited))
      summary.push('Fork history can include work that predates the fork.')
    else if (n.contributions.length) summary.push('This author appears in the loaded history.')
    else summary.push('These accounts are connected by a public fork.')
    if (count) summary.push(plural(count, 'commit') + ' by @' + n.login + '.')
    details.textContent = summary.join(' ')
    info.append(label, title, details)
    if (n.member)
      evidence(
        survey?.organization ? p.login : n.login,
        'Public membership',
        'orgs/' + encodeURIComponent(survey?.organization ? p.login : n.login) + '/people',
        Users,
      )
    for (const b of n.branches) {
      evidence(
        b.owner + '/' + b.project,
        b.direction === 'parent' ? 'Upstream of ' + b.repo : 'Fork of ' + b.repo,
        encodeURIComponent(b.owner) + '/' + encodeURIComponent(b.project),
        GitFork,
      )
    }
    for (const c of n.contributions) {
      const type = c.inherited ? 'Fork history' : c.common ? 'Both accounts' : 'Commit author'
      evidence(
        c.repo,
        type + ' · ' + plural(c.count, 'commit'),
        encodeURIComponent(p.login) +
          '/' +
          encodeURIComponent(c.repo) +
          '/commit/' +
          encodeURIComponent(c.sha),
        Users,
      )
    }
    if (!demo)
      evidence(
        '@' + n.login,
        n.organization ? 'View organization on GitHub' : 'View profile on GitHub',
        encodeURIComponent(n.login),
        n.organization ? Building2 : UserRound,
      )
    q('[data-net-travel] span').textContent = demo
      ? 'Offline demo only'
      : n.organization
        ? 'Visit organization'
        : 'Travel to @' + n.login
    travel.disabled = demo
    info.scrollTop = 0
  }
  function draw() {
    const { marks, center: origin } = field.arrange(chart.clientWidth, chart.clientHeight, visible)
    const place = (el: HTMLElement, x: number, y: number) => {
      el.style.left = x + 'px'
      el.style.top = y + 'px'
    }
    place(center, origin.x, origin.y)
    nodes.replaceChildren()
    for (const m of marks) {
      const b = document.createElement('button')
      b.dataset.netStar = m.node.login
      b.title = '@' + m.node.login
      b.style.setProperty('--star', hue(m.node))
      b.style.setProperty('--star-gap', Math.round(m.size * 0.83 + 4) + 'px')
      b.setAttribute('aria-label', 'Inspect @' + m.node.login)
      b.onclick = () => {
        current = m.node
        inspect()
        field.draw(t, current)
      }
      const name = document.createElement('span')
      name.textContent = '@' + m.node.login
      b.append(name)
      place(b, m.x, m.y)
      nodes.append(b)
    }
    inspect()
    field.draw(t, current)
  }

  function display(reset = false) {
    const compact = chart.clientWidth < 540 || chart.clientHeight < 355
    limit = compact
      ? chart.clientHeight < 250 || chart.clientWidth < 340
        ? 4
        : 6
      : chart.clientWidth < 750 || chart.clientHeight < 455
        ? 8
        : 10
    const filtered = peers.filter((n) => matches(n, filter, query.value))
    const pages = Math.max(1, Math.ceil(filtered.length / limit))
    if (reset) page = 0
    page = Math.max(0, Math.min(pages - 1, page))
    visible = filtered.slice(page * limit, (page + 1) * limit)
    current = visible.find((n) => n.login === current?.login) ?? visible[0]
    q('[data-net-page]').textContent =
      (filtered.length > limit
        ? page * limit + 1 + '–' + (page * limit + visible.length) + ' of '
        : '') + plural(filtered.length, 'system')
    previous.disabled = !page
    next.disabled = page + 1 >= pages
    previous.hidden = next.hidden = pages === 1
    for (const b of q('.net-filters').querySelectorAll('button'))
      b.setAttribute('aria-pressed', String(b.dataset.netFilter === filter))
    draw()
  }
  function update() {
    peers = connections(p, survey)
    refreshCount = historyCount(p)
    display()
    coverage()
  }
  for (const [i, name] of kinds.entries()) {
    if (demo && i > 1) continue
    const b = document.createElement('button')
    b.style.setProperty('--key', palette[i])
    b.dataset.netFilter = name
    b.textContent = name
    b.onclick = () => {
      filter = name
      display(true)
    }
    q('.net-filters').append(b)
  }
  previous.onclick = () => {
    page--
    display()
  }
  next.onclick = () => {
    page++
    display()
  }
  query.oninput = () => display(true)
  exit.onclick = onExit
  scan.onclick = async () => {
    if (scan.disabled || signal.aborted || busy || p.mode !== 'live') return
    scanning = scan.disabled = true
    coverage('Loading public memberships and fork links…')
    try {
      const data = await surveyPublic(p, get, signal)
      if (signal.aborted || busy) return
      survey = data
      surveys.set(key, data)
      if (surveys.size > 10) surveys.delete(surveys.keys().next().value!)
      update()
      q('[data-net-scan] span').textContent = 'Scan complete'
    } catch (error) {
      if (signal.aborted) return
      coverage(
        error instanceof Quota
          ? 'GitHub rate limit reached. The loaded connections are still available.'
          : 'GitHub is unavailable. Showing loaded connections.',
      )
      scan.disabled = false
    } finally {
      scanning = false
    }
  }
  if (survey) {
    scan.disabled = true
    q('[data-net-scan] span').textContent = 'Scan complete'
  }
  if (snapshot)
    void fetch('./network/' + HOME + '.json', { signal, credentials: 'omit' })
      .then(async (response) => {
        if (!response.ok) throw new Error('No bundled relationships')
        const data: Survey = await response.json()
        if (signal.aborted || busy) return
        survey = data
        update()
      })
      .catch(() => {
        if (!signal.aborted)
          coverage('Fork links are unavailable. Showing authors from the loaded snapshot.')
      })

  function arrive() {
    if (signal.aborted) return
    lastHop = { from: p.login, to: destination.toLowerCase() }
    onTravel(destination)
  }
  function jump(login: string) {
    if (signal.aborted || busy || demo) return
    busy = true
    destination = login
    coverage('Traveling to @' + login + '…')
    if (!motion || !current || login !== current.login) {
      arrive()
      return
    }
    q('.net-main').inert = true
    exit.focus({ preventScroll: true })
    field.launch(elem.getBoundingClientRect())
    warpStart = performance.now()
    elem.classList.add('net-flying')
  }
  travel.onclick = () => {
    if (current) jump(current.login)
  }
  if (lastHop?.to === key && !demo) {
    const login = lastHop.from
    back.hidden = false
    back.textContent = 'Return to @' + login
    back.onclick = () => jump(login)
  }
  elem.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      if (query.value && e.target === query) {
        query.value = ''
        display(true)
      } else onExit()
      return
    }
    if (e.target === query || !current || busy) return
    const step =
      e.key === 'ArrowRight' || e.key === 'ArrowDown'
        ? 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
          ? -1
          : 0
    if (!step) return
    e.preventDefault()
    const index = visible.indexOf(current) + step
    if (index >= visible.length && !next.disabled) {
      page++
      display()
    } else if (index < 0 && !previous.disabled) {
      page--
      display()
      current = visible.at(-1)
    } else current = visible[(index + visible.length) % visible.length]
    inspect()
    field.draw(t, current)
    nodes.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true })
  })
  function animate(now: number) {
    if (signal.aborted) return
    const jump = warpStart ? Math.max(0, (now - warpStart) / 940) : 0
    if (jump >= 1) {
      arrive()
      return
    }
    if (!document.hidden && (now - last > 32 || jump)) {
      t += Math.min(0.11, (now - last) / 1000)
      last = now
      field.draw(t, current, jump)
    }
    raf = requestAnimationFrame(animate)
  }
  const resize = new ResizeObserver(() => {
    if (!signal.aborted && !busy) display()
  })
  resize.observe(chart)
  display()
  coverage()
  if (motion) raf = requestAnimationFrame(animate)
  const refresh =
    p.mode === 'live'
      ? setInterval(() => {
          if (!busy && !scanning && historyCount(p) !== refreshCount) update()
        }, 2000)
      : undefined
  exit.focus({ preventScroll: true })
  signal.addEventListener(
    'abort',
    () => {
      cancelAnimationFrame(raf)
      clearInterval(refresh)
      resize.disconnect()
      elem.remove()
    },
    { once: true },
  )
}
