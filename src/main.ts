import './style.css'
import { Stage } from './stage'
import {
  HOME,
  DAY,
  replayClock,
  countAt,
  histogram,
  month,
  startOf,
  validLogin,
  year,
  type Profile,
  type Repo,
} from './model'
import { catalog, history as fetchHistory, Missing, publicGet, Quota } from './data'
import { read, save } from './cache'
import { biome } from './palette'
import { demo } from './demo'
import { Inspector } from './inspector'
import { $, dialog, esc, guide, icon, modal, notify, number } from './ui'
import { DURATION, record, videoType } from './recap'
import { expedition } from './expedition'
import { Monitor } from './monitor'
import { Feed } from './feed'
const feed = new Feed()
const monitor = new Monitor()
let away = false

const params = new URLSearchParams(location.search)
const seek = $<HTMLInputElement>('seek')
let p: Profile,
  repo: Repo | undefined,
  at = 0,
  from = 0,
  end = 0,
  playing = false,
  speed = 1,
  busy = false
let flat = params.has('flat'),
  loading = false,
  remaining = 60,
  reset = 0,
  stale = false
let controller = new AbortController()
let loadingController: AbortController | undefined
let waiting = new Set<Repo>()
let queue = Promise.resolve()
let previousURL = ''
let clock: ReturnType<typeof replayClock> | undefined,
  progress = 0
