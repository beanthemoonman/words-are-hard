import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, type Location } from 'react-router-dom'
import { api, ApiError } from '../api'
import { KeyboardPanel, TodayPanel } from '../components/SidePanels'
import { RarityControl } from '../components/RarityControl'
import { RelatedList } from '../components/RelatedList'
import { ShareIcon, WordCard } from '../components/WordCard'
import type { CardSession } from '../hooks/useCardSession'
import { useKeyboard } from '../hooks/useKeyboard'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { useSave } from '../hooks/useSave'
import { getEntry, loadBand, revisitOrder, saveBand } from '../save'
import { copyText, wordUrl } from '../share'
import type { Band, Card, RelatedLink } from '../types'

type LoadTarget = { type: 'random'; band: Band } | { type: 'word'; slug: string } | { type: 'today' } | { type: 'revisit' }
type Status = 'loading' | 'ready' | 'error' | 'empty'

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
 * Every load starts from a history entry. A random or revisited word has no URL of its own,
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
  if (slug) return { type: 'word', slug }
  return location.pathname === '/revisit' ? { type: 'revisit' } : { type: 'random', band }
}

function EmptyRevisit() {
  return (
    <div className="error">
      <h1 className="error-title">No words to revisit yet</h1>
      <div className="error-text">Words you have gone through come back here for another guess.</div>
      <Link to="/">Get a random word</Link>
    </div>
  )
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
  const saveRef = useRef(save)
  saveRef.current = save
  const revisiting = location.pathname === '/revisit'

  const [band, setBand] = useState<Band>(() => loadBand())
  const bandRef = useRef(band)
  bandRef.current = band

  const [status, setStatus] = useState<Status>('loading')
  const [errorStatus, setErrorStatus] = useState<number | null>(null)
  const [card, setCard] = useState<Card | null>(null)
  const [related, setRelated] = useState<RelatedLink[]>([])
  const [guessSetting, setGuessSetting] = useState(session.guessOn)
  const guessOn = revisiting || guessSetting
  const [answered, setAnswered] = useState<CardSession['answered']>(null)
  const hidden = guessOn && !answered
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

  /** The saved word left alone the longest, or null when there is none to show. */
  const fetchRevisit = useCallback(
    async (current: string | undefined): Promise<Card | null> => {
      const slugs = revisitOrder(saveRef.current).filter((slug) => slug !== current)
      if (current && getEntry(saveRef.current, current)) slugs.push(current)
      for (const slug of slugs) {
        if (session.gone.has(slug)) continue
        try {
          return await api.word(slug)
        } catch (error) {
          if (!(error instanceof ApiError) || error.status !== 404) throw error
          session.gone.add(slug)
        }
      }
      return null
    },
    [session],
  )

  const loadTarget = useCallback(
    async (target: LoadTarget, options: { recordView?: boolean } = {}) => {
      const requestId = requestRef.current + 1
      requestRef.current = requestId
      const recordView = options.recordView ?? false
      lastRequestRef.current = { target, recordView }
      setStatus('loading')
      const current = cardRef.current?.slug
      cardRef.current = null
      setCard(null)
      setRelated([])
      setAnswered(target.type === 'word' && session.answered?.slug === target.slug ? session.answered : null)
      setShareMessage('')

      try {
        let next: Card | null
        if (target.type === 'word') {
          next = await api.word(target.slug)
        } else if (target.type === 'today') {
          next = await api.today()
        } else if (target.type === 'revisit') {
          next = await fetchRevisit(current)
        } else {
          next = await fetchRandom(target.band)
        }
        if (requestId !== requestRef.current) return
        if (!next) {
          focusHeadingRef.current = false
          setStatus('empty')
          return
        }

        // Dealt again rather than returned to, so it is a new question.
        if (target.type !== 'word' && session.answered?.slug === next.slug) session.answered = null
        add(next.slug)
        cardRef.current = next
        setCard(next)
        setRelated(next.related ?? [])
        setStatus('ready')
        if (recordView) record(next, 'view')
        if (target.type === 'random') navigate('/', { replace: true, state: { slug: next.slug } })
        if (target.type === 'revisit') navigate('/revisit', { replace: true, state: { slug: next.slug } })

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
    [add, fetchRandom, fetchRevisit, navigate, record, session],
  )

  useEffect(() => {
    if (status === 'ready' && card && focusHeadingRef.current) {
      focusHeadingRef.current = false
      headingRef.current?.focus()
    }
  }, [status, card, answered])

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
    const path = revisiting ? '/revisit' : '/'
    navigate(path, { replace: location.pathname === path, state })
  }

  const selectBand = (nextBand: Band) => {
    if (revisiting) return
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

  const answer = (slug: string, result = '') => {
    session.answered = { slug, result }
    setAnswered(session.answered)
  }

  const toggleGuess = () => {
    if (!card) return
    // Turning it off shows the definition, which is giving up on this word.
    // Turning it on leaves a definition already shown, so it starts with the next word.
    if (hidden) record(card, 'reveal')
    if (!answered) answer(card.slug)
    session.guessOn = !guessSetting
    setGuessSetting(!guessSetting)
  }

  const reveal = () => {
    if (!card || !hidden) return
    focusHeadingRef.current = true
    answer(card.slug)
    record(card, 'reveal')
  }

  const guess = (definition: string) => {
    if (!card || !hidden) return
    focusHeadingRef.current = true
    if (definition !== card.definition) {
      answer(card.slug, `Not quite. You picked “${definition}” The right answer is:`)
      record(card, 'wrong')
      return
    }
    const earned = (getEntry(save, card.slug)?.score ?? 0) > 0
    answer(card.slug, earned ? 'Correct! You already have the points for this word.' : `Correct! +${card.score} pts`)
    record(card, 'correct')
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
    revealEnabled: status === 'ready' && !!card && hidden,
  })

  return (
    <div className="page">
      <div className="sr-only" role="status" aria-live="polite">
        {status === 'ready' && card ? `Showing ${card.lemma}` : ''}
      </div>
      {revisiting ? null : <RarityControl band={band} onChange={selectBand} />}
      <div className={`layout${wide && !hidden && related.length > 0 ? ' has-related' : ''}`}>
        <section className="card" aria-label="Word card" aria-busy={status === 'loading'}>
          {status === 'loading' ? <LoadingState /> : null}
          {status === 'error' ? <ErrorState status={errorStatus} onRetry={retry} onNext={nextWord} /> : null}
          {status === 'empty' ? <EmptyRevisit /> : null}
          {status === 'ready' && card ? (
            <WordCard
              key={card.slug}
              card={card}
              entry={getEntry(save, card.slug)}
              guessOn={guessOn}
              hidden={hidden}
              result={answered?.result ?? ''}
              onToggleGuess={revisiting ? undefined : toggleGuess}
              onGuess={guess}
              onReveal={reveal}
              onNext={nextWord}
              onShare={() => {
                void share()
              }}
              shareMessage={shareMessage}
              headingRef={headingRef}
              related={wide || hidden ? undefined : related}
              onFollow={wide || hidden ? undefined : followRelated}
            />
          ) : null}
        </section>
        <div className="side">
          {/* Guess mode would be spoiled by the definition of a word you can open next. */}
          <TodayPanel card={todayCard} hideDefinition={guessOn} />
          {status === 'ready' && wide && !hidden && related.length > 0 ? (
            <RelatedList related={related} onFollow={followRelated} />
          ) : null}
          <KeyboardPanel rarity={!revisiting} />
        </div>
      </div>
      {status === 'loading' || status === 'error' ? (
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
