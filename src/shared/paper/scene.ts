import { THING_SIZES } from './sizes.ts'
import { ArtError, cleanArt } from './art.ts'
import { COLORS, GRAIN, L, RIM, at, e, flat, fold, hash, line, n, p, r, randomFrom, shade, svg, type Part, type View } from './paint.ts'
import { matchPart } from './match.ts'
import { gatherOwns, keepOwns, ownOf, ownThings, type Owns } from './own.ts'
import { readColor } from './person.ts'
import { THINGS } from './things.ts'

const W = 1344
const H = 768
export const SCENE_VIEW: View = { x: 20, y: 10, w: W - 40, h: H - 23 }
export const SCENE_SIZE = { w: W, h: H }
type Random = () => number

interface Sky extends Part { tones: [string, string, string]; far: number; night?: true }
/** `far`: cảnh xa ngả về màu trời bao nhiêu. */
export const SKIES: Record<string, Sky> = {
  'binh-minh': { name: 'Bình minh', words: 'binh minh|sang som|dawn|sunrise|morning', tones: ['#f2d9a8', '#f6e4bf', '#f3cfa0'], far: 0.3 },
  'ban-ngay': { name: 'Ban ngày', words: 'ban ngày|=day|daylight|sunny|troi xanh|blue sky', tones: ['#a9d3dc', '#c4e2e2', '#e2efdf'], far: 0.35 },
  'hoang-hon': { name: 'Hoàng hôn', words: 'hoang hon|chieu ta|sunset|dusk|evening', tones: ['#d9704a', '#e8965a', '#f2c078'], far: 0.25 },
  dem: { name: 'Đêm', words: 'ban đêm|đêm khuya|trong đêm|đêm|night|midnight', tones: ['#1f2c4a', '#2b3d61', '#3b5277'], far: 0.55, night: true },
  bao: { name: 'Giông bão', words: 'giong bao|bão|bao to|troi mua|storm|stormy|rain|thunder', tones: ['#4b5563', '#5f6b78', '#7b8791'], far: 0.45 },
  suong: { name: 'Sương mù', words: 'suong mu|sương|fog|foggy|mist|misty', tones: ['#cfd6d0', '#dbe0d8', '#e6e8df'], far: 0.65 },
  do: { name: 'Trời đỏ lửa', words: 'troi do|cháy|burning|fire sky|war|chien tranh|tan pha', tones: ['#7d2a24', '#a8402f', '#d2693f'], far: 0.35 },
}
export const LIGHTS: Record<string, Part & { draw: (x: number, y: number) => string }> = {
  khong: { name: 'Không', words: '', draw: () => '' },
  'mat-troi': { name: 'Mặt trời', words: 'mat troi|sun', draw: (x, y) => L(e(x, y, 84, 84, '#e2703f', 9)) + L(e(x, y, 58, 58, '#ee9552')) },
  'mat-troi-tia': { name: 'Mặt trời có tia', words: 'nang gat|sun rays|bright sun|nắng', draw: (x, y) => L(...Array.from({ length: 12 }, (_, i) => `<g transform="translate(${x} ${y}) rotate(${i * 30})">${p('M-15 -88 L0 -138 L15 -88 Z', '#e8a23f', 5)}</g>`)) + L(e(x, y, 74, 74, '#e8c14a', 8)) },
  'trang-tron': { name: 'Trăng tròn', words: 'trang tron|full moon|moon|trăng', draw: (x, y) => L(e(x, y, 76, 76, '#f6ecca', 7)) + L(e(x - 24, y - 16, 17, 15, '#e2d6ac'), e(x + 24, y + 20, 22, 19, '#e2d6ac'), e(x + 16, y - 34, 9, 8, '#e2d6ac')) },
  'trang-khuyet': { name: 'Trăng khuyết', words: 'trang khuyet|crescent', draw: (x, y) => L(p(`M${x + 20} ${y - 76} A78 78 0 1 0 ${x + 60} ${y + 52} A64 64 0 1 1 ${x + 20} ${y - 76} Z`, '#f6ecca', 7)) },
}

