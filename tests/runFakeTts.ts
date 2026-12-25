/** Giọng AI giả để thử trang: đọc ra tiếng bíp. */
import { startFakeTts } from './fakeTts.ts'

console.log((await startFakeTts()).url)
