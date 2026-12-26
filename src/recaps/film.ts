import { DAY, month } from '../model'
import { biome } from '../palette'
import type { Stage } from '../stage'
import { chapters, DURATION, through, type Summary } from './stats'

const white = '#f5f9ff',
  soft = '#c4d2ec',
  aqua = '#85f3df',
  amber = '#ffce85'
const space = '"Space Grotesk Variable", sans-serif'
const sans = '"DM Sans Variable", sans-serif'
const integer = new Intl.NumberFormat('en-US')
const fmt = (n: number) => integer.format(n)
const plural = (n: number, label: string) => fmt(n) + ' ' + label + (n === 1 ? '' : 's')
const clamp = (x: number) => Math.min(1, Math.max(0, x))
const rise = (x: number) => 1 - Math.pow(1 - clamp(x), 3)
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const monthNames = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

export function shot(s: Summary, seconds: number) {
  const part = Math.max(
    0,
    Math.min(
      chapters.length - 2,
      chapters.findLastIndex((t) => t <= seconds),
    ),
  )
  const elapsed = seconds - chapters[part],
    length = chapters[part + 1] - chapters[part]
  const at = Math.round(
    mix(s.start, s.end, clamp((seconds - chapters[1]) / (chapters[2] - chapters[1] - 0.28))),
  )
  const showcase = s.collaboration?.repo ?? s.releaseLeader?.repo
  const focus = part === 2 || part === 3 ? s.feature?.repo : part === 5 ? showcase : undefined
  const leaving = part === 4 ? s.feature?.repo : part === 6 ? showcase : undefined
  return { part, elapsed, length, at, focus, leaving, seconds }
}
type Shot = ReturnType<typeof shot>
type Context = CanvasRenderingContext2D

// Reframe the existing live render rather than allocating a second WebGL context.
// The anchors correspond to Stage's wide and narrow inspector compositions.
function background(c: Context, stage: Stage, frame: Shot) {
  const { width: w, height: h } = c.canvas,
    tall = h > w
  const { seconds: t, part, elapsed } = frame
  const { sky, nebula, w: sw, h: sh, mobile } = stage
  c.fillStyle = '#020715'
  c.fillRect(0, 0, w, h)
  if (sky.naturalWidth) {
    const scale =
      Math.max(w / sky.naturalWidth, h / sky.naturalHeight) * (stage.motion ? 1 + t * 0.002 : 1)
    const width = sky.naturalWidth * scale,
      height = sky.naturalHeight * scale
    c.drawImage(sky, (w - width) / 2, (h - height) / 2, width, height)
  }
  if (nebula.width && nebula.height && !nebula.hidden) c.drawImage(nebula, 0, 0, w, h)
  const orbitScale = mobile
    ? Math.min(sw / 395, (sh - 200) / 455)
    : Math.min(sw / 1350, (sh - 100) / 745)
  const margin = mobile ? 0 : Math.min(sw * 0.36, 426)
  const radius = mobile
    ? Math.min(sw * 0.277, sh * 0.134)
    : Math.min((sw - margin) * 0.295, sh * 0.29)
  // Match Stage's flight easing on both arrival and departure so the crop
  // follows the camera all the way back out to the galaxy.
  const remaining = stage.motion ? Math.exp(-elapsed * 6.7) : 0
  const focus = frame.focus ? (part === 3 ? 1 : 1 - remaining) : frame.leaving ? remaining : 0
  const sourceX = 0.505 * sw - focus * margin * 0.5
  const sourceY = (mobile ? 0.485 - focus * 0.16 : 0.47) * sh
  const orbitUnit = mobile ? (tall ? 1.87 : 1.55) : tall ? 0.69 : 0.93
  const zoom = mix(
    orbitUnit / Math.max(0.085, orbitScale),
    (tall ? 193 : 185) / Math.max(12, radius),
    focus,
  )
  const movement = stage.motion ? 1 + Math.sin(t * 0.72) * 0.052 : 1
  const scale = zoom * movement
  const x = w * (tall ? 0.5 : 0.716) - sourceX * scale
  const y = h * (tall ? 0.325 : 0.5) - sourceY * scale
  c.drawImage(stage.lines, x, y, sw * scale, sh * scale)
  if (stage.gpu) c.drawImage(stage.space, x, y, sw * scale, sh * scale)

  const fade = tall ? c.createLinearGradient(0, h, 0, 0) : c.createLinearGradient(0, 0, w, 0)
  fade.addColorStop(0, '#020619f7')
  fade.addColorStop(0.26, '#05091ee8')
  fade.addColorStop(tall ? 0.47 : 0.42, '#040a20bd')
  fade.addColorStop(tall ? 0.61 : 0.58, '#060b1e13')
  fade.addColorStop(1, '#02061700')
  c.fillStyle = fade
  c.fillRect(0, 0, w, h)
  const shade = c.createLinearGradient(0, 0, 0, h)
  shade.addColorStop(0, '#010416e6')
  shade.addColorStop(0.2, '#02051b00')
  shade.addColorStop(0.75, '#02051b00')
  shade.addColorStop(1, '#010416e6')
  c.fillStyle = shade
  c.fillRect(0, 0, w, h)
}

