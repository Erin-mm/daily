import type { UserProfile } from '../types/electron'

const PROFILE_STORAGE_KEY = 'daily:profile'
const AVATAR_MAX_EDGE = 256

export const DEFAULT_PROFILE: UserProfile = {
  name: '',
  avatar: '',
  updatedAt: '',
}

export function normalizeProfile(raw: unknown): UserProfile {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_PROFILE }
  }

  const value = raw as Partial<UserProfile>

  return {
    name: typeof value.name === 'string' ? value.name.slice(0, 24).trim() : '',
    avatar: typeof value.avatar === 'string' && value.avatar.startsWith('data:image/') ? value.avatar : '',
    updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt : '',
  }
}

export async function loadProfile(): Promise<UserProfile> {
  if (window.dailyDesktop?.loadProfile) {
    try {
      return normalizeProfile(await window.dailyDesktop.loadProfile())
    } catch {
      return { ...DEFAULT_PROFILE }
    }
  }

  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY)
    return raw ? normalizeProfile(JSON.parse(raw)) : { ...DEFAULT_PROFILE }
  } catch {
    return { ...DEFAULT_PROFILE }
  }
}

export async function saveProfile(profile: UserProfile): Promise<UserProfile> {
  const next = { ...normalizeProfile(profile), updatedAt: new Date().toISOString() }

  if (window.dailyDesktop?.saveProfile) {
    await window.dailyDesktop.saveProfile(next)
  } else {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(next))
  }

  return next
}

/**
 * 把选中的图片压成正方形小图再存，避免把几 MB 的原图塞进本地文件。
 * 走 canvas 而不是主进程读文件，这样浏览器 / PWA 端也能用同一套逻辑。
 */
export function readAvatarFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()

    reader.onerror = () => reject(new Error('读不到这张图片'))
    reader.onload = () => {
      const image = new Image()

      image.onerror = () => reject(new Error('这张图片打不开'))
      image.onload = () => {
        const edge = Math.min(image.width, image.height)
        const canvas = document.createElement('canvas')
        canvas.width = AVATAR_MAX_EDGE
        canvas.height = AVATAR_MAX_EDGE

        const context = canvas.getContext('2d')
        if (!context) {
          reject(new Error('当前环境不支持图片处理'))
          return
        }

        context.imageSmoothingQuality = 'high'
        context.drawImage(
          image,
          (image.width - edge) / 2,
          (image.height - edge) / 2,
          edge,
          edge,
          0,
          0,
          AVATAR_MAX_EDGE,
          AVATAR_MAX_EDGE,
        )

        const dataUrl = canvas.toDataURL('image/webp', 0.86)
        resolve(dataUrl.startsWith('data:image/') ? dataUrl : canvas.toDataURL('image/png'))
      }

      image.src = String(reader.result)
    }

    reader.readAsDataURL(file)
  })
}

export function getInitial(name: string) {
  const trimmed = name.trim()
  return trimmed ? Array.from(trimmed)[0] : ''
}
