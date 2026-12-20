// Package service picks word cards from the read-only vocab.db.
package service

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"hash/fnv"
	"math/rand/v2"
	"net/url"
	"time"

	"words-are-hard/internal/api"
	"words-are-hard/internal/store"
)

var (
	ErrNotFound    = errors.New("not found")
	ErrInvalidBand = errors.New("invalid band")
)

// RNG is the part of a seeded random source the picker needs.
type RNG interface {
	IntN(n int) int
}

type rngFunc func(n int) int

func (f rngFunc) IntN(n int) int { return f(n) }

// Service turns store queries into API cards.
type Service struct {
	q   *store.Queries
	rng RNG
	now func() time.Time
}

// Option configures a Service.
type Option func(*Service)

// WithRNG makes random picks reproducible.
func WithRNG(rng RNG) Option {
	return func(s *Service) {
		if rng != nil {
			s.rng = rng
		}
	}
}

// WithClock overrides the clock used for today's word.
func WithClock(now func() time.Time) Option {
	return func(s *Service) {
		if now != nil {
			s.now = now
		}
	}
}

// New returns a Service backed by q.
func New(q *store.Queries, opts ...Option) *Service {
	s := &Service{
		q:   q,
		rng: rngFunc(func(n int) int { return rand.IntN(n) }),
		now: time.Now,
	}
	for _, opt := range opts {
		opt(s)
	}
	return s
}

// Now returns the service clock's current time.
func (s *Service) Now() time.Time { return s.now() }

// Random returns a card from the requested band (one of api.Band*).
func (s *Service) Random(ctx context.Context, band int) (api.Card, error) {
	if band < api.BandUncommon || band > api.BandObscure {
		return api.Card{}, ErrInvalidBand
	}
	count, err := s.q.BandCount(ctx, int64(band))
	if err != nil {
		return api.Card{}, fmt.Errorf("band %d count: %w", band, err)
	}
	if count <= 0 {
		return api.Card{}, fmt.Errorf("band %d is empty", band)
	}
	seq := int64(1 + s.rng.IntN(int(count)))
	row, err := s.q.RandomCard(ctx, store.RandomCardParams{Band: int64(band), BandSeq: seq})
	if err != nil {
		return api.Card{}, fmt.Errorf("random card band %d seq %d: %w", band, seq, err)
	}
	return s.card(ctx, cardFields{
		slug: row.Slug, lemma: row.Lemma, pos: row.Pos,
		ipa: nullString(row.Ipa), etymology: nullString(row.Etymology),
		band: int(row.Band), bandLabel: row.BandLabel, score: int(row.Score),
		definition: row.Definition, example: nullString(row.Example), exampleRef: nullString(row.ExampleRef),
		dataBuild: row.DataBuild,
	})
}

// Word returns the card for slug.
func (s *Service) Word(ctx context.Context, slug string) (api.Card, error) {
	row, err := s.q.CardBySlug(ctx, slug)
	if errors.Is(err, sql.ErrNoRows) {
		return api.Card{}, ErrNotFound
	}
	if err != nil {
		return api.Card{}, fmt.Errorf("card %q: %w", slug, err)
	}
	return s.card(ctx, cardFields{
		slug: row.Slug, lemma: row.Lemma, pos: row.Pos,
		ipa: nullString(row.Ipa), etymology: nullString(row.Etymology),
		band: int(row.Band), bandLabel: row.BandLabel, score: int(row.Score),
		definition: row.Definition, example: nullString(row.Example), exampleRef: nullString(row.ExampleRef),
		dataBuild: row.DataBuild,
	})
}

// Today returns the deterministic rare card for the current UTC date.
func (s *Service) Today(ctx context.Context) (api.Card, error) {
	return s.TodayAt(ctx, s.now())
}

// TodayAt returns the deterministic rare card for the UTC date of now.
func (s *Service) TodayAt(ctx context.Context, now time.Time) (api.Card, error) {
	date := now.UTC().Format(time.DateOnly)
	count, err := s.q.BandCount(ctx, api.BandRare)
	if err != nil {
		return api.Card{}, fmt.Errorf("today band count: %w", err)
	}
	if count <= 0 {
		return api.Card{}, errors.New("today band is empty")
	}
	seq := todaySeq(date, int(count))
	row, err := s.q.RandomCard(ctx, store.RandomCardParams{Band: api.BandRare, BandSeq: seq})
	if err != nil {
		return api.Card{}, fmt.Errorf("today card %s seq %d: %w", date, seq, err)
	}
	return s.card(ctx, cardFields{
		slug: row.Slug, lemma: row.Lemma, pos: row.Pos,
		ipa: nullString(row.Ipa), etymology: nullString(row.Etymology),
		band: int(row.Band), bandLabel: row.BandLabel, score: int(row.Score),
		definition: row.Definition, example: nullString(row.Example), exampleRef: nullString(row.ExampleRef),
		dataBuild: row.DataBuild,
	})
}

// Related returns up to eight links for slug.
func (s *Service) Related(ctx context.Context, slug string) (api.RelatedResponse, error) {
	if _, err := s.q.CardBySlug(ctx, slug); errors.Is(err, sql.ErrNoRows) {
		return api.RelatedResponse{}, ErrNotFound
	} else if err != nil {
		return api.RelatedResponse{}, fmt.Errorf("related slug %q: %w", slug, err)
	}
	links, err := s.relatedLinks(ctx, slug)
	if err != nil {
		return api.RelatedResponse{}, err
	}
	return api.RelatedResponse{Slug: slug, Related: links}, nil
}

func todaySeq(date string, count int) int64 {
	h := fnv.New64a()
	_, _ = h.Write([]byte(date))
	return int64(h.Sum64()%uint64(count)) + 1
}

type cardFields struct {
	slug, lemma, pos        string
	ipa, etymology, example *string
	exampleRef              *string
	band                    int
	bandLabel               string
	score                   int
	definition              string
	dataBuild               string
}

func (s *Service) card(ctx context.Context, f cardFields) (api.Card, error) {
	links, err := s.relatedLinks(ctx, f.slug)
	if err != nil {
		return api.Card{}, err
	}
	return api.Card{
		Slug:       f.slug,
		Lemma:      f.lemma,
		Pos:        f.pos,
		IPA:        f.ipa,
		Band:       f.band,
		BandLabel:  f.bandLabel,
		Score:      f.score,
		Definition: f.definition,
		Example:    f.example,
		ExampleRef: f.exampleRef,
		Etymology:  f.etymology,
		Related:    links,
		Source:     "https://en.wiktionary.org/wiki/" + url.PathEscape(f.slug),
		DataBuild:  f.dataBuild,
	}, nil
}

func (s *Service) relatedLinks(ctx context.Context, slug string) ([]api.RelatedLink, error) {
	rows, err := s.q.RelatedBySlug(ctx, slug)
	if err != nil {
		return nil, fmt.Errorf("related %q: %w", slug, err)
	}
	links := make([]api.RelatedLink, 0, len(rows))
	for _, r := range rows {
		links = append(links, api.RelatedLink{Slug: r.Slug, Kind: r.Kind})
	}
	return links, nil
}

func nullString(v sql.NullString) *string {
	if !v.Valid {
		return nil
	}
	s := v.String
	return &s
}
