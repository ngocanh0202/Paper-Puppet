import sharp from 'sharp'

export const W = 200
export const H = 300

export interface PuppetLook { background?: string; body?: string; face?: string; dx?: number; extra?: string }

/** Con rối đơn giản: đầu tròn, thân có viền đen, tay tạo một lỗ kín bên phải. */
export function puppet({ background = '#ff00ff', body = '#ffffff', face = '#fbe7cf', dx = 0, extra = '' }: PuppetLook = {}): Promise<Buffer> {
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <rect width="100%" height="100%" fill="${background}"/>
    <g transform="translate(${dx},0)" stroke="#000" stroke-width="5">
      <rect x="65" y="120" width="60" height="140" fill="${body}"/>
      <path d="M125 135 H165 V200 H125" fill="none"/>
      <circle cx="95" cy="80" r="40" fill="${face}"/>
    </g>${extra}</svg>`)).png().toBuffer()
}

export async function pixels(png: Buffer) {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  return {
    width: info.width,
    height: info.height,
    at: (x: number, y: number) => [...data.subarray((y * info.width + x) * 4, (y * info.width + x) * 4 + 4)] as [number, number, number, number],
  }
}