type Land = Part & { draw: (tone: (c: string) => string, next: Random) => string }
/** Dải núi, đồi: mỗi `peak` vẽ một ngọn từ x tới x + w. */
function ridge(y: number, tall: number, color: string, next: Random, wide: [number, number], peak: (x: number, w: number, top: number) => string): string {
  let d = `M-40 ${H + 40} L-40 ${y}`
  for (let x = -40 - next() * 80; x < W + 60;) {
    const w = wide[0] + next() * wide[1]
    d += peak(x, w, y - tall * (0.35 + next() * 0.65))
    x += w
  }
  return p(`${d} L${W + 80} ${H + 40} Z`, color, 7)
}
const karst = (y: number) => (x: number, w: number, t: number) => ` C${n(x + w * 0.12)} ${n(t + 30)} ${n(x + w * 0.2)} ${n(t)} ${n(x + w * 0.45)} ${n(t)} C${n(x + w * 0.72)} ${n(t)} ${n(x + w * 0.82)} ${n(t + 46)} ${n(x + w)} ${y}`
const sharpPeak = (y: number) => (x: number, w: number, t: number) => ` L${n(x + w * 0.3)} ${n(t + (y - t) * 0.36)} L${n(x + w * 0.38)} ${n(t + (y - t) * 0.42)} L${n(x + w * 0.52)} ${n(t)} L${n(x + w * 0.68)} ${n(t + (y - t) * 0.5)} L${n(x + w * 0.76)} ${n(t + (y - t) * 0.44)} L${n(x + w)} ${y}`
const round = (y: number) => (x: number, w: number, t: number) => ` Q${n(x + w * 0.5)} ${n(t - 30)} ${n(x + w)} ${y}`
const row = (ids: string[], y: number, size: [number, number], gap: number, next: Random, tone: (c: string) => string) => {
  const out: string[] = []
  for (let x = -20 + next() * 60; x < W + 40; x += gap * (0.7 + next() * 0.6)) {
    const t = THINGS[ids[Math.floor(next() * ids.length)]!]!
    out.push(at(x, y, size[0] + next() * (size[1] - size[0]), flat(t.draw(tone(t.colors[0]), tone(t.colors[1]))), 0, next() < 0.5))
  }
  return out.join('')
}
export const FARS: Record<string, Land> = {
  khong: { name: 'Trống', words: '', draw: () => '' },
  'nui-da-voi': { name: 'Núi đá vôi', words: 'nui da voi|ha long|trang an|limestone|karst|bach dang|sông', draw: (t, k) => L(ridge(420, 190, t('#a3b592'), k, [90, 130], karst(420))) + L(ridge(446, 150, t('#7a9d85'), k, [90, 130], karst(446))) + L(ridge(468, 90, '#54806f', k, [90, 130], karst(468))) },
  'nui-nhon': { name: 'Núi nhọn', words: 'nui nhon|nui cao|mountain|mountains|núi|bien gioi|đèo|chi lang', draw: (t, k) => L(ridge(440, 300, t('#8b98a6'), k, [220, 160], sharpPeak(440))) + L(ridge(466, 190, t('#5f7482'), k, [180, 150], sharpPeak(466))) },
  'nui-tuyet': { name: 'Núi tuyết', words: 'nui tuyet|snow mountain|snowy|tuyết', draw: (t, k) => L(ridge(440, 310, t('#e6ebec'), k, [240, 160], sharpPeak(440))) + L(ridge(468, 170, t('#a9bcc6'), k, [190, 150], sharpPeak(468))) },
  doi: { name: 'Đồi thoải', words: 'đồi|hill|hills|thao nguyen|steppe|quê', draw: (t, k) => L(ridge(430, 130, t('#a8bd7c'), k, [300, 240], round(430))) + L(ridge(468, 90, t('#7f9d5c'), k, [260, 240], round(468))) },
  rung: { name: 'Rừng cây', words: 'rung cay|forest|woods|jungle|rừng', draw: (t, k) => L(ridge(420, 110, t('#7a9d85'), k, [70, 70], round(420))) + row(['cay-tron', 'cay-thong', 'cay-tron'], 480, [0.36, 0.5], 96, k, t) },
  'rung-tre': { name: 'Rừng tre', words: 'rung tre|luy tre|bamboo forest|bamboo', draw: (t, k) => L(ridge(440, 110, t('#a3b592'), k, [80, 80], round(440))) + row(['cay-tre'], 490, [0.46, 0.62], 120, k, t) },
  'rung-kho': { name: 'Rừng khô ma quái', words: 'ma quai|haunted|dead forest|nghia dia|graveyard|rung kho', draw: (t, k) => L(ridge(450, 90, t('#6d7580'), k, [180, 160], round(450))) + row(['cay-kho'], 490, [0.4, 0.62], 170, k, t) },
  'thanh-luy': { name: 'Tường thành', words: 'thanh luy|thăng long|tuong thanh|city wall|citadel|fortress|kinh thanh|co loa|đại la|kinh do', draw: (t, k) => L(ridge(430, 90, t('#a3b592'), k, [200, 160], round(430))) + L(p(`M-40 ${H} V330 ${Array.from({ length: 18 }, (_, i) => `H${-40 + i * 80 + 44} V360 H${-40 + (i + 1) * 80} V330`).join(' ')} V${H} Z`, t('#b59b78')), line('M40 420 h70 M200 400 h80 M390 430 h70 M560 400 h80 M930 420 h70 M1080 400 h80 M1220 430 h60', shade(t('#b59b78'), -0.22), 7)) + at(300, 470, 0.5, THINGS['cong-thanh']!.draw(t('#b59b78'), t('#b8402d'))) + at(1030, 400, 0.4, THINGS['thap-canh']!.draw(t('#7a5235'), t('#c9a35a'))) },
  'lang-que': { name: 'Làng quê', words: 'lang que|village|làng|thôn|nha dan|countryside', draw: (t, k) => L(ridge(440, 100, t('#a8bd7c'), k, [260, 200], round(440))) + row(['nha-tranh', 'cay-tron', 'cay-tre', 'nha-tranh', 'cay-dua'], 486, [0.34, 0.46], 170, k, t) },
  'cung-xa': { name: 'Cung điện phía xa', words: 'hoang cung|palace|cung dien|imperial city|trieu dinh', draw: (t, k) => L(ridge(420, 120, t('#a3b592'), k, [180, 160], round(420))) + at(250, 486, 0.42, THINGS['dinh']!.draw(t('#b8402d'), t('#8a5d3a'))) + at(1110, 486, 0.42, THINGS['dinh']!.draw(t('#b8402d'), t('#8a5d3a')), 0, true) + at(680, 488, 0.6, THINGS['cung-dien']!.draw(t('#e0ab3f'), t('#b8402d'))) },
  'doanh-trai': { name: 'Doanh trại', words: 'doanh trai|trai linh|military camp|army camp|camp|trai quan|trại', draw: (t, k) => L(ridge(430, 110, t('#a3a27c'), k, [220, 180], round(430))) + row(['leu-trai'], 486, [0.32, 0.46], 200, k, t) },
  'ham-doi': { name: 'Hạm đội ngoài khơi', words: 'ham doi|fleet|navy|doan thuyen|thuyen chien|chien thuyen', draw: (t, k) => L(ridge(430, 90, t('#9aaeb0'), k, [160, 160], karst(430))) + row(['thuyen-chien', 'thuyen-chien', 'thuyen-nhe'], 486, [0.22, 0.34], 210, k, t) },
  'thanh-pho': { name: 'Thành phố hiện đại', words: 'thanh pho|city skyline|skyline|modern city|cao oc|downtown', modern: true, draw: (t, k) => L(...Array.from({ length: 13 }, (_, i) => r(-30 + i * 110, 490 - 130 - k() * 220, 104, 420, t(i % 2 ? '#7b8791' : '#95a3ad'), 6))) + L(...Array.from({ length: 34 }, () => r(20 + Math.floor(k() * 52) * 25, 330 + Math.floor(k() * 5) * 30, 13, 16, '#f0d98a', 0))) },
}

