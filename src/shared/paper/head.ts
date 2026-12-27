import { GOLD, INK, L, RIM, e, line, p, r, shade, type Part } from './paint.ts'

/*
 * Mọi thứ trên đầu vẽ trong một hệ tọa độ: tâm mặt (420, 400), đỉnh đầu y=230, cằm y≈565, mắt ở (342, 408) và (498, 408), miệng quanh (428, 506).
 * `w` là nửa bề ngang của đầu, để mũ và tóc ôm vừa.
 */
export const CX = 420
type Art = (c: string, d: string, w: number) => string
const mirror = (s: string) => s + `<g transform="translate(840 0) scale(-1 1)">${s}</g>`
/** Kéo hình vẽ cho đầu rộng 178 thành vừa với đầu này. */
export const fitW = (w: number, s: string) => `<g transform="translate(${CX} 0) scale(${((w + 2) / 178).toFixed(3)} 1) translate(${-CX} 0)">${s}</g>`

/** `cut`: miệng là một đường cắt ngang hết mặt như icon của app, đi với mắt chấm và không tai mũi. */
export interface HeadShape extends Part { cut?: true; w: number; draw: (skin: string) => string }
export const HEADS: Record<string, HeadShape> = {
  tron: { name: 'Tròn', words: 'tron|round', w: 176, draw: (s) => p('M244 380 Q244 236 420 230 Q596 236 596 380 Q596 562 420 572 Q244 562 244 380 Z', s) },
  'trai-xoan': { name: 'Trái xoan', words: 'trai xoan|oval|slender', w: 158, draw: (s) => p('M262 360 Q262 232 420 230 Q578 232 578 360 Q574 480 506 548 Q420 606 334 548 Q266 480 262 360 Z', s) },
  vuong: { name: 'Vuông hàm', words: 'vuong|square|strong jaw|burly', w: 172, draw: (s) => p('M250 300 Q252 232 330 230 H510 Q588 232 590 300 L592 470 Q580 550 500 572 H340 Q260 550 248 470 Z', s) },
  dai: { name: 'Mặt dài', words: 'mặt dài|long face|lanky', w: 148, draw: (s) => p('M272 340 Q272 224 420 220 Q568 224 568 340 L560 520 Q540 608 420 612 Q300 608 280 520 Z', s) },
  'qua-le': { name: 'Quả lê, má phệ', words: 'qua le|ma phe|chubby|jowl|fat', w: 166, draw: (s) => p('M264 340 Q274 232 420 230 Q566 232 576 340 Q636 440 604 522 Q556 590 420 590 Q284 590 236 522 Q204 440 264 340 Z', s) },
  'cam-nhon': { name: 'Cằm nhọn', words: 'cam nhon|pointy chin|pointed chin|cunning|sly', w: 176, draw: (s) => p('M244 350 Q248 232 420 230 Q592 232 596 350 Q590 440 520 512 L428 602 Q418 608 408 600 L320 512 Q250 440 244 350 Z', s) },
  beo: { name: 'Béo hai cằm', words: 'béo|hai cam|double chin|fat|plump', w: 192, draw: (s) => p('M300 520 Q420 660 540 520 Z', shade(s, -0.08)) + p('M228 390 Q230 234 420 230 Q610 234 612 390 Q616 556 420 566 Q224 556 228 390 Z', s) },
  'cat-ngang': { name: 'Mặt icon Paper Puppet', words: 'paper puppet|mat icon|cut-out mouth', cut: true, w: 156, draw: (s) => p('M264 404 Q264 226 420 226 Q576 226 576 404 V470 Q576 572 420 572 Q264 572 264 470 Z', s) },
  'hat-dau': { name: 'Hạt đậu', words: 'hạt đậu|bean|goofy|child|baby', w: 170, draw: (s) => p('M250 370 Q240 226 410 230 Q600 226 592 400 Q600 540 480 570 Q300 590 268 500 Q276 430 250 370 Z', s) },
}

export const EARS: Record<string, Part & { draw: (skin: string, w: number) => string }> = {
  thuong: { name: 'Thường', words: '', draw: (s, w) => e(CX - w + 10, 420, 30, 38, s, 8) + e(CX + w - 10, 420, 30, 38, s, 8) },
  'bo-trong': { name: 'Không có tai', words: '', draw: () => '' },
  to: { name: 'Tai to vểnh', words: 'tai to|vanh tai|big ears|protruding', draw: (s, w) => e(CX - w - 6, 404, 44, 52, s, 8, -14) + e(CX + w + 6, 404, 44, 52, s, 8, 14) + e(CX - w - 4, 406, 20, 28, shade(s, -0.14), 0, -14) + e(CX + w + 4, 406, 20, 28, shade(s, -0.14), 0, 14) },
  dai: { name: 'Dái tai dài', words: 'dai tai|buddha|monk|long earlobes', draw: (s, w) => p(`M${CX - w + 24} 380 Q${CX - w - 30} 380 ${CX - w - 22} 440 Q${CX - w - 24} 510 ${CX - w + 2} 506 Q${CX - w + 22} 500 ${CX - w + 24} 450 Z`, s) + p(`M${CX + w - 24} 380 Q${CX + w + 30} 380 ${CX + w + 22} 440 Q${CX + w + 24} 510 ${CX + w - 2} 506 Q${CX + w - 22} 500 ${CX + w - 24} 450 Z`, s) },
}

