export const AGENTS = { claude: 'Claude Code', codex: 'Codex', opencode: 'opencode', strata: 'Strata' } as const
export type AgentName = keyof typeof AGENTS
export interface AgentView {
  id: AgentName
  name: string
  /** other: đang nối tới một bản Paper Puppet khác. manual: không biết được, phải tự chạy lệnh. */
  state: 'connected' | 'other' | 'off' | 'missing' | 'manual'
  canConnect: boolean
  /** Lệnh hoặc đoạn cấu hình để tự làm bằng tay. */
  command: string
}
