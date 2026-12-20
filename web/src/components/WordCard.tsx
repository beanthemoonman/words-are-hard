import { useState, type Ref } from 'react'
import type { Card, RelatedLink } from '../types'
import type { WordEntry } from '../save'
import { RelatedList } from './RelatedList'

interface WordCardProps {
  card: Card
  entry?: WordEntry
  guessOn: boolean
  /** Guess mode is on and the word is not answered yet. */
  hidden: boolean
  /** What the guess led to, or empty. */
  result: string
  /** Left out where guess mode cannot be turned off. */
  onToggleGuess?: () => void
  onGuess: (definition: string) => void
  onReveal: () => void
  onNext: () => void
  onShare: () => void
  shareMessage: string
  related?: RelatedLink[]
  onFollow?: (slug: string) => void
  headingRef?: Ref<HTMLHeadingElement>
}

export function ShareIcon() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M16 6l-4-4-4 4M12 2v13" />
    </svg>
  )
}

function shuffle<T>(items: T[]): T[] {
  return items
    .map((item) => ({ item, key: Math.random() }))
    .sort((a, b) => a.key - b.key)
    .map(({ item }) => item)
}

export function WordCard({
  card,
  entry,
  guessOn,
  hidden,
  result,
  onToggleGuess,
  onGuess,
  onReveal,
  onNext,
  onShare,
  shareMessage,
  related,
  onFollow,
  headingRef,
}: WordCardProps) {
  // Shuffled once per card, so the choices do not move on a re-render.
  const [choices] = useState(() => shuffle([card.definition, ...(card.decoys ?? [])]))
  const rawLabel = card.bandLabel || ''
  const bandLabel = rawLabel ? rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1) : ''

  return (
    <div className="card-content">
      <div className="card-top">
        <div className="badges">
          <span className="badge">
            {bandLabel} · {card.score} pts
          </span>
          <span className={`badge ${entry ? 'seen' : 'fresh'}`}>
            {entry ? `Seen ${entry.count}×` : 'New'}
          </span>
        </div>
        {onToggleGuess ? (
          <button
            type="button"
            className="guess-toggle"
            aria-pressed={guessOn}
            onClick={onToggleGuess}
          >
            Guess mode
            <span className="switch" aria-hidden="true">
              <span className="switch-knob" />
            </span>
          </button>
        ) : null}
      </div>

      <div>
        <h1 className="word-title" ref={headingRef} tabIndex={-1}>
          {card.lemma}
        </h1>
        <div className="word-meta">
          {card.pos}
          {card.ipa ? ` · ${card.ipa}` : ''}
        </div>
      </div>

      <div className="guess-result" role="status">
        {result}
      </div>
      {!hidden ? <div className="card-definition">{card.definition}</div> : null}
      {hidden && choices.length > 1 ? (
        <div className="choices" role="group" aria-label="Choose the definition">
          {choices.map((choice) => (
            <button key={choice} type="button" className="choice" onClick={() => onGuess(choice)}>
              {choice}
            </button>
          ))}
        </div>
      ) : null}
      {hidden && choices.length === 1 ? (
        <div className="hidden-definition">Definition hidden. Make your guess, then tap Reveal.</div>
      ) : null}

      {card.example ? <div className="card-example">“{card.example}”</div> : null}
      {card.example && card.exampleRef ? <div className="card-cite">{card.exampleRef}</div> : null}
      {card.etymology && !hidden ? <div className="card-origin">Origin: {card.etymology}</div> : null}

      {related && related.length > 0 && onFollow ? (
        <RelatedList related={related} onFollow={onFollow} />
      ) : null}

      <a className="source-link" href={card.source} target="_blank" rel="noopener noreferrer">
        Source: Wiktionary
      </a>

      <div className="share-status" role="status" aria-live="polite">
        {shareMessage}
      </div>

      <div className="actions">
        <button
          type="button"
          className="action-button share-button"
          aria-label="Copy share link"
          onClick={onShare}
        >
          <ShareIcon />
          <span className="share-label">Share</span>
        </button>
        <div className="spacer" />
        <button
          type="button"
          className="action-button reveal-button"
          onClick={onReveal}
          disabled={!hidden}
        >
          Reveal
        </button>
        <button type="button" className="action-button next-button" onClick={onNext}>
          Next word
        </button>
      </div>
    </div>
  )
}