export const NOSES: Record<string, Part & { draw: (skin: string) => string }> = {
  cong: { name: 'Cong', words: '', draw: (s) => line('M428 424 q26 34 -4 42', shade(s, -0.32)) },
  'cu-toi': { name: 'Củ tỏi', words: 'cu toi|mui to|bulbous|big nose', draw: (s) => e(424, 452, 34, 26, shade(s, -0.1), 6) + line('M402 462 q6 8 12 2 M436 464 q8 4 12 -4', shade(s, -0.4), 5) },
  'bo-trong': { name: 'Không có mũi', words: '', draw: () => '' },
  nhon: { name: 'Nhọn dài', words: 'mui nhon|mui dai|pointy nose|long nose', draw: (s) => p('M414 404 L486 466 Q450 480 412 470 Z', shade(s, -0.08), 6) },
  tet: { name: 'Tẹt', words: 'mui tet|flat nose|snub', draw: (s) => e(408, 458, 7, 5, shade(s, -0.45)) + e(436, 458, 7, 5, shade(s, -0.45)) },
  'dieu-hau': { name: 'Diều hâu', words: 'dieu hau|hawk|hooked|aquiline', draw: (s) => p('M412 396 Q462 410 466 446 Q462 482 440 468 Q428 470 412 466 Z', shade(s, -0.1), 6) },
  nho: { name: 'Nhỏ xíu', words: 'mui nho|tiny nose|small nose|button nose', draw: (s) => line('M418 456 q8 8 16 0', shade(s, -0.35), 7) },
  do: { name: 'Đỏ, say rượu', words: 'mui do|red nose|drunk|say ruou', draw: () => e(424, 450, 30, 26, '#d2604f', 6) + e(414, 440, 8, 6, '#eba596') },
}

/** `rx, ry`: cỡ mắt; `pupil`: cỡ tròng so với bình thường. */
export const EYES: Record<string, Part & { rx: number; ry: number; pupil: number; lash?: true; bag?: true; dot?: true; bold?: true; apart?: number; lid?: number; uneven?: true }> = {
  tron: { name: 'Tròn', words: '', rx: 37, ry: 40, pupil: 1 },
  to: { name: 'To tròn', words: 'mắt to|big eyes|wide-eyed|innocent|child|naive', rx: 46, ry: 50, pupil: 1.35 },
  'ti-hi': { name: 'Ti hí', words: 'ti hi|narrow eyes|slit|squint|cunning|sly', rx: 40, ry: 24, pupil: 0.85 },
  cham: { name: 'Chấm đen', words: 'chấm|dot eyes|simple', rx: 15, ry: 18, pupil: 1, dot: true },
  'cham-to': { name: 'Chấm đen to', words: 'button eyes', rx: 25, ry: 27, pupil: 1, dot: true, bold: true },
  'long-mi': { name: 'Lông mi dài', words: 'long mi|lash|woman|girl|lady|princess|queen|phu nu|co gai|cong chua|hoang hau', rx: 38, ry: 42, pupil: 1.2, lash: true },
  'thieu-ngu': { name: 'Bọng mắt', words: 'bong mat|thieu ngu|tired|sleepless|old|exhausted|weary', rx: 36, ry: 38, pupil: 0.9, bag: true, lid: 0.08 },
  lech: { name: 'To nhỏ lệch', words: 'mat lech|crazy|derp|goofy|ngo ngan', rx: 38, ry: 42, pupil: 0.8, uneven: true },
  sat: { name: 'Sát nhau', words: 'mat sat|close-set|nervous|scrawny', rx: 32, ry: 40, pupil: 0.9, apart: -16 },
  xa: { name: 'Xa nhau', words: 'mắt xa|wide-set|fish-eyed|frog', rx: 34, ry: 36, pupil: 1, apart: 16 },
}

/** `w`: nửa dài, `h`: độ dày, `bend`: độ cong. */
export const BROWS: Record<string, Part & { w: number; h: number; bend: number; tilt?: number; joined?: true }> = {
  thuong: { name: 'Thường', words: '', w: 40, h: 14, bend: 10 },
  'bo-trong': { name: 'Không có lông mày', words: '', w: 0, h: 0, bend: 0 },
  ram: { name: 'Rậm', words: 'may ram|bushy|thick eyebrows|warrior|general|tướng', w: 50, h: 24, bend: 16 },
  manh: { name: 'Mảnh', words: 'may manh|thin eyebrows|woman|girl|lady|princess|queen|phu nu|co gai|cong chua', w: 40, h: 7, bend: 18 },
  ngan: { name: 'Ngắn cũn', words: 'may ngan|short eyebrows|child|kid', w: 24, h: 15, bend: 6 },
  xech: { name: 'Xếch', words: 'may xech|slanted eyebrows|fierce|villain|arrogant|du ton|kieu ngao', w: 46, h: 15, bend: 4, tilt: 12 },
  lien: { name: 'Liền một dải', words: 'may lien|unibrow|monobrow', w: 48, h: 17, bend: 6, joined: true },
  'cup-duoi': { name: 'Cụp đuôi', words: 'may cup|droopy eyebrows|sage|gentle|timid|hiền', w: 42, h: 13, bend: 14, tilt: -12 },
}