const wave = (y: number, amp: number, len: number, phase: number, color: string) => { let d = `M-40 ${H + 60}`; for (let x = -40; x <= W + 40; x += 14) d += ` L${x} ${n(y + Math.sin(x / len + phase) * amp)}`; return p(`${d} L${W + 40} ${H + 60} Z`, color, 6) }
const field = (y: number, k: number, color: string) => p(`M-40 ${y + 14 * k} Q${W * 0.25} ${y - 20 * k} ${W * 0.5} ${y + 6 * k} T${W + 40} ${y} V${H + 40} H-40 Z`, color, 7)
const scatter = (count: number, next: Random, y0: number, make: (x: number, y: number) => string) => L(...Array.from({ length: count }, (_, i) => make(Math.round(((i + next()) / count) * W), Math.round(y0 + next() * (H - 30 - y0)))))
export const GROUNDS: Record<string, Land> = {
  song: { name: 'Sông', words: 'sông|river|cua song|bach dang|ben song|nhu nguyet|lake|ho nuoc', draw: (t) => L(wave(476, 4, 40, 0, t('#8fbcb8'))) + L(wave(520, 6, 46, 1.2, t('#6ba5a8'))) + L(wave(584, 8, 52, 2.6, t('#4d8f99'))) + L(wave(666, 9, 60, 0.4, t('#397a88'))) + L(line('M200 710 q24 -10 48 0 M520 730 q30 -12 60 0 M830 706 q24 -10 48 0 M1040 738 q30 -12 60 0', t('#8cc3c6'), 6)) },
  'bai-coc': { name: 'Nước rút, lộ bãi cọc', words: 'nuoc rut lo coc|nuoc rut can|thuy trieu rut|lo bai coc|lo coc|bai coc|nuoc rut|coc nhon|nuoc can|low tide|stakes exposed|field of stakes', draw: (t) => {
    const row = (y: number, count: number, shift: number, k: number) => L(...Array.from({ length: count }, (_, i) => { const x = shift + (i * (W + 60)) / count; const tilt = ((i * 37) % 26) - 13; return at(x, y + ((i * 53) % 18), k, p('M-24 20 L-24 -130 L0 -200 L24 -130 L24 20 Z', t('#8a5d3a'), 7) + line('M-4 -120 V-30', t('#6b4526'), 6), tilt) }))
    return L(wave(476, 4, 40, 0, t('#8fbcb8'))) + row(556, 15, -10, 0.55) + L(wave(548, 5, 46, 1.2, t('#6ba5a8'))) + row(660, 11, 30, 0.8) + L(wave(646, 6, 52, 2.6, t('#4d8f99'))) + L(p(`M-40 740 Q200 690 420 730 T900 722 T${W + 40} 734 V${H + 40} H-40 Z`, t('#9a7a52'))) }
  },
  bien: { name: 'Biển sóng to', words: 'biển|sea|ocean|ngoai khoi|waves|song bien', draw: (t) => [0, 1, 2, 3].map((i) => { const y = 480 + i * 66; let d = `M-60 ${H + 60} V${y}`; for (let x = -60 - i * 34; x < W + 60; x += 120) d += ` Q${x + 40} ${y - 40} ${x + 84} ${y - 22} Q${x + 60} ${y - 14} ${x + 74} ${y + 4} Q${x + 96} ${y + 12} ${x + 120} ${y}`; return L(p(`${d} V${H + 60} Z`, t(['#7fb0bd', '#5a96a8', '#3d7c92', '#2c6479'][i]!), 6)) }).join('') },
  'bai-cat': { name: 'Bãi cát ven nước', words: 'bai cat|bai bien|beach|shore|sand', draw: (t, k) => L(wave(476, 4, 40, 0, t('#7fb0bd'))) + L(wave(524, 6, 60, 1, t('#5a96a8'))) + L(wave(570, 9, 110, 2, '#fffaf0')) + L(wave(584, 9, 110, 2.1, t('#e6cd98'))) + scatter(12, k, 630, (x, y) => e(x, y, 11, 6, t('#c9a96c'))) },
  'dong-co': { name: 'Đồng cỏ', words: 'dong co|grass|meadow|field|bai dat|plain|thao nguyen', draw: (t, k) => L(field(488, 1, t('#8fae62'))) + L(field(570, 1.4, t('#779a4f'))) + L(field(670, 1.6, t('#5f8440'))) + scatter(16, k, 520, (x, y) => line(`M${x} ${y} l-8 -18 M${x + 6} ${y} l2 -24 M${x + 12} ${y} l10 -16`, t('#4c6d33'), 5)) },
  'dong-lua': { name: 'Đồng lúa', words: 'dong lua|ruộng|rice field|paddy|rice|canh dong', draw: (t) => [0, 1, 2, 3].map((i) => L(p(`M-40 ${486 + i * 66} Q${340 + i * 60} ${458 + i * 66} ${W + 40} ${480 + i * 66} V${H + 40} H-40 Z`, t(['#d3c25a', '#bcb74e', '#9aa845', '#7f983f'][i]!), 7)) + L(line(Array.from({ length: 28 }, (_, x) => `M${x * 50 + i * 16} ${524 + i * 66} q-6 -14 -2 -28 M${x * 50 + i * 16 + 6} ${524 + i * 66} q6 -12 10 -24`).join(' '), t(['#a89a3e', '#918e39', '#74823a', '#5e7430'][i]!), 5))).join('') },
  'san-dat': { name: 'Sân đất', words: 'san dat|dirt|courtyard|sân|dat trong|dau truong|arena|village square', draw: (t, k) => L(field(488, 0.8, t('#d9b98a'))) + L(field(590, 1, t('#c9a571'))) + scatter(18, k, 530, (x, y) => e(x, y, 9 + (x % 9), 5, t('#a9854f'))) },
  'san-gach': { name: 'Sân gạch', words: 'san gach|san chau|san dinh|paved|tiled|stone floor|plaza', draw: (t) => L(r(-40, 486, W + 80, 330, t('#c98f6b'))) + L(line([524, 576, 646, 736].map((y) => `M-40 ${y} H${W + 40}`).join(' ') + Array.from({ length: 15 }, (_, i) => { const x = (i - 7) * 90; return ` M${W / 2 + x} 490 L${W / 2 + x * 2.3} ${H + 20}` }).join(''), t('#a86f4e'), 5)) },
  'bai-lay': { name: 'Bãi lầy', words: 'dam lay|bai lay|swamp|marsh|mud|bùn', draw: (t, k) => L(field(488, 1, t('#8a8f5c'))) + L(field(580, 1.4, t('#6f7348'))) + scatter(9, k, 560, (x, y) => e(x, y, 74, 17, t('#5a7a78'), 5)) + scatter(7, k, 560, (x, y) => line(`M${x} ${y} l-10 -34 M${x + 8} ${y} l2 -44 M${x + 16} ${y} l14 -32`, t('#4f5a30'), 6)) },
  tuyet: { name: 'Tuyết phủ', words: 'tuyết|snow|snowy|winter|mua dong|ice', draw: (t, k) => L(field(488, 1.4, t('#e6ebec'))) + L(field(590, 1.8, t('#f4f6f5'))) + scatter(10, k, 540, (x, y) => line(`M${x} ${y} q24 -9 48 0`, t('#b9cbd2'), 6)) },
  'sa-mac': { name: 'Sa mạc', words: 'sa mac|desert|dune|dunes', draw: (t) => L(p(`M-40 500 Q220 420 480 506 Q760 430 1010 500 T${W + 40} 480 V${H + 40} H-40 Z`, t('#e6c27a'))) + L(p(`M-40 600 Q300 500 660 604 T${W + 40} 570 V${H + 40} H-40 Z`, t('#dcb062'))) + L(p(`M-40 700 Q380 620 800 700 T${W + 40} 690 V${H + 40} H-40 Z`, t('#cd9b4c'))) + L(line('M120 560 q60 -20 120 0 M700 566 q60 -20 120 0 M400 672 q70 -22 140 0 M980 660 q60 -20 120 0', t('#b98a42'), 6)) },
  'duong-mon': { name: 'Đường mòn', words: 'duong mon|road|path|trail|con duong|len duong', draw: (t, k) => L(field(488, 1, t('#8fae62'))) + L(field(590, 1.2, t('#779a4f'))) + L(p(`M640 494 Q700 560 520 640 Q400 700 420 ${H + 40} H960 Q900 700 830 640 Q760 560 690 494 Z`, t('#d9b98a'))) + scatter(7, k, 640, (x, y) => (x > 420 && x < 900 ? e(x, y, 12, 6, t('#a9854f')) : line(`M${x} ${y} l-8 -20 M${x + 8} ${y} l4 -26`, t('#4c6d33'), 5))) },
}

