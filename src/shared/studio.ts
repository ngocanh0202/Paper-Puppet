/** Một tập trong Thùng rác. `recorded` là số câu chủ kênh tự thu: thứ không làm lại được bằng máy. */
export interface TrashCard { slug: string; title: string; /** Bỏ vào lúc nào. */ at?: string; recorded: number; renders: number; bytes: number }