/** `under` nằm sau miệng, `over` che lên miệng. */
export const BEARDS: Record<string, Part & { under?: (c: string) => string; over?: (c: string) => string }> = {
  khong: { name: 'Không râu', words: 'clean-shaven|thái giám|hoạn quan|eunuch|khong rau' },
  'ria-mep': { name: 'Ria mép', words: 'ria mep|moustache|mustache', over: (c) => p('M428 480 Q388 470 346 500 Q382 500 424 494 Q476 500 512 500 Q470 470 428 480 Z', c, 0) },
  'ria-manh': { name: 'Ria mảnh', words: 'ria manh|thin moustache|thin mustache|arrogant', over: (c) => p('M418 482 q-20 -10 -44 -2 q22 8 44 8 Z M436 482 q20 -10 44 -2 q-22 8 -44 8 Z', c, 0) },
  'ria-vuot': { name: 'Ria vểnh', words: 'ria venh|curled moustache|handlebar', over: (c) => line('M424 486 Q384 480 360 496 Q330 506 326 474 M432 486 Q472 480 496 496 Q526 506 530 474', c, 11) },
  'ria-ca-tre': { name: 'Ria cá trê', words: 'ca tre|catfish|fu manchu|long whiskers|wizard', over: (c) => line('M418 484 Q356 476 344 530 Q340 580 350 622 M438 484 Q500 476 512 530 Q516 580 506 622', c, 10) },
  'rau-de': { name: 'Râu dê', words: 'rau de|goatee|scholar|advisor|quân sư', under: (c) => p('M396 548 Q428 538 460 548 Q456 610 428 650 Q402 610 396 548 Z', c, 5) },
  'rau-dai': { name: 'Râu dài', words: 'rau dai|long beard|old man|sage|elder|cu gia|ong lao|tien ong', under: (c) => p('M300 500 Q310 540 372 530 Q428 520 484 530 Q546 540 556 500 Q572 600 520 690 Q470 770 428 812 Q386 770 336 690 Q284 600 300 500 Z', c, 6) + line('M384 580 Q392 660 410 728 M428 570 V760 M472 580 Q464 660 446 728', shade(c, -0.18), 5), over: (c) => p('M428 478 Q376 464 330 520 Q384 512 424 496 Q474 512 526 520 Q480 464 428 478 Z', c, 0) },
  'quai-non': { name: 'Quai nón', words: 'quai non|full beard|bearded|warrior|pirate|cướp', under: (c) => p('M262 420 Q286 470 320 470 Q352 540 428 540 Q504 540 530 470 Q556 470 580 420 Q590 560 520 606 Q428 650 334 606 Q250 560 262 420 Z', c, 6), over: (c) => p('M428 478 Q384 466 340 502 Q384 502 424 494 Q474 502 516 502 Q472 466 428 478 Z', c, 0) },
  'rau-ngan': { name: 'Râu cằm ngắn', words: 'rau cam|short beard|trimmed beard|king|general', under: (c) => p('M326 520 Q328 590 420 604 Q516 590 520 520 Q500 556 428 556 Q352 556 326 520 Z', c, 5), over: (c) => p('M428 480 Q388 470 346 500 Q382 500 424 494 Q476 500 512 500 Q470 470 428 480 Z', c, 0) },
  'lun-phun': { name: 'Lún phún', words: 'lun phun|stubble|scruffy|unshaven|thieves|beggar|ăn mày', under: (c) => [[336, 510], [352, 532], [374, 548], [398, 556], [424, 560], [452, 556], [476, 548], [498, 532], [514, 510], [362, 512], [388, 536], [462, 536], [490, 512]].map(([x, y]) => line(`M${x} ${y} l3 9`, c, 5)).join('') },
  'ba-chom': { name: 'Ba chòm', words: 'ba chom|three tufts|mandarin|court official', under: (c) => p('M286 470 Q300 560 304 610 Q276 540 270 474 Z', c, 5) + p('M560 470 Q546 560 542 610 Q570 540 576 474 Z', c, 5) + p('M404 552 Q428 544 452 552 Q446 640 428 676 Q410 640 404 552 Z', c, 5), over: (c) => p('M428 480 Q388 470 356 508 Q390 502 424 494 Q470 502 502 508 Q470 470 428 480 Z', c, 0) },
}

