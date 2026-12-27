import { z } from 'zod'
import { GESTURES, HANDS, poseArms, type ArmPose, type ArmRig, type Gesture, type GestureUse, type Hand, type RigBody } from './paper/gesture.ts'
import type { PersonLayers } from './paper/person.ts'
import type { Context2D, Sprite } from './sprite.ts'

const ArmRigSchema: z.ZodType<ArmRig> = z.object({
  x: z.number(), y: z.number(), upper: z.number(), fore: z.number(),
  rest: z.object({ shoulder: z.number(), elbow: z.number(), hand: z.enum(Object.keys(HANDS) as [Hand, ...Hand[]]), item: z.number(), behind: z.boolean(), holds: z.boolean(), loose: z.boolean() }),
})
const BodySchema: z.ZodType<RigBody> = z.object({ cx: z.number(), chin: z.number(), head: z.number(), turned: z.boolean(), behind: z.boolean().optional(), arms: z.tuple([ArmRigSchema, ArmRigSchema]) })
/**
 * Bộ rối của một biểu cảm: mọi mảnh nằm chung một tờ. `pieces` ghi chỗ trên tờ (x, y, rộng, cao, tính bằng điểm ảnh)
 * rồi tới chỗ góc trái trên của mảnh trong hình, tính từ gốc của mảnh. `scale` là số điểm ảnh cho một đơn vị vẽ.
 */
export const PuppetSchema = z.object({
  rev: z.number(), view: z.object({ x: z.number(), y: z.number() }), width: z.number(), scale: z.number(), body: BodySchema,
  pieces: z.record(z.string(), z.tuple([z.number(), z.number(), z.number(), z.number(), z.number(), z.number()])),
})
export type Puppet = z.infer<typeof PuppetSchema>

export const gestureOf = (own: Record<string, Gesture> = {}) => (id: string): Gesture | undefined => (Object.hasOwn(GESTURES, id) ? GESTURES[id]!.gesture : own[id])

const RAD = Math.PI / 180
/** Bóng của mảnh giấy, khớp với bóng vẽ sẵn trong thân. Vẽ sẵn thành một mảnh riêng, vì canvas tính bóng ở khung Full HD mất nửa giây một người. */
const SHADOW = { color: '#1f120a', opacity: 0.42, blur: 5, x: 4, y: 8 }
const SHADE = '~'
const shade = (art: string) => `<defs><filter id="shade" filterUnits="userSpaceOnUse" x="-1200" y="-1200" width="3600" height="3600" color-interpolation-filters="sRGB"><feGaussianBlur in="SourceAlpha" stdDeviation="${SHADOW.blur}" result="b"/><feFlood flood-color="${SHADOW.color}" flood-opacity="${SHADOW.opacity}"/><feComposite in2="b" operator="in"/></filter></defs><g filter="url(#shade)">${art}</g>`
/** Các mảnh cần vẽ của một bộ rối. Mảnh rời đặt gốc (khớp) ở `at`, gần giữa khung nhìn cho đủ chỗ. */
export function puppetParts(layers: PersonLayers, mood: string): { body: RigBody; parts: { name: string; art: string; at: [number, number] }[] } {
  const { view } = layers
  const { body, back, middle, front, pieces } = layers.rig()
  const face = (mouth: 'closed' | 'open') => front + layers.face(mood, mouth) + layers.over + layers.brows(mood)
  const at: [number, number] = [view.x + view.w / 2, view.y + view.h * 0.56]
  // Bóng của mảnh rời để lúc ráp mới vẽ, vì mảnh còn xoay.
  const loose = (art: string) => `<g transform="translate(${at.join(' ')})">${art.replaceAll(' filter="url(#cut)"', '')}</g>`
  return {
    body, parts: [
      ...Object.entries({ back, middle, closed: face('closed'), open: face('open') }).map(([name, art]) => ({ name, art, at: [0, 0] as [number, number] })),
      ...Object.entries(pieces).filter(([, art]) => art).flatMap(([name, art]) => [{ name, art: loose(art), at }, { name: name + SHADE, art: shade(loose(art)), at }]),
    ].filter((p) => p.art),
  }
}

/** Vẽ con rối trong hệ tọa độ của bộ khung. */
export function drawPuppet(ctx: Context2D, sheet: Pick<Sprite, 'source'>, { pieces, scale, body }: Puppet, [left, right]: [ArmPose, ArmPose], open: boolean): void {
  const put = (name: string, dx = 0, dy = 0) => {
    const piece = pieces[name]
    if (!piece) return
    const [sx, sy, w, h, x, y] = piece
    ctx.drawImage(sheet.source, sx, sy, w, h, x + dx, y + dy, w / scale, h / scale)
  }
  const arm = (pose: ArmPose, side: 0 | 1) => {
    const rig = body.arms[side]
    const out = side ? 1 : -1
    /** Dán mảnh kèm bóng. Mảnh đang xoay `turn` độ, nhưng bóng luôn đổ về một phía. */
    const lay = (name: string, turn: number, mirror = out) => {
      const [c, s] = [Math.cos(turn * RAD), Math.sin(turn * RAD)]
      const x = SHADOW.x * mirror
      put(name + SHADE, c * x - s * SHADOW.y, s * x + c * SHADOW.y)
      put(name)
    }
    const bent = pose.shoulder + pose.elbow
    ctx.save()
    ctx.translate(rig.x, rig.y)
    ctx.scale(out, 1)
    ctx.rotate(-pose.shoulder * RAD)
    ctx.save()
    ctx.translate(0, rig.upper)
    ctx.rotate(-pose.elbow * RAD)
    lay('fore', bent)
    ctx.translate(0, rig.fore)
    if (pose.holds) {
      ctx.save()
      ctx.rotate((pose.item + bent) * RAD)
      // Đồ cầm không soi gương theo tay, để chữ trên cờ không bị ngược.
      ctx.scale(out, 1)
      lay(side ? 'right' : 'left', -pose.item * out, 1)
      ctx.restore()
    }
    ctx.rotate(-pose.wrist * RAD)
    lay(pose.hand, bent + pose.wrist)
    ctx.restore()
    lay('upper', pose.shoulder)
    ctx.restore()
  }
  const at = (depth: ArmPose['depth']) => { if (left.depth === depth) arm(left, 0); if (right.depth === depth) arm(right, 1) }
  put('back')
  at('behind')
  put('middle')
  at('body')
  put(open ? 'open' : 'closed')
  at('top')
}

export const armsAt = (puppet: Puppet, uses: GestureUse[], own: Record<string, Gesture> | undefined, t: number, seconds: number) => poseArms(puppet.body, uses, gestureOf(own), t, seconds)