/** Trong nhà: thay cho trời, cảnh xa và mặt đất. */
const boards = (color: string, y = 540) => L(r(-40, y, W + 80, 300, color)) + L(line(`M-40 ${y + 60} H${W + 40} M-40 ${y + 136} H${W + 40} M200 ${y} V${y + 60} M620 ${y} V${y + 60} M1040 ${y} V${y + 60} M400 ${y + 60} V${y + 136} M860 ${y + 60} V${y + 136} M180 ${y + 136} V${H + 20} M700 ${y + 136} V${H + 20} M1160 ${y + 136} V${H + 20}`, shade(color, -0.25), 6))
const pillar = (x: number, c: string, w = 62) => L(r(x - w / 2, -30, w, 590, c)) + L(r(x - w * 0.75, 530, w * 1.5, 34, shade(c, -0.3), 6))
const windowAt = (x: number, y: number, w: number, h: number, [far, , near]: Sky['tones'], frame: string) => L(r(x, y, w, h, frame)) + L(r(x + 14, y + 14, w - 28, h - 28, far, 0)) + L(p(`M${x + 14} ${y + h - 50} Q${x + w * 0.3} ${y + h - 96} ${x + w * 0.55} ${y + h - 54} T${x + w - 14} ${y + h - 62} V${y + h - 14} H${x + 14} Z`, shade(near, -0.25), 0)) + L(line(`M${x + w / 2} ${y + 10} V${y + h - 10} M${x + 10} ${y + h / 2} H${x + w - 10}`, frame, 11))
export const ROOMS: Record<string, Part & { draw: (sky: Sky, next: () => number) => string }> = {
  khong: { name: 'Ngoài trời', words: '', draw: () => '' },
  'cung-dien': { name: 'Trong cung điện', words: '=trong cung|phu tiet do su|phu quan|cong duong|dinh than|chinh dien|throne room|palace hall|dai dien|ngai vua|trieu dinh|cung vua|noi cung', draw: () => L(r(-40, -40, W + 80, 620, '#a8402f', 0)) + L(...[160, 400, 640, 880, 1120].map((x) => p(`M${x} 90 L${x + 52} 150 L${x} 210 L${x - 52} 150 Z M${x} 300 L${x + 52} 360 L${x} 420 L${x - 52} 360 Z`, '#bf5440', 0))) + L(p(`M-40 -40 H${W + 40} V60 Q${W * 0.86} 116 ${W * 0.75} 60 Q${W * 0.625} 116 ${W * 0.5} 60 Q${W * 0.375} 116 ${W * 0.25} 60 Q${W * 0.125} 116 -40 60 Z`, COLORS['vang-kim']!)) + boards('#8f5a3a') + L(p(`M470 552 H874 L1010 ${H + 30} H334 Z`, '#7d1f26'), p(`M500 552 H844 L966 ${H + 30} H378 Z`, '#c43a3c', 0)) + [130, 390, 954, 1214].map((x) => pillar(x, '#7d1f26')).join('') + L(...[130, 390, 954, 1214].map((x) => p(`M${x - 34} 130 Q${x} 160 ${x + 34} 130 V168 Q${x} 198 ${x - 34} 168 Z`, COLORS['vang-kim']!, 5))) },
  'leu-tuong': { name: 'Trong lều tướng', words: 'trong leu|leu tuong|leu chi huy|leu cua tuong|inside tent|war tent|command tent|truong tuong', draw: () => L(p(`M-40 -40 H${W + 40} V600 H-40 Z`, '#d2b47e', 0)) + L(...[-3, -2, -1, 0, 1, 2, 3].map((i) => line(`M${W / 2} -60 Q${W / 2 + i * 130} 180 ${W / 2 + i * 236} 560`, '#b8955c', 9))) + L(p('M430 560 Q520 240 672 130 Q824 240 914 560 Z', '#8fae9a'), p('M430 560 Q520 240 672 130 Q560 330 540 560 Z M914 560 Q824 240 672 130 Q784 330 804 560 Z', '#e2caa0')) + boards('#b98a5a', 556) + pillar(230, '#7a5235', 38) + pillar(1114, '#7a5235', 38) },
  'nha-go': { name: 'Trong nhà gỗ', words: 'trong nha|xuong go|xuong moc|xuong dong|workshop|inside house|wooden house|nha go|phong khach|room|interior|quan ruou|tavern|inn|quan tro', draw: (s) => L(r(-40, -40, W + 80, 620, '#c9975f', 0)) + L(line('M-40 90 H1400 M-40 200 H1400 M-40 310 H1400 M-40 420 H1400', '#ad7c48', 7)) + windowAt(170, 130, 260, 230, s.tones, '#7a5235') + windowAt(920, 130, 260, 230, s.tones, '#7a5235') + boards('#96663c') + L(r(-40, -20, W + 80, 62, '#7a5235')) + pillar(60, '#7a5235', 50) + pillar(672, '#7a5235', 44) + pillar(1284, '#7a5235', 50) },
  'nha-tranh': { name: 'Trong nhà tranh', words: 'trong nha tranh|poor hut|inside hut|nha ngheo|mud wall|vach dat', draw: (s) => L(r(-40, -40, W + 80, 620, '#d8bb88', 0)) + L(line('M100 180 l40 60 l-20 40 M700 120 l-30 50 l24 40 M1180 330 l30 50 M460 400 l40 20', '#b8955c', 6)) + windowAt(880, 170, 220, 180, s.tones, '#8a6238') + L(p(`M-40 -40 H${W + 40} V70 ${Array.from({ length: 18 }, (_, i) => `L${W + 20 - i * 80} ${i % 2 ? 66 : 118}`).join(' ')} L-40 90 Z`, '#c9a35a')) + L(r(-40, 548, W + 80, 260, '#b98a5a')) + pillar(230, '#8a6238', 34) + pillar(1190, '#8a6238', 34) },
  'hang-da': { name: 'Trong hang đá', words: 'hang da|=trong hang|cave|cavern|hang dong', draw: (s) => L(r(-40, -40, W + 80, 860, '#3d3a42', 0)) + L(p('M460 560 Q420 260 600 170 Q760 110 880 230 Q980 360 930 560 Z', s.tones[1])) + L(p(`M-40 -40 H${W + 40} V120 L1240 230 L1190 110 L1080 190 L1010 80 L880 150 L800 70 L700 130 L590 60 L500 160 L420 90 L320 220 L250 110 L140 250 L70 130 L-40 210 Z`, '#57525c')) + L(p(`M-40 560 Q200 520 420 566 T900 560 T${W + 40} 550 V${H + 40} H-40 Z`, '#6b6570')) + L(p('M30 600 L80 400 L130 600 Z M1190 600 L1250 380 L1300 600 Z M210 590 L240 480 L272 590 Z', '#57525c')) },
  'nguc-toi': { name: 'Ngục tối', words: 'nguc toi|nha lao|nhà tù|prison|dungeon|jail|giam', draw: (s) => L(r(-40, -40, W + 80, 620, '#6d7078', 0)) + L(line([70, 180, 290, 400, 500].map((y) => `M-40 ${y} H${W + 40}`).join(' ') + [70, 290, 500].map((y) => [90, 330, 570, 810, 1050, 1290].map((x) => ` M${x} ${y - 106} V${y}`).join('')).join('') + [180, 400].map((y) => [210, 450, 690, 930, 1170].map((x) => ` M${x} ${y - 106} V${y}`).join('')).join(''), '#52555d', 7)) + L(r(900, 110, 200, 140, s.tones[0]), line('M940 110 V250 M980 110 V250 M1020 110 V250 M1060 110 V250', '#2b2628', 13)) + L(r(-40, 552, W + 80, 260, '#4b4f5c')) + L(...Array.from({ length: 7 }, (_, i) => r(100 + i * 62, -20, 17, 580, '#2b2628', 5)), r(80, 80, 430, 22, '#2b2628', 5), r(80, 430, 430, 22, '#2b2628', 5)) },
  'thu-phong': { name: 'Thư phòng', words: 'thu phong|thu vien|library|study|lop hoc|classroom|truong lang|phong sach', draw: (s) => L(r(-40, -40, W + 80, 620, '#c9b58e', 0)) + windowAt(560, 110, 250, 250, s.tones, '#7a5235') + L(r(70, 60, 380, 490, '#7a5235'), r(900, 60, 380, 490, '#7a5235')) + L(...[84, 914].flatMap((x) => [80, 200, 320, 440].flatMap((y, j) => [r(x, y, 352, 96, '#4a3226', 0), ...Array.from({ length: 10 }, (_, i) => r(x + 10 + i * 34, y + 14 + ((i * 7 + j * 5) % 4) * 6, 28, 82 - ((i * 7 + j * 5) % 4) * 6, ['#c43a3c', '#2c3f66', '#e0ab3f', '#5f8f4e', '#6b4a7d', '#b98a5a'][(i + j * 2) % 6]!, 3))]))) + boards('#96663c') },
  'boong-thuyen': { name: 'Trên boong thuyền', words: 'boong thuyen|boong tau|tren thuyen|tren tau|khoang thuyen|ship deck|on deck|on board|aboard', draw: ({ tones: [a, b, c] }) => L(r(-40, -40, W + 80, 500, a, 0)) + L(p(`M-40 130 Q300 80 700 130 T${W + 40} 120 V470 H-40 Z`, b, 5)) + L(p(`M-40 260 Q300 216 700 260 T${W + 40} 250 V470 H-40 Z`, c, 5)) + L(wave(350, 6, 46, 0, '#6ba5a8')) + L(wave(404, 8, 56, 1.4, '#4d8f99'))
    + L(p('M700 -40 Q960 40 1130 -40 V250 Q960 330 716 250 Z', '#c43a3c'), line('M708 60 Q930 124 1130 56 M712 156 Q930 226 1130 152', '#8f2529', 8)) + L(r(660, -60, 46, 640, '#7a5235')) + boards('#a5743f', 540) + L(...Array.from({ length: 12 }, (_, i) => r(40 + i * 118, 430, 24, 120, '#8a5d3a', 6))) + L(r(-40, 408, W + 80, 36, '#7a4c2e')) },
  'ban-do-lon': { name: 'Tấm bản đồ lớn', words: 'ban do giay|tam ban do|bản đồ|map background|big map|parchment map', draw: (_, next) => {
    // Sông chảy ngang, chéo lên hoặc chéo xuống; núi, đường hành quân và la bàn tránh dòng sông.
    const lean = [0, -90, 90][Math.floor(next() * 3)]!
    const y = 470 + next() * 60
    const river = (x: number) => y + (lean * (x - 698)) / 618
    const count = 5 + Math.floor(next() * 3)
    const hills = Array.from({ length: count }, (_, i) => {
      const x = 190 + ((i + next() * 0.6) * 960) / count
      return at(x, Math.min(300, river(x) - 170) - next() * 90, 0.8 + next() * 0.6, p('M-60 50 L0 -60 L60 50 Z', '#93a37a', 6))
    })
    const start = 200 + next() * 240
    const march = (x: number) => river(x) - 95
    const target = start + 500 + next() * 160
    const stakes = start + 120 + next() * 380
    const compass = lean > 0 ? 190 : 1190
    return L(r(-40, -40, W + 80, 900, '#7a5235', 0)) + L(p(`M50 60 L700 36 L${W - 50} 66 L${W - 66} 420 L${W - 44} 730 L640 752 L56 726 L74 400 Z`, '#ecd9ac'))
      + L(p(`M80 ${river(80)} Q300 ${river(300) - 80} 520 ${river(520)} T940 ${river(940)} T1284 ${river(1284)} L1290 ${river(1284) + 105} Q1120 ${river(1120) + 60} 940 ${river(940) + 95} T520 ${river(520) + 110} T80 ${river(80) + 110} Z`, '#8fbcb8', 5)) + L(...hills)
      + L(line([0, 1, 2].map((i) => { const x = start + i * 165; return `M${x} ${march(x)} q55 -34 110 ${(march(x + 110) - march(x)).toFixed(1)}` }).join(' '), '#c43a3c', 10), line(`M${target - 22} ${march(target) - 22} l44 44 m0 -44 l-44 44`, '#c43a3c', 12))
      + L(...Array.from({ length: 7 }, (_, i) => p(`M${stakes + i * 34} ${river(stakes + i * 34) + 62} l10 -40 l10 40 Z`, '#8a5d3a', 3)))
      + at(compass, 655, 1, L(e(0, 0, 52, 52, '#d9c39a', 6), p('M0 -46 L14 0 L0 46 L-14 0 Z', '#c43a3c', 0)))
  } },
  'giay-tron': { name: 'Nền giấy trơn', words: 'nen giay|nen tron|nen trong|plain background|plain paper|blank', draw: ({ tones: [, b, c] }) => L(r(-40, -40, W + 80, 900, b, 0)) + L(p(`M-40 566 Q340 536 700 562 T${W + 40} 552 V${H + 40} H-40 Z`, c)) },
  'giay-toi': { name: 'Nền giấy tối, có vệt đèn', words: 'nen giay toi|nen toi|vet den|den roi|spotlight|dark background|san khau|stage', draw: () => L(r(-40, -40, W + 80, 900, '#2e2a33', 0)) + L(p(`M-40 580 Q340 550 700 576 T${W + 40} 566 V${H + 40} H-40 Z`, '#3d3843', 4)) + L(p('M560 -40 H820 L1080 650 H300 Z', '#5b5148', 0)) + L(e(690, 650, 392, 72, '#d9c39a', 0)) + L(p('M560 -60 H820 L780 46 H600 Z', '#4b4f5c', 5)) },
  'van-phong': { name: 'Văn phòng', words: 'van phong|office|phong hop|meeting room|cong ty|company', modern: true, draw: () => L(r(-40, -40, W + 80, 620, '#c9d3d3', 0)) + L(r(120, 80, 520, 300, '#7b8791'), r(136, 96, 488, 268, '#a9d3dc', 0)) + L(...[150, 230, 320, 410, 500, 570].map((x, i) => r(x, 364 - 90 - ((i * 53) % 130), 62, 90 + ((i * 53) % 130), i % 2 ? '#7b8791' : '#95a3ad', 0)), line('M380 90 V370', '#7b8791', 13)) + L(r(790, 100, 420, 250, RIM), line('M840 300 L920 230 L1000 260 L1140 150', '#c43a3c', 10), line('M830 320 H1170 M830 320 V140', '#4b4f5c', 6)) + L(r(-40, 548, W + 80, 260, '#8d95a5')) },
}

