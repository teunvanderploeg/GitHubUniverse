import { execFileSync } from 'node:child_process'
const blender =
  process.env.BLENDER ??
  (process.platform === 'darwin' ? '/Applications/Blender.app/Contents/MacOS/Blender' : 'blender')
for (const scene of ['gas', 'ice', 'ocean', 'rock', 'kit', 'city']) {
  console.log('Baking ' + scene)
  execFileSync(
    blender,
    [
      '--background',
      '--factory-startup',
      '--threads',
      '2',
      '--python-exit-code',
      '1',
      '--python',
      'scripts/blender/' + scene + '.py',
    ],
    { stdio: 'inherit' },
  )
}
