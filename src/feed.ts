import { watchLive, type LiveEvent } from './network/live'
import { type Get } from './data'
import type { Profile } from './model'
import { $, dialog, esc, modal, notify } from './ui'

export class Feed {
  private controller?: AbortController
  private events: LiveEvent[] = []
  private status = ''
  private pending = new Map<string, LiveEvent>()
  private updated = new Set<string>()
  hasUpdate(repo: string) {
    return this.updated.has(repo)
  }
  get active() {
    return !!this.controller
  }
  get changed() {
    return !!this.events.length
  }
  take() {
    const updates = [...this.pending.values()]
    this.pending.clear()
    return updates
  }
  stop(clear = false) {
    this.controller?.abort()
    this.controller = undefined
    this.pending.clear()
    if (clear) {
      this.events = []
      this.updated.clear()
    }
    this.status = ''
    $('live').setAttribute('aria-pressed', 'false')
    $('live').title = 'Watch public activity'
  }
  open(profile: Profile, get: (signal: AbortSignal) => Get) {
    if (profile.mode === 'demo') {
      notify('Live activity is off in the fictional offline demo.')
      return
    }
    const rows = this.events.map(
      (e) =>
        '<p><strong>' +
        esc(e.repo) +
        '</strong> · ' +
        esc(e.label) +
        '<br>' +
        new Date(e.at).toLocaleString() +
        '</p>',
    )
    modal(
      'Live activity',
      '<p>Watch @' +
        esc(profile.login) +
        '’s public repositories for pushes, releases, forks and pull requests. Starts with the next observed event. GitHub may delay or omit activity.</p><p class="note">Checks at most every three minutes while this tab is visible. Uses your anonymous GitHub request budget. Changing profiles stops updates.</p><p role="status" id="feed-state">' +
        esc(this.status) +
        '</p><button class="primary" id="toggle-live">' +
        (this.active ? 'Stop watching' : 'Watch public activity') +
        '</button>' +
        rows.join(''),
    )
    $('toggle-live').onclick = () => {
      dialog.close()
      if (this.active) {
        this.stop()
        notify('Live activity stopped.')
        return
      }
      this.controller = new AbortController()
      const { signal } = this.controller
      $('live').setAttribute('aria-pressed', 'true')
      watchLive({
        profile,
        get: get(signal),
        signal,
        onStatus: (message) => {
          if (message !== this.status && !document.hidden) notify(message)
          this.status = message
          $('live').title = message
          if ($('feed-state')) $('feed-state').textContent = message
        },
        onEvent: (event) => {
          if (event.kind !== 'fork') this.updated.add(event.repo)
          this.events.unshift(event)
          this.events.length = Math.min(12, this.events.length)
          this.pending.set(event.repo, event)
        },
      })
    }
  }
}