/** Màu khác của từng phòng: [màu gốc, màu thay]. Cách đầu tiên luôn là màu gốc. */
const LOOKS: Record<string, [string, string][][]> = {
  'cung-dien': [[['#a8402f', '#2f6b66'], ['#bf5440', '#43857c']], [['#a8402f', '#b8893a'], ['#bf5440', '#cda253'], ['#e0ab3f', '#a8402f']], [['#a8402f', '#3a4a73'], ['#bf5440', '#50628c']]],
  'leu-tuong': [[['#d2b47e', '#b9553f'], ['#b8955c', '#94402f'], ['#e2caa0', '#d98a6c']], [['#d2b47e', '#7f8f6a'], ['#b8955c', '#66764f'], ['#e2caa0', '#a9b68c']], [['#d2b47e', '#6f8396'], ['#b8955c', '#586b7d'], ['#e2caa0', '#9db0be']]],
  'nha-go': [[['#c9975f', '#a8794a'], ['#ad7c48', '#8c6239'], ['#96663c', '#7a4f30']], [['#c9975f', '#8fa38a'], ['#ad7c48', '#768a72']], [['#c9975f', '#d9b98a'], ['#ad7c48', '#c09c6a']]],
  'nha-tranh': [[['#d8bb88', '#c99a72'], ['#b8955c', '#a87650']], [['#d8bb88', '#bdb594'], ['#b8955c', '#9a926f'], ['#c9a35a', '#a89a62']], [['#d8bb88', '#e6d3a8'], ['#b8955c', '#c7ab74'], ['#b98a5a', '#9c7a58']]],
  'hang-da': [[['#3d3a42', '#4a3a33'], ['#57525c', '#6e574a'], ['#6b6570', '#85705f']], [['#3d3a42', '#2c4048'], ['#57525c', '#43606a'], ['#6b6570', '#5b7a82']], [['#3d3a42', '#4b4540'], ['#57525c', '#726a5e'], ['#6b6570', '#8b8272']]],
  'nguc-toi': [[['#6d7078', '#7d6a5c'], ['#52555d', '#5f4f44']], [['#6d7078', '#5c7069'], ['#52555d', '#44564f']], [['#6d7078', '#5b5f78'], ['#52555d', '#444862']]],
  'thu-phong': [[['#c9b58e', '#8fa99a']], [['#c9b58e', '#c98f7a']], [['#c9b58e', '#9aa9bd']]],
  'boong-thuyen': [[['#c43a3c', '#e0ab3f'], ['#8f2529', '#b07f28']], [['#c43a3c', '#ecdcb4'], ['#8f2529', '#c4ae7e']], [['#c43a3c', '#2f7186'], ['#8f2529', '#1f5264']]],
  'ban-do-lon': [[['#7a5235', '#4a5a68'], ['#ecd9ac', '#e6dcc0']], [['#7a5235', '#7d2f2a'], ['#8fbcb8', '#7fa9bf']], [['#7a5235', '#4f6149'], ['#ecd9ac', '#e3cb94']]],
  'giay-toi': [[['#2e2a33', '#1f2d3a'], ['#3d3843', '#2c3e4e'], ['#5b5148', '#48586a']], [['#2e2a33', '#3a1f24'], ['#3d3843', '#4e2c32'], ['#5b5148', '#6e4a48']], [['#2e2a33', '#20332c'], ['#3d3843', '#2f473d'], ['#5b5148', '#4d6557']]],
  'van-phong': [[['#c9d3d3', '#d9cdb8']], [['#c9d3d3', '#b9cbb8']], [['#c9d3d3', '#d6bfb4'], ['#8d95a5', '#a08c7c']]],
}
/** Nền trơn lấy màu theo trời rồi ngả thêm một màu nhẹ. */
const TINTS = [null, '#c98274', '#7f8a45', '#2f7186', '#e0ab3f']
function drawRoom(id: string, sky: Sky, next: () => number): string {
  const look = next()
  const flip = next() < 0.5
  if (id === 'giay-tron') {
    const tint = TINTS[Math.floor(look * TINTS.length)]
    return ROOMS[id]!.draw(tint ? { ...sky, tones: sky.tones.map((t) => mix(t, tint, 0.28)) as Sky['tones'] } : sky, next)
  }
  const looks = [[], ...(LOOKS[id] ?? [])]
  // Thay một lượt, để màu vừa thay không bị thay tiếp.
  const swap = new Map(looks[Math.floor(look * looks.length)])
  const art = ROOMS[id]!.draw(sky, next).replace(/#[0-9a-f]{6}/g, (v) => swap.get(v) ?? v)
  // Bảng số liệu và bản đồ có chiều đọc, không lật.
  return flip && !['van-phong', 'ban-do-lon'].includes(id) ? `<g transform="translate(${W} 0) scale(-1 1)">${art}</g>` : art
}

export const SCENE_PARTS = {
  room: { name: 'Trong nhà', of: ROOMS }, sky: { name: 'Trời', of: SKIES }, light: { name: 'Mặt trời, trăng', of: LIGHTS }, far: { name: 'Cảnh xa', of: FARS }, ground: { name: 'Mặt đất, mặt nước', of: GROUNDS },
} satisfies Record<string, { name: string; of: Record<string, Part> }>
export type ScenePart = keyof typeof SCENE_PARTS
/** Một món bày trong nền; `x` là 0-100 theo bề ngang, `y` là chân món theo bề cao. */
export interface Placed { what: string; x: number; y: number; size: number; flip: boolean; color?: string }
export type SceneRecipe = Record<ScenePart, string> & { clouds: number; seed: number; things: Placed[]; svg?: string; own?: Owns }
export type SceneInput = Partial<Record<ScenePart, string>> & { clouds?: number; seed?: number; things?: (Partial<Placed> & { what: string })[]; svg?: string; own?: Owns }
const MAX_THINGS = 16
const has = Object.hasOwn as <T extends object>(o: T, k: PropertyKey) => k is keyof T
const sceneOf = (part: ScenePart) => SCENE_PARTS[part].of as Record<string, Part>
const inside = (name: string, v: number, lo: number, hi: number) => { if (!Number.isFinite(v) || v < lo || v > hi) throw new ArtError(`${name} phải từ ${lo} đến ${hi}`); return v }

/** Như `mendPerson`: món không còn trong bộ khung thì bỏ, để hình cũ vẫn mở được. */
function mendScene(q: SceneRecipe): SceneRecipe {
  const lost = (Object.keys(SCENE_PARTS) as ScenePart[]).filter((part) => !has(sceneOf(part), q[part]))
  const known = { ...THINGS, ...ownThings(q.own) }
  if (!lost.length && q.things.every((t) => has(known, t.what))) return q
  const plain: Record<ScenePart, string> = { room: 'khong', sky: 'ban-ngay', light: 'khong', far: 'khong', ground: 'dong-co' }
  return { ...q, ...Object.fromEntries(lost.map((part) => [part, plain[part]])), things: q.things.filter((t) => has(known, t.what)) }
}

export function readScene(input: SceneInput, base: SceneRecipe, mine: Owns = {}): SceneRecipe {
  const { own: _, ...out }: SceneRecipe = structuredClone(mendScene(base))
  const pool = gatherOwns(input.own, base.own, mine)
  const known = { ...THINGS, ...ownThings(pool) }
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined || ['clouds', 'seed', 'things', 'svg', 'own'].includes(key)) continue
    if (!has(SCENE_PARTS, key)) throw new ArtError(`Không có trường "${key}". Có: ${[...Object.keys(SCENE_PARTS), 'clouds', 'seed', 'things', 'svg'].join(', ')}`)
    if (typeof value !== 'string' || !has(sceneOf(key), value)) throw new ArtError(`${key}: không có "${String(value)}". Chọn một trong: ${Object.keys(sceneOf(key)).join(', ')}`)
    out[key] = value
    // Đã nói rõ cảnh ngoài trời thì không giữ căn phòng app đoán.
    if (key !== 'room' && key !== 'sky' && input.room === undefined) out.room = 'khong'
  }
  // Đổi giờ trong ngày thì mặt trời, mặt trăng đổi theo, trừ khi đã nói rõ.
  if (input.sky !== undefined && input.light === undefined && input.sky !== base.sky) {
    const [sun, moon] = [out.light.startsWith('mat-troi'), out.light.startsWith('trang')]
    out.light = SKIES[input.sky]?.night ? (moon ? out.light : 'trang-tron') : ['bao', 'suong'].includes(input.sky) ? 'khong' : sun ? out.light : 'mat-troi'
  }
  if (input.clouds !== undefined) out.clouds = Math.round(inside('clouds', input.clouds, 0, 5))
  if (input.seed !== undefined) out.seed = Math.round(inside('seed', input.seed, 0, 1e9))
  if (input.things) {
    if (input.things.length > MAX_THINGS) throw new ArtError(`Nền có tối đa ${MAX_THINGS} món`)
    out.things = input.things.map(({ what, x = 50, y = 88, size = 1, flip = false, color }) => {
      if (!has(known, what)) throw new ArtError(`things: không có "${what}". Xem list_paper_parts nhóm thing, hoặc vẽ thêm bằng svg`)
      return { what, x: inside('x', x, -10, 110), y: inside('y', y, 20, 115), size: inside('size', size, 0.1, 4), flip, ...(color && { color: readColor('color', color) }) }
    })
  }
  if (input.svg !== undefined) {
    cleanArt(input.svg, { w: W, h: H })
    out.svg = input.svg
  }
  return { ...out, ...keepOwns(pool, out.things.map((t) => t.what)) }
}

