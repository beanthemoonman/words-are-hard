import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, type Location } from 'react-router-dom'
import { api, ApiError } from '../api'
import { KeyboardPanel, TodayPanel } from '../components/SidePanels'
import { RarityControl } from '../components/RarityControl'
import { RelatedList } from '../components/RelatedList'
import { ShareIcon, WordCard } from '../components/WordCard'
import type { CardSession } from '../hooks/useCardSession'
import { useKeyboard } from '../hooks/useKeyboard'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { useSave } from '../hooks/useSave'
import { getEntry, loadBand, saveBand } from '../save'
import { copyText, wordUrl } from '../share'
import type { Band, Card, RelatedLink } from '../types'

type LoadTarget = { type: 'random'; band: Band } | { type: 'word'; slug: string } | { type: 'today' }
type Status = 'loading' | 'ready' | 'error'

const MAX_RANDOM_ATTEMPTS = 6

function slugFromPath(pathname: string): string | null {
  const match = pathname.match(/^\/w\/([^/]+)\/?$/)
  if (!match) return null
  try {
    return decodeURIComponent(match[1])
  } catch {
    return match[1]
  }
}

/**
 * Every load starts from a history entry. A random word has no URL of its own,
 * so its slug is kept in the entry's state once it has loaded; going back or
 * reloading then shows the same word.
 */
interface EntryState {
  slug?: string
  /** Set by Next and the rarity buttons: the word that loads counts as a view. */
  next?: boolean
}

function targetFor(location: Location, band: Band): LoadTarget {
  if (location.pathname === '/today') return { type: 'today' }
  const slug = slugFromPath(location.pathname) ?? (location.state as EntryState | null)?.slug
  return slug ? { type: 'word', slug } : { type: 'random', band }
}

function LoadingState() {
  return (
    <div className="skeleton" aria-label="Loading a word">
      <div className="skel skel-badge" />
      <div className="skel skel-word" />
      <div className="skel skel-line skel-40" />
      <div className="skel skel-line" />
      <div className="skel skel-line skel-85" />
      <div className="skel skel-line skel-70" />
      <div className="skel-chips">
        <span className="skel skel-chip" />
        <span className="skel skel-chip skel-chip-wide" />
        <span className="skel skel-chip" />
      </div>
      <div className="loading-text">Finding a word…</div>
    </div>
  )
}

function errorText(status: number | null): string {
  if (status === 404) return 'The link may be mistyped, or the word was removed when the dictionary was updated.'
  if (status === 429) return 'Too many requests. Wait a few seconds, then try again.'
  if (status !== null) return 'The server had a problem. Try again in a moment. Your saved words are still on this device.'
  return 'Check your connection, then try again. Your saved words are still on this device.'
}

// status is null when no response arrived at all.
function ErrorState({ status, onRetry, onNext }: { status: number | null; onRetry: () => void; onNext: () => void }) {
  const notFound = status === 404
  return (
    <div className="error" role="alert">
      <svg aria-hidden="true" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <circle cx="12" cy="12" r="10" />
        <path d="M12 7v6M12 17h.01" />
      </svg>
      <div className="error-title">{notFound ? "We don't have that word" : "Couldn't load a word"}</div>
      <div className="error-text">{errorText(status)}</div>
      <div className="error-actions">
        {notFound ? null : (
          <button type="button" className="btn-primary" onClick={onRetry}>
            Try again
          </button>
        )}
        {/* Below 768px the action bar has this button. */}
        <button type="button" className={`error-next ${notFound ? 'btn-primary' : 'secondary-button'}`} onClick={onNext}>
          Next word
        </button>
      </div>
    </div>
  )
}

