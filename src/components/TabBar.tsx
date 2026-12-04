import type { ReactNode } from 'react'
import type { TabKey } from './AppHeader'

const TABS: { key: TabKey; label: string; icon: ReactNode }[] = [
  {
    key: 'today',
    label: '今天',
    icon: (
      <>
        <rect x="4" y="5.5" width="16" height="14.5" rx="3" />
        <path d="M8 10h8M8 13.5h5" />
      </>
    ),
  },
  {
    key: 'ledger',
    label: '账本',
    icon: (
      <>
        <path d="M5 19V9M12 19V5M19 19v-7" />
      </>
    ),
  },
  {
    key: 'week',
    label: '周报',
    icon: (
      <>
        <path d="M6 3.5h9l3.5 3.5v13.5H6Z" />
        <path d="M9 9h6M9 12.5h6M9 16h4" />
      </>
    ),
  },
]

export function TabBar({ tab, onChange }: { tab: TabKey; onChange: (tab: TabKey) => void }) {
  return (
    <nav className="tabs" aria-label="主导航">
      {TABS.map((item) => (
        <button
          key={item.key}
          type="button"
          className={tab === item.key ? 'on' : undefined}
          aria-current={tab === item.key ? 'page' : undefined}
          onClick={() => onChange(item.key)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {item.icon}
          </svg>
          {item.label}
        </button>
      ))}
    </nav>
  )
}
