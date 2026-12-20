import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useSave } from '../hooks/useSave'
import type { CardSession } from '../hooks/useCardSession'
import type { Band } from '../types'

const BAND_LABELS: Record<Band, string> = {
  1: 'Uncommon',
  2: 'Rare',
  3: 'Obscure',
}

function formatDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10)
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

export function HistoryPage({ session }: { session: CardSession }) {
  const { save, blocked, clear } = useSave()
  const navigate = useNavigate()
  const [showJson, setShowJson] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)

  const slugs = Object.keys(save.words)
  const interactions = slugs.reduce((sum, slug) => sum + save.words[slug].count, 0)
  const rows = slugs
    .map((slug) => {
      const entry = save.words[slug]
      const detail = Object.entries(entry.actions)
        .map(([action, count]) => `${action} ${count}`)
        .join(', ')
      return {
        slug,
        band: BAND_LABELS[entry.band] ?? '',
        last: formatDate(entry.last),
        lastIso: entry.last,
        detail,
        count: entry.count,
        score: entry.score,
      }
    })
    .sort((a, b) => b.lastIso.localeCompare(a.lastIso))

  const onClear = () => {
    if (!confirmClear) {
      setConfirmClear(true)
      return
    }
    clear()
    setConfirmClear(false)
  }

  return (
    <>
      <div className="page">
        <section className="history-card" aria-label="Your words">
          <div className="history-header">
            <h1 className="history-title">Your words</h1>
            <span className="history-note">Saved in this browser only · no account</span>
          </div>
          {blocked ? (
            <p className="blocked" role="status">
              Not saving in this browser
            </p>
          ) : null}

          <div className="stats">
            <div className="stat">
              <div className="stat-label">Words</div>
              <div className="stat-value">{slugs.length}</div>
            </div>
            <div className="stat">
              <div className="stat-label">Interactions</div>
              <div className="stat-value">{interactions}</div>
            </div>
            <div className="stat score">
              <div className="stat-label">Score</div>
              <div className="stat-value">{save.total}</div>
            </div>
          </div>

          {rows.length === 0 ? (
            <div className="empty">
              No words yet. Every word you open, reveal, share or explore adds to this list.
            </div>
          ) : null}

          <div role="list" className="history-list">
            {rows.map((row) => (
              <div role="listitem" key={row.slug} className="history-row">
                <div className="history-word">
                  <div className="history-slug">{row.slug}</div>
                  <div className="history-meta">
                    {row.band} · last {row.last} · {row.detail}
                  </div>
                </div>
                <div className="history-count">{row.count}×</div>
                <div className="history-score">+{row.score}</div>
              </div>
            ))}
          </div>

          <div className="history-actions">
            <button
              type="button"
              className="secondary-button"
              aria-expanded={showJson}
              onClick={() => setShowJson((shown) => !shown)}
            >
              {showJson ? 'Hide save data' : 'View save data'}
            </button>
            <button type="button" className="danger-button" onClick={onClear}>
              {confirmClear ? 'Tap again to clear' : 'Clear history'}
            </button>
          </div>
          {showJson ? <pre className="save-json">{JSON.stringify(save, null, 2)}</pre> : null}
        </section>
      </div>
      <div className="history-back">
        <button type="button" onClick={() => navigate(session.back?.pathname ?? '/', { state: { slug: session.back?.slug } })}>
          Back to words
        </button>
      </div>
    </>
  )
}
