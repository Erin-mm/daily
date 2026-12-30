import { useCallback, useEffect, useMemo, useState } from 'react'
import { generateWeeklyReport, parseWeeklyMarkdown, readWeeklySnapshot } from '../lib/weekly'
import type { WeeklySnapshot } from '../types/electron'
import { useTodo } from '../context/TodoContext'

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
  const { goToSettings } = useTodo()
  const [snapshot, setSnapshot] = useState<WeeklySnapshot | null>(null)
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

  useEffect(() => {
    void refresh()
  }, [refresh])

  async function handleGenerate() {
    setBusy(true)
    setOutput('正在采集各仓库的 commit…')
    const result = await generateWeeklyReport()
    setOutput(result.output)
    setBusy(false)
    await refresh()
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
        <div className="week-state-actions">
          <button
            type="button"
            className="ghost"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => goToSettings('weekly')}
          >
            周报设置
          </button>
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => void handleGenerate()}
            disabled={busy}
          >
            {busy ? '生成中…' : snapshot?.isCurrentWeek ? '重新生成' : '生成本周'}
          </button>
        </div>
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

      <p className="foot-note">采集项目、定时、AI Key 和提示词都在「周报设置」里调整。</p>
    </>
  )
}
