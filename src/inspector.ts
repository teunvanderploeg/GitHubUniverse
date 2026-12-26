import './inspector.css'
import { activity, month, type Profile, type Repo } from './model'
import { activityLog, eventScale, type Entry } from './events'
import { biome } from './palette'
import { $, details, esc, icon, number } from './ui'

const symbols = {
  commit: 'GitCommitHorizontal',
  merge: 'GitMerge',
  open: 'GitPullRequest',
  close: 'GitPullRequestClosed',
  release: 'Tag',
} as const
const labels = {
  commit: 'Commit',
  merge: 'Merge',
  open: 'Pull request',
  close: 'Pull request',
  release: 'Release',
}
const external = 'target="_blank" rel="noopener noreferrer"'
type Controls = {
  seek: (at: number) => void
  replay: () => void
  retry: () => void
  land: () => void
  fly: () => void
  visit: (repo: Repo) => void
  pause: () => void
}

export class Inspector {
  readonly events: Entry[]
  readonly clock: ReturnType<typeof eventScale>
  private current = -2
  private selected?: number
  private rows: HTMLButtonElement[] = []
  private base: string
  private at = 0
  private infoStamp = ''
  private readonly profile: Profile
  readonly repo: Repo
  readonly history: Repo['history']
  private controls: Controls
  private dormant?: boolean