function mark(c: Context, x: number, y: number) {
  c.save()
  c.translate(x, y)
  c.lineWidth = 2.4
  c.strokeStyle = white
  c.beginPath()
  c.arc(0, 0, 13, 0, Math.PI * 2)
  c.stroke()
  c.strokeStyle = aqua
  c.beginPath()
  c.ellipse(0, 0, 22, 6, -0.54, 0, Math.PI * 2)
  c.stroke()
  c.fillStyle = white
  c.beginPath()
  c.arc(13, -13, 3.8, 0, Math.PI * 2)
  c.fill()
  c.restore()
}

function calendar(c: Context, s: Summary, width: number, y: number, progress: number) {
  const offset = (new Date(s.start).getUTCDay() + 6) % 7
  const weeks = Math.ceil((offset + (Date.UTC(s.year + 1, 0, 1) - s.start) / DAY) / 7)
  const unit = width / weeks
  const max = Math.log1p(Math.max(1, ...s.activity))
  for (const [i, n] of s.activity.entries()) {
    const index = i + offset
    const inStreak = i >= s.streak.start && i < s.streak.start + s.streak.length
    const reveal = clamp(progress * 1.1 - i / s.activity.length)
    c.save()
    c.globalAlpha *= n && reveal > 0 ? 0.46 + (0.54 * Math.log1p(n)) / max : 0.18
    c.fillStyle = n && reveal > 0 ? (inStreak ? amber : aqua) : soft
    c.fillRect(Math.floor(index / 7) * unit, y + (index % 7) * unit, unit - 2, unit - 2)
    c.restore()
  }
}

