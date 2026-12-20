package store_test

import (
	"context"
	"database/sql"
	"errors"
	"path/filepath"
	"reflect"
	"testing"

	"words-are-hard/internal/fixture"
	"words-are-hard/internal/store"
)

func openStore(t *testing.T) (*store.Queries, *sql.DB) {
	t.Helper()
	db, err := fixture.Create(filepath.Join(t.TempDir(), "vocab.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	return store.New(db), db
}

func TestDataBuildAndBandCount(t *testing.T) {
	q, db := openStore(t)
	ctx := context.Background()

	got, err := q.GetDataBuild(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if got != fixture.DataBuild {
		t.Errorf("GetDataBuild = %q, want %q", got, fixture.DataBuild)
	}
	if legacy, err := store.DataBuild(db); err != nil || legacy != fixture.DataBuild {
		t.Errorf("store.DataBuild = %q, %v", legacy, err)
	}

	for band := 1; band <= 3; band++ {
		n, err := q.BandCount(ctx, int64(band))
		if err != nil {
			t.Fatalf("BandCount(%d): %v", band, err)
		}
		if n != 6 {
			t.Errorf("BandCount(%d) = %d, want 6", band, n)
		}
	}
	for _, band := range []int64{0, 4} {
		if _, err := q.BandCount(ctx, band); !errors.Is(err, sql.ErrNoRows) {
			t.Errorf("BandCount(%d) err = %v, want sql.ErrNoRows", band, err)
		}
	}
}

func TestRandomCard(t *testing.T) {
	q, _ := openStore(t)
	ctx := context.Background()

	card, err := q.RandomCard(ctx, store.RandomCardParams{Band: 2, BandSeq: 1})
	if err != nil {
		t.Fatal(err)
	}
	if card.Slug != "lacuna" || card.Lemma != "lacuna" || card.Pos != "noun" {
		t.Errorf("card = %+v", card)
	}
	if card.Band != 2 || card.BandSeq != 1 || card.BandLabel != "rare" || card.Score != 32 {
		t.Errorf("band data = %+v", card)
	}
	if !card.Ipa.Valid || card.Ipa.String != "/ləˈkjuːnə/" {
		t.Errorf("ipa = %+v", card.Ipa)
	}
	if !card.Etymology.Valid || card.Etymology.String == "" {
		t.Errorf("etymology = %+v", card.Etymology)
	}
	if card.Definition != "A gap or missing part, especially in a text or an argument." {
		t.Errorf("definition = %q", card.Definition)
	}
	if !card.Example.Valid || card.Example.String != "The diary has a lacuna covering the whole summer." {
		t.Errorf("example = %+v", card.Example)
	}
	if card.DataBuild != fixture.DataBuild || card.FreqRank != 31500 {
		t.Errorf("card meta = %+v", card)
	}

	gap, err := q.RandomCard(ctx, store.RandomCardParams{Band: 1, BandSeq: 1})
	if err != nil {
		t.Fatal(err)
	}
	if gap.Slug != "gap" || gap.BandLabel != "uncommon" || gap.Score != 16 {
		t.Errorf("gap = %+v", gap)
	}
	if gap.Ipa.Valid || gap.Etymology.Valid || gap.Example.Valid {
		t.Errorf("gap nullable fields = ipa:%+v etymology:%+v example:%+v", gap.Ipa, gap.Etymology, gap.Example)
	}

	obscure, err := q.RandomCard(ctx, store.RandomCardParams{Band: 3, BandSeq: 6})
	if err != nil {
		t.Fatal(err)
	}
	if obscure.Slug != "defenestrate" || obscure.BandLabel != "obscure" || obscure.Score != 95 {
		t.Errorf("obscure = %+v", obscure)
	}

	for _, params := range []store.RandomCardParams{{Band: 2, BandSeq: 99}, {Band: 0, BandSeq: 1}, {Band: 4, BandSeq: 1}} {
		if _, err := q.RandomCard(ctx, params); !errors.Is(err, sql.ErrNoRows) {
			t.Errorf("RandomCard(%+v) err = %v, want sql.ErrNoRows", params, err)
		}
	}
}

func TestCardBySlug(t *testing.T) {
	q, _ := openStore(t)
	ctx := context.Background()

	lacuna, err := q.CardBySlug(ctx, "lacuna")
	if err != nil {
		t.Fatal(err)
	}
	if lacuna.Definition != "A gap or missing part, especially in a text or an argument." {
		t.Errorf("definition = %q, want the first sense", lacuna.Definition)
	}
	if !lacuna.Example.Valid || lacuna.Example.String != "The diary has a lacuna covering the whole summer." {
		t.Errorf("example = %+v, want the first sense example", lacuna.Example)
	}

	ephemeral, err := q.CardBySlug(ctx, "ephemeral")
	if err != nil {
		t.Fatal(err)
	}
	if !ephemeral.Ipa.Valid || !ephemeral.Etymology.Valid || ephemeral.Example.Valid {
		t.Errorf("ephemeral nullability = ipa:%+v etymology:%+v example:%+v", ephemeral.Ipa, ephemeral.Etymology, ephemeral.Example)
	}

	gap, err := q.CardBySlug(ctx, "gap")
	if err != nil {
		t.Fatal(err)
	}
	if gap.Ipa.Valid || gap.Etymology.Valid || gap.Example.Valid {
		t.Errorf("gap nullability = ipa:%+v etymology:%+v example:%+v", gap.Ipa, gap.Etymology, gap.Example)
	}

	if _, err := q.CardBySlug(ctx, "no-such-word"); !errors.Is(err, sql.ErrNoRows) {
		t.Errorf("unknown slug err = %v, want sql.ErrNoRows", err)
	}
}

func TestRelatedBySlug(t *testing.T) {
	q, _ := openStore(t)
	ctx := context.Background()

	got, err := q.RelatedBySlug(ctx, "lacuna")
	if err != nil {
		t.Fatal(err)
	}
	want := []store.RelatedBySlugRow{
		{Slug: "gap", Lemma: "gap", Kind: "broader"},
		{Slug: "hiatus", Lemma: "hiatus", Kind: "synonym"},
		{Slug: "omission", Lemma: "omission", Kind: "synonym"},
	}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("lacuna related = %+v, want %+v", got, want)
	}

	// quotidian has 10 rows: broader first by freq_rank, then synonyms, capped at 8.
	got, err = q.RelatedBySlug(ctx, "quotidian")
	if err != nil {
		t.Fatal(err)
	}
	want = []store.RelatedBySlugRow{
		{Slug: "obstreperous", Lemma: "obstreperous", Kind: "broader"},
		{Slug: "sedulous", Lemma: "sedulous", Kind: "broader"},
		{Slug: "velleity", Lemma: "velleity", Kind: "broader"},
		{Slug: "defenestrate", Lemma: "defenestrate", Kind: "broader"},
		{Slug: "gap", Lemma: "gap", Kind: "synonym"},
		{Slug: "hiatus", Lemma: "hiatus", Kind: "synonym"},
		{Slug: "apocryphal", Lemma: "apocryphal", Kind: "synonym"},
		{Slug: "omission", Lemma: "omission", Kind: "synonym"},
	}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("quotidian related = %+v, want %+v", got, want)
	}

	for _, slug := range []string{"gap", "no-such-word"} {
		got, err := q.RelatedBySlug(ctx, slug)
		if err != nil {
			t.Fatalf("RelatedBySlug(%q): %v", slug, err)
		}
		if len(got) != 0 {
			t.Errorf("RelatedBySlug(%q) = %+v, want empty", slug, got)
		}
	}
}
