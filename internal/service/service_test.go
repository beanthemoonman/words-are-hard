package service_test

import (
	"context"
	"errors"
	"hash/fnv"
	"math/rand/v2"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"

	"words-are-hard/internal/api"
	"words-are-hard/internal/fixture"
	"words-are-hard/internal/service"
	"words-are-hard/internal/store"
)

func newQueries(t *testing.T) *store.Queries {
	t.Helper()
	db, err := fixture.Create(filepath.Join(t.TempDir(), "vocab.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	return store.New(db)
}

func TestRandomUsesSeededRNGAndBandCount(t *testing.T) {
	q := newQueries(t)
	ctx := context.Background()
	for i := 0; i < 12; i++ {
		// The word is the first draw; decoys use the ones after it.
		seed := uint64(i)
		s := service.New(q, service.WithRNG(rand.New(rand.NewPCG(seed, 7))))
		sim := rand.New(rand.NewPCG(seed, 7))
		seq := int64(1 + sim.IntN(6))
		want, err := q.RandomCard(ctx, store.RandomCardParams{Band: 2, BandSeq: seq})
		if err != nil {
			t.Fatal(err)
		}
		got, err := s.Random(ctx, api.BandRare)
		if err != nil {
			t.Fatalf("pick %d: %v", i, err)
		}
		if got.Slug != want.Slug {
			t.Errorf("pick %d = %q, want %q (seq %d)", i, got.Slug, want.Slug, seq)
		}
		if got.Band != api.BandRare || got.BandLabel != api.BandLabelRare {
			t.Errorf("pick %d band = %d %q", i, got.Band, got.BandLabel)
		}
		if got.DataBuild != fixture.DataBuild {
			t.Errorf("pick %d dataBuild = %q", i, got.DataBuild)
		}
	}
}

func TestRandomReproducibleAcrossServices(t *testing.T) {
	q := newQueries(t)
	ctx := context.Background()
	a := service.New(q, service.WithRNG(rand.New(rand.NewPCG(99, 1))))
	b := service.New(q, service.WithRNG(rand.New(rand.NewPCG(99, 1))))
	for i := 0; i < 10; i++ {
		ca, err := a.Random(ctx, api.BandObscure)
		if err != nil {
			t.Fatal(err)
		}
		cb, err := b.Random(ctx, api.BandObscure)
		if err != nil {
			t.Fatal(err)
		}
		if ca.Slug != cb.Slug || ca.Band != api.BandObscure {
			t.Errorf("pick %d: a=%q b=%q band=%d", i, ca.Slug, cb.Slug, ca.Band)
		}
	}
}

func TestRandomAllBandsAndInvalidBand(t *testing.T) {
	q := newQueries(t)
	s := service.New(q, service.WithRNG(rand.New(rand.NewPCG(1, 1))))
	ctx := context.Background()
	for _, band := range []int{api.BandUncommon, api.BandRare, api.BandObscure} {
		card, err := s.Random(ctx, band)
		if err != nil {
			t.Fatalf("band %d: %v", band, err)
		}
		if card.Band != band {
			t.Errorf("band %d card band = %d", band, card.Band)
		}
	}
	for _, band := range []int{-1, 0, 4} {
		if _, err := s.Random(ctx, band); !errors.Is(err, service.ErrInvalidBand) {
			t.Errorf("Random(%d) err = %v, want ErrInvalidBand", band, err)
		}
	}
}

func TestWord(t *testing.T) {
	q := newQueries(t)
	s := service.New(q)
	ctx := context.Background()

	lacuna, err := s.Word(ctx, "lacuna")
	if err != nil {
		t.Fatal(err)
	}
	if lacuna.Slug != "lacuna" || lacuna.Lemma != "lacuna" || lacuna.Pos != "noun" || lacuna.Band != 2 || lacuna.Score != 32 {
		t.Errorf("lacuna = %+v", lacuna)
	}
	if lacuna.Definition != "A gap or missing part, especially in a text or an argument." {
		t.Errorf("definition = %q", lacuna.Definition)
	}
	if lacuna.Example == nil || *lacuna.Example != "The diary has a lacuna covering the whole summer." {
		t.Errorf("example = %v", lacuna.Example)
	}
	if lacuna.Source != "https://en.wiktionary.org/wiki/lacuna" || lacuna.DataBuild != fixture.DataBuild {
		t.Errorf("meta = %q %q", lacuna.Source, lacuna.DataBuild)
	}
	wantRelated := []api.RelatedLink{
		{Slug: "hiatus", Kind: api.KindSynonym},
		{Slug: "omission", Kind: api.KindSynonym},
		{Slug: "gap", Kind: api.KindBroader},
	}
	if !reflect.DeepEqual(lacuna.Related, wantRelated) {
		t.Errorf("related = %+v", lacuna.Related)
	}

	gap, err := s.Word(ctx, "gap")
	if err != nil {
		t.Fatal(err)
	}
	if gap.IPA != nil || gap.Etymology != nil || gap.Example != nil {
		t.Errorf("gap nullable = %v %v %v", gap.IPA, gap.Etymology, gap.Example)
	}
	if gap.Related == nil || len(gap.Related) != 0 {
		t.Errorf("gap related = %#v, want empty non-nil", gap.Related)
	}

	ephemeral, err := s.Word(ctx, "ephemeral")
	if err != nil {
		t.Fatal(err)
	}
	if ephemeral.Example != nil {
		t.Errorf("ephemeral example = %v, want nil", *ephemeral.Example)
	}

	if _, err := s.Word(ctx, "no-such-word"); !errors.Is(err, service.ErrNotFound) {
		t.Errorf("unknown slug err = %v, want ErrNotFound", err)
	}
}

func TestRelated(t *testing.T) {
	q := newQueries(t)
	s := service.New(q)
	ctx := context.Background()

	got, err := s.Related(ctx, "lacuna")
	if err != nil {
		t.Fatal(err)
	}
	want := api.RelatedResponse{
		Slug: "lacuna",
		Related: []api.RelatedLink{
			{Slug: "hiatus", Kind: api.KindSynonym},
			{Slug: "omission", Kind: api.KindSynonym},
			{Slug: "gap", Kind: api.KindBroader},
		},
	}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("lacuna related = %+v, want %+v", got, want)
	}

	got, err = s.Related(ctx, "quotidian")
	if err != nil {
		t.Fatal(err)
	}
	want = api.RelatedResponse{
		Slug: "quotidian",
		Related: []api.RelatedLink{
			{Slug: "gap", Kind: api.KindSynonym},
			{Slug: "hiatus", Kind: api.KindSynonym},
			{Slug: "apocryphal", Kind: api.KindSynonym},
			{Slug: "omission", Kind: api.KindSynonym},
			{Slug: "ephemeral", Kind: api.KindSynonym},
			{Slug: "lacuna", Kind: api.KindSynonym},
			{Slug: "obstreperous", Kind: api.KindBroader},
			{Slug: "sedulous", Kind: api.KindBroader},
		},
	}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("quotidian related = %+v, want %+v", got, want)
	}

	empty, err := s.Related(ctx, "gap")
	if err != nil {
		t.Fatal(err)
	}
	if empty.Slug != "gap" || empty.Related == nil || len(empty.Related) != 0 {
		t.Errorf("gap related = %#v", empty)
	}

	if _, err := s.Related(ctx, "no-such-word"); !errors.Is(err, service.ErrNotFound) {
		t.Errorf("unknown slug err = %v, want ErrNotFound", err)
	}
}

