import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { api } from '../api'
import { KeyboardPanel, TodayPanel } from '../components/SidePanels'
import { RarityControl } from '../components/RarityControl'
import { RelatedList } from '../components/RelatedList'
import { ShareIcon, WordCard } from '../components/WordCard'
import { useKeyboard } from '../hooks/useKeyboard'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { useSave } from '../hooks/useSave'
import { useSeenWords } from '../hooks/useSeenWords'
import { loadBand, saveBand } from '../save'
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

function ErrorState({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="error" role="alert">
      <svg aria-hidden="true" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <circle cx="12" cy="12" r="10" />
        <path d="M12 7v6M12 17h.01" />
      </svg>
      <div className="error-title">Couldn't load a word</div>
      <div className="error-text">
        Check your connection, then try again. Your saved words are still on this device.
      </div>
      <button type="button" className="btn-primary" onClick={onRetry}>
        Try again
      </button>
    </div>
  )
}

export function CardPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const { save, record } = useSave()
  const { has, add } = useSeenWords()

  const [band, setBand] = useState<Band>(() => loadBand())
  const bandRef = useRef(band)
  bandRef.current = band

  const [status, setStatus] = useState<Status>('loading')
  const [card, setCard] = useState<Card | null>(null)
  const [related, setRelated] = useState<RelatedLink[]>([])
  const [guessOn, setGuessOn] = useState(false)
  const [revealed, setRevealed] = useState(false)
  const [shareMessage, setShareMessage] = useState('')
  const [todayCard, setTodayCard] = useState<Card | null>(null)
  const wide = useMediaQuery('(min-width: 1024px)')
  const headingRef = useRef<HTMLHeadingElement>(null)
  const focusHeadingRef = useRef(false)

  const requestRef = useRef(0)
  const ignorePathRef = useRef<string | null>(null)
  const lastRequestRef = useRef<{ target: LoadTarget; recordView: boolean } | null>(null)

  const targetFromLocation = useCallback((): LoadTarget => {
    if (location.pathname === '/today') return { type: 'today' }
    const slug = slugFromPath(location.pathname)
    if (slug) return { type: 'word', slug }
    return { type: 'random', band: bandRef.current }
  }, [location.pathname])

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
      setCard(null)
      setRelated([])
      setRevealed(false)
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
        setCard(next)
        setRelated(next.related ?? [])
        setStatus('ready')
        if (recordView) record(next, 'view')

        void api
          .related(next.slug)
          .then((response) => {
            if (requestId !== requestRef.current) return
            if (Array.isArray(response.related)) setRelated(response.related)
          })
          .catch(() => {
            // keep the links that came with the card
          })
      } catch {
        if (requestId !== requestRef.current) return
        focusHeadingRef.current = false
        setStatus('error')
      }
    },
    [add, fetchRandom, record],
  )

  useEffect(() => {
    if (status === 'ready' && card && focusHeadingRef.current) {
      focusHeadingRef.current = false
      headingRef.current?.focus()
    }
  }, [status, card, revealed])

  useEffect(() => {
    const path = location.pathname
    if (ignorePathRef.current === path) {
      ignorePathRef.current = null
      return
    }
    void loadTarget(targetFromLocation())
  }, [location.pathname, loadTarget, targetFromLocation])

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

  const selectBand = useCallback(
    (nextBand: Band) => {
      setBand(nextBand)
      saveBand(nextBand)
      focusHeadingRef.current = true
      if (location.pathname !== '/') {
        ignorePathRef.current = '/'
        navigate('/')
      }
      void loadTarget({ type: 'random', band: nextBand }, { recordView: true })
    },
    [loadTarget, location.pathname, navigate],
  )

  const nextWord = useCallback(() => {
    const targetBand = bandRef.current
    focusHeadingRef.current = true
    if (location.pathname !== '/') {
      ignorePathRef.current = '/'
      navigate('/')
    }
    void loadTarget({ type: 'random', band: targetBand }, { recordView: true })
  }, [loadTarget, location.pathname, navigate])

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
    setGuessOn((on) => !on)
    setRevealed(false)
  }

  const reveal = () => {
    if (!card || !guessOn || revealed) return
    focusHeadingRef.current = true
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
    else void loadTarget(targetFromLocation())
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
          {status === 'error' ? <ErrorState onRetry={retry} /> : null}
          {status === 'ready' && card ? (
            <WordCard
              key={card.slug}
              card={card}
              entry={save.words[card.slug]}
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
        {status === 'ready' && wide && related.length > 0 ? (
          <RelatedList related={related} onFollow={followRelated} />
        ) : null}
        <TodayPanel card={todayCard} />
        <KeyboardPanel />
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
          <button type="button" className="action-button next-button" disabled>
            Next word
          </button>
        </div>
      ) : null}
    </div>
  )
}