export function CardPage({ session }: { session: CardSession }) {
  const location = useLocation()
  const navigate = useNavigate()
  const { save, record } = useSave()
  const { has, add } = session.seen

  const [band, setBand] = useState<Band>(() => loadBand())
  const bandRef = useRef(band)
  bandRef.current = band

  const [status, setStatus] = useState<Status>('loading')
  const [errorStatus, setErrorStatus] = useState<number | null>(null)
  const [card, setCard] = useState<Card | null>(null)
  const [related, setRelated] = useState<RelatedLink[]>([])
  const [guessOn, setGuessOn] = useState(session.guessOn)
  const [revealed, setRevealed] = useState(false)
  const [shareMessage, setShareMessage] = useState('')
  const [todayCard, setTodayCard] = useState<Card | null>(null)
  const wide = useMediaQuery('(min-width: 1024px)')
  const headingRef = useRef<HTMLHeadingElement>(null)
  const focusHeadingRef = useRef(false)

  const requestRef = useRef(0)
  const cardRef = useRef<Card | null>(null) // the card on screen, or null while loading
  const lastRequestRef = useRef<{ target: LoadTarget; recordView: boolean } | null>(null)

  const fetchRandom = useCallback(
    async (targetBand: Band): Promise<Card> => {
      let last: Card | null = null
      for (let attempt = 0; attempt < MAX_RANDOM_ATTEMPTS; attempt += 1) {
        const candidate = await api.random(targetBand)
        last = candidate
        if (!has(candidate.slug)) return candidate
      }
      if (!last) throw new Error('No card returned')
      return last
    },
    [has],
  )

  const loadTarget = useCallback(
    async (target: LoadTarget, options: { recordView?: boolean } = {}) => {
      const requestId = requestRef.current + 1
      requestRef.current = requestId
      const recordView = options.recordView ?? false
      lastRequestRef.current = { target, recordView }
      setStatus('loading')
      cardRef.current = null
      setCard(null)
      setRelated([])
      setRevealed(target.type === 'word' && session.revealed === target.slug)
      setShareMessage('')

      try {
        let next: Card
        if (target.type === 'word') {
          next = await api.word(target.slug)
        } else if (target.type === 'today') {
          next = await api.today()
        } else {
          next = await fetchRandom(target.band)
        }
        if (requestId !== requestRef.current) return

        add(next.slug)
        cardRef.current = next
        setCard(next)
        setRelated(next.related ?? [])
        setStatus('ready')
        if (recordView) record(next, 'view')
        if (target.type === 'random') navigate('/', { replace: true, state: { slug: next.slug } })

        void api
          .related(next.slug)
          .then((response) => {
            if (requestId !== requestRef.current) return
            if (Array.isArray(response.related)) setRelated(response.related)
          })
          .catch(() => {
            // keep the links that came with the card
          })
      } catch (error) {
        if (requestId !== requestRef.current) return
        focusHeadingRef.current = false
        setErrorStatus(error instanceof ApiError ? error.status : null)
        setStatus('error')
      }
    },
    [add, fetchRandom, navigate, record, session],
  )

  useEffect(() => {
    if (status === 'ready' && card && focusHeadingRef.current) {
      focusHeadingRef.current = false
      headingRef.current?.focus()
    }
  }, [status, card, revealed])

  useEffect(() => {
    const target = targetFor(location, bandRef.current)
    // A random word that just loaded has only added its slug to this entry.
    if (target.type === 'word' && cardRef.current?.slug === target.slug) return
    void loadTarget(target, { recordView: (location.state as EntryState | null)?.next })
  }, [location, loadTarget])

  useEffect(() => {
    if (card) session.back = { pathname: location.pathname, slug: card.slug }
  }, [card, location.pathname, session])

  useEffect(() => {
    return () => {
      requestRef.current += 1
    }
  }, [])

  useEffect(() => {
    let alive = true
    api
      .today()
      .then((today) => {
        if (alive) setTodayCard(today)
      })
      .catch(() => {
        // the side panel simply stays hidden
      })
    return () => {
      alive = false
    }
  }, [])

  const nextWord = () => {
    focusHeadingRef.current = true
    const state: EntryState = { next: true }
    navigate('/', { replace: location.pathname === '/', state })
  }

  const selectBand = (nextBand: Band) => {
    setBand(nextBand)
    bandRef.current = nextBand
    saveBand(nextBand)
    nextWord()
  }

  const followRelated = (slug: string) => {
    if (card) record(card, 'related')
    focusHeadingRef.current = true
    const targetPath = `/w/${encodeURIComponent(slug)}`
    if (location.pathname === targetPath) {
      void loadTarget({ type: 'word', slug })
    } else {
      navigate(targetPath)
    }
  }

  const toggleGuess = () => {
    session.guessOn = !guessOn
    session.revealed = null
    setGuessOn(!guessOn)
    setRevealed(false)
  }

  const reveal = () => {
    if (!card || !guessOn || revealed) return
    focusHeadingRef.current = true
    session.revealed = card.slug
    setRevealed(true)
    record(card, 'reveal')
  }

  const share = async () => {
    if (!card) return
    const copied = await copyText(wordUrl(card.slug))
    if (copied) {
      record(card, 'share')
      setShareMessage('Link copied')
    } else {
      setShareMessage("Couldn't copy link")
    }
  }

  const retry = () => {
    focusHeadingRef.current = true
    const last = lastRequestRef.current
    if (last) void loadTarget(last.target, { recordView: last.recordView })
  }

  useKeyboard({
    onNext: nextWord,
    onReveal: reveal,
    onBand: selectBand,
    onHistory: () => navigate('/history'),
    revealEnabled: status === 'ready' && !!card && guessOn && !revealed,
  })

  return (
    <div className="page">
      <div className="sr-only" role="status" aria-live="polite">
        {status === 'ready' && card ? `Showing ${card.lemma}` : ''}
      </div>
      <RarityControl band={band} onChange={selectBand} />
      <div className={`layout${wide && related.length > 0 ? ' has-related' : ''}`}>
        <section className="card" aria-label="Word card" aria-busy={status === 'loading'}>
          {status === 'loading' ? <LoadingState /> : null}
          {status === 'error' ? <ErrorState status={errorStatus} onRetry={retry} onNext={nextWord} /> : null}
          {status === 'ready' && card ? (
            <WordCard
              key={card.slug}
              card={card}
              entry={getEntry(save, card.slug)}
              guessOn={guessOn}
              revealed={revealed}
              onToggleGuess={toggleGuess}
              onReveal={reveal}
              onNext={nextWord}
              onShare={() => {
                void share()
              }}
              shareMessage={shareMessage}
              headingRef={headingRef}
              related={wide ? undefined : related}
              onFollow={wide ? undefined : followRelated}
            />
          ) : null}
        </section>
        <div className="side">
          <TodayPanel card={todayCard} />
          {status === 'ready' && wide && related.length > 0 ? (
            <RelatedList related={related} onFollow={followRelated} />
          ) : null}
          <KeyboardPanel />
        </div>
      </div>
      {status !== 'ready' ? (
        <div className="actions actions-standalone" aria-label="Card actions">
          <button
            type="button"
            className="action-button share-button"
            aria-label="Copy share link"
            disabled
          >
            <ShareIcon />
            <span className="share-label">Share</span>
          </button>
          <div className="spacer" />
          <button type="button" className="action-button reveal-button" disabled>
            Reveal
          </button>
          <button type="button" className="action-button next-button" disabled={status === 'loading'} onClick={nextWord}>
            Next word
          </button>
        </div>
      ) : null}
    </div>
  )
}
