import { Link } from 'react-router-dom'
import type { Card } from '../types'

export function TodayPanel({ card, hideDefinition }: { card: Card | null; hideDefinition: boolean }) {
  if (!card) return null
  return (
    <section className="today-panel" aria-label="Today's word">
      <div className="today-label">Today's word</div>
      <div className="today-word">{card.lemma}</div>
      {hideDefinition ? null : <div className="today-def">{card.definition}</div>}
      <Link to="/today" className="today-link">
        Open today's word
      </Link>
    </section>
  )
}

export function KeyboardPanel({ rarity }: { rarity: boolean }) {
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
      {rarity ? (
        <div className="keyboard-row">
          <span>Rarity</span>
          <span className="kbd">1 · 2 · 3</span>
        </div>
      ) : null}
      <div className="keyboard-row">
        <span>History</span>
        <span className="kbd">H</span>
      </div>
    </section>
  )
}
