import type { AppData, DiarySyncData, GitHubSyncSettings, WorkData } from '../types/electron'
import { pruneAppDataForSync } from './tasks'

const SETTINGS_STORAGE_KEY = 'daily:github-sync'
const GITHUB_WRITE_MAX_ATTEMPTS = 6
const GITHUB_WRITE_RETRY_DELAY_MS = 200
const DEFAULT_SYNC_SETTINGS: GitHubSyncSettings = {
  enabled: false,
  autoSyncEnabled: false,
  owner: '',
  repo: '',
  branch: 'main',
  basePath: 'daily-data',
  token: '',
}

type GitHubFile = {
  content: string
  sha: string
}

type GitHubErrorBody = {
  message?: string
  documentation_url?: string
}

export type GitHubSyncPayload = {
  tasks: AppData
  diaries: DiarySyncData
  work: WorkData
}

export function normalizeGitHubSyncSettings(raw: unknown): GitHubSyncSettings {
  if (!raw || typeof raw !== 'object') {
    return DEFAULT_SYNC_SETTINGS
  }

  const settings = raw as Partial<GitHubSyncSettings>

  return {
    enabled: Boolean(settings.enabled),
    autoSyncEnabled: Boolean(settings.autoSyncEnabled),
    owner: typeof settings.owner === 'string' ? settings.owner.trim() : '',
    repo: typeof settings.repo === 'string' ? settings.repo.trim() : '',
    branch: typeof settings.branch === 'string' && settings.branch.trim() ? settings.branch.trim() : 'main',
    basePath:
      typeof settings.basePath === 'string' && settings.basePath.trim()
        ? settings.basePath.trim().replace(/^\/+|\/+$/g, '')
        : 'daily-data',
    token: typeof settings.token === 'string' ? settings.token.trim() : '',
  }
}

function readLocalSyncSettings(): GitHubSyncSettings | null {
  if (typeof window === 'undefined') {
    return null
  }

  const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY)
  if (!raw) {
    return null
  }

  try {
    return normalizeGitHubSyncSettings(JSON.parse(raw))
  } catch {
    return null
  }
}

/**
 * 同步设置优先存放在主进程的 sync-settings.json：
 * dev 版（http://127.0.0.1:5173）和打包版（file://）读的是同一份文件，换 origin 或重装都不会丢。
 * 浏览器 / PWA 环境没有主进程，退回 localStorage。
 */
export async function loadGitHubSyncSettings(): Promise<GitHubSyncSettings> {
  const desktop = typeof window !== 'undefined' ? window.dailyDesktop : undefined

  if (desktop?.loadSyncSettings) {
    try {
      const stored = await desktop.loadSyncSettings()
      if (stored) {
        return normalizeGitHubSyncSettings(stored)
      }

      // 老版本只存在 localStorage，第一次读到空文件时迁移过去。
      const legacy = readLocalSyncSettings()
      if (legacy) {
        await desktop.saveSyncSettings(legacy)
        window.localStorage.removeItem(SETTINGS_STORAGE_KEY)
        return legacy
      }

      return { ...DEFAULT_SYNC_SETTINGS }
    } catch (error) {
      console.error('读取同步设置失败:', error)
      return readLocalSyncSettings() ?? { ...DEFAULT_SYNC_SETTINGS }
    }
  }

  return readLocalSyncSettings() ?? { ...DEFAULT_SYNC_SETTINGS }
}

export async function saveGitHubSyncSettings(settings: GitHubSyncSettings) {
  const normalized = normalizeGitHubSyncSettings(settings)
  const desktop = typeof window !== 'undefined' ? window.dailyDesktop : undefined

  if (desktop?.saveSyncSettings) {
    const saved = await desktop.saveSyncSettings(normalized)
    return normalizeGitHubSyncSettings(saved)
  }

  window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(normalized))
  return normalized
}

export function hasGitHubSyncCredentials(settings: GitHubSyncSettings) {
  return Boolean(
    settings.enabled &&
      settings.owner &&
      settings.repo &&
      settings.branch &&
      settings.basePath &&
      settings.token,
  )
}

function getApiUrl(settings: GitHubSyncSettings, filename: string) {
  const path = [settings.basePath, filename]
    .filter(Boolean)
    .join('/')
    .split('/')
    .map(encodeURIComponent)
    .join('/')

  return `https://api.github.com/repos/${encodeURIComponent(settings.owner)}/${encodeURIComponent(
    settings.repo,
  )}/contents/${path}`
}

