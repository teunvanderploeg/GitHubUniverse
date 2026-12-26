import { DAY, random, type Profile, type Repo } from './model'
export function demo(total = 12): Profile {
  const asOf = Date.UTC(2026, 11, 31)
  const names = [
    'Cinder',
    'Tidepool',
    'Mirage',
    'Icefall',
    'Sundial',
    'Rosewater',
    'Arboretum',
    'Horizon',
    'Delta',
    'Nimbus',
    'Waypoint',
    'Solstice',
  ]
  const types = ['Rust', 'Swift', 'TypeScript', 'PHP', 'JavaScript', 'Java', 'Python', 'Go']
  const rng = random(33)
  const repos: Repo[] = Array.from({ length: total }, (_, i) => {
    const created = asOf - ((i % 10) + 2) * 158 * DAY
    const pushed = i === 5 ? created + 51 * DAY : asOf - (i * DAY) / 2
    const count = Math.floor(rng() * 200) + 20
    const date = (n: number) => Math.round(created + (pushed - created) * n)
    return {
      name: names[i] ?? 'Star-' + i,
      created,
      pushed,
      language: types[i % types.length],
      size: Math.floor(6000 * rng()),
      stars: i,
      fork: false,
      description: 'Fictional repository from the offline demonstration.',
      branch: 'main',
      history: {
        commits: Array.from({ length: count }, (_, j) => ({
          sha: (j + 20000000).toString(16),
          date: date(j / count),
          author: ['luna', 'kai', 'rhea', 'cosmo'][j % 4],
          subject: [
            'Draw harbor lights after sunset',
            'Add a compass to the pilot view',
            'Smooth the orbital camera',
            'Map the outer islands',
            'Synchronize the station clock',
            'Fix reflections in shallow water',
            'Update the launch sequence',
            'Rebuild the transfer station',
            'Add tests for the landing gear',
          ][(i + j) % 9],
        })),
        releases: [
          { at: date(0.23), tag: 'v1.0' },
          { at: date(0.71), tag: 'v2.0' },
        ],
        pulls: [
          { at: date(0.4), closed: date(0.6), merged: true, number: 1 },
          { at: date(0.86), closed: 0, merged: false, number: 2 },
        ],
        languages: { [types[i % types.length]]: 92, Shell: 8 },
        dependencies: [{ name: 'relay-' + (i % 4), file: 'package.json' }],
        gaps: [],
      },
    }
  })
  return { login: 'orbital-lab', mode: 'demo', repos, more: false, asOf }
}
