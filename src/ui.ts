import {
  createElement,
  ArrowLeft,
  BookOpen,
  BookMarked,
  ChevronDown,
  Clapperboard,
  Crosshair,
  Info,
  Layers,
  Minus,
  Mouse,
  MousePointer2,
  Move,
  Pause,
  Play,
  Plus,
  Search,
  Share2,
  X,
  Orbit,
  Satellite,
  GitPullRequest,
  GitCommitHorizontal,
  Route,
  Users,
  Sun,
  ArrowUpRight,
  Download,
  Check,
  Copy,
  Clock,
  Globe2,
  RotateCcw,
} from 'lucide'
import { activity, month, routes, type Profile, type Repo } from './model'
import { biome } from './palette'
const icons = {
  ArrowLeft,
  BookOpen,
  BookMarked,
  ChevronDown,
  Clapperboard,
  Crosshair,
  Info,
  Layers,
  Minus,
  Mouse,
  MousePointer2,
  Move,
  Pause,
  Play,
  Plus,
  Search,
  Share2,
  X,
  Orbit,
  Satellite,
  GitPullRequest,
  GitCommitHorizontal,
  Route,
  Users,
  Sun,
  ArrowUpRight,
  Download,
  Check,
  Copy,
  Clock,
  Globe2,
  RotateCcw,
}
export const $ = <T extends HTMLElement = HTMLButtonElement>(id: string) =>
  document.getElementById(id) as T
export const esc = (txt: string | number) =>
  String(txt)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
export const number = (n: number) => n.toLocaleString('en-US')
export const icon = (name: keyof typeof icons) =>
  createElement(icons[name], { 'aria-hidden': 'true' }).outerHTML
document
  .querySelectorAll<HTMLElement>('[data-icon]')
  .forEach((node) => (node.outerHTML = icon(node.dataset.icon as keyof typeof icons)))
