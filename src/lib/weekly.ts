import type {
  AiKeySaveResult,
  AiKeyStatus,
  WeeklyConfigFile,
  WeeklyConfigSaveResult,
  WeeklyPromptFile,
  WeeklyPromptSaveResult,
  WeeklySchedule,
  WeeklySnapshot,
} from '../types/electron'

export type WeeklyCommit = {
  hash: string
  date: string
  message: string
}

export type WeeklyProject = {
  name: string
  key: string
  repos: { name: string; commits: WeeklyCommit[] }[]
  commitCount: number
}

export type WeeklySummaryItem = {
  index: string
  project: string
  text: string
}

export type WeeklyReport = {
  period: string
  summary: WeeklySummaryItem[]
  projects: WeeklyProject[]
}

export function parseWeeklyMarkdown(markdown: string): WeeklyReport {
  const lines = markdown.split('\n')
  const summary: WeeklySummaryItem[] = []
  const projects: WeeklyProject[] = []
  let period = ''
  let section: 'summary' | 'projects' | null = null
  let currentProject: WeeklyProject | null = null
  let currentRepo: { name: string; commits: WeeklyCommit[] } | null = null

  const pushProject = () => {
    if (currentProject) {
      currentProject.commitCount = currentProject.repos.reduce(
        (total, repo) => total + repo.commits.length,
        0,
      )
      projects.push(currentProject)
    }
  }

  for (const rawLine of lines) {
    const line = rawLine.trim()

    if (line === '## 周报总结') {
      section = 'summary'
      continue
    }

    if (line === '## 按项目') {
      section = 'projects'
      continue
    }

    if (section === 'summary') {
      const item = line.match(/^(\d+)、([^：:]+)[：:](.*)$/)
      if (item) {
        summary.push({ index: item[1], project: item[2].trim(), text: item[3].trim() })
      } else if (!period && /\d{4}年/.test(line)) {
        period = line
      }
      continue
    }

    if (section === 'projects') {
      const projectHeading = line.match(/^##\s+(.+?)(?:（(.+?)）)?$/)
      if (projectHeading) {
        pushProject()
        currentProject = {
          name: projectHeading[1].trim(),
          key: projectHeading[2]?.trim() ?? '',
          repos: [],
          commitCount: 0,
        }
        currentRepo = null
        continue
      }

      const repoHeading = line.match(/^###\s+(.+)$/)
      if (repoHeading && currentProject) {
        currentRepo = { name: repoHeading[1].trim(), commits: [] }
        currentProject.repos.push(currentRepo)
        continue
      }

      const commit = line.match(/^-\s+`([^`]+)`\s+(\S+)\s+—\s+(.*)$/)
      if (commit && currentProject) {
        if (!currentRepo) {
          currentRepo = { name: '', commits: [] }
          currentProject.repos.push(currentRepo)
        }
        currentRepo.commits.push({
          hash: commit[1],
          date: commit[2],
          message: commit[3],
        })
      }
    }
  }

  pushProject()

  return { period, summary, projects }
}

const EMPTY_SNAPSHOT: WeeklySnapshot = {
  available: false,
  weekLabel: '',
  mdPath: '',
  mdContent: '',
  rawPath: '',
  rawContent: '',
  generatedAt: '',
  isCurrentWeek: false,
  weeks: [],
}

export async function readWeeklySnapshot(): Promise<WeeklySnapshot> {
  if (!window.dailyDesktop?.readWeekly) {
    return EMPTY_SNAPSHOT
  }

  try {
    return await window.dailyDesktop.readWeekly()
  } catch (error) {
    return {
      ...EMPTY_SNAPSHOT,
      error: error instanceof Error ? error.message : String(error),
    }
  }
}

export async function generateWeeklyReport() {
  if (!window.dailyDesktop?.generateWeekly) {
    return {
      ok: false,
      output: '当前环境不支持生成周报，请在桌面应用里使用。',
    }
  }

  try {
    return await window.dailyDesktop.generateWeekly()
  } catch (error) {
    return {
      ok: false,
      output: error instanceof Error ? error.message : String(error),
    }
  }
}

const EMPTY_CONFIG: WeeklyConfigFile = { path: '', content: '', config: null }

export async function loadWeeklyConfig(): Promise<WeeklyConfigFile> {
  if (!window.dailyDesktop?.loadWeeklyConfig) {
    return EMPTY_CONFIG
  }
  try {
    return await window.dailyDesktop.loadWeeklyConfig()
  } catch (error) {
    return {
      ...EMPTY_CONFIG,
      error: error instanceof Error ? error.message : String(error),
    }
  }
}

export async function saveWeeklyConfig(content: string): Promise<WeeklyConfigSaveResult> {
  if (!window.dailyDesktop?.saveWeeklyConfig) {
    return { ok: false, error: '当前环境不支持保存配置' }
  }
  try {
    return await window.dailyDesktop.saveWeeklyConfig(content)
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    }
  }
}

export async function resetWeeklyConfig(): Promise<WeeklyConfigFile> {
  if (!window.dailyDesktop?.resetWeeklyConfig) {
    return EMPTY_CONFIG
  }
  try {
    return await window.dailyDesktop.resetWeeklyConfig()
  } catch (error) {
    return {
      ...EMPTY_CONFIG,
      error: error instanceof Error ? error.message : String(error),
    }
  }
}

const EMPTY_PROMPT: WeeklyPromptFile = { path: '', content: '' }

export async function loadWeeklyPrompt(): Promise<WeeklyPromptFile> {
  if (!window.dailyDesktop?.loadWeeklyPrompt) {
    return EMPTY_PROMPT
  }
  try {
    return await window.dailyDesktop.loadWeeklyPrompt()
  } catch (error) {
    return {
      ...EMPTY_PROMPT,
      error: error instanceof Error ? error.message : String(error),
    }
  }
}

export async function saveWeeklyPrompt(content: string): Promise<WeeklyPromptSaveResult> {
  if (!window.dailyDesktop?.saveWeeklyPrompt) {
    return { ok: false, error: '当前环境不支持保存提示词' }
  }
  try {
    return await window.dailyDesktop.saveWeeklyPrompt(content)
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    }
  }
}

export async function resetWeeklyPrompt(): Promise<WeeklyPromptFile> {
  if (!window.dailyDesktop?.resetWeeklyPrompt) {
    return EMPTY_PROMPT
  }
  try {
    return await window.dailyDesktop.resetWeeklyPrompt()
  } catch (error) {
    return {
      ...EMPTY_PROMPT,
      error: error instanceof Error ? error.message : String(error),
    }
  }
}

export const EMPTY_WEEKLY_SCHEDULE: WeeklySchedule = {
  enabled: false,
  weekday: 5,
  hour: 16,
  minute: 0,
  lastRunKey: '',
}

export async function getWeeklySchedule(): Promise<WeeklySchedule> {
  if (!window.dailyDesktop?.getWeeklySchedule) {
    return EMPTY_WEEKLY_SCHEDULE
  }
  try {
    return await window.dailyDesktop.getWeeklySchedule()
  } catch (error) {
    console.error('Failed to read weekly schedule:', error)
    return EMPTY_WEEKLY_SCHEDULE
  }
}

export async function saveWeeklySchedule(data: WeeklySchedule): Promise<WeeklySchedule> {
  if (!window.dailyDesktop?.saveWeeklySchedule) {
    return EMPTY_WEEKLY_SCHEDULE
  }
  return await window.dailyDesktop.saveWeeklySchedule(data)
}

const EMPTY_AI_KEY: AiKeyStatus = { configured: false, tail: '' }

export async function getAiKeyStatus(): Promise<AiKeyStatus> {
  if (!window.dailyDesktop?.getAiKeyStatus) {
    return EMPTY_AI_KEY
  }
  try {
    return await window.dailyDesktop.getAiKeyStatus()
  } catch (error) {
    return {
      ...EMPTY_AI_KEY,
      error: error instanceof Error ? error.message : String(error),
    }
  }
}

export async function saveAiKey(key: string): Promise<AiKeySaveResult> {
  if (!window.dailyDesktop?.saveAiKey) {
    return { ok: false, configured: false, tail: '', error: '当前环境不支持保存 Key' }
  }
  try {
    return await window.dailyDesktop.saveAiKey(key)
  } catch (error) {
    return {
      ok: false,
      configured: false,
      tail: '',
      error: error instanceof Error ? error.message : String(error),
    }
  }
}

export async function clearAiKey(): Promise<AiKeyStatus> {
  if (!window.dailyDesktop?.clearAiKey) {
    return EMPTY_AI_KEY
  }
  try {
    return await window.dailyDesktop.clearAiKey()
  } catch (error) {
    return {
      ...EMPTY_AI_KEY,
      error: error instanceof Error ? error.message : String(error),
    }
  }
}