func TestTodayDeterministicFromUTCDate(t *testing.T) {
	q := newQueries(t)
	ctx := context.Background()
	now := time.Date(2026, 12, 20, 12, 30, 0, 0, time.UTC)
	s := service.New(q, service.WithClock(func() time.Time { return now }), service.WithRNG(rand.New(rand.NewPCG(1, 1))))
	otherRNG := service.New(q, service.WithClock(func() time.Time { return now }), service.WithRNG(rand.New(rand.NewPCG(2, 2))))

	card, err := s.Today(ctx)
	if err != nil {
		t.Fatal(err)
	}
	again, err := s.Today(ctx)
	if err != nil {
		t.Fatal(err)
	}
	fromOtherRNG, err := otherRNG.Today(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if card.Slug != again.Slug || card.Slug != fromOtherRNG.Slug {
		t.Errorf("today changed: %q %q %q", card.Slug, again.Slug, fromOtherRNG.Slug)
	}
	if card.Band != api.BandRare || card.BandLabel != api.BandLabelRare {
		t.Errorf("today band = %d %q", card.Band, card.BandLabel)
	}

	want := expectedTodaySlug(t, q, "2026-12-20")
	if card.Slug != want {
		t.Errorf("today slug = %q, want %q", card.Slug, want)
	}

	// Same instant in another zone uses the same UTC date.
	now = time.Date(2026, 12, 20, 23, 0, 0, 0, time.FixedZone("EST", -5*3600))
	// That instant is 2026-12-21T04:00Z.
	card, err = s.Today(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if wantNext := expectedTodaySlug(t, q, "2026-12-21"); card.Slug != wantNext {
		t.Errorf("today slug for UTC date = %q, want %q", card.Slug, wantNext)
	}

	// Just before and at UTC midnight switch dates.
	now = time.Date(2026, 12, 20, 23, 59, 59, 0, time.UTC)
	before, err := s.Today(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if before.Slug != expectedTodaySlug(t, q, "2026-12-20") {
		t.Errorf("before midnight = %q", before.Slug)
	}
	now = time.Date(2026, 12, 21, 0, 0, 0, 0, time.UTC)
	at, err := s.Today(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if at.Slug != expectedTodaySlug(t, q, "2026-12-21") {
		t.Errorf("at midnight = %q", at.Slug)
	}
}

func expectedTodaySlug(t *testing.T, q *store.Queries, date string) string {
	t.Helper()
	h := fnv.New64a()
	_, _ = h.Write([]byte(date))
	seq := int64(h.Sum64()%6) + 1
	row, err := q.RandomCard(context.Background(), store.RandomCardParams{Band: 2, BandSeq: seq})
	if err != nil {
		t.Fatal(err)
	}
	return row.Slug
}

func TestDecoys(t *testing.T) {
	q := newQueries(t)
	s := service.New(q)
	ctx := context.Background()
	definition := func(slug string) string {
		t.Helper()
		row, err := q.CardBySlug(ctx, slug)
		if err != nil {
			t.Fatal(err)
		}
		return row.Definition
	}

	// Draws are random, so repeat enough to catch a missing exclusion.
	for i := 0; i < 50; i++ {
		// Five other rare words are adjectives; one of them is related.
		card, err := s.Word(ctx, "obstreperous")
		if err != nil {
			t.Fatal(err)
		}
		if len(card.Decoys) != 3 {
			t.Fatalf("decoys = %q, want 3", card.Decoys)
		}
		seen := map[string]bool{card.Definition: true, definition("recalcitrant"): true}
		for _, d := range card.Decoys {
			if seen[d] {
				t.Fatalf("decoy %q is the answer, a related word or a duplicate", d)
			}
			seen[d] = true
		}
		if seen[definition("lacuna")] {
			t.Fatal("picked a noun although three adjectives were available")
		}

		// lacuna is the only rare noun, so other parts of speech fill in.
		if card, err = s.Word(ctx, "lacuna"); err != nil {
			t.Fatal(err)
		} else if len(card.Decoys) != 3 {
			t.Fatalf("lacuna decoys = %q, want 3", card.Decoys)
		}
	}

	// Two obscure nouns and three verbs: the one other noun always comes first.
	card, err := s.Word(ctx, "susurrus")
	if err != nil {
		t.Fatal(err)
	}
	if len(card.Decoys) != 3 || card.Decoys[0] != definition("velleity") {
		t.Errorf("susurrus decoys = %q, want velleity first", card.Decoys)
	}
}

func TestDecoysNeverUseTheWord(t *testing.T) {
	s := service.New(newQueries(t))
	// hiatus is defined as "A pause or gap in a sequence or activity."
	for i := 0; i < 50; i++ {
		card, err := s.Word(context.Background(), "gap")
		if err != nil {
			t.Fatal(err)
		}
		if len(card.Decoys) != 3 {
			t.Fatalf("decoys = %q, want 3", card.Decoys)
		}
		for _, d := range card.Decoys {
			if strings.Contains(d, "gap") {
				t.Fatalf("decoy %q uses the word", d)
			}
		}
	}
}

func TestDecoysBandTooSmall(t *testing.T) {
	s := service.New(newQueries(t))
	// Every other uncommon word is related to quotidian.
	card, err := s.Word(context.Background(), "quotidian")
	if err != nil {
		t.Fatal(err)
	}
	if card.Decoys == nil || len(card.Decoys) != 0 {
		t.Errorf("decoys = %#v, want an empty list", card.Decoys)
	}
}
