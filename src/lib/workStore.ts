import { createWorkData, normalizeWorkData } from './work'
import type { WorkData } from '../types/electron'

const WORK_STORAGE_KEY = 'daily:work'

function readLocalWork() {
  if (typeof window === 'undefined') {
    return createWorkData()
  }

  const raw = window.localStorage.getItem(WORK_STORAGE_KEY)
  if (!raw) {
    return createWorkData()
  }

  try {
    return normalizeWorkData(JSON.parse(raw))
  } catch {
    return createWorkData()
  }
}

export async function loadWork(): Promise<WorkData> {
  if (window.dailyDesktop?.loadWork) {
    return normalizeWorkData(await window.dailyDesktop.loadWork())
  }

  return readLocalWork()
}

export async function saveWork(data: WorkData): Promise<WorkData> {
  const normalized = normalizeWorkData(data)

  if (window.dailyDesktop?.saveWork) {
    return normalizeWorkData(await window.dailyDesktop.saveWork(normalized))
  }

  window.localStorage.setItem(WORK_STORAGE_KEY, JSON.stringify(normalized))
  return normalized
}