  constructor(profile: Profile, repo: Repo, controls: Controls) {
    this.profile = profile
    this.repo = repo
    this.history = repo.history
    this.controls = controls
    this.base =
      profile.mode === 'demo'
        ? ''
        : 'https://github.com/' +
          encodeURIComponent(profile.login) +
          '/' +
          encodeURIComponent(repo.name)
    this.events = activityLog(repo, profile.asOf)
    this.clock = eventScale(this.events, repo.created, profile.asOf)
    const language = biome(repo.language)
    const root = $('detail')
    root.style.setProperty('--planet', language.tint)
    root.innerHTML = `
      <div class="planet-name"><h2>${esc(repo.name)}</h2>
      ${this.base ? `<a href="${esc(this.base)}" aria-label="Open repository on GitHub" title="Open repository on GitHub" ${external}>${icon('ArrowUpRight')}</a>` : '<small>Offline demo</small>'}</div>
      <div class="planet-meta"><i class="swatch" style="--color:var(--planet)"></i>${esc(repo.language || 'Unknown language')}<span id="biome"></span><span id="commit-count"></span></div>
      <div class="launch"><button class="primary" id="land">${icon('ArrowDownToLine')}Land on planet</button><button id="fly-from">${icon('Rocket')}Fly ship</button></div>
      <div class="switcher">
        <button id="activity-tab" aria-pressed="true" aria-controls="log">Activity</button>
        <button id="info-tab" aria-pressed="false" aria-controls="repo-info">Details</button>
        <button id="log-search" aria-label="Search activity" aria-expanded="false" title="Search activity">${icon('Search')}</button>
        <button id="replay" aria-label="Replay repository as a timelapse" title="Fast replay of the entire project">${icon('RotateCcw')}Timelapse</button>
      </div>
      <div class="survey-status" hidden><span id="history-status"></span><button id="retry">Load history</button></div>
      <input id="log-filter" type="search" aria-label="Filter activity" placeholder="Find a change, author or commit ID" hidden>
      <div id="log" tabindex="0" aria-label="Repository activity"><div id="changes"></div><p id="no-results" hidden>No matching activity.</p></div>
      <div id="repo-info" hidden></div>`
    $('land').onclick = controls.land
    $('fly-from').onclick = controls.fly
    $('retry').onclick = controls.retry
    $('replay').onclick = controls.replay
    $('activity-tab').onclick = () => this.showInfo(false)
    $('info-tab').onclick = () => {
      controls.pause()
      this.showInfo(true)
    }
    $('log-search').onclick = () => {
      controls.pause()
      this.filter(!!$('log-filter').hidden)
    }
    const search = $<HTMLInputElement>('log-filter')
    search.oninput = () => this.search(search.value)
    search.onkeydown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        this.filter(false)
        $('log-search').focus()
      }
    }
    $('log-search').disabled = !this.events.length
    $('replay').disabled = !this.events.length
    $('changes').innerHTML = this.events
      .map(
        (event, i) =>
          `<button class="entry" data-change="${i}" data-kind="${event.kind}">
       ${icon(symbols[event.kind])}<span><strong>${esc(event.title)}</strong><small>${this.byline(event)}</small></span></button>`,
      )
      .reverse()
      .join('')
    this.rows = Array.from(root.querySelectorAll<HTMLButtonElement>('.entry')).reverse()
    this.rows.forEach((b, i) => (b.onclick = () => this.jump(i)))
    $('prev').hidden = $('next').hidden = !this.events.length
    $('prev').onclick = () => this.step(-1)
    $('next').onclick = () => this.step(1)
    $('no-results').hidden = !!this.events.length || !repo.history
    $('no-results').textContent = 'No recorded activity in the loaded history.'
  }
  private byline(event: Entry) {
    const who = event.author ? '@' + event.author : labels[event.kind]
    return esc(who) + '<time>' + month(event.date, true) + '</time>'
  }
  private filter(open: boolean) {
    const filter = $<HTMLInputElement>('log-filter')
    filter.hidden = !open
    $('log-search').setAttribute('aria-expanded', String(open))
    if (open) filter.focus()
    else if (filter.value) {
      filter.value = ''
      this.search('')
    }
  }
  private search(input: string) {
    const q = input.trim().toLowerCase()
    let hits = 0
    this.rows.forEach((row, i) => {
      const e = this.events[i]
      row.hidden = !(
        e.title +
        ' @' +
        (e.author ?? '') +
        ' ' +
        e.ref +
        ' ' +
        e.path +
        ' ' +
        labels[e.kind]
      )
        .toLowerCase()
        .includes(q)
      if (!row.hidden) hits++
    })
    $('no-results').textContent = 'No matching activity.'
    $('no-results').hidden = hits > 0
    $('log').scrollTop = 0
    if (!q) this.follow()
  }
  private showInfo(info: boolean) {
    $('activity-tab').setAttribute('aria-pressed', String(!info))
    $('info-tab').setAttribute('aria-pressed', String(info))
    $('log').hidden = $('log-search').hidden = info
    $('repo-info').hidden = !info
    if (info) {
      this.filter(false)
      this.updateInfo()
    } else this.follow()
  }
  private updateInfo() {
    const area = $('repo-info')
    if (area.hidden) return
    const key = this.current + '/' + this.dormant
    if (this.infoStamp === key) return
    this.infoStamp = key
    const open = Array.from(area.querySelectorAll('details')).map((x) => x.open)
    const top = area.scrollTop
    area.innerHTML = details(this.profile, this.repo, this.at)
    area.querySelectorAll('details').forEach((el, i) => (el.open = !!open[i]))
    area.querySelectorAll<HTMLButtonElement>('[data-visit]').forEach(
      (b) =>
        (b.onclick = () => {
          const next = this.profile.repos.find((r) => r.name === b.dataset.visit)
          if (next) this.controls.visit(next)
        }),
    )
    area.scrollTop = top
  }
  private jump(index: number) {
    const entry = this.events[index]
    if (!entry) return
    this.selected = index
    this.controls.seek(entry.at)
  }
  step(direction: number) {
    this.preparePlayback()
    this.jump(this.current + direction)
  }
  // Read every entry at a steady cadence. Keep the selection separate from
  // the UTC clock because several Git objects can share the same timestamp.
  advance(restart = false) {
    const index = restart ? 0 : this.current + 1
    const entry = this.events[index]
    if (!entry) return
    this.selected = index
    return entry.at
  }
  preparePlayback() {
    this.showInfo(false)
    this.filter(false)
  }
  get currentTitle() {
    return this.events[this.current]?.title
  }
  get selection() {
    const entry = this.events[this.current]
    if (entry && this.current !== this.clock.current(this.at)) return entry.kind + '-' + entry.ref
  }
  restore(token: string, at: number) {
    const i = this.events.findIndex((e) => e.at === at && e.kind + '-' + e.ref === token)
    if (i >= 0) this.jump(i)
  }
  private follow() {
    const row = this.rows[this.current],
      log = $('log')
    if (log.hidden) return
    if (!row) {
      log.scrollTop = log.scrollHeight
      return
    }
    if (row.hidden) return
    const top = row.offsetTop - log.scrollTop
    if (
      document.activeElement === row &&
      top >= 8 &&
      top + row.offsetHeight <= log.clientHeight - 8
    )
      return
    log.scrollTop =
      row.offsetTop - Math.min(84, Math.max(0, (log.clientHeight - row.offsetHeight) * 0.36))
  }
  update(time: number, waiting: boolean) {
    this.at = time
    const { count, dormant } = activity(this.repo, time)
    const { history: h } = this
    if (this.dormant !== dormant) {
      $('biome').textContent = dormant
        ? this.repo.archived
          ? 'Archived'
          : 'Dormant'
        : biome(this.repo.language).name
      this.dormant = dormant
    }
    const status = waiting
      ? 'Loading public history…'
      : !h
        ? 'History unavailable.'
        : h.gaps.length
          ? 'Incomplete ' + h.gaps.join(', ') + '.'
          : ''
    if ($('history-status').textContent !== status) {
      $('history-status').textContent = status
      $('history-status').parentElement!.hidden = !status
      $('retry').hidden = waiting
      $('retry').textContent = h ? 'Retry' : 'Load history'
    }
    const index =
      this.selected !== undefined && this.events[this.selected].at === time
        ? this.selected
        : this.clock.current(time)
    if (this.selected !== index || this.events[index]?.at !== time) this.selected = undefined
    if (index !== this.current) {
      $('commit-count').textContent = h
        ? number(count) + (count === 1 ? ' commit' : ' commits')
        : ''
      this.rows[this.current]?.removeAttribute('aria-current')
      this.current = index
      this.rows[index]?.setAttribute('aria-current', 'step')
      $('prev').disabled = index <= 0
      $('next').disabled = index >= this.events.length - 1
      this.follow()
      this.caption(this.events[index])
    }
    this.updateInfo()
  }
  private caption(entry?: Entry) {
    const moment = $('moment')
    moment.hidden = !this.history
    if (!this.history) return
    if (!entry) {
      moment.innerHTML =
        '<small>' +
        month(this.repo.created, true) +
        '</small><strong>' +
        (this.repo.fork ? 'Repository forked' : 'Repository created') +
        '</strong>'
      return
    }
    const ref = entry.kind === 'commit' ? entry.ref : 'View on GitHub'
    moment.innerHTML = `<small>${icon(symbols[entry.kind])}${this.byline(entry)}
      ${this.base ? `<a ${external} href="${esc(this.base + entry.path)}" aria-label="View ${esc(entry.ref)} on GitHub">${esc(ref)}${icon('ArrowUpRight')}</a>` : ''}</small>
      <strong title="${esc(entry.title)}">${esc(entry.title)}</strong>`
  }
}
