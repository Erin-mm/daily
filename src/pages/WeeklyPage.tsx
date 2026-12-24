import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  generateWeeklyReport,
  loadWeeklyConfig,
  parseWeeklyMarkdown,
  readWeeklySnapshot,
  resetWeeklyConfig,
  saveWeeklyConfig,
} from '../lib/weekly'
import type { WeeklyConfigFile, WeeklySnapshot } from '../types/electron'

function formatGeneratedAt(value: string) {
  if (!value) {
    return ''
  }

  return new Date(value).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function WeeklyPage() {
  const [snapshot, setSnapshot] = useState<WeeklySnapshot | null>(null)
  const [config, setConfig] = useState<WeeklyConfigFile | null>(null)
  const [configDraft, setConfigDraft] = useState('')
  const [configOpen, setConfigOpen] = useState(false)
  const [editingConfig, setEditingConfig] = useState(false)
  const [configError, setConfigError] = useState('')
  const [configNotice, setConfigNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [output, setOutput] = useState('')
  const [copied, setCopied] = useState(false)

  const report = useMemo(
    () => (snapshot?.mdContent ? parseWeeklyMarkdown(snapshot.mdContent) : null),
    [snapshot],
  )

  const refresh = useCallback(async () => {
    setSnapshot(await readWeeklySnapshot())
  }, [])

  const refreshConfig = useCallback(async () => {
    const file = await loadWeeklyConfig()
    setConfig(file)
    setConfigDraft(file.content)
    return file
  }, [])

  useEffect(() => {
    void refresh()
    void refreshConfig()
  }, [refresh, refreshConfig])

  async function handleGenerate() {
    setBusy(true)
    setOutput('正在采集各仓库的 commit…')
    const result = await generateWeeklyReport()
    setOutput(result.output)
    setBusy(false)
    await refresh()
    await refreshConfig()
  }

  async function handleSaveConfig() {
    setConfigError('')
    setConfigNotice('')
    const result = await saveWeeklyConfig(configDraft)
    if (!result.ok) {
      setConfigError(result.error || '保存配置失败')
      return
    }
    await refreshConfig()
    await refresh()
    setEditingConfig(false)
    setConfigNotice('已保存，下次生成周报时生效')
  }

  async function toggleConfig() {
    if (configOpen) {
      setConfigOpen(false)
      setEditingConfig(false)
      setConfigNotice('')
      setConfigError('')
      return
    }
    setConfigOpen(true)
    await refreshConfig()
    await refresh()
  }

  async function handleResetConfig() {
    if (!window.confirm('恢复为默认采集项目？当前自定义配置会被覆盖。')) {
      return
    }
    setConfigError('')
    setConfigNotice('')
    await resetWeeklyConfig()
    await refreshConfig()
    await refresh()
    setEditingConfig(false)
    setConfigNotice('已恢复默认配置')
  }

  async function copySummary() {
    if (!snapshot || !report) {
      return
    }

    const text = [
      snapshot.weekLabel,
      report.period,
      ...report.summary.map((item) => `${item.index}、${item.project}：${item.text}`),
    ]
      .filter(Boolean)
      .join('\n')

    if (window.dailyDesktop?.copyText) {
      await window.dailyDesktop.copyText(text)
    } else {
      await navigator.clipboard.writeText(text)
    }

    setCopied(true)
    window.setTimeout(() => setCopied(false), 1600)
  }

  const totalCommits =
    report?.projects.reduce((total, project) => total + project.commitCount, 0) ?? 0

  return (
    <>
      <section className="week-state">
        <div className="st">
          <p>
            <b>{snapshot?.weekLabel || '本周'}</b>
            {snapshot?.generatedAt ? ` · ${formatGeneratedAt(snapshot.generatedAt)} 生成` : ''}
          </p>
          <p>
            {busy
              ? '生成中，AI 总结一般要半分钟…'
              : !snapshot?.available
                ? '还没有生成过周报，点右边跑一次。'
                : snapshot.isCurrentWeek
                  ? '本周已有周报，重新生成会覆盖同一个文件。'
                  : '最后一次生成不是本周，可以补一份。'}
          </p>
        </div>
        <button type="button" onClick={() => void handleGenerate()} disabled={busy}>
          {busy ? '生成中…' : snapshot?.isCurrentWeek ? '重新生成' : '生成本周'}
        </button>
      </section>

      {report && report.summary.length > 0 && (
        <>
          <div className="list-head">
            <p>周报总结</p>
            <span>{report.period || `${report.summary.length} 条`}</span>
          </div>
          <ol className="sum">
            {report.summary.map((item) => (
              <li key={item.index}>
                <b>{item.project}</b>
                {item.text}
              </li>
            ))}
          </ol>
        </>
      )}

      {report && report.projects.length > 0 && (
        <div className="card week-projects">
          <div className="card-head">
            <p className="label">按项目</p>
            <span className="quiet-num">{totalCommits} 个 commit</span>
          </div>

          {report.projects.map((project, index) => (
            <details className="proj" key={`${project.name}-${index}`}>
              <summary>
                <span>{project.name}</span>
                <span className="n">{project.commitCount}</span>
                <svg className="chev" viewBox="0 0 12 12" aria-hidden="true">
                  <path d="M4.5 2.5 8 6l-3.5 3.5" />
                </svg>
              </summary>
              <ul className="commits">
                {project.repos.flatMap((repo, repoIndex) =>
                  repo.commits.map((commit) => (
                    <li key={`${repoIndex}-${commit.hash}`}>
                      <code>{commit.hash.slice(0, 7)}</code>
                      <span>{commit.message}</span>
                    </li>
                  )),
                )}
              </ul>
            </details>
          ))}
        </div>
      )}

      {!report && (
        <div className="empty-state">
          <span>生成后会看到什么</span>
          <p>一句话周总结，加上按项目分开的 commit 列表，可以一键复制。</p>
          <p>文件写在 Obsidian 的周报目录，不改任何业务仓库。</p>
          {snapshot?.error && <p>{snapshot.error}</p>}
        </div>
      )}

      {report && (
        <div className="week-actions">
          <button type="button" onClick={() => void copySummary()}>
            {copied ? '已复制' : '复制总结'}
          </button>
          <button
            className="primary"
            type="button"
            disabled={!snapshot?.mdPath}
            onClick={() => {
              if (snapshot?.mdPath) {
                void window.dailyDesktop?.openPath(snapshot.mdPath)
              }
            }}
          >
            打开 Markdown
          </button>
        </div>
      )}

      {output && <pre className="week-log">{output}</pre>}

      <div className="week-config-toggle">
        <button type="button" onClick={() => void toggleConfig()}>
          采集项目配置 <span>{configOpen ? '收起' : '›'}</span>
        </button>
      </div>

      {configOpen && (
        <section className="card week-config">
          <p className="week-config-path">
            <code>{config?.path || snapshot?.configPath || ''}</code>
          </p>
          <div className="week-config-actions">
            <button
              type="button"
              onClick={() => {
                const target = config?.path || snapshot?.configPath
                if (target) {
                  void window.dailyDesktop?.openPath(target)
                }
              }}
            >
              打开配置文件
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingConfig((open) => !open)
                setConfigError('')
                setConfigNotice('')
                if (!editingConfig) {
                  setConfigDraft(config?.content || '')
                }
              }}
            >
              {editingConfig ? '收起编辑' : '在应用内编辑'}
            </button>
            <button type="button" className="ghost" onClick={() => void handleResetConfig()}>
              恢复默认
            </button>
          </div>
          {configNotice && <p className="week-config-notice">{configNotice}</p>}
          {configError && <p className="error-message">{configError}</p>}
          {config?.error && <p className="error-message">{config.error}</p>}
          {editingConfig && (
            <div className="week-config-editor">
              <textarea
                value={configDraft}
                onChange={(event) => setConfigDraft(event.target.value)}
                spellCheck={false}
                rows={12}
              />
              <div className="week-config-actions">
                <button type="button" className="primary" onClick={() => void handleSaveConfig()}>
                  保存配置
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingConfig(false)
                    setConfigDraft(config?.content || '')
                    setConfigError('')
                  }}
                >
                  取消
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      <p className="foot-note">
        只读配置里的项目和 vault 里的周报，不改业务仓库。AI 总结由脚本自己调用。
      </p>
    </>
  )
}