const stage = new Stage(visit, () => {
  flat = true
  summary()
  notify('2D map active. Select a world to inspect its history.')
})
function quota(left: number, time: number) {
  remaining = left
  reset = time
  summary()
}
function budget() {
  if (reset && Date.now() > reset) {
    remaining = 60
    reset = 0
  }
  return remaining
}
function limitMessage() {
  return (
    'GitHub request limit reached. Try again ' +
    (reset
      ? 'after ' + new Date(reset).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : 'later') +
    '.'
  )
}
function url() {
  const target = new URL(location.href)
  target.search = ''
  target.hash = ''
  if (p.mode === 'demo') target.searchParams.set('demo', '1')
  else if (p.login.toLowerCase() !== HOME || p.mode === 'live')
    target.searchParams.set('user', p.login)
  if (repo) target.searchParams.set('repo', repo.name)
  if (at < p.asOf) target.searchParams.set('at', String(Math.round(at)))
  if (repo && inspector?.selection) target.searchParams.set('change', inspector.selection)
  if (params.has('webgl')) target.searchParams.set('webgl', '1')
  if (params.has('flat')) target.searchParams.set('flat', '1')
  return target.href
}
function sync() {
  const next = url()
  if (next !== previousURL) {
    history.replaceState(null, '', next)
    previousURL = next
  }
}
function setPlaying(enabled: boolean, timelapse = false) {
  playing = enabled
  if (enabled) inspector?.preparePlayback()
  clock =
    enabled && repo && (timelapse || !inspector?.events.length)
      ? replayClock(repo, at, end)
      : undefined
  progress = 0
  $('play').innerHTML = icon(playing ? 'Pause' : 'Play')
  $('play').setAttribute('aria-label', playing ? 'Pause history' : 'Play history')
  if (!playing && p) sync()
}
function summary() {
  if (!p) return
  const visible = p.repos.filter((r) => r.created <= at)
  $('repo-count').textContent =
    number(visible.length) + (visible.length === 1 ? ' repository' : ' repositories')
  const known = visible.filter((r) => r.history)
  const count = visible.reduce((n, r) => n + countAt(r, at), 0)
  $('commits').textContent = known.length
    ? number(count) +
      (known.length < visible.length ? ' loaded' : '') +
      (count === 1 ? ' commit' : ' commits')
    : ''
  const source =
    p.mode === 'demo'
      ? 'Offline demo'
      : p.mode === 'snapshot'
        ? 'Snapshot'
        : stale
          ? 'Cached'
          : budget() === 0
            ? 'Rate limited'
            : 'GitHub'
  $('source').textContent = [
    source + (feed.changed ? ' + updates' : ''),
    month(p.asOf, true),
    p.more ? 'Partial profile' : '',
    waiting.size ? 'Loading history…' : '',
    flat ? '2D map' : '',
  ]
    .filter(Boolean)
    .join(' · ')
}
let inspector: Inspector | undefined
function range() {
  from = repo?.created ?? startOf(p)
  end = Math.max(from, p.asOf)
  if (repo) {
    if (
      !inspector ||
      repo !== inspector.repo ||
      repo.history !== inspector.history ||
      inspector.clock.ticks.at(-1) !== end
    ) {
      inspector = new Inspector(p, repo, {
        seek: (t) => {
          if (playing) setPlaying(false)
          time(t)
          sync()
        },
        replay: () => {
          time(from)
          setPlaying(true, true)
        },
        retry: () => repo && enrich(repo, true),
        land: () => openMode('surface'),
        fly: () => openMode('flight'),
        visit,
        pause: () => setPlaying(false),
      })
      const { events, clock } = inspector
      const kinds = new Map<number, string>()
      for (const event of events)
        if (!kinds.has(event.at) || event.kind !== 'commit') kinds.set(event.at, event.kind)
      $('bars').innerHTML = clock.ticks
        .map(
          (t) =>
            '<span class="' +
            (kinds.get(t) ?? 'boundary') +
            '" style="left:' +
            clock.position(t) * 100 +
            '%"></span>',
        )
        .join('')
      $('years').innerHTML =
        '<span>' +
        month(from, true) +
        '</span><span>' +
        number(events.length) +
        (events.length === 1 ? ' change' : ' changes') +
        '</span><span>' +
        month(end, true) +
        '</span>'
    }
    return
  }
  const bins = histogram(p, innerWidth < 740 ? 50 : 125, repo, from, end)
  const max = Math.log1p(Math.max(1, ...bins))
  $('bars').innerHTML = bins
    .map((n) => '<span style="height:' + (2 + (Math.log1p(n) * 20) / max) + 'px"></span>')
    .join('')
  const years = year(end) - year(from)
  const labels = Array.from({ length: Math.min(years + 1, innerWidth < 740 ? 3 : 8) }, (_, i) =>
    String(
      year(from) + Math.round((years * i) / Math.max(1, Math.min(years, innerWidth < 740 ? 2 : 7))),
    ),
  )
  if (!years) labels.splice(0, 1, month(from, true), month(end, true))
  $('years').innerHTML = labels.map((y) => '<span>' + y + '</span>').join('')
}
function panel() {
  if (repo) inspector?.update(at, waiting.has(repo))
}
function time(t: number) {
  at = Math.min(end, Math.max(from, t))
  stage.seek(at)
  const frac = inspector?.clock.position(at) ?? (end > from ? (at - from) / (end - from) : 1)
  seek.value = String(frac * 10000)
  $('track').style.setProperty('--progress', frac * 100 + '%')
  $('date').textContent = repo || end - from < 92 * DAY ? month(at, true) : month(at)
  $('date').title = month(at, true)
  if (repo) panel()
  else summary()
  seek.setAttribute(
    'aria-valuetext',
    [month(at, true), inspector?.currentTitle].filter(Boolean).join(' · '),
  )
}
function visit(r?: Repo) {
  if (!p || busy) return
  setPlaying(false)
  const previous = repo
  repo = r
  document.body.classList.toggle('focused', !!r)
  $('back').hidden = $('detail').hidden = !r
  inspector = undefined
  $('prev').onclick = $('next').onclick = null
  $('moment').hidden = $('prev').hidden = $('next').hidden = $('preview-date').hidden = true
  $('detail').replaceChildren()
  stage.focus(r)
  range()
  time(r && r.created > at ? p.asOf : at)
  sync()
  if (r) {
    if (document.activeElement !== document.body) $('back').focus({ preventScroll: true })
    if (!r.history) enrich(r)
  } else if (previous) $('index').focus({ preventScroll: true })
}
function enrich(r: Repo, retry = false) {
  if (
    (p.mode !== 'live' && !(retry && p.mode === 'snapshot')) ||
    waiting.has(r) ||
    (!retry && r.history)
  )
    return
  if (!budget()) {
    notify(limitMessage())
    return
  }
  const signal = controller.signal,
    owner = p,
    group = waiting
  group.add(r)
  summary()
  panel()
  queue = queue.then(async () => {
    if (signal.aborted) return
    try {
      if (!budget()) throw new Quota()
      const h = await fetchHistory(owner.login, r, publicGet(signal, quota), signal)
      if (!signal.aborted) {
        r.history = h
        if (!feed.changed) save(owner)
      }
    } catch {
      if (!signal.aborted)
        notify(budget() ? 'History unavailable. Retry from the repository.' : limitMessage())
    } finally {
      group.delete(r)
      if (!signal.aborted) {
        stage.refresh(at)
        range()
        summary()
        time(at)
      }
    }
  })
}
async function load(
  login = HOME,
  mode: Profile['mode'] = 'snapshot',
  fresh = false,
  initial = false,
) {
  if (busy || away) return
  loadingController?.abort()
  const request = (loadingController = new AbortController())
  loading = true
  if (p) notify('Opening @' + login + '…', 15000)
  try {
    let next: Profile,
      cached = false
    if (mode === 'snapshot') {
      const res = await fetch('./data/' + HOME + '.json')
      if (!res.ok) throw new Error()
      next = await res.json()
    } else if (mode === 'demo') next = demo()
    else {
      const hit = read(login)
      if (hit && !fresh) next = hit
      else
        try {
          if (!budget()) throw new Quota()
          next = await catalog(login, publicGet(request.signal, quota))
          save(next)
        } catch (e) {
          const old = read(login, true)
          if (!old || e instanceof Missing) throw e
          next = old
          cached = true
        }
    }
    if (request.signal.aborted) return
    feed.stop(true)
    deferredLive = false
    controller.abort()
    controller = request
    queue = Promise.resolve()
    waiting = new Set()
    loadingController = undefined
    stale = cached
    p = next
    repo = undefined
    at =
      initial && Number(params.get('at')) > 0
        ? Math.min(p.asOf, Math.max(startOf(p), Number(params.get('at'))))
        : p.asOf
    $('username').innerHTML = '<span>@</span>' + esc(p.login)
    document.title = '@' + p.login + ' · GitHub Universe'
    $('notice').hidden = true
    $('empty').hidden = !!p.repos.length
    $('dock').hidden = $('controls').hidden = !p.repos.length
    stage.set(p, at)
    const target = initial ? p.repos.find((r) => r.name === params.get('repo')) : undefined
    visit(target)
    const selection = initial && params.get('change')
    if (selection && target) {
      const current = target,
        when = at
      void queue.then(() => {
        if (repo === current && at === when) inspector?.restore(selection, at)
      })
    }
    summary()
    if (initial) {
      const mode = params.get('mode')
      if (mode === 'flight' || mode === 'connections' || (mode === 'surface' && target)) {
        queueMicrotask(() => openMode(mode))
      }
    }
    if (cached) notify('GitHub unavailable. Showing cached public data.')
    else if (p.mode === 'live' && budget() > 10 && !target)
      stage.sorted.slice(0, 2).forEach((r) => enrich(r))
  } catch (error) {
    if (request.signal.aborted) return
    const msg =
      error instanceof Missing
        ? 'No public GitHub profile found for @' + login + '.'
        : error instanceof Quota
          ? limitMessage()
          : 'Could not load GitHub. Check your connection or try the offline demo.'
    if (!p) await load(HOME, mode === 'snapshot' ? 'demo' : 'snapshot')
    notify(msg, 7800)
  } finally {
    if (!request.signal.aborted) loading = false
  }
}
function find() {
  setPlaying(false)
  modal(
    'Explore a profile',
    '<form id="lookup" class="stack"><label for="login">GitHub username</label><input id="login" autofocus required autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="40" placeholder="e.g. octocat"><p class="error" id="invalid" hidden></p><button class="primary">' +
      icon('Search') +
      'Explore public repositories</button></form><p class="note">Public GitHub data only. The first two planets load history automatically. Visit another planet to load its history.</p><div class="row"><button id="sample" class="secondary">Offline demo</button><button id="start" class="secondary">Starting galaxy</button></div>',
  )
  $('sample').onclick = offline
  $('start').onclick = () => {
    dialog.close()
    load()
  }
  $('lookup').onsubmit = (e) => {
    e.preventDefault()
    const value = $<HTMLInputElement>('login').value.trim().replace(/^@/, '')
    if (!validLogin(value)) {
      $('invalid').textContent = 'Use a GitHub username with letters, digits or hyphens.'
      $('invalid').hidden = false
      return
    }
    dialog.close()
    load(value, 'live')
  }
}
function offline() {
  dialog.close()
  load('orbital-lab', 'demo')
}
function directory() {
  if (!p) return
  setPlaying(false)
  modal(
    'Repositories',
    '<input autofocus id="filter" type="search" autocomplete="off" aria-label="Filter repositories" placeholder="Filter by name or language"><div class="list" id="items"></div><p class="note">Includes all loaded repositories. Choosing a future planet moves the clock to the latest date.</p>',
  )
  const update = () => {
    const q = $<HTMLInputElement>('filter').value.toLowerCase()
    const list = $('items')
    list.replaceChildren()
    stage.sorted.forEach((r) => {
      if (!(r.name + ' ' + r.language).toLowerCase().includes(q)) return
      const row = document.createElement('button')
      row.innerHTML =
        '<i class="swatch" style="--color:' +
        biome(r.language).tint +
        '"></i>' +
        esc(r.name) +
        '<small>' +
        esc(r.language || 'Unknown') +
        '</small>'
      row.onclick = () => {
        dialog.close()
        visit(r)
      }
      list.append(row)
    })
    if (!list.children.length) list.textContent = 'No matching repositories.'
  }
  $('filter').oninput = update
  update()
}
function coverage() {
  if (!p) return
  setPlaying(false)
  const full = p.repos.filter((r) => r.history && !r.history.gaps.length).length
  const partial = p.repos.filter((r) => r.history?.gaps.length).length
  const missing = p.repos.filter((r) => !r.history && !waiting.has(r))
  const live = p.mode === 'live',
    fixture = p.mode === 'demo'
  modal(
    'History coverage',
    '<p>' +
      (fixture
        ? 'Fictional offline data. No GitHub requests.'
        : (feed.changed
            ? 'Public catalog with observed live updates'
            : live
              ? 'Public GitHub lookup'
              : 'Bundled public snapshot') +
          ' from ' +
          month(p.asOf, true) +
          '.') +
      '</p>' +
      '<p>' +
      p.repos.length +
      ' public repositories' +
      (p.more ? ' loaded. More pages exist or the lookup stopped early.' : '.') +
      ' ' +
      full +
      ' with history, ' +
      partial +
      ' partial and ' +
      (p.repos.length - full - partial) +
      ' without history.</p>' +
      '<p>The timeline begins with the earliest loaded repository. Commits from before a fork or import appear at its creation. Deleted and private repositories are absent.</p>' +
      '<p>History uses default-branch commits, including collaborators, releases and pull requests. Current languages, sizes and supported root manifests apply across all years.</p>' +
      (live
        ? '<p>' +
          budget() +
          ' GitHub requests left at last check. Up to 1,000 repositories, with up to 300 records per history type per planet. ' +
          (!remaining ? limitMessage() : '') +
          '</p>'
        : '') +
      (live && missing.length
        ? '<button class="primary" id="batch">Load history for ' +
          Math.min(5, missing.length) +
          ' more</button>'
        : '') +
      (fixture
        ? ''
        : '<button class="secondary" id="refresh">' +
          icon('RotateCcw') +
          'Refresh from GitHub</button><a href="https://github.com/' +
          encodeURIComponent(p.login) +
          '" target="_blank" rel="noopener noreferrer">Visit @' +
          esc(p.login) +
          ' on GitHub</a>'),
  )
  if ($('refresh'))
    $('refresh').onclick = () => {
      dialog.close()
      load(p.login, 'live', true)
    }
  if ($('batch'))
    $('batch').onclick = () => {
      dialog.close()
      missing.slice(0, 5).forEach((r) => enrich(r))
    }
}
function settings() {
  if (!p) return
  const toggles = [
    ['labels', 'Repository names'],
    ['tracks', 'Orbit lines'],
    ['pathsOn', 'Dependency routes'],
    ['motion', 'Animate worlds'],
    ['effects', 'Cinematic effects'],
  ] as const
  modal(
    'Display settings',
    toggles
      .map(
        ([key, label]) =>
          '<label class="row">' +
          label +
          '<input type="checkbox" id="setting-' +
          key +
          '" ' +
          (stage[key] ? 'checked' : '') +
          '></label>',
      )
      .join('') +
      '<label class="row">Performance monitor (P)<input type="checkbox" id="setting-monitor" ' +
      (monitor.active ? 'checked' : '') +
      '></label>' +
      '<button class="secondary" id="center">Reset view</button><a class="secondary" id="graphics" href="#">Switch to ' +
      (flat ? '3D galaxy' : '2D map') +
      '</a>',
  )
  toggles.forEach(
    ([key]) =>
      ($('setting-' + key).onchange = () => {
        stage[key] = !stage[key]
        stage.dirty = true
      }),
  )
  $('setting-monitor').onchange = () => monitor.toggle()
  $('center').onclick = () => {
    stage.reset()
    dialog.close()
  }
  const next = new URL(url())
  if (flat) next.searchParams.delete('flat')
  else next.searchParams.set('flat', '1')
  $<HTMLAnchorElement>('graphics').href = next.href
}
function share() {
  if (!p) return
  setPlaying(false)
  modal(
    'Share this view',
    '<p>Open this profile, planet and date on another device. Live GitHub data can change between visits.</p><input id="link" aria-label="Share URL" readonly value="' +
      esc(url()) +
      '"><button id="copy" class="primary">' +
      icon('Copy') +
      'Copy link</button>',
  )
  $('copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(url())
      $('copy').innerHTML = icon('Check') + 'Copied'
    } catch {
      $<HTMLInputElement>('link').select()
      $('copy').textContent = 'Select Copy on your device'
    }
  }
}
let clip = ''
function recap() {
  if (!p || loading) return
  setPlaying(false)
  const years = Array.from(
    { length: year(p.asOf) - year(startOf(p)) + 1 },
    (_, i) => year(p.asOf) - i,
  )
  const complete = p.repos.filter((r) => r.history && !r.history.gaps.includes('commits')).length
  modal(
    'Year recap',
    '<p>Record a ' +
      DURATION +
      '-second trip through @' +
      esc(p.login) +
      '’s galaxy. Keep this tab visible while the video renders locally.</p><label for="year">Year</label><select id="year">' +
      years.map((y) => '<option>' + y + '</option>').join('') +
      '</select><label for="format">Video format</label><select id="format"><option value="landscape">Landscape · 1280 × 720</option><option value="portrait" ' +
      (innerWidth < innerHeight ? 'selected' : '') +
      '>Portrait · 720 × 1280</option></select><label class="row">Include original soundtrack<input id="music" type="checkbox" checked></label><p class="note">Includes loaded public history only. ' +
      complete +
      ' of ' +
      p.repos.length +
      ' repositories have a full commit survey.' +
      (p.mode === 'demo' ? ' Fictional offline demo.' : '') +
      '</p>' +
      (videoType()
        ? '<button id="render" class="primary">' + icon('Clapperboard') + 'Create video</button>'
        : '<p class="error">This browser cannot record canvas video. Try a current desktop browser.</p>'),
  )
  if ($('render'))
    $('render').onclick = async () => {
      const y = Number($<HTMLSelectElement>('year').value)
      const previous = repo,
        when = at
      const portrait = $<HTMLSelectElement>('format').value === 'portrait'
      const music = $<HTMLInputElement>('music').checked
      let silent = false
      dialog.close()
      visit()
      stage.reset()
      busy = true
      document.body.classList.add('busy')
      $('record').hidden = false
      try {
        const task = record(
          stage,
          p,
          y,
          (t, amount) => {
            time(t)
            // In the first calendar year, the star can predate every repository.
            if (t < from) stage.seek(t)
            document.querySelector('progress')!.value = amount
          },
          {
            portrait,
            music,
            onSilent: () => {
              silent = true
            },
          },
        )
        $('stop').onclick = task.cancel
        const file = await task.result
        if (file && file.size) {
          if (clip) URL.revokeObjectURL(clip)
          clip = URL.createObjectURL(file)
          const filename =
            p.login + '-' + y + (file.type.startsWith('video/mp4') ? '.mp4' : '.webm')
          modal(
            'Your recap is ready',
            (silent
              ? '<p role="status">The soundtrack was unavailable. The video is silent.</p>'
              : '') +
              '<video controls playsinline src="' +
              clip +
              '" style="max-height:46vh;width:100%;border-radius:10px"></video><a class="primary" download="' +
              esc(filename) +
              '" href="' +
              clip +
              '">' +
              icon('Download') +
              'Download ' +
              esc(filename) +
              '</a>',
          )
        } else if (file) notify('No video frames recorded. Try another browser.')
      } catch {
        notify('Video export failed. Try another browser.')
      } finally {
        busy = false
        document.body.classList.remove('busy')
        $('record').hidden = true
        time(when)
        visit(previous)
      }
    }
}
function visitorGet(signal: AbortSignal) {
  const get = publicGet(signal, quota)
  return async (path: string) => {
    if (!budget()) throw new Quota()
    return get(path)
  }
}
function openMode(mode: Parameters<typeof expedition>[0]) {
  if (!p || busy || away || loading || !p.repos.length) return
  setPlaying(false)
  away = true
  $('notice').hidden = true
  expedition(mode, {
    profile: p,
    at,
    repo,
    flat,
    stage,
    get: visitorGet,
    hasUpdate: (name) => feed.hasUpdate(name),
    onChange: (next, r) => {
      if (next === 'tour') return
      const nextUrl = new URL(url())
      nextUrl.searchParams.set('mode', next)
      if (r) nextUrl.searchParams.set('repo', r.name)
      previousURL = nextUrl.href
      history.replaceState(null, '', previousURL)
    },
    onVisit: (r, t) => {
      visit(r)
      if (t) {
        time(t)
        sync()
      }
    },
    onTravel: (login) => void load(login, 'live'),
    onExit: () => {
      away = false
      sync()
      stage.focus(repo)
      time(at)
    },
  })
}
function updateLive() {
  const events = feed.take()
  if (!events.length) return
  const { signal } = controller
  const owner = p
  const get = visitorGet(signal)
  const latest = events.at(-1)!
  notify(
    latest.label +
      ' · ' +
      latest.repo +
      (events.length > 1 ? ' and ' + (events.length - 1) + ' more' : ''),
  )
  for (const e of events) stage.pulse(e.repo, e.kind)
  // Limit enrichment to two worlds per poll and keep the original snapshot
  // separate from the cache. A partial response must not erase known history.
  queue = queue.then(async () => {
    if (signal.aborted || !budget()) {
      summary()
      return
    }
    const changes = new Map<Repo, Repo['history']>()
    const missing: Repo[] = []
    try {
      if (events.some((e) => !owner.repos.some((r) => r.name === e.repo))) {
        const fresh = await catalog(owner.login, get, 1)
        for (const candidate of fresh.repos)
          if (
            events.some((e) => e.repo === candidate.name) &&
            !owner.repos.some((r) => r.name === candidate.name)
          )
            missing.push(candidate)
      }
      for (const event of events.slice(-2)) {
        const r = [...owner.repos, ...missing].find((r) => r.name === event.repo)
        if (!r || budget() < 5 || event.kind === 'fork') continue
        const h = await fetchHistory(owner.login, r, get, signal)
        if (r.history) {
          if (h.gaps.includes('commits'))
            h.commits = [
              ...new Map([...r.history.commits, ...h.commits].map((c) => [c.sha, c])).values(),
            ].sort((a, b) => a.date - b.date)
          if (h.gaps.includes('releases'))
            h.releases = [
              ...new Map([...r.history.releases, ...h.releases].map((c) => [c.tag, c])).values(),
            ]
          if (h.gaps.includes('pull requests'))
            h.pulls = [
              ...new Map([...r.history.pulls, ...h.pulls].map((c) => [c.number, c])).values(),
            ]
          if (h.gaps.includes('languages')) h.languages = r.history.languages
          if (h.gaps.includes('dependencies')) h.dependencies = r.history.dependencies
        }
        changes.set(r, h)
      }
    } catch {
      if (!signal.aborted)
        notify(budget() ? 'Activity received. History refresh delayed.' : limitMessage())
    }
    if (signal.aborted) return
    if (away || busy) {
      deferredLive = true
    }
    const following = at === owner.asOf
    for (const [r, h] of changes) r.history = h
    owner.repos.push(...missing)
    owner.asOf = Math.max(owner.asOf, Date.now())
    for (const event of events) {
      const world = owner.repos.find((r) => r.name === event.repo)
      if (world && event.kind === 'push') world.pushed = Math.max(event.at, world.pushed)
    }
    if (following) at = owner.asOf
    if (!away && !busy) refreshLive()
  })
}
let deferredLive = false
function refreshLive() {
  deferredLive = false
  if (p.repos.length !== stage.sorted.length) {
    stage.set(p, at)
    stage.focus(repo)
    $('empty').hidden = !!p.repos.length
    $('dock').hidden = $('controls').hidden = !p.repos.length
  }
  stage.refresh(at)
  range()
  time(at)
  summary()
  sync()
}
$('tour').onclick = () => openMode('tour')
$('network').onclick = () => openMode('connections')
$('fly').onclick = () => openMode('flight')
$('live').onclick = () => {
  if (p && !loading) feed.open(p, visitorGet)
}
function play() {
  if (!p || !p.repos.length || busy) return
  if (playing) {
    setPlaying(false)
    return
  }
  if (at >= end) time(inspector?.advance(true) ?? from)
  setPlaying(true)
}
$('home').onclick = () => load()
$('another').onclick = $('search').onclick = find
$('guide').onclick = () => {
  if (!p) return
  guide(
    p,
    at,
    !stage.gpu
      ? 'Canvas 2D'
      : stage.nebula.dataset.api === 'WebGPU' && !stage.nebula.hidden
        ? 'WebGL 2 plus WebGPU clouds'
        : 'WebGL 2',
  )
  $('try-demo').onclick = offline
}
$('share').onclick = share
$('index').onclick = directory
$('coverage').onclick = coverage
$('layers').onclick = settings
$('recap').onclick = recap
$('plus').onclick = () => stage.adjust(1.25)
$('minus').onclick = () => stage.adjust(0.8)
$('reset').onclick = () => stage.reset()
$('back').onclick = () => visit()
$('play').onclick = play
$('speed').onclick = () => {
  $('speed').textContent = (speed = speed === 4 ? 0.5 : speed * 2) + '×'
}
seek.oninput = () => {
  if (playing) setPlaying(false)
  inspector?.preparePlayback()
  const fraction = Number(seek.value) / 10000
  time(inspector?.clock.snap(fraction) ?? from + (end - from) * fraction)
}
seek.onchange = sync
seek.onpointermove = (event) => {
  if (!inspector || event.pointerType === 'touch') return
  const track = $('track').getBoundingClientRect()
  const fraction = Math.max(0, Math.min(1, (event.clientX - track.left) / track.width))
  const snap = inspector.clock.snap(fraction)
  const entry = inspector.events[inspector.clock.current(snap)]
  const tip = $('preview-date')
  tip.hidden = false
  tip.textContent = month(snap, true) + ' · ' + (entry?.title ?? 'Repository created')
  const half = tip.offsetWidth / 2 + 12
  tip.style.left = Math.min(innerWidth - half, Math.max(half, event.clientX)) - track.left + 'px'
}
seek.onpointerleave = () => {
  $('preview-date').hidden = true
}
function step(e: KeyboardEvent) {
  if (inspector?.events.length && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
    e.preventDefault()
    inspector.step(e.key === 'ArrowLeft' ? -1 : 1)
  }
}
seek.onkeydown = step
document.addEventListener('keydown', (e) => {
  if (
    e.ctrlKey ||
    e.altKey ||
    e.metaKey ||
    dialog.open ||
    away ||
    busy ||
    !p ||
    e.target instanceof HTMLInputElement
  )
    return
  step(e)
  if (e.code === 'KeyP' && !e.repeat) monitor.toggle()
  if (e.key === 'Escape' && repo) visit()
  if (e.key === '/') {
    e.preventDefault()
    find()
  }
  if (e.code === 'Space' && !(e.target instanceof HTMLButtonElement)) {
    e.preventDefault()
    play()
  }
  if (e.key === '+' || e.key === '=') stage.adjust(1.25)
  if (e.key === '-') stage.adjust(0.8)
})
window.addEventListener('resize', () => {
  if (p) range()
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden && playing) setPlaying(false)
})
let last = 0
function animate(now: number) {
  const dt = Math.max(0, Math.min(0.1, (now - last) / 1000))
  last = now
  if (!document.hidden) monitor.update(now, stage, away)
  if (!busy && !away && !document.hidden) {
    if (deferredLive) refreshLive()
    if (feed.active && !loading && !playing && !dialog.open) updateLive()
    if (playing && !dialog.open && !loading) {
      if (inspector?.events.length && !clock) {
        progress += dt * speed
        if (progress >= 1.8) {
          progress -= 1.8
          const next = inspector.advance()
          time(next ?? end)
          if (next === undefined) setPlaying(false)
        }
      } else {
        progress += (dt * speed) / 11
        time(clock ? clock(progress) : at + (dt * speed * (end - from)) / 24)
        if (at >= end) setPlaying(false)
      }
    }
    stage.frame(dt)
  }
  requestAnimationFrame(animate)
}
const query = params.get('user')
requestAnimationFrame(animate)
void stage.init(flat)
void load(
  query && validLogin(query) ? query : HOME,
  params.has('demo') ? 'demo' : query && validLogin(query) ? 'live' : 'snapshot',
  false,
  true,
)
