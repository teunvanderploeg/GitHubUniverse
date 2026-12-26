import type { Stage } from './stage'
import { $ } from './ui'
export class Monitor {
  private samples: number[] = []
  private last = 0
  private painted = 0
  private el = $('profiler')
  toggle() {
    this.el.hidden = !this.el.hidden
    this.samples = []
    this.last = 0
  }
  get active() {
    return !this.el.hidden
  }
  update(now: number, stage: Stage, away: boolean) {
    if (!this.active) return
    if (this.last && now - this.last < 1000) this.samples.push(now - this.last)
    this.last = now
    if (this.samples.length > 120) this.samples.shift()
    if (now - this.painted < 400 || !this.samples.length) return
    this.painted = now
    const sorted = this.samples.slice().sort((a, b) => a - b)
    const p95 = sorted[Math.ceil(0.95 * sorted.length) - 1]
    const fps = (1000 * sorted.length) / sorted.reduce((a, b) => a + b)
    const stats = stage.gpu?.renderer.info.render
    const mode = away
      ? 'Expedition'
      : !stats
        ? 'Canvas 2D'
        : !stage.nebula.hidden && stage.nebula.dataset.api === 'WebGPU'
          ? 'WebGL 2 + WebGPU'
          : 'WebGL 2'
    const graph = this.samples.map((dt, i) => i + ',' + (30 - Math.min(dt / 2, 30))).join(' ')
    this.el.innerHTML =
      '<b>' +
      Math.round(fps) +
      ' FPS</b> · p95 ' +
      p95.toFixed(1) +
      ' ms<br>' +
      mode +
      (!away && stats
        ? '<br>' + stats.calls + ' calls · ' + Math.round(stats.triangles / 1000) + 'k tris'
        : '') +
      '<svg viewBox="0 0 120 31" preserveAspectRatio="none" aria-hidden="true"><path d="M0 21.67H120" stroke="#fff4"/><polyline fill="none" stroke="currentColor" points="' +
      graph +
      '"/></svg>'
  }
}