export const MARKS: Record<string, Part & { under?: (skin: string) => string; over?: (skin: string) => string }> = {
  khong: { name: 'Không', words: '' },
  'ma-hong': { name: 'Má hồng', words: 'ma hong|rosy|blush|cheerful|healthy', under: () => e(296, 474, 28, 17, '#e2907a') + e(546, 474, 26, 17, '#e2907a') },
  'tan-nhang': { name: 'Tàn nhang', words: 'tan nhang|freckle', under: (s) => [[366, 472], [384, 462], [350, 460], [474, 466], [492, 474], [508, 462]].map(([x, y]) => e(x!, y!, 5, 5, shade(s, -0.28))).join('') },
  seo: { name: 'Sẹo', words: 'sẹo|scar|veteran', under: (s) => line('M540 356 L560 494', shade(s, -0.35), 9) + line('M534 392 l28 -6 M540 430 l26 -6 M544 466 l24 -6', shade(s, -0.35), 6) },
  'nep-nhan': { name: 'Nếp nhăn', words: 'nep nhan|wrinkle|old|elder|cu gia|ba lao', under: (s) => line('M356 288 Q420 274 486 288 M372 268 Q420 258 470 268 M288 452 q-10 24 4 46 M560 452 q10 24 -4 46', shade(s, -0.24), 6) },
  'not-ruoi': { name: 'Nốt ruồi', words: 'not ruoi|mole|matchmaker|ba moi', under: () => e(496, 512, 10, 9, '#3a2723') + line('M502 516 q12 8 10 20', '#3a2723', 4) },
  'bit-mat': { name: 'Bịt một mắt', words: 'bit mat|eyepatch|eye patch|one-eyed|pirate|chột', over: () => line('M250 330 Q340 360 594 336', INK, 11) + p('M452 360 Q498 344 546 362 Q552 450 498 462 Q446 450 452 360 Z', INK, 6) },
  kinh: { name: 'Kính tròn', words: 'đeo kính|mắt kính|kính cận|cặp kính|glasses|spectacles|teacher|bookish|nerd', over: () => line('M284 408 a58 58 0 1 0 116 0 a58 58 0 1 0 -116 0 M440 408 a58 58 0 1 0 116 0 a58 58 0 1 0 -116 0 M400 400 q20 -14 40 0 M284 400 L250 388 M556 400 L592 388', '#5b4632', 10) },
  'kinh-den': { name: 'Kính đen', words: 'kinh den|kinh ram|sunglasses|cool', modern: true, over: () => p('M280 376 H404 Q408 452 344 456 Q282 452 280 376 Z M438 376 H562 Q560 452 498 456 Q434 452 438 376 Z', INK, 6) + line('M402 386 H440 M280 384 L248 376 M562 384 L594 376', INK, 11) + line('M302 392 l28 34 M462 392 l28 34', '#6d7580', 7) },
  'son-mat': { name: 'Vẽ mặt chiến binh', words: 've mat|war paint|tribal|face paint|tho dan', under: () => line('M268 446 L328 470 M264 474 L322 494 M572 446 L522 470 M576 474 L528 494', '#b8402d', 13) + line('M420 252 V318', '#b8402d', 13) },
  'bang-ma': { name: 'Dán băng cá nhân', words: 'bang ca nhan|bandage|plaster|injured|clumsy|bi thuong', under: () => `<g transform="rotate(-24 548 478)">${r(510, 464, 76, 28, '#e6c79c', 5, 12)}${r(534, 464, 28, 28, '#d3ab78', 0)}</g>` },
  'xam-tran': { name: 'Chấm son giữa trán', words: 'son giua tran|bindi|forehead dot|goddess|tien nu', under: () => p('M420 268 Q436 292 420 312 Q404 292 420 268 Z', '#c43a3c', 4) },
}

