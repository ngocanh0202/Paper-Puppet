import { ProfileSchema, type Profile } from '../shared/episode.ts'
import { InvalidError } from './errors.ts'
import { ConflictError, type Store } from './store.ts'

const DEFAULT_PROFILE: Profile = {
  rev: 0,
  voice: 'Người dẫn chuyện tỉnh bơ, kể như buôn chuyện với bạn, thỉnh thoảng cà khịa nhân vật.',
  humor: 'Biến sự kiện khô khan thành tình huống đời thường có người muốn một điều và bị cản lại. Câu chốt ngắn, nằm ở cuối.',
  avoid: ['Đùa trên nỗi đau của nạn nhân', 'Bôi nhọ một dân tộc, tôn giáo hay người đang sống', 'Chép câu đùa của kênh khác', 'Giải thích câu đùa'],
  research: ['Mỗi sự kiện có ít nhất một nguồn đã mở ra đọc', 'Số liệu và ngày tháng nên có hai nguồn độc lập', 'Chỗ sử gia còn tranh cãi phải đánh dấu'],
  secondsPerWord: 0.28,
  pauseSeconds: 0.4,
}

/** Hồ sơ kênh là phần duy nhất phụ thuộc thể loại. */
export class ProfileService {
  constructor(private readonly store: Store) {}

  async get(channel: string): Promise<Profile> {
    return (await this.store.read(this.path(channel), ProfileSchema)) ?? structuredClone(DEFAULT_PROFILE)
  }

  async save(channel: string, patch: Partial<Omit<Profile, 'rev'>>, rev: number): Promise<Profile> {
    const profile = { ...(await this.get(channel)), ...patch }
    if (profile.rev !== rev) throw new ConflictError()
    if (!(profile.secondsPerWord > 0) || !(profile.pauseSeconds >= 0)) throw new InvalidError('Tốc độ đọc phải lớn hơn 0')
    return this.store.write(this.path(channel), profile, rev)
  }

  private path = (channel: string) => `channels/${channel}/profile.json`
}