function getHeaders(settings: GitHubSyncSettings) {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${settings.token}`,
    'X-GitHub-Api-Version': '2022-11-28',
  }
}

function encodeBase64(value: unknown) {
  const json = JSON.stringify(value, null, 2)
  const bytes = new TextEncoder().encode(json)
  let binary = ''

  for (const byte of bytes) {
    binary += String.fromCharCode(byte)
  }

  return btoa(binary)
}

function decodeBase64<T>(content: string): T {
  const binary = atob(content.replace(/\n/g, ''))
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0))
  const json = new TextDecoder().decode(bytes)

  return JSON.parse(json) as T
}

async function getGitHubErrorMessage(response: Response, action: string) {
  let detail = ''

  try {
    const body = (await response.json()) as GitHubErrorBody
    detail = body.message ? `：${body.message}` : ''
  } catch {
    // GitHub normally returns JSON error bodies. Fall back to status only.
  }

  return `${action}失败（${response.status} ${response.statusText}）${detail}`
}

async function readGitHubFile(settings: GitHubSyncSettings, filename: string) {
  const query = new URLSearchParams({
    ref: settings.branch,
    _: crypto.randomUUID(),
  })
  const response = await fetch(`${getApiUrl(settings, filename)}?${query.toString()}`, {
    cache: 'no-store',
    headers: {
      ...getHeaders(settings),
      'Cache-Control': 'no-cache',
      Pragma: 'no-cache',
    },
  })

  if (response.status === 404) {
    return null
  }

  if (!response.ok) {
    throw new Error(await getGitHubErrorMessage(response, `GitHub 读取 ${filename}`))
  }

  const data = (await response.json()) as GitHubFile
  return {
    sha: data.sha,
    data: decodeBase64<unknown>(data.content),
  }
}

async function writeGitHubFile(
  settings: GitHubSyncSettings,
  filename: string,
  value: unknown,
  sha?: string,
) {
  const content = encodeBase64(value)
  let currentSha = sha

  for (let attempt = 0; attempt < GITHUB_WRITE_MAX_ATTEMPTS; attempt += 1) {
    const response = await fetch(getApiUrl(settings, filename), {
      method: 'PUT',
      headers: {
        ...getHeaders(settings),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: `Sync Daily ${filename}`,
        branch: settings.branch,
        content,
        ...(currentSha ? { sha: currentSha } : {}),
      }),
    })

    if (response.ok) {
      return
    }

    if (response.status !== 409) {
      throw new Error(await getGitHubErrorMessage(response, `GitHub 写入 ${filename}`))
    }

    if (attempt === GITHUB_WRITE_MAX_ATTEMPTS - 1) {
      const message = await getGitHubErrorMessage(response, `GitHub 写入 ${filename}`)
      throw new Error(`${message}。远端文件持续变化，请退出其他 Daily 实例后再试。`)
    }

    await new Promise((resolve) => {
      window.setTimeout(resolve, GITHUB_WRITE_RETRY_DELAY_MS * 2 ** attempt)
    })
    const latestFile = await readGitHubFile(settings, filename)
    currentSha = latestFile?.sha
  }
}

export async function pullGitHubData(settings: GitHubSyncSettings) {
  if (!hasGitHubSyncCredentials(settings)) {
    throw new Error('GitHub 同步设置不完整')
  }

  const [tasksFile, diariesFile, workFile] = await Promise.all([
    readGitHubFile(settings, 'tasks.json'),
    readGitHubFile(settings, 'diaries.json'),
    readGitHubFile(settings, 'work.json'),
  ])

  return {
    tasks: tasksFile?.data,
    diaries: diariesFile?.data,
    work: workFile?.data,
  }
}

export async function pushGitHubData(settings: GitHubSyncSettings, payload: GitHubSyncPayload) {
  if (!hasGitHubSyncCredentials(settings)) {
    throw new Error('GitHub 同步设置不完整')
  }

  const tasksFile = await readGitHubFile(settings, 'tasks.json')
  await writeGitHubFile(settings, 'tasks.json', pruneAppDataForSync(payload.tasks), tasksFile?.sha)

  const diariesFile = await readGitHubFile(settings, 'diaries.json')
  await writeGitHubFile(settings, 'diaries.json', payload.diaries, diariesFile?.sha)

  const workFile = await readGitHubFile(settings, 'work.json')
  await writeGitHubFile(settings, 'work.json', payload.work, workFile?.sha)
}