/** `back` sau đầu; `front` là phần trên đỉnh, bị mũ che; `side` vẫn thấy khi đội mũ. `up`: phần sau là búi trên đỉnh, đội mũ thì không thấy. */
export interface Hair extends Part { up?: true; back?: Art; front?: Art; side?: Art }
const CAP = 'M242 372 Q232 214 420 206 Q610 214 598 372 Q566 296 420 290 Q276 296 242 372 Z'
const cap: Art = (c, _, w) => fitW(w, p(CAP, c))
export const sideburns: Art = (c, _, w) => fitW(w, p('M242 366 Q238 316 286 300 L286 400 Q256 408 242 366 Z M598 366 Q602 316 554 300 L554 400 Q584 408 598 366 Z', c, 0))
export const HAIR: Record<string, Hair> = {
  troc: { name: 'Trọc', words: 'trọc|bald|shaved|monk|nha su|su thay' },
  'bui-cao': { name: 'Búi cao', words: 'bui cao|topknot|top knot|samurai|vietnamese', up: true, back: (c, d) => p('M388 236 Q346 112 424 102 Q502 112 460 236 Z', c) + r(380, 190, 80, 30, d, 6), front: cap, side: sideburns },
  'toc-ngan': { name: 'Tóc ngắn', words: 'toc ngan|short hair', front: (c, _, w) => fitW(w, p('M240 386 Q222 206 420 196 Q618 206 600 386 Q586 330 556 306 Q500 330 420 300 Q340 330 284 306 Q254 330 240 386 Z', c)), side: sideburns },
  'xoa-dai': { name: 'Xõa dài', words: 'xoa dai|long hair|loose hair|woman|girl|princess|phu nu|co gai|tien nu', back: (c, _, w) => fitW(w, p('M420 200 Q216 200 214 420 Q210 640 190 780 Q260 820 330 776 L510 776 Q580 820 650 780 Q630 640 626 420 Q624 200 420 200 Z', c)), front: (c, _, w) => fitW(w, p('M240 400 Q230 210 420 204 Q610 210 600 400 Q580 320 470 268 Q420 300 372 268 Q262 320 240 400 Z', c)), side: sideburns },
  'mai-ngang': { name: 'Mái ngang', words: 'mai ngang|bangs|fringe|bowl cut|child|kid', back: (c, _, w) => fitW(w, p('M224 340 H616 V500 Q600 520 560 512 H280 Q240 520 224 500 Z', c)), front: (c, _, w) => fitW(w, p('M228 430 Q214 200 420 194 Q626 200 612 430 L568 430 L566 326 Q420 306 274 326 L272 430 Z', c)), side: sideburns },
  'hai-chom': { name: 'Hai chỏm trẻ con', words: 'hai chom|two tufts|child|kid|boy|tre em|cau be|chu be|be trai', up: true, back: (c, d, w) => fitW(w, mirror(e(282, 226, 48, 44, c, 8) + r(286, 252, 34, 18, d, 5))), front: (c, _, w) => fitW(w, p('M356 236 Q420 206 484 236 Q470 292 420 296 Q370 292 356 236 Z', c)) },
  'hai-bim': { name: 'Hai bím', words: 'hai bim|pigtails|braids|braid|be gai|little girl', back: (c, d, w) => fitW(w, mirror(e(226, 470, 34, 40, c, 7) + e(214, 536, 30, 38, c, 7) + e(208, 598, 26, 36, c, 7) + r(186, 624, 44, 18, d, 5) + p('M190 640 Q208 700 226 640 Z', c, 6))), front: (c, _, w) => fitW(w, p('M240 400 Q230 210 420 204 Q610 210 600 400 Q572 306 424 262 Q270 306 240 400 Z', c)), side: sideburns },
  'duoi-sam': { name: 'Đuôi sam', words: 'duoi sam|queue|single braid|qing|manchu|thanh trieu', back: (c, d, w) => fitW(w, [[600, 500], [620, 566], [628, 634], [624, 702], [612, 766]].map(([x, y]) => e(x!, y!, 32, 42, c, 7)).join('') + r(590, 790, 44, 20, d, 5)), front: (c, _, w) => fitW(w, p('M300 262 Q420 176 540 262 Q500 236 420 234 Q340 236 300 262 Z', c)) },
  'dau-xu': { name: 'Dựng chỉa', words: 'dau xu|dung chia|spiky|messy|wild hair|bu xu', front: (c, _, w) => fitW(w, p('M240 392 L206 320 L252 318 L222 236 L292 254 L292 166 L354 214 L394 136 L436 204 L500 142 L514 222 L590 186 L570 264 L632 266 L590 326 L622 372 L598 396 Q576 310 420 296 Q264 310 240 392 Z', c)), side: sideburns },
  'hoi-dau': { name: 'Hói đỉnh', words: 'hói đầu|hói|balding|receding|bald on top', back: (c, _, w) => fitW(w, mirror(p('M262 320 Q196 330 206 420 Q212 484 262 476 Z', c))), side: (c, _, w) => fitW(w, mirror(p('M262 330 Q216 340 222 414 Q230 460 262 452 Z', c))), front: (c) => line('M404 232 q-16 -34 8 -54 M424 230 q0 -36 26 -48', c, 7) },
  xoan: { name: 'Xoăn tít', words: 'xoăn|curly|afro|curls', back: (c, _, w) => fitW(w, [[250, 340], [236, 420], [592, 340], [604, 420]].map(([x, y]) => e(x!, y!, 46, 44, c, 7)).join('')), front: (c, _, w) => fitW(w, [[268, 280], [318, 226], [384, 200], [456, 200], [522, 226], [572, 280]].map(([x, y]) => e(x!, y!, 52, 50, c, 7)).join('') + p('M270 300 Q420 200 570 300 Q420 270 270 300 Z', c, 0)), side: sideburns },
  'bui-doi': { name: 'Hai búi', words: 'hai bui|bui doi|double buns|space buns|maid|cung nu|thi nu', up: true, back: (c, d, w) => fitW(w, mirror(e(292, 196, 62, 58, c, 8) + r(300, 236, 46, 20, d, 5))), front: (c, _, w) => fitW(w, p('M240 396 Q230 210 420 204 Q610 210 600 396 Q582 310 508 282 Q420 326 332 282 Q258 310 240 396 Z', c)), side: sideburns },
  'bui-sau': { name: 'Búi sau gáy', words: 'bui sau|low bun|=bun|mother|grandmother|ba gia|ba lao|ba cu', up: true, back: (c, d, w) => fitW(w, e(420, 176, 84, 60, c, 8) + line('M330 160 L514 196', d, 11)), front: cap, side: sideburns },
  'bom-ngua': { name: 'Bờm giữa', words: 'mohawk|punk|mongol|barbarian', front: (c, _, w) => fitW(w, p('M380 262 Q340 190 372 110 L396 140 L416 76 L440 132 L472 98 Q506 190 460 262 Q420 282 380 262 Z', c)) },
}

