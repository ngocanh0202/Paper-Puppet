import { readFile, readdir } from 'node:fs/promises'
import { expect, test } from 'vitest'
import { EXPRESSIONS } from '../src/server/prompts.ts'
import { guide } from '../src/server/guides.ts'
import { LIMIT } from '../src/mcp/pages.ts'
import { FX_NAMES } from '../src/shared/fx.ts'
import { GESTURES } from '../src/shared/paper/gesture.ts'

const root = new URL('../.claude/skills/', import.meta.url)
const TOPICS = { style: 'characters', script: 'script', dialogue: 'dialogue', interaction: 'interaction', director: 'director', voice: 'voice', video: 'video', continuity: 'continuity', publish: 'publish', auto: 'auto' }
const names = (await readdir(root)).filter((n) => n.startsWith('paper-puppet-'))
const textOf = (name: string) => readFile(new URL(`${name}/SKILL.md`, root), 'utf8')

test('skill nào cũng đọc được qua MCP, và nằm gọn trong một trang: dài hơn thì agent hay chỉ đọc nửa đầu', async () => {
  expect(names.toSorted()).toEqual(Object.values(TOPICS).map((n) => `paper-puppet-${n}`).toSorted())
  for (const topic of Object.keys(TOPICS)) expect((await guide(topic)).guide.length, topic).toBeLessThanOrEqual(LIMIT)
})

test('skill chỉ trỏ tới skill, hướng dẫn và hiệu ứng có thật', async () => {
  for (const name of names) {
    const text = await textOf(name)
    for (const [, other] of text.matchAll(/`(paper-puppet-[a-z]+)`/g)) expect(names, `${name} trỏ tới ${other}`).toContain(other)
    for (const [, topic] of text.matchAll(/`read_guide` `([a-z]+)`/g)) expect(Object.keys(TOPICS), name).toContain(topic)
    for (const [, topic] of text.matchAll(/`read_guide ([a-z]+)`/g)) expect(Object.keys(TOPICS), name).toContain(topic)
    for (const [, fx] of text.matchAll(/"name": "([a-z-]+)"/g)) expect(FX_NAMES, name).toContain(fx)
    for (const [, id] of text.matchAll(/"?gesture"?: "([a-z-]+)"/g)) expect(Object.keys(GESTURES), name).toContain(id)
    for (const [, mood] of text.matchAll(/"expression": "([a-z-]+)"/g)) expect(Object.keys(EXPRESSIONS), name).toContain(mood)
  }
})

test('mọi hiệu ứng đồ vật và đòn đánh đều có skill dạy dùng', async () => {
  const all = (await Promise.all(names.map(textOf))).join('\n')
  for (const fx of FX_NAMES) expect(all, fx).toContain(`\`${fx}\``)
})

test('file hướng dẫn cho agent nhắc tới mọi skill, và dặn rà lại cả bộ khi sửa một skill', async () => {
  const agents = await readFile(new URL('../AGENTS.md', import.meta.url), 'utf8')
  for (const name of names) expect(agents).toContain(`.claude/skills/${name}/SKILL.md`)
  expect(agents).toContain('rà lại toàn bộ bộ skill')
})
