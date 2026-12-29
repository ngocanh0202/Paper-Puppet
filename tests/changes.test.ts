import { readFile, writeFile } from 'node:fs/promises'
import type { FastifyInstance } from 'fastify'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { createApp } from '../src/server/app.ts'
import { startApprovedKit, scene, type EpisodeKit } from './episodeKit.ts'
import { sound } from './sounds.ts'

let kit: EpisodeKit
let app: FastifyInstance
let ids: string[]
beforeEach(async () => {
  kit = await startApprovedKit()
  app = createApp(kit)
  const script = (await kit.script.get(kit.slug))!
  ids = script.beats[0]!.lines.map((l) => l.id)
  await kit.board.propose(kit.slug, script.beats[0]!.id, [scene([ids[0]!]), scene([ids[1]!])])
})
afterEach(async () => { await app.close(); await kit.close() })

const at = (rest: string) => `/api/episodes/${kit.slug}/${rest}`
const agent = { 'x-paper-puppet-actor': 'agent' }
const asked = (text: string) => ({ ...agent, 'x-paper-puppet-asked': encodeURIComponent(text) })
const said = (text: string) => ({ ...agent, 'x-paper-puppet-owner-said': encodeURIComponent(text) })
const post = async (path: string, body: object, headers: Record<string, string> = {}) => {
  const res = await app.inject({ method: 'POST', url: at(path), payload: body, headers })
  return { status: res.statusCode, body: res.json() }
}
const changes = async () => (await app.inject({ url: at('changes') })).json()
const now = async () => (await kit.timeline.get(kit.slug))!.timeline
const tail = async (scene: number, seconds: number) => { const t = await now(); return { patches: [{ sceneId: t.scenes[scene]!.id, tail: seconds }], rev: t.rev } }

test('dựng lần đầu thì tự do; đã có video thì agent phải có lời chủ kênh', async () => {
  expect((await post('timeline/build', {}, agent)).status).toBe(200)
  expect((await post('timeline/build', {}, agent)).status).toBe(200) // không có gì mới nên không đổi video
  const blocked = await post('timeline/edit', await tail(0, 2), agent)
  expect(blocked.status).toBe(403)
  expect(blocked.body.error).toContain('hỏi chủ kênh')
  const t = await now()
  expect(t.scenes[0]!.tail).not.toBe(2)
  expect((await post('timeline/music', { music: [], rev: t.rev }, agent)).status).toBe(403)
  expect((await post('voice/speak', {}, agent)).status).toBe(403)
  expect((await app.inject({ method: 'POST', url: at(`voice/${ids[0]}/takes`), payload: sound([0.5, 0.5]), headers: { ...agent, 'content-type': 'application/octet-stream' } })).statusCode).toBe(403)
  expect((await kit.voice.get(kit.slug)).lines[0]!.takes).toHaveLength(0)
  expect((await post('timeline/edit', await tail(0, 2))).status).toBe(200) // chủ kênh trên trang
  expect((await changes()).changes).toEqual([])
})

test('có lời cho phép thì sửa được, nhưng vẫn là agent: không khóa và không đè chỗ chủ kênh', async () => {
  await post('timeline/build', {})
  await post('timeline/edit', await tail(1, 3))
  expect((await post('timeline/edit', await tail(1, 1), asked('sửa nhịp đi'))).body.error).toContain('chủ kênh đã tự chỉnh')
  const edited = await post('timeline/edit', await tail(0, 2), asked('sửa nhịp đi'))
  expect(edited.body.timeline.scenes[0]).toMatchObject({ tail: 2, kept: ['tail'], locked: [] })
  expect((await kit.ownerActions.list()).actions).toEqual([])
  expect((await changes()).changes).toMatchObject([{ said: 'sửa nhịp đi', what: ['Nhịp nghỉ cuối cảnh'], sceneIds: [edited.body.timeline.scenes[0].id], canRestore: true }])
})

