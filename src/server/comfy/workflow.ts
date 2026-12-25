import { readFile } from 'node:fs/promises'
import { z } from 'zod'
import type { ComfyClient, Graph } from './client.ts'

export type WorkflowName = 'create' | 'edit-1ref' | 'edit-2ref'
export interface WorkflowParams { prompt: string; seed: number; width: number; height: number; refs: string[] }
export interface DoctorReport { ok: boolean; device: string; vramTotalGb: number; problems: string[] }

const Binding = z.tuple([z.string(), z.string()])
const Manifest = z.object({
  workflows: z.record(z.string(), z.object({
    file: z.string(),
    refCount: z.number(),
    bindings: z.object({
      prompt: z.array(Binding), seed: z.array(Binding), width: z.array(Binding), height: z.array(Binding), refs: z.array(Binding),
    }),
  })),
  models: z.array(z.object({ file: z.string(), folder: z.string(), url: z.string(), bytes: z.number(), license: z.string() })),
})

const DIR = new URL('../../../workflows/', import.meta.url)
const readJson = async (file: string) => JSON.parse(await readFile(new URL(file, DIR), 'utf8'))
const loadManifest = async () => Manifest.parse(await readJson('manifest.json'))

export async function buildGraph(name: string, p: WorkflowParams): Promise<Graph> {
  const spec = (await loadManifest()).workflows[name]
  if (!spec) throw new Error(`Không có workflow "${name}"`)
  if (p.refs.length !== spec.refCount) {
    throw new Error(`Workflow "${name}" cần ${spec.refCount} hình tham chiếu, nhận ${p.refs.length}`)
  }
  const graph: Graph = await readJson(spec.file)
  const fill = (targets: [string, string][], value: unknown) => {
    for (const [node, input] of targets) graph[node]!.inputs[input] = value
  }
  fill(spec.bindings.prompt, p.prompt)
  fill(spec.bindings.seed, p.seed)
  fill(spec.bindings.width, p.width)
  fill(spec.bindings.height, p.height)
  spec.bindings.refs.forEach((target, i) => fill([target], p.refs[i]))
  return graph
}

/** Combo có hai kiểu: [["a","b"]] ở node cũ, ["COMBO", {options: [...]}] ở node mới. */
function comboOptions(spec: any): unknown[] | null {
  if (Array.isArray(spec?.[0])) return spec[0]
  return spec?.[0] === 'COMBO' && Array.isArray(spec[1]?.options) ? spec[1].options : null
}

export async function doctor(client: ComfyClient): Promise<DoctorReport> {
  const [stats, info, manifest] = await Promise.all([client.systemStats(), client.objectInfo(), loadManifest()])
  const problems = new Set<string>()
  const device = stats.devices[0]
  if (!device || device.type === 'cpu') {
    problems.add('ComfyUI đang chạy bằng CPU, chưa nhận card đồ họa. Xem phần "Card Intel Arc" trong README.')
  }
  for (const spec of Object.values(manifest.workflows)) {
    const graph: Graph = await readJson(spec.file)
    const boundRefs = new Set(spec.bindings.refs.map(([node, input]) => `${node}.${input}`))
    for (const [id, node] of Object.entries(graph)) {
      const known = info[node.class_type]
      if (!known) {
        problems.add(`Thiếu node ${node.class_type}. Hãy cập nhật ComfyUI.`)
        continue
      }
      const inputs = { ...known.input?.required, ...known.input?.optional }
      for (const name of Object.keys(known.input?.required ?? {})) {
        if (!(name in node.inputs)) {
          problems.add(`Node ${node.class_type} cần thêm tham số "${name}". Phiên bản ComfyUI này khác với workflow.`)
        }
      }
      for (const [name, value] of Object.entries(node.inputs)) {
        const options = comboOptions(inputs[name])
        if (!options || Array.isArray(value) || boundRefs.has(`${id}.${name}`) || options.includes(value)) continue
        const model = manifest.models.find((m) => m.file === value)
        problems.add(model
          ? `Thiếu model ${model.file} (${(model.bytes / 1e9).toFixed(1)} GB). Tải vào thư mục models/${model.folder}: ${model.url}`
          : `Node ${node.class_type} không hỗ trợ ${name} = "${value}". Hãy cập nhật ComfyUI.`)
      }
    }
  }
  return {
    ok: problems.size === 0,
    device: device?.name ?? 'không rõ',
    vramTotalGb: Math.round((device?.vramTotal ?? 0) / 2 ** 30),
    problems: [...problems],
  }
}
