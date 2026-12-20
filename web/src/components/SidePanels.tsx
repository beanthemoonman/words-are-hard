import { Link } from 'react-router-dom'
import type { Card } from '../types'

export function TodayPanel({ card }: { card: Card | null }) {
  if (!card) return null
  return (
    <section className="today-panel" aria-label="Today's word">
      <div className="today-label">Today's word</div>
      <div className="today-word">{card.lemma}</div>
      <div className="today-def">{card.definition}</div>
      <Link to="/today" className="today-link">
        Open today's word
      </Link>
    </section>
  )
}

export function KeyboardPanel() {
  return (
    <section className="keyboard-panel" aria-label="Keyboard shortcuts">
      <div className="keyboard-title">Keyboard</div>
      <div className="keyboard-row">
        <span>Next word</span>
        <span className="kbd">N</span>
      </div>
      <div className="keyboard-row">
        <span>Reveal</span>
        <span className="kbd">Space</span>
      </div>
      <div className="keyboard-row">
        <span>Rarity</span>
        <span className="kbd">1 · 2 · 3</span>
      </div>
      <div className="keyboard-row">
        <span>History</span>
        <span className="kbd">H</span>
      </div>
    </section>
  )
}
