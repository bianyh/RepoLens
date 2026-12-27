// This is ordinary input for the real parsers, including an intentional cycle.
const Sample = {
  "src/main.ts":
    "import { mount } from './ui/App'\nimport { open } from './core/workspace'\nimport './telemetry'\n\nasync function main() {\n  mount(await open())\n}\nmain()",
  "src/ui/App.tsx":
    "import { Sidebar } from './Sidebar'\nimport { Canvas } from './Canvas'\nimport { Palette } from './Palette'\nimport { Reader } from './Reader'\nimport { store } from '../core/store'\nimport type { Workspace } from '../core/types'\n\nexport function mount(project: Workspace) {\n  store.set(project)\n  return <main><Sidebar/><Canvas/><Reader/><Palette/></main>\n}",
  "src/ui/Sidebar.tsx":
    "import { store } from '../core/store'\nimport { search } from '../search/index'\nexport function Sidebar(){ return <aside/> }",
  "src/ui/Canvas.tsx":
    "import { render } from '../render/scene'\nimport { store } from '../core/store'\nexport const Canvas = () => <canvas/>",
  "src/ui/Palette.tsx":
    "import { search } from '../search/index'\nimport { keys } from './shortcuts'\nexport function Palette() { return <input/> }",
  "src/ui/shortcuts.ts": "export const keys = ['f','g','r']",
  "src/ui/Reader.tsx":
    "import { colors } from '../render/color'\nimport type { Snippet } from '../core/types'\nexport function Reader(){ return <article/> }",
  "src/core/workspace.ts":
    "import { parse } from './parse'\nimport { read } from '../io/files'\nimport { store } from './store'\nexport async function open(){return parse(await read())}",
  "src/core/parse.ts":
    "import type { Workspace } from './types'\nexport const parse = (source: string): Workspace => JSON.parse(source)",
  "src/core/types.ts":
    "export type Workspace = { files: string[] }\nexport interface Snippet { line: number }",
  "src/core/store.ts":
    "import { subscribe } from './events'\nimport { persist } from '../io/cache'\nimport type { Workspace } from './types'\nexport const store = { set: persist }",
  "src/core/events.ts":
    "import { store } from './store'\nexport function subscribe(){return store}",
  "src/io/cache.ts":
    "import { save } from './files'\nexport function persist(v){return save(v)}",
  "src/io/files.ts":
    "export function read(){return '{}'}\nexport function save(value){return String(value)}",
  "src/render/scene.ts":
    "import { colors } from './color'\nimport { layout } from './layout'\nimport { camera } from './camera'\nexport function render(){return layout(camera)}",
  "src/render/layout.ts":
    "import type { Workspace } from '../core/types'\nexport function layout(data: Workspace){return data.files}",
  "src/render/camera.ts": "export const camera = {zoom:1}",
  "src/render/color.ts": "export const colors = ['blue','green']",
  "src/search/index.ts":
    "import { words } from './tokenize'\nimport { score } from './score'\nimport { store } from '../core/store'\nexport function search(query){return score(words(query))}",
  "src/search/tokenize.ts": "export const words = (s:string) => s.split(' ')",
  "src/search/score.ts":
    "import { words } from './tokenize'\nexport const score = input => input.length",
  "src/telemetry.ts":
    "import { subscribe } from './core/events'\nexport const start = subscribe",
  "tests/search.test.ts":
    "import { search } from '../src/search/index'\nconsole.log(search('planet'))",
  "tests/core.test.ts":
    "import { parse } from '../src/core/parse'\nconsole.log(parse('{}'))",
};