export function paint(c: Context, stage: Stage, s: Summary, f: Shot) {
  const { width: w, height: h } = c.canvas,
    tall = h > w
  const { part, elapsed, length, at, seconds } = f
  const gutter = tall ? 55 : 68
  const width = tall ? w - gutter * 2 : 545
  const text = (
    copy: string,
    x: number,
    y: number,
    size: number,
    color = white,
    max = width,
    weight = 630,
    font = space,
    align: CanvasTextAlign = 'left',
  ) => {
    c.fillStyle = color
    c.textAlign = align
    c.font = weight + ' ' + size + 'px ' + font
    const measured = c.measureText(copy).width
    if (measured > max) {
      const adjusted = Math.max(19, Math.floor((size * max) / measured))
      c.font = weight + ' ' + adjusted + 'px ' + font
      if (c.measureText(copy).width > max) {
        let keep = Math.floor(copy.length / 2)
        while (keep > 1 && c.measureText(copy.slice(0, keep) + '…' + copy.slice(-keep)).width > max)
          keep--
        copy = copy.slice(0, keep) + '…' + copy.slice(-keep)
      }
    }
    c.fillText(copy, x, y, max)
  }
  background(c, stage, f)
  const top = tall ? 84 : 60
  mark(c, gutter + 20, top)
  text('GitHub Universe', gutter + 52, top + 9, 26)
  if (part !== 0)
    text(
      '@' + s.profile + '  /  ' + s.year,
      w - gutter,
      top + 8,
      23,
      soft,
      tall ? 320 : 640,
      520,
      sans,
      'right',
    )
  const muted = s.demo
    ? 'Offline demo'
    : s.partial
      ? 'Partial public history'
      : 'Public repositories'
  const note = muted + '  ·  Through ' + month(s.end, true)
  const foot = h - (tall ? 95 : 58)
  text(note, gutter, foot, 19, soft, w - gutter * 2, 500, sans)
  const barW = (w - gutter * 2 - 6 * 7) / 7
  for (let i = 0; i < 7; i++) {
    const x = gutter + i * (barW + 7)
    c.fillStyle = '#d2e7ff36'
    c.fillRect(x, foot + 18, barW, 3)
    c.fillStyle = aqua
    c.fillRect(x, foot + 18, barW * (i < part ? 1 : i === part ? clamp(elapsed / length) : 0), 3)
  }
  const entry = stage.motion ? rise(elapsed * 1.25) : 1
  const alpha = stage.motion
    ? (part === 0 ? 1 : clamp((elapsed + 0.04) * 5)) * clamp((length - elapsed) * 5)
    : 1
  c.save()
  c.globalAlpha = alpha
  c.translate(gutter, (tall ? 767 : 248) + 22 * (1 - entry))
  const line = (copy: string, y: number) => text(copy, 0, y, 26, soft, width, 500, sans)
  const caption = (copy: string) => text(copy, 0, 0, 31, aqua, width, 570)
  const count = (n: number) => fmt(Math.round(n * entry))
  if (part === 0) {
    caption('A year in orbit')
    text(String(s.year), -5, 156, 171, white)
    text('@' + s.profile, 0, 223, 45, aqua)
  } else if (part === 1) {
    const newWorlds = through(s.births, at)
    caption(month(at))
    text(fmt(through(s.observed, at)), 0, 126, 133)
    line('Observed commits', 173)
    text(plural(newWorlds, 'new world'), 0, 236, 37, aqua)
    const progress = (at - s.start) / (Date.UTC(s.year + 1, 0, 1) - s.start)
    c.fillStyle = '#ebfaff2f'
    c.fillRect(0, 274, width, 3)
    c.fillStyle = aqua
    c.fillRect(0, 274, width * progress, 3)
    c.beginPath()
    c.arc(width * progress, 275, 6, 0, 2 * Math.PI)
    c.fill()
    for (const [i, name] of monthNames.entries())
      text(name, ((i + 0.5) * width) / 12, 308, 17, soft, width / 12, 500, sans, 'center')
  } else if (part === 2) {
    const feature = s.feature
    caption(s.growth ? 'Largest increase' : s.active ? 'Most active world' : 'In orbit')
    text(feature?.repo.name ?? 'Quiet skies', 0, 87, 68)
    if (s.growth) {
      text('+' + count(s.growth.delta), 0, 205, 101, aqua)
      line('Commits vs. the same period in ' + (s.year - 1), 251)
      line(plural(s.growth.commits, 'commit') + ' in ' + s.year, 293)
    } else if (feature) {
      text(plural(feature.commits, 'observed commit'), 0, 165, 44, aqua)
      line('Created ' + month(feature.repo.created, true), 223)
    } else line('No repositories observed this year.', 163)
  } else if (part === 3) {
    caption('Leading languages')
    if (s.languages.length) {
      line('Commits by primary project language', 48)
      for (const [i, l] of s.languages.slice(0, 3).entries()) {
        const y = 114 + i * 82
        text(l.name, 0, y, 36, white, width - 124)
        text(fmt(l.count), width, y, 33, soft, 112, 600, space, 'right')
        c.fillStyle = '#c9ddff26'
        c.fillRect(0, y + 16, width, 7)
        c.fillStyle = biome(l.name).tint
        c.fillRect(
          0,
          y + 16,
          ((width * l.count) / s.languages[0].count) *
            (stage.motion ? rise((elapsed - i * 0.13) * 1.3) : 1),
          7,
        )
      }
    } else {
      text(plural(s.active, 'active project'), 0, 110, 59)
      line('No language data for observed commits.', 170)
    }
  } else if (part === 4) {
    caption(s.personal ? 'Longest personal streak' : 'Longest project streak')
    text(plural(s.streak.length, 'day'), 0, 118, 110, white)
    const start = s.start + s.streak.start * DAY
    if (s.streak.length)
      line(
        month(start, true) +
          (s.streak.length > 1 ? ' – ' + month(start + (s.streak.length - 1) * DAY, true) : ''),
        171,
      )
    else line('No commit dates available.', 171)
    calendar(c, s, width, 207, stage.motion ? rise(elapsed / 1.65) : 1)
    text('Commit days in UTC', 0, 310, 21, soft, width, 500, sans)
  } else if (part === 5) {
    if (s.authors.length) {
      caption('Other contributors')
      line('Ranked by observed commits', 49)
      for (const [i, a] of s.authors.slice(0, 3).entries()) {
        const y = 128 + i * 70
        c.save()
        if (stage.motion) c.globalAlpha *= rise((elapsed - i * 0.16) * 1.7)
        text('@' + a.name, 0, y, 41, i === 0 ? white : soft, width - 108)
        text(fmt(a.count), width, y, 36, aqua, 100, 620, space, 'right')
        c.restore()
      }
    } else if (s.releases) {
      caption('Launches')
      text(plural(s.releases, 'release'), 0, 116, 82)
      line('Most releases', 185)
      text(s.releaseLeader.repo.name, 0, 251, 48, aqua)
    } else {
      caption('The busiest month')
      const peak = Math.max(...s.months)
      text(peak ? monthNames[s.months.indexOf(peak)] + ' ' + s.year : 'Quiet skies', 0, 115, 91)
      line(plural(peak, 'observed commit'), 181)
    }
  } else {
    caption('@' + s.profile)
    text(plural(s.worlds, 'world'), 0, 105, 82)
    text(plural(s.total, 'commit'), 0, 185, 59, white)
    text(plural(s.releases, 'release'), 0, 252, 44, aqua)
  }
  c.restore()
  const dark = stage.motion ? clamp((seconds - DURATION + 0.41) / 0.41) : 0
  if (dark) {
    c.fillStyle = 'rgba(2,7,21,' + dark + ')'
    c.fillRect(0, 0, w, h)
  }
}