/** `covers`: mũ che đỉnh đầu nên bỏ phần tóc trên. `back` nằm sau đầu. */
export interface Hat extends Part { covers: boolean; back?: Art; draw: Art }
const hat = (name: string, words: string, covers: boolean, draw: Art, back?: Art, modern?: true): Hat => ({ name, words, covers, draw, ...(back && { back }), ...(modern && { modern }) })
export const HATS: Record<string, Hat> = {
  khong: { name: 'Không đội gì', words: 'khong mu|bareheaded|no hat', covers: false, draw: () => '' },
  'bang-do': hat('Băng trán', 'bang do|headband|bang tran|warrior|ngo quyen', false, (c, d, w) => fitW(w, L(p('M240 316 Q420 246 600 316 L600 352 Q420 284 240 352 Z', c, 7)) + L(e(420, 296, 22, 22, d, 6)))),
  'mu-tru': hat('Mũ trụ có chùm lông', 'mu tru|helmet|tassel|iron helmet|commander|hoang thao|tuong quan', true, (c, d, w) => fitW(w, L(p('M420 170 Q350 92 404 28 Q412 74 440 36 Q500 92 440 170 Z', d)) + L(p('M230 392 Q214 540 262 566 L296 540 Q270 470 278 380 Z M610 392 Q626 540 578 566 L544 540 Q570 470 562 380 Z', shade(c, -0.18))) + L(p('M232 336 Q234 166 420 160 Q606 166 608 336 Q420 262 232 336 Z', c)) + L(p('M396 162 h48 l8 140 h-64 Z', shade(c, 0.2), 6)) + L(p('M222 332 Q420 238 618 332 L618 372 Q420 284 222 372 Z', GOLD, 7)) + L(e(420, 300, 24, 28, d, 6)))),
  'mu-chop': hat('Mũ sắt chóp nhọn', 'mu chop|pointed helmet|spiked helmet|mongol|nguyen mong|cavalry', true, (c, d, w) => fitW(w, L(p('M236 340 Q260 210 400 150 L420 46 L440 150 Q580 210 604 340 Q420 270 236 340 Z', c)) + L(line('M330 200 Q320 250 322 290 M420 160 V280 M510 200 Q520 250 518 290', shade(c, -0.25), 7)) + L(p('M212 330 Q420 240 628 330 Q640 372 610 380 Q420 296 230 380 Q200 372 212 330 Z', d)))),
  'mu-sung': hat('Mũ sừng', 'mu sung|horned|viking|barbarian|demon', true, (c, d, w) => fitW(w, L(mirror(p('M262 270 Q170 260 150 130 Q220 200 300 210 Z', d))) + L(p('M236 340 Q236 178 420 172 Q604 178 604 340 Q420 270 236 340 Z', c)) + L(p('M224 330 Q420 244 616 330 L616 366 Q420 286 224 366 Z', shade(c, -0.25), 7)) + L(...[280, 350, 420, 490, 560].map((x) => e(x, 326 - (140 - Math.abs(x - 420)) * 0.22, 9, 9, RIM))))),
  'non-la': hat('Nón lá', 'non la|conical hat|straw conical|farmer|nong dan|vietnamese hat|linh nam han', true, (c) => L(p('M420 116 Q470 170 700 306 Q706 330 672 332 Q420 268 168 332 Q134 330 140 306 Q370 170 420 116 Z', c)) + L(line('M420 130 L300 292 M420 130 L380 280 M420 130 L460 280 M420 130 L540 292 M420 130 L220 304 M420 130 L620 304 M330 206 Q420 176 510 206 M236 262 Q420 210 604 262', shade(c, -0.22), 5))),
  'non-dau': hat('Nón dấu lính', 'non dau|soldier hat|small conical|lính|guard', true, (c, d) => L(p('M420 128 Q560 190 640 318 Q420 254 200 318 Q280 190 420 128 Z', c)) + L(p('M194 304 Q420 236 646 304 L640 336 Q420 272 200 336 Z', d, 6)) + L(p('M404 140 L420 70 L436 140 Z', d, 6))),
  'non-rom': hat('Nón rơm rách', 'non rom|straw hat|ragged hat|beggar|ăn mày|scarecrow|bu nhin', true, (c, d) => L(p('M130 322 Q250 262 420 260 Q590 262 712 322 L660 336 L640 318 L600 346 L560 316 L480 332 L420 306 L350 336 L290 312 L250 344 L200 320 Z', c)) + L(p('M284 290 Q290 180 420 172 Q550 180 556 290 Q420 256 284 290 Z', c)) + L(p('M284 262 Q420 228 556 262 L556 290 Q420 256 284 290 Z', d, 0)) + L(line('M470 190 l34 -30 M480 204 l40 -14', c, 7))),
  'canh-chuon': hat('Mũ cánh chuồn', 'canh chuon|scholar hat|side flaps|official|mandarin|historian|quan van|nguoi dan chuyen|sử quan', true, (c, d, w) => fitW(w, L(p('M250 262 Q120 210 60 262 Q120 306 256 300 Z M590 262 Q720 210 780 262 Q720 306 584 300 Z', c)) + L(p('M300 220 Q306 124 420 118 Q534 124 540 220 Z', c)) + L(p('M238 342 Q230 204 420 198 Q610 204 602 342 Q420 270 238 342 Z', c)) + L(p('M236 318 Q420 244 604 318 L604 348 Q420 276 236 348 Z', d, 6)) + L(r(400, 212, 40, 40, d, 5, 6)))),
  'mu-quan': hat('Mũ quan cao', 'mu quan|thái giám|hoạn quan|hầu cận|eunuch|court hat|minister|tall official|dai than', true, (c, d, w) => fitW(w, L(p('M300 252 L286 76 Q420 36 554 76 L540 252 Z', c)) + L(p('M286 76 Q420 36 554 76 L551 112 Q420 74 289 112 Z', d, 0)) + L(p('M238 342 Q236 224 420 216 Q604 224 602 342 Q420 270 238 342 Z', c)) + L(e(420, 262, 26, 26, d, 6)))),
  mien: hat('Mũ miện rèm châu', 'miện|emperor|hoang de|=vua|king|bead curtain|emperor crown|thiên tử', true, (c, d, w) => fitW(w, L(p('M284 250 Q300 170 420 164 Q540 170 556 250 L580 340 Q420 276 260 340 Z', c)) + L(p('M190 150 L650 150 L624 190 H216 Z', c)) + L(p('M190 142 H650 V160 H190 Z', d, 4)) + L(...[222, 262, 578, 618].map((x) => line(`M${x} 190 V${290}`, d, 5) + [210, 236, 262, 288].map((y) => e(x, y, 9, 9, y % 4 ? '#c43a3c' : RIM)).join(''))) + L(p('M244 312 Q420 246 596 312 L600 346 Q420 280 240 346 Z', d, 6)))),
  'vuong-mien': hat('Vương miện', 'vuong mien|crown|king|queen|prince|princess|hoang tu|cong chua', false, (c, d, w) => fitW(w, L(p('M262 320 L246 154 L332 226 L420 122 L508 226 L594 154 L578 320 Q420 268 262 320 Z', c)) + L(e(246, 154, 15, 15, d, 5), e(420, 122, 17, 17, d, 5), e(594, 154, 15, 15, d, 5), e(340, 276, 14, 14, d, 5), e(420, 258, 18, 18, '#4fa39a', 5), e(500, 276, 14, 14, d, 5)))),
  'khan-dong': hat('Khăn đóng', 'khan dong|turban|khan xep|ao dai|groom|chu re|landlord|dia chu', true, (c, d, w) => fitW(w, L(p('M232 352 Q214 180 420 172 Q626 180 608 352 Q420 270 232 352 Z', c)) + L(line('M240 312 Q420 214 600 312 M246 272 Q420 180 594 272 M268 234 Q420 156 572 234', d, 7)))),
  'khan-ran': hat('Khăn rằn', 'khan ran|bandana|checkered scarf|head scarf|nam bo|boatman|lai do', true, (c, d, w) => fitW(w, L(p('M590 300 L690 268 L666 332 L704 376 L592 346 Z', c)) + L(p('M236 340 Q232 196 420 190 Q608 196 604 340 Q420 272 236 340 Z', c)) + L(line('M296 214 L310 296 M362 196 L370 280 M430 190 V276 M500 198 L492 282 M560 226 L546 300 M254 264 Q420 196 586 264 M240 306 Q420 236 600 306', d, 7)))),
  'khan-trum': hat('Khăn trùm đầu', 'khan trum|headscarf|hood|veil|old woman|ba lao|ni co|widow|ninja', true, (c, d, w) => fitW(w, L(p('M240 380 Q240 290 330 268 Q420 250 510 268 Q600 290 600 380 L622 380 Q628 184 420 178 Q212 184 218 380 Z', c)) + L(p('M218 370 Q200 520 250 600 L300 566 Q256 500 246 370 Z M622 370 Q640 520 590 600 L540 566 Q584 500 594 370 Z', c)) + L(line('M250 330 Q290 262 420 248 Q550 262 590 330', d, 7))), (c, _, w) => fitW(w, p('M214 360 Q200 560 240 640 H600 Q640 560 626 360 Z', c))),
  'mu-long': hat('Mũ lông thú', 'mu long|fur hat|nomad|du muc|northern|winter|steppe', true, (c, d, w) => fitW(w, L(p('M280 250 Q290 156 420 150 Q550 156 560 250 Z', d)) + L(p('M216 350 L204 300 L232 296 L226 254 L272 260 L286 226 L330 244 L360 212 L396 236 L430 206 L462 236 L500 214 L524 246 L566 234 L576 268 L616 266 L610 304 L638 312 L622 354 Q420 280 216 350 Z', c)))),
  'mu-ni': hat('Mũ thầy tu năm cánh', 'mu ni|nam canh|monk hat|high priest|phap su|duong tang|thay cung', true, (c, d, w) => fitW(w, L(p('M244 330 Q214 250 262 150 Q300 180 316 214 Q312 140 350 100 Q388 140 392 196 Q396 110 420 74 Q444 110 448 196 Q452 140 490 100 Q528 140 524 214 Q540 180 578 150 Q626 250 596 330 Q420 268 244 330 Z', c)) + L(...[[286, 262], [352, 226], [420, 206], [488, 226], [554, 262]].map(([x, y]) => e(x!, y!, 17, 20, d, 5))) + L(p('M242 310 Q420 248 598 310 L598 342 Q420 280 242 342 Z', d, 6)))),
  'hoa-cai': hat('Hoa cài tóc', 'hoa cai|flower|hair flower|girl|co gai|bride|cô dâu|maiden', false, (c, d, w) => fitW(w, L(...[0, 72, 144, 216, 288].map((a) => e(546 + Math.cos((a * Math.PI) / 180) * 30, 254 + Math.sin((a * Math.PI) / 180) * 30, 25, 20, c, 5, a))) + L(e(546, 254, 17, 17, d, 4)) + L(p('M590 290 Q640 286 650 330 Q606 336 590 290 Z', '#5f8f4e', 5)))),
  'tram-cai': hat('Trâm vàng và tua', 'trâm|hairpin|noble lady|empress|hoang hau|quy phi|thai hau', false, (c, d, w) => fitW(w, L(p('M300 220 Q420 110 540 220 Q420 180 300 220 Z', c)) + L(e(340, 196, 15, 15, d, 5), e(420, 160, 21, 21, d, 5), e(500, 196, 15, 15, d, 5)) + L(mirror(line('M268 262 L220 250', c, 10) + line('M222 254 V350', c, 5) + e(222, 290, 9, 9, d) + e(222, 320, 9, 9, d) + e(222, 352, 11, 14, d))))),
  'vong-la': hat('Vòng lá', 'vong la|laurel|leaf crown|forest|rừng|nguyet que|roman|la ma', false, (_, d, w) => fitW(w, L(...Array.from({ length: 11 }, (_, i) => { const a = Math.PI + (i / 10) * Math.PI; return e(420 + Math.cos(a) * 172, 330 + Math.sin(a) * 86, 34, 14, i % 2 ? '#5f8f4e' : '#7f8a45', 5, (i - 5) * 15) })) + L(e(420, 246, 13, 13, d, 4)))),
  'mu-bep': hat('Mũ đầu bếp', 'dau bep|chef|cook', true, (c, d, w) => fitW(w, L(e(310, 160, 78, 70, c, 8), e(420, 124, 92, 80, c, 8), e(530, 160, 78, 70, c, 8), p('M280 170 H560 V260 H280 Z', c, 0)) + L(p('M262 330 L276 236 Q420 200 564 236 L578 330 Q420 270 262 330 Z', shade(c, -0.06))) + L(line('M350 232 V276 M420 224 V268 M490 232 V276', d, 5)))),
  'mu-chop-cao': hat('Mũ chóp cao', 'top hat|mu chop cao|gentleman|western|magician|pháp|european', true, (c, d, w) => fitW(w, L(p('M290 300 L270 62 Q420 28 570 62 L550 300 Z', c)) + L(p('M284 216 Q420 184 556 216 L550 280 Q420 244 290 280 Z', d, 0)) + L(p('M170 306 Q420 206 670 306 Q676 338 640 342 Q420 270 200 342 Q164 338 170 306 Z', c)))),
  'luoi-trai': hat('Mũ lưỡi trai', 'luoi trai|baseball cap|modern|tre trau|student', true, (c, d, w) => fitW(w, L(p('M242 332 Q240 180 420 174 Q600 180 598 332 Q420 268 242 332 Z', c)) + L(p('M420 300 Q560 270 720 330 Q716 362 676 360 Q560 320 420 342 Z', shade(c, -0.18))) + L(e(420, 176, 14, 9, d, 4)) + L(line('M420 178 V280 M330 200 Q316 240 318 296 M510 200 Q524 240 522 296', shade(c, -0.2), 5))), undefined, true),
  'mu-bao-hiem': hat('Mũ bảo hộ', 'mu bao ho|hard hat|construction|cong nhan|engineer|tho xay|ky su', true, (c, d, w) => fitW(w, L(p('M240 316 Q244 170 420 164 Q596 170 600 316 Z', c)) + L(p('M392 158 h56 v140 h-56 Z', shade(c, 0.25), 5)) + L(p('M204 306 H636 Q650 344 610 344 H230 Q190 344 204 306 Z', c)) + L(e(420, 270, 20, 20, d, 5))), undefined, true),
  'mu-phot': hat('Mũ phớt', 'mu phot|fedora|detective|tham tu|reporter|gangster', true, (c, d, w) => fitW(w, L(p('M284 296 Q280 160 366 150 Q420 186 474 150 Q560 160 556 296 Z', c)) + L(p('M284 250 Q420 214 556 250 L556 296 Q420 256 284 296 Z', d, 0)) + L(p('M160 318 Q280 256 420 264 Q580 256 684 300 Q690 340 640 336 Q420 292 210 350 Q160 350 160 318 Z', c)))),
}
