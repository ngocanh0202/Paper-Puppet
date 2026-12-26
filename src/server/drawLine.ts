/** Hàng đợi vẽ: mở một tập lớn lần đầu cần hàng chục hình nên vẽ lần lượt, để trang không bị đứng. Cùng một chỗ thì chỉ vẽ một lần; việc có người chờ thì làm trước. */
export class DrawLine {
  private readonly drawing = new Map<string, Promise<void>>()
  private readonly line: { place: string; run: () => Promise<void> }[] = []
  private busy = false

  /** Xếp việc vẽ vào hàng. Không chờ (`wait`) thì trả về ngay; lỗi sẽ hiện ở lần có người chờ. */
  async draw(place: string, work: () => Promise<void>, wait: boolean): Promise<void> {
    let made = this.drawing.get(place)
    if (!made) {
      made = new Promise<void>((done, fail) => {
        this.line.push({ place, run: () => work().then(done, fail) })
        void this.next()
      }).finally(() => this.drawing.delete(place))
      this.drawing.set(place, made)
      made.catch(() => {})
    }
    if (!wait) return
    const at = this.line.findIndex((j) => j.place === place)
    if (at > 0) this.line.unshift(...this.line.splice(at, 1))
    await made
  }

  private async next(): Promise<void> {
    if (this.busy) return
    this.busy = true
    for (let job = this.line.shift(); job; job = this.line.shift()) await job.run()
    this.busy = false
  }
}
