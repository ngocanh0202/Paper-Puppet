import { NARRATOR, type Episode, type Line, type Scene, type Script, type Storyboard } from '../../shared/episode.ts'
import type { Mark } from '../../shared/moment.ts'
import type { VideoNotes } from '../../shared/notes.ts'
import type { Publish } from '../../shared/publish.ts'
import type { Render } from '../../shared/render.ts'
import type { VoiceDoc } from '../../shared/voice.ts'
import type { Clip, TimelineScene } from '../../shared/timeline.ts'
import type { TimelineDoc } from '../timeline.ts'

/**
 * Đi qua mọi chỗ một tập nhắc tới kho dùng chung. Gom món để gửi và đổi tên lúc nhận cùng dùng chỗ này,
 * nên thêm một chỗ nhắc tên mới thì chỉ sửa ở đây.
 */
export interface Names {
  character(slug: string): string
  background(name: string): string
  prop(name: string): string
  sound(id: string): string
  turn(id: string): string
  gesture(id: string): string
}

const given = <T, K extends string>(key: K, value: T | undefined): { [k in K]?: T } => (value === undefined ? {} : { [key]: value } as { [k in K]?: T })
/** Giọng dẫn chuyện là tên app đặt sẵn: vẫn báo là có dùng, nhưng không bao giờ đổi. */
const person = (n: Names) => (slug: string) => { const next = n.character(slug); return slug === NARRATOR ? slug : next }
/** `who`, `foe` có thể là người hoặc đạo cụ: người thì có mặt trong cảnh. */
const someone = (n: Names, people: string[]) => (x: string) => (people.includes(x) ? person(n)(x) : n.prop(x))
const maybe = <T>(f: (x: string) => T, x: string | undefined) => (x === undefined ? undefined : f(x))

const mapLines = (lines: Line[], n: Names): Line[] => lines.map((l) => ({ ...l, speaker: person(n)(l.speaker) }))

export const mapEpisode = (episode: Episode, n: Names): Episode => {
  const host = episode.made?.host
  return host?.slug ? { ...episode, made: { ...episode.made!, host: { ...host, slug: person(n)(host.slug) } } } : episode
}

export const mapScript = (script: Script, n: Names): Script => ({
  ...script,
  cast: script.cast.map((c) => ({ ...c, slug: person(n)(c.slug), ...given('of', maybe(person(n), c.of)) })),
  beats: script.beats.map((b) => ({
    ...b, lines: mapLines(b.lines, n), ...given('previousLines', b.previousLines && mapLines(b.previousLines, n)),
    stagings: b.stagings.map((s) => ({ ...s, lines: mapLines(s.lines, n), ...given('acts', s.acts?.map((a) => ({ ...a, who: person(n)(a.who) }))) })),
  })),
})

/** Giọng của từng vai. Ai có giọng thì đã có tên trong kịch bản, nên lúc gom món không cần đi qua đây. */
export const mapVoice = (doc: VoiceDoc, n: Names): VoiceDoc => ({
  ...doc, ...given('voices', doc.voices && Object.fromEntries(Object.entries(doc.voices).map(([who, voice]) => [person(n)(who), voice]))),
})

function mapScene(scene: Scene, n: Names): Scene {
  const who = someone(n, scene.actors.map((a) => a.character))
  return {
    ...scene,
    background: n.background(scene.background),
    props: scene.props.map(n.prop),
    actors: scene.actors.map((a) => ({
      ...a, character: person(n)(a.character), ...given('turn', maybe(n.turn, a.turn)), ...given('gesture', maybe(n.gesture, a.gesture)), ...given('on', maybe(n.prop, a.on)),
    })),
    ...given('shot', scene.shot && { ...scene.shot, ...given('who', maybe(who, scene.shot.who)) }),
    ...given('cuts', scene.cuts?.map((c) => ({ ...c, ...given('who', maybe(who, c.who)) }))),
    ...given('sounds', scene.sounds?.map((s) => ({ ...s, sound: n.sound(s.sound) }))),
    ...given('fx', scene.fx?.map((f) => ({ ...f, ...given('who', maybe(who, f.who)), ...given('foe', maybe(who, f.foe)) }))),
  }
}

