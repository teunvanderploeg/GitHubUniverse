import { hash } from './model'
// Coast, highland, atmosphere and geological family.
const biomes = [
  ['#073376', '#33c9d6', '#69ccff', 'Ocean'],
  ['#842500', '#ff9e47', '#ff9055', 'Volcanic'],
  ['#350e76', '#cd96ff', '#b68dff', 'Gas giant'],
  ['#036478', '#89ffe1', '#73ffe9', 'Glacial'],
  ['#a04913', '#ffdf89', '#ffcf69', 'Dunes'],
  ['#653a61', '#ff8198', '#ff9499', 'Crystal'],
  ['#074247', '#b3dc63', '#8af1bc', 'Forest'],
  ['#293859', '#9eadcf', '#a3c6ff', 'Basalt'],
] as const
const kinds: Record<string, number> = {
  Swift: 0,
  Rust: 1,
  TypeScript: 2,
  PHP: 3,
  JavaScript: 4,
  Java: 5,
  Python: 6,
  '': 7,
  HTML: 1,
  CSS: 2,
  'C#': 3,
  Go: 0,
  Kotlin: 2,
  Lua: 0,
}
export function biome(lang: string) {
  const kind = Object.hasOwn(kinds, lang) ? kinds[lang] : hash(lang) % 7
  const [low, high, tint, name] = biomes[kind]
  return { low, high, tint, name, kind }
}
