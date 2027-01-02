export interface FakeOmni {
  url: string
  heard: { text: string; ref_text?: string; ref_audio?: string; instruct?: string }[]
  answer(...codes: number[]): void
  close(): Promise<void>
}
export function startFakeOmni(port?: number, host?: string): Promise<FakeOmni>
