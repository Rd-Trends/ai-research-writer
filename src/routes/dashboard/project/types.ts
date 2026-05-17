export interface Chapter {
  id: string
  number: number
  title: string
  content: string
}

export interface ProjectWorkspaceState {
  chapters: Chapter[]
  activeChapterId: string
}
