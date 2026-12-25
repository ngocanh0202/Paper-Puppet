/** ComfyUI giả ở cổng 8000 để thử giao diện trên máy không có card đồ họa: npm run dev:fake */
import sharp from 'sharp'
import { startFakeComfy } from './fakeComfy.ts'
import { objectInfo } from './objectInfo.ts'

const comfy = await startFakeComfy(Number(process.argv[2] ?? 8000))
comfy.objectInfo = objectInfo()
comfy.device.name += ' (giả lập)'
comfy.setImage(async (graph) => {
  const text = String(graph.pos!.inputs.text)
  const seed = Number(graph.noise!.inputs.noise_seed)
  await new Promise((r) => setTimeout(r, 300))
  const open = text.includes('wide open')
  const mood = ['deadpan', 'smug', 'terrified', 'furious', 'cheerful', 'drooping', 'surprised', 'suspicious'].findIndex((w) => text.includes(w))
  const [l, r] = [[0, 0], [0, -22], [-18, 18], [18, -18], [-8, 8], [-24, 24], [-20, 20], [16, 0]][mood] ?? [0, 0]
  const robe = text.includes('teal') ? '#4f7480' : text.includes('crimson') ? '#a8463a' : text.includes('olive') ? '#6e7f5b' : `hsl(${seed % 280},35%,45%)`
  const hat = text.includes('straw') ? '<path d="M230 300 L416 170 L602 300Z" fill="#c8a661"/>' : text.includes('helmet') ? '<path d="M280 300 Q416 130 552 300Z" fill="#3a3f46"/>' : '<path d="M310 300 V200 H522 V300Z" fill="#22262a"/>'
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="832" height="1216"><rect width="100%" height="100%" fill="#ff00ff"/>
    <g stroke="#17191b" stroke-width="${10 + (text.length % 9)}" stroke-linejoin="round" stroke-linecap="round">
    <path d="M300 560 Q416 510 532 560 L590 1080 Q416 1130 242 1080Z" fill="${robe}"/><path d="M262 860 H570"/>
    <circle cx="416" cy="400" r="150" fill="#fbe7cf"/>${hat}
    <path d="M330 ${360 - l!} L390 ${360 + l!} M450 ${360 + r!} L510 ${360 - r!}" fill="none"/><circle cx="365" cy="405" r="8"/><circle cx="475" cy="405" r="8"/>
    ${open ? '<ellipse cx="420" cy="480" rx="34" ry="26" fill="#6b2018"/>' : '<path d="M385 480 H455"/>'}</g></svg>`)).png().toBuffer()
})
console.log(`ComfyUI giả đang chạy tại ${comfy.url}`)
