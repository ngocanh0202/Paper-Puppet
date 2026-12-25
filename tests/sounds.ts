/** WAV mono 16-bit. Mỗi đoạn là [giây, độ to 0-1]: 0 là im lặng, còn lại là tiếng bíp 440 Hz. */
export function sound(...parts: [seconds: number, level: number][]): Buffer {
  const rate = 16_000
  const samples = parts.flatMap(([seconds, level]) =>
    Array.from({ length: Math.round(seconds * rate) }, (_, i) => Math.round(Math.sin((i / rate) * 2 * Math.PI * 440) * level * 32767)))
  const head = Buffer.alloc(44)
  head.write('RIFF', 0); head.writeUInt32LE(36 + samples.length * 2, 4); head.write('WAVEfmt ', 8)
  head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(rate, 24)
  head.writeUInt32LE(rate * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(samples.length * 2, 40)
  return Buffer.concat([head, Buffer.from(Int16Array.from(samples).buffer)])
}