export const dialog = document.querySelector('dialog')!
export function modal(title: string, html: string) {
  $('modal-title').textContent = title
  $('content').innerHTML = html
  dialog.scrollTop = 0
  if (!dialog.open) dialog.showModal()
  dialog.querySelector<HTMLElement>('[autofocus]')?.focus()
}
$('close').onclick = () => dialog.close()
dialog.onclick = (e) => {
  if (e.target === dialog) {
    const b = dialog.getBoundingClientRect()
    if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)
      dialog.close()
  }
}
let timer = 0
export function notify(msg: string, delay = 4200) {
  clearTimeout(timer)
  $('notice').textContent = msg
  $('notice').hidden = false
  timer = window.setTimeout(() => ($('notice').hidden = true), delay)
}
export function guide() {
  const rows = [
    [
      icon('Sun'),
      'One star per profile',
      'Drag to orbit, scroll or pinch to zoom. Pick a planet or use the repository list. The inner orbits favor recent projects and different languages.',
    ],
    [
      icon('Globe2'),
      'Languages shape terrain',
      'Swift makes oceans, Rust volcanoes and TypeScript ringed gas giants. Secondary languages change coastlines. Size reflects position and repository size.',
    ],
    [
      icon('GitCommitHorizontal'),
      'Commits build cities',
      'Zoom in to see two towers rise per commit, up to 160. After a year without observed changes, lights go out and towers sink into ruins.',
    ],
    [
      icon('Users'),
      'Contributors settle worlds',
      'Cyan helmets mark up to 18 distinct public GitHub authors on each world. Unlinked authors still build towers.',
    ],
    [
      icon('Route'),
      'Trade follows packages',
      'Dashed routes join projects that share a package name. Inspect a planet to read its current manifest and connections.',
    ],
    [
      icon('Satellite'),
      'Releases become moons',
      'Up to eight satellites orbit a planet as published releases appear.',
    ],
    [
      icon('GitPullRequest'),
      'Pull requests fly by',
      'A ship flies while a pull request is open, up to six at once. Find every loaded request in the inspector.',
    ],
    [
      icon('Clock'),
      'Travel in time',
      'Play or drag the timeline to replay repository creation and loaded commits. Inside a repository, playback skips through quiet periods. Bars show their combined frequency. Press Space to play, / to search, and Escape to return.',
    ],
  ]
  modal(
    'Field guide',
    rows
      .map(
        ([svg, title, txt]) =>
          '<div class="field">' + svg + '<p><strong>' + title + '</strong>' + txt + '</p></div>',
      )
      .join('') + '<button class="secondary" id="try-demo">Explore the offline demo</button>',
  )
}
export function details(p: Profile, r: Repo, at: number, busy: boolean) {
  const h = r.history
  const { count, dormant } = activity(r, at)
  const { tint, name } = biome(r.language)
  const demo = p.mode === 'demo'
  const root =
    'https://github.com/' + encodeURIComponent(p.login) + '/' + encodeURIComponent(r.name)
  const link = (text: string, path = '', user = false) =>
    demo
      ? '<span>' + esc(text) + '</span>'
      : '<a target="_blank" rel="noopener noreferrer" href="' +
        esc(user ? 'https://github.com/' + encodeURIComponent(path) : root + path) +
        '">' +
        esc(text) +
        icon('ArrowUpRight') +
        '</a>'
  const since = month(r.created, true)
  const meta =
    '<div class="row"><span class="chip"><i class="swatch" style="--color:' +
    tint +
    '"></i>' +
    esc(r.language || 'Unknown language') +
    '</span>' +
    (demo ? 'Demo' : link('GitHub')) +
    '</div><h2>' +
    esc(r.name) +
    '</h2><p>' +
    esc(r.description || '') +
    '</p><p class="note">' +
    (r.fork ? 'Forked ' : 'Created ') +
    since +
    (dormant ? ' · Dormant ruins' : ' · ' + name) +
    '</p>'
  if (!h)
    return (
      meta +
      '<p>' +
      (busy ? 'Loading public history…' : 'Only repository metadata is available.') +
      '</p>' +
      (busy ? '' : '<button id="retry" class="secondary">Load history</button>')
    )
  const commits = h.commits.slice(0, count)
  const releases = h.releases.filter((x) => x.at <= at)
  const pulls = h.pulls.filter((x) => x.at <= at)
  const contributors = [...new Set(commits.map((c) => c.author).filter(Boolean))]
  const paths = routes(p.repos.filter((x) => x.created <= at)).filter((x) => x.a === r || x.b === r)
  const stats =
    '<div class="stats">' +
    [
      [number(count), count === 1 ? 'Commit' : 'Commits'],
      [contributors.length, contributors.length === 1 ? 'Author' : 'Authors'],
      [releases.length, releases.length === 1 ? 'Release' : 'Releases'],
    ]
      .map(([n, label]) => '<span><strong>' + n + '</strong>' + label + '</span>')
      .join('') +
    '</div>'
  const group = (title: string, rows: string[]) =>
    '<details><summary>' +
    title +
    ' (' +
    rows.length +
    ')</summary>' +
    (rows.join('') || '<p class="note">None observed by this date.</p>') +
    '</details>'
  const row = (item: string, note = '') =>
    '<div class="row">' + item + '<span class="note">' + esc(note) + '</span></div>'
  const sum = Object.values(h.languages).reduce((a, b) => a + b, 0)
  const latest = commits.at(-1)
  return (
    meta +
    stats +
    (latest
      ? row(
          link(latest.sha.slice(0, 7), '/commit/' + encodeURIComponent(latest.sha)),
          'Latest · ' + month(latest.date, true),
        )
      : '<p class="note">No observed commits yet.</p>') +
    (h.gaps.length
      ? '<p class="error">Incomplete ' +
        esc(h.gaps.join(', ')) +
        '.</p><button class="secondary" id="retry">' +
        (busy ? 'Loading…' : 'Retry history') +
        '</button>'
      : '') +
    '<button class="secondary" id="replay">' +
    icon('RotateCcw') +
    'Replay repository</button><h3>Flight log</h3>' +
    group(
      'Commits',
      commits
        .reverse()
        .map((c) =>
          row(link(c.sha.slice(0, 7), '/commit/' + encodeURIComponent(c.sha)), month(c.date, true)),
        ),
    ) +
    group(
      'Contributors',
      contributors.map((u) => row(link('@' + u, u, true))),
    ) +
    group(
      'Languages today',
      Object.entries(h.languages).map(([key, v]) =>
        row('<span>' + esc(key) + '</span>', ((v * 100) / sum).toFixed(1) + '%'),
      ),
    ) +
    group(
      'Releases',
      releases.map((x) =>
        row(link(x.tag, '/releases/tag/' + encodeURIComponent(x.tag)), month(x.at, true)),
      ),
    ) +
    group(
      'Pull requests',
      pulls.map((x) =>
        row(
          link('#' + x.number, '/pull/' + x.number),
          !x.closed || x.closed > at ? 'Open' : x.merged ? 'Merged' : 'Closed',
        ),
      ),
    ) +
    group(
      'Dependencies today',
      h.dependencies.map((d) => row(link(d.name, '/blob/HEAD/' + encodeURIComponent(d.file)))),
    ) +
    group(
      'Trade routes',
      paths.map((x) => {
        const target = x.a === r ? x.b : x.a
        return row(
          '<button data-visit="' + esc(target.name) + '">' + esc(target.name) + '</button>',
          x.name,
        )
      }),
    ) +
    '<p class="note">Default branch · Includes inherited commits and linked GitHub authors. Languages and packages reflect the latest survey.</p>'
  )
}