test('sửa liền nhau theo cùng một lời thì gộp thành một đợt; chủ kênh chen vào thì tách đợt', async () => {
  await post('timeline/build', {})
  await post('timeline/edit', await tail(0, 2), asked('sửa đi'))
  await post('timeline/edit', await tail(1, 2), asked('sửa đi'))
  expect((await changes()).changes).toHaveLength(1)
  expect((await changes()).changes[0].sceneIds).toHaveLength(2)
  await post('timeline/edit', { ...(await tail(0, 0)), patches: [{ sceneId: (await now()).scenes[0]!.id, id: (await now()).scenes[0]!.clips.find((c) => c.track === 'caption')!.id, set: { size: 1.3 } }] })
  await post('timeline/edit', await tail(1, 4), asked('sửa đi'))
  await post('timeline/edit', await tail(1, 5), said('đặt 5 giây'))
  expect((await changes()).changes.map((c: { said: string }) => c.said)).toEqual(['đặt 5 giây', 'sửa đi', 'sửa đi'])
})

test('lấy lại như trước đợt sửa: chỉ những cảnh AI đã đụng, và hoàn tác được', async () => {
  await post('timeline/build', {})
  const first = (await now()).scenes[0]!.tail
  await post('timeline/edit', await tail(0, 2), asked('sửa đi'))
  await post('timeline/edit', await tail(1, 7)) // chủ kênh sửa cảnh khác sau đó
  const [change] = (await changes()).changes
  const t = await now()
  expect((await post(`changes/${change.id}/restore`, { rev: t.rev }, agent)).status).toBe(403)
  expect((await post(`changes/${change.id}/restore`, { rev: t.rev - 1 })).status).toBe(409)
  const back = await post(`changes/${change.id}/restore`, { rev: t.rev })
  expect(back.status).toBe(200)
  expect(back.body.timeline.scenes.map((s: { tail: number }) => s.tail)).toEqual([first, 7])
  expect((await changes()).changes[0]).toMatchObject({ id: change.id, canRestore: false, restored: expect.any(String) })
  const undone = await post('timeline/undo', { rev: back.body.timeline.rev })
  expect(undone.body.timeline.scenes.map((s: { tail: number }) => s.tail)).toEqual([2, 7])
})

test('tập đang tự động thì không cần hỏi, nhưng vẫn ghi lại', async () => {
  await post('timeline/build', {})
  await kit.auto.set(kit.slug, true)
  expect((await post('timeline/edit', await tail(0, 2), agent)).status).toBe(200)
  expect((await changes()).changes).toMatchObject([{ auto: true }])
})

test('đổi cỡ người đang có trong video cũng phải hỏi', async () => {
  await kit.lockedStyle()
  await kit.characters.create('lich-su-hai', { name: 'Lính Nam Hán', description: 'a soldier' })
  await kit.characters.create('lich-su-hai', { name: 'Người Lạ', description: 'a stranger' })
  await post('timeline/build', {})
  const size = async (slug: string, headers: Record<string, string>) => (await app.inject({ method: 'POST', url: `/api/characters/${slug}/size`, payload: { size: 0.7, rev: (await kit.characters.get(slug)).rev }, headers })).statusCode
  expect(await size('linh-nam-han', agent)).toBe(403)
  expect(await size('nguoi-la', agent)).toBe(200)
  expect(await size('linh-nam-han', asked('cho nó lùn lại'))).toBe(200)
  expect((await changes()).changes).toMatchObject([{ said: 'cho nó lùn lại', what: ['Đổi cỡ Lính Nam Hán'], canRestore: false }])
})

test('file của tập bị sửa thẳng ngoài app thì ghi vào nhật ký đúng một lần', async () => {
  await post('timeline/build', {})
  const file = kit.store.mediaPath(`episodes/${kit.slug}/timeline.json`)
  const doc = JSON.parse(await readFile(file, 'utf8'))
  doc.scenes[0].tail = 9
  await writeFile(file, JSON.stringify(doc))
  const t = await now()
  expect(t.scenes[0]!.tail).toBe(9)
  expect(t.rev).toBe(doc.rev + 1) // trang đang mở bản cũ sẽ không đè lên mà không biết
  await now()
  expect((await changes()).changes).toMatchObject([{ outside: true, what: ['File timeline bị sửa thẳng, không qua app'], canRestore: false }])
})

test('file từ bản cũ chưa có dấu niêm thì không báo nhầm', async () => {
  await post('timeline/build', {})
  const file = kit.store.mediaPath(`episodes/${kit.slug}/timeline.json`)
  const { seal, ...old } = JSON.parse(await readFile(file, 'utf8'))
  expect(seal).toEqual(expect.any(String))
  await writeFile(file, JSON.stringify(old, null, 2))
  await post('timeline/edit', await tail(0, 2))
  expect((await changes()).changes).toEqual([])
})
