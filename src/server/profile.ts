import { NARRATOR, ProfileSchema, type Episode, type Host, type Profile } from '../shared/episode.ts'
import { cleanTags } from '../shared/publish.ts'
import { InvalidError } from './errors.ts'
import { slugify } from './slug.ts'
import { ConflictError, type Store } from './store.ts'

export const DEFAULT_PROFILE: Profile = {
  rev: 0,
  voice: 'Người dẫn chuyện tỉnh bơ, kể như buôn chuyện với bạn, thỉnh thoảng cà khịa nhân vật.',
  humor: 'Biến sự kiện khô khan thành tình huống đời thường có người muốn một điều và bị cản lại. Cười vì tình huống: ai cũng nghiêm túc, có người đang giấu một điều và nó sắp lộ. Ít câu chốt, không bình luận hộ người xem.',
  avoid: ['Đùa trên nỗi đau của nạn nhân', 'Bôi nhọ một dân tộc, tôn giáo hay người đang sống', 'Chép câu đùa của kênh khác', 'Giải thích câu đùa'],
  research: ['Mỗi sự kiện có ít nhất một nguồn đã mở ra đọc', 'Số liệu và ngày tháng nên có hai nguồn độc lập', 'Chỗ sử gia còn tranh cãi phải đánh dấu'],
  secondsPerWord: 0.28,
  pauseSeconds: 0.4,
  host: {
    slug: 'linh-quen',
    name: 'Lính Quèn',
    description: 'a short-statured lowly Vietnamese foot soldier, a head shorter than everyone else, made like a paper puppet: plain cream egg-shaped head, two black dot eyes, no nose, no ears, bald, a wide dark cut-out mouth across the whole face, bandage on cheek, small conical soldier hat, tattered brown tunic, red scarf, straw sandals, rattan basket on back, holding a spear',
    personality: 'Thằng lính quèn thấp cổ bé họng, luôn bị sai việc vặt ngay giữa chuyện lớn. Xưng "tôi". Nhát, hay than, tỉnh bơ, nói thật những điều người khác không dám nói. Chỉ mong hết ca về ăn cơm.',
  },
}

function checkHost({ name, description, personality }: Host): Host {
  if (!name.trim()) throw new InvalidError('Nhân vật của kênh cần có tên')
  if (!description.trim()) throw new InvalidError('Hãy tả ngoại hình của nhân vật kênh để còn vẽ')
  const slug = slugify(name)
  if (slug === NARRATOR) throw new InvalidError('Tên này trùng với giọng dẫn chuyện của app. Hãy đặt tên khác, ví dụ "Lính Quèn"')
  return { slug, name: name.trim(), description: description.trim(), personality: personality.trim() }
}

/** Hồ sơ kênh là phần duy nhất phụ thuộc thể loại. */
export class ProfileService {
  constructor(private readonly store: Store) {}

  async get(channel: string): Promise<Profile> {
    const saved = await this.store.read(this.path(channel), ProfileSchema)
    if (!saved) return structuredClone(DEFAULT_PROFILE)
    // Hồ sơ lưu từ bản cũ chưa có nhân vật của kênh; `null` mới là chủ kênh đã tắt.
    return saved.host === undefined ? { ...saved, host: structuredClone(DEFAULT_PROFILE.host) } : saved
  }

  /** Hồ sơ dùng cho một tập: tập nhận từ máy khác giữ nhân vật và nhịp đọc của nơi làm ra nó. */
  of = async ({ channel, made }: Pick<Episode, 'channel' | 'made'>): Promise<Profile> => ({ ...(await this.get(channel)), ...made })

  async save(channel: string, patch: Partial<Omit<Profile, 'rev'>>, rev: number): Promise<Profile> {
    const profile = { ...(await this.get(channel)), ...patch }
    if (profile.rev !== rev) throw new ConflictError()
    if (!(profile.secondsPerWord > 0) || !(profile.pauseSeconds >= 0)) throw new InvalidError('Tốc độ đọc phải lớn hơn 0')
    if (profile.host) profile.host = checkHost(profile.host)
    if (profile.hashtags) profile.hashtags = cleanTags(profile.hashtags)
    return this.store.write(this.path(channel), profile, rev)
  }

  private path = (channel: string) => `channels/${channel}/profile.json`
}