const mix = (a: string, b: string, k: number) => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('')}`
/** Tách nền ngoài trời làm hai tờ: `far` là trời, mây, núi; `near` là mặt đất và mọi thứ bày trên đó. `side` là tờ xa không có mặt trời, để nối ra hai bên mà bầu trời vẫn chỉ có một mặt trời. Trong nhà thì không tách được. */
export type SceneLayer = 'far' | 'near' | 'side'
export const isIndoors = (recipe: SceneRecipe) => mendScene(recipe).room !== 'khong'
export function sceneSvg(recipe: SceneRecipe, width: number, height: number, grain: number | null = GRAIN.scene, only?: SceneLayer): string {
  const q = mendScene(recipe)
  const next = randomFrom(q.seed)
  const sky = SKIES[q.sky]!
  const indoors = q.room !== 'khong'
  const [a, b, c] = sky.tones
  const dim = sky.night ? 0.42 : q.sky === 'bao' ? 0.22 : 0
  const far = (color: string) => mix(color, b, sky.far)
  const near = (color: string) => mix(color, a, dim)
  const cloud = (x: number, y: number, k: number) => at(x, y, k, p('M0 0 q34 -44 78 -18 q30 -40 74 -8 q44 -6 48 34 q-104 16 -206 10 Z', mix('#fffaf0', a, sky.night ? 0.6 : q.sky === 'bao' ? 0.4 : 0.08), 0))
  const stars = sky.night ? L(...Array.from({ length: 34 }, () => e(Math.round(next() * W), Math.round(next() * 330), 3 + next() * 3, 3 + next() * 3, '#f6ecca'))) : ''
  const light = (art: string) => (only === 'side' ? '' : art)
  const sight = () => `<rect x="-60" y="-60" width="${W + 120}" height="${H + 120}" fill="${a}"/>` + L(p(`M-40 150 Q200 110 420 150 T900 140 T${W + 40} 160 V${H + 40} H-40 Z`, b, 5)) + L(p(`M-40 270 Q240 226 520 262 T${W + 40} 250 V${H + 40} H-40 Z`, c, 5)) + stars
    + light(LIGHTS[q.light]!.draw(Math.round(W * (0.2 + next() * 0.6)), 190)) + (q.clouds ? L(...Array.from({ length: q.clouds }, (_, i) => cloud(Math.round(((i + 0.15 + next() * 0.5) / q.clouds) * W), Math.round(80 + next() * 110), 0.8 + next() * 0.7))) : '')
    + FARS[q.far]!.draw(far, next)
  // Tờ nào cũng tính đủ cả hai, để số ngẫu nhiên không lệch so với hình liền.
  const outdoors = () => { const [back, ground] = [sight(), GROUNDS[q.ground]!.draw(near, next)]; return only === 'far' || only === 'side' ? back : only === 'near' ? ground : back + ground }
  const own = ownThings(q.own)
  const things = [...q.things].sort((u, v) => u.y - v.y).map(({ what, x, y, size, flip, color }) => {
    const t = own[what] ?? THINGS[what]!
    const tone = indoors ? (v: string) => v : near
    // Món của tôi thường ghi thẳng mã màu, nên ngả màu theo giờ trong ngày cho cả bản vẽ.
    const art = own[what] ? t.draw(color ?? t.colors[0], t.colors[1]).replace(/#[0-9a-f]{6}/g, tone) : t.draw(tone(color ?? t.colors[0]), tone(t.colors[1]))
    return at((x / 100) * W, (y / 100) * H, size * 0.55, art, 0, flip)
  }).join('')
  return svg(SCENE_VIEW, width, height, (indoors ? drawRoom(q.room, sky, next) : outdoors()) + (only === 'far' || only === 'side' ? '' : things + (q.svg ? cleanArt(q.svg, { w: W, h: H }) : '')), grain)
}

/** Con vật trong nền to hơn cỡ thật quá bấy nhiêu lần thì trông như quái vật. */
const TOO_BIG = 1.6
export function oversized(things: Placed[], own?: Owns): { name: string; times: number }[] {
  return things.flatMap(({ what, size }) => {
    const [thing, real] = [THINGS[what], THING_SIZES[what]]
    if (!thing || !real || thing.group !== 'Con vật' || ownThings(own)[what]) return []
    const times = (thing.box[3] * size * 0.55) / (0.5 * H) / real
    return times > TOO_BIG ? [{ name: thing.name, times: Math.round(times * 10) / 10 }] : []
  })
}

/** Món hay đi cùng từng loại cảnh, đặt hai bên để chừa giữa cho nhân vật. */
const SETS: Record<string, string[]> = {
  song: ['thuyen-nhe', 'lau-say', 'coc-go', 'da-tang'], 'bai-coc': ['thuyen-chien', 'thuyen-nhe', 'da-tang'], bien: ['thuyen-chien', 'thuyen-nhe', 'chim'], 'bai-cat': ['cay-dua', 'da-tang', 'thuyen-nhe'], 'dong-co': ['cay-tron', 'bui-co', 'da-tang', 'cay-tre'], 'dong-lua': ['trau', 'cay-tre', 'nha-tranh', 'dong-rom'],
  'san-dat': ['hang-rao', 'dong-rom', 'nha-tranh', 'ga', 'gieng'], 'san-gach': ['co', 'den-long', 'trong-tran', 'bia-da'], 'bai-lay': ['lau-say', 'cay-kho', 'da-tang'], tuyet: ['cay-thong', 'da-tang', 'cay-kho'], 'sa-mac': ['da-tang', 'cay-kho'], 'duong-mon': ['cay-tron', 'bang-ten', 'bui-co', 'da-tang'],
}
/** Nền trơn: để trống cho nhân vật. */
const BACKDROPS = { 'ban-do-lon': 1, 'giay-tron': 1, 'giay-toi': 1, 'boong-thuyen': 1 }
const ROOM_SETS: Record<string, string[]> = { 'cung-dien': ['gia-nen', 'binh-phong', 'gia-nen'], 'leu-tuong': ['giao-dung', 'gia-nen', 'ruong'], 'nha-go': ['vai-ruou', 'ban-thap', 'gia-nen'], 'nha-tranh': ['noi-lau', 'vai-ruou', 'ga'], 'hang-da': ['lua-trai', 'ruong'], 'nguc-toi': ['dong-rom', 'gia-nen'], 'thu-phong': ['ban-thap', 'gia-nen'], 'van-phong': ['may-tinh', 'bang-trang'], 'boong-thuyen': ['trong-tran', 'vai-ruou', 'den-long'], 'ban-do-lon': [], 'giay-tron': [], 'giay-toi': [] }

export function suggestScene(about = '', seed = hash(about) % 1_000_000, mine: Owns = {}): SceneRecipe {
  const known = { ...ownThings(mine), ...THINGS }
  const text = about.trim()
  const next = randomFrom(seed)
  const pick = <T>(list: readonly T[]) => list[Math.floor(next() * list.length)]!
  const old = (part: ScenePart) => Object.keys(sceneOf(part)).filter((id) => id !== 'khong' && !sceneOf(part)[id]!.modern)
  const told = (part: ScenePart) => matchPart(sceneOf(part), text)
  const sky = told('sky') ?? pick(['binh-minh', 'ban-ngay', 'ban-ngay', 'hoang-hon'])
  const room = told('room') ?? (text.trim() ? 'khong' : next() < 0.3 ? pick(old('room')) : 'khong')
  const water = ['song', 'bien', 'bai-coc', 'bai-cat'].includes(told('ground') ?? '')
  const far = told('far') ?? pick(water ? ['nui-da-voi', 'nui-da-voi', 'doi', 'khong', 'nui-nhon'] : old('far').filter((id) => !['rung-kho', 'nui-tuyet', 'ham-doi'].includes(id)))
  const ground = told('ground') ?? (far === 'nui-tuyet' ? 'tuyet' : far === 'ham-doi' ? 'bien' : pick(Object.keys(GROUNDS).filter((id) => !['tuyet', 'sa-mac', 'bien', 'bai-cat', 'bai-lay', 'bai-coc'].includes(id))))
  const named = Object.keys(known).filter((id) => known[id]!.group !== 'Đồ cầm tay' && ownOf(mine, id)?.kind !== 'hold' && !(room !== 'khong' && (known[id]!.group === 'Nhà cửa' || id === 'leu-trai' || room in BACKDROPS)) && matchPart({ [id]: known[id]! }, text) && !(far === 'doanh-trai' && id === 'leu-trai')).slice(0, 4)
  const set = room === 'khong' ? SETS[ground]! : ROOM_SETS[room]!
  const chosen = [...new Set([...named, ...[...set].sort(() => next() - 0.5)])].slice(0, Math.max(4, named.length))
  const spots = [[9, 80], [91, 84], [22, 70], [78, 71]] as const
  const things = chosen.map((what, i): Placed => {
    const [x, y] = spots[i]!
    const t = known[what]!
    // Món to nhỏ khác nhau được đưa về cỡ hợp với chỗ đứng.
    // Gà, chó trong nền không được to hơn cỡ thật của chúng khi đứng cạnh nhân vật.
    const tall = Math.min((what === 'chim' ? 90 : i < 2 ? 330 : 220) * (0.85 + next() * 0.3), (THING_SIZES[what] ?? 4) * 0.5 * H)
    return { what, x: x + Math.round(next() * 6 - 3), y: what === 'chim' ? 28 : y, size: Math.round((Math.min(tall / t.box[3], (i < 2 ? 330 : 240) / t.box[2]) / 0.55) * 100) / 100, flip: x > 50 }
  })
  return { room, sky, light: told('light') ?? (SKIES[sky]!.night ? pick(['trang-tron', 'trang-khuyet']) : ['bao', 'suong'].includes(sky) ? 'khong' : pick(['mat-troi', 'mat-troi-tia', 'khong'])), far, ground, clouds: sky === 'bao' ? 4 : Math.floor(next() * 4), seed, things, ...keepOwns(mine, chosen) }
}