export const mapBoard = (board: Storyboard, n: Names): Storyboard => {
  const set = <T extends { scenes: Scene[] }>(s: T): T => ({ ...s, scenes: s.scenes.map((x) => mapScene(x, n)) })
  return { ...board, beats: Object.fromEntries(Object.entries(board.beats).map(([id, b]) => [id, { ...b, ...given('current', b.current && set(b.current)), ...given('proposal', b.proposal && set(b.proposal)) }])) }
}

/** Khối do máy dựng có tên trong id: `<cảnh>.<hàng>.<tên>`. Tên đổi mà id không đổi thì lần dựng sau coi là khối khác. */
export function mapClipId(id: string, sceneId: string, n: Names): string {
  for (const track of ['background', 'prop', 'actor', 'sound'] as const) {
    const head = `${sceneId}.${track}.`
    if (!id.startsWith(head)) continue
    const [, key, more] = /^(.*?)(\+*)$/s.exec(id.slice(head.length))!
    if (track === 'background') return head + n.background(key!) + more
    if (track === 'prop') return head + n.prop(key!) + more
    if (track === 'actor') return head + person(n)(key!) + more
    const [, sound, rest] = /^(.*)(\.[^.]*\.(?:start|end))$/s.exec(key!) ?? [, key!, '']
    return head + n.sound(sound!) + rest + more
  }
  return id
}

function mapClip(c: Clip, sceneId: string, people: string[], n: Names): Clip {
  const who = someone(n, people)
  const ref = c.ref === undefined ? undefined : c.track === 'background' ? n.background(c.ref) : c.track === 'prop' ? n.prop(c.ref) : c.track === 'actor' ? person(n)(c.ref) : c.track === 'sound' ? n.sound(c.ref) : c.ref
  return {
    ...c, id: mapClipId(c.id, sceneId, n), ...given('ref', ref),
    ...given('speaker', maybe(person(n), c.speaker)), ...given('who', maybe(who, c.who)), ...given('foe', maybe(who, c.foe)),
    ...given('turn', maybe(n.turn, c.turn)), ...given('faces', c.faces?.map((f) => ({ ...f, turn: n.turn(f.turn) }))),
    ...given('on', c.on && { ...c.on, prop: n.prop(c.on.prop) }),
    ...given('gestures', c.gestures?.map((g) => ({ ...g, id: n.gesture(g.id) }))), ...given('acting', c.acting && { ...c.acting, id: n.gesture(c.acting.id) }),
    ...given('attends', c.attends && { ...c.attends, ...given('last', maybe(person(n), c.attends.last)) }),
  }
}

export function mapTimelineScene(scene: TimelineScene, n: Names): TimelineScene {
  const people = scene.clips.filter((c) => c.track === 'actor').flatMap((c) => c.ref ?? [])
  return { ...scene, clips: scene.clips.map((c) => mapClip(c, scene.id, people, n)), removed: scene.removed.map((id) => mapClipId(id, scene.id, n)) }
}

export function mapTimeline(doc: TimelineDoc, n: Names): TimelineDoc {
  const scenes = (list: TimelineScene[]) => list.map((s) => mapTimelineScene(s, n))
  const music = <T extends { sound: string }>(list: T[]) => list.map((m) => ({ ...m, sound: n.sound(m.sound) }))
  const steps = (list: TimelineDoc['undo']) => list.map((s) => ({ ...s, before: scenes(s.before), after: scenes(s.after), ...given('music', s.music && { before: music(s.music.before), after: music(s.music.after) }) }))
  return { ...doc, scenes: scenes(doc.scenes), ...given('music', doc.music && music(doc.music)), undo: steps(doc.undo), redo: steps(doc.redo) }
}

export const mapPublish = (publish: Publish, n: Names): Publish => ({
  ...publish,
  covers: publish.covers.map((c) => ({ ...c, scene: mapTimelineScene(c.scene, n), parts: Object.fromEntries(Object.entries(c.parts).map(([id, p]) => [mapClipId(id, c.scene.id, n), p])) })),
})

const mapMarks = (marks: Mark[], n: Names): Mark[] => marks.map((m) => ({ ...m, lines: m.lines.map((l) => ({ ...l, ...given('speaker', maybe(person(n), l.speaker)) })) }))
export const mapRender = (render: Render, n: Names): Render => ({ ...render, ...given('marks', render.marks && mapMarks(render.marks, n)) })
export const mapNotes = (doc: VideoNotes, n: Names): VideoNotes => ({ ...doc, notes: doc.notes.map((x) => ({ ...x, marks: mapMarks(x.marks, n) })) })
