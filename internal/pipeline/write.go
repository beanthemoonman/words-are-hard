package pipeline

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"words-are-hard/internal/store"
)

// Summary reports what was written and its related-word coverage.
type Summary struct {
	FileSize         int64
	RowsPerBand      map[int]int
	Words            int
	Senses           int
	Examples         int
	Related          int
	WordsWithRelated int
	WordsWithSynonym int
	WordsWithBroader int
	RelatedCoverage  float64
}

// Write creates the SQLite database at path, fills every table in one
// transaction, then VACUUMs and ANALYZEs it.
func Write(path, dataBuild string, res *Result) (Summary, error) {
	if res == nil {
		return Summary{}, errors.New("nil build result")
	}
	if err := validate(res); err != nil {
		return Summary{}, err
	}

	dir := filepath.Dir(path)
	tmp, err := os.CreateTemp(dir, filepath.Base(path)+".*.tmp")
	if err != nil {
		return Summary{}, fmt.Errorf("create temp database: %w", err)
	}
	tmpPath := tmp.Name()
	if err := tmp.Close(); err != nil {
		_ = os.Remove(tmpPath)
		return Summary{}, fmt.Errorf("close temp database: %w", err)
	}
	if err := os.Remove(tmpPath); err != nil {
		return Summary{}, fmt.Errorf("prepare temp database: %w", err)
	}
	defer func() { _ = os.Remove(tmpPath) }()

	db, err := store.Create(tmpPath, dataBuild)
	if err != nil {
		return Summary{}, err
	}

	tx, err := db.Begin()
	if err != nil {
		_ = db.Close()
		return Summary{}, fmt.Errorf("begin transaction: %w", err)
	}
	rollback := func(err error) (Summary, error) {
		_ = tx.Rollback()
		_ = db.Close()
		return Summary{}, err
	}

	bandCounts := map[int]int{}
	for _, band := range []int{BandUncommon, BandRare, BandObscure} {
		for _, w := range res.Words {
			if w.Band == band {
				bandCounts[band]++
			}
		}
		if _, err := tx.Exec(
			"INSERT INTO bands (band, count, label) VALUES (?, ?, ?)",
			band, bandCounts[band], BandLabels[band],
		); err != nil {
			return rollback(fmt.Errorf("insert band %d: %w", band, err))
		}
	}

	ids := make(map[string]int64, len(res.Words))
	var senses, examples int
	for i, w := range res.Words {
		id := int64(i + 1)
		ids[w.Slug] = id
		_, err := tx.Exec(
			`INSERT INTO words (id, slug, lemma, pos, ipa, etymology, freq_rank, score, band, band_seq)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			id, w.Slug, w.Lemma, w.Pos,
			nullableString(w.IPA), nullableString(w.Etymology),
			w.FreqRank, w.Score, w.Band, w.BandSeq,
		)
		if err != nil {
			return rollback(fmt.Errorf("insert word %s: %w", w.Slug, err))
		}
		senseRes, err := tx.Exec(
			"INSERT INTO senses (word_id, n, gloss) VALUES (?, 1, ?)",
			id, w.Gloss,
		)
		if err != nil {
			return rollback(fmt.Errorf("insert sense %s: %w", w.Slug, err))
		}
		senses++
		if w.Example != "" {
			senseID, err := senseRes.LastInsertId()
			if err != nil {
				return rollback(err)
			}
			if _, err := tx.Exec(
				"INSERT INTO examples (sense_id, n, text) VALUES (?, 1, ?)",
				senseID, w.Example,
			); err != nil {
				return rollback(fmt.Errorf("insert example %s: %w", w.Slug, err))
			}
			examples++
		}
	}

	for _, rel := range res.Related {
		from, okFrom := ids[rel.From]
		to, okTo := ids[rel.To]
		if !okFrom || !okTo {
			return rollback(fmt.Errorf("related link %s -> %s references a missing word", rel.From, rel.To))
		}
		if rel.Kind != "synonym" && rel.Kind != "broader" {
			return rollback(fmt.Errorf("related link %s -> %s has bad kind %q", rel.From, rel.To, rel.Kind))
		}
		if _, err := tx.Exec(
			"INSERT INTO related (word_id, other_id, kind) VALUES (?, ?, ?)",
			from, to, rel.Kind,
		); err != nil {
			return rollback(fmt.Errorf("insert related %s -> %s: %w", rel.From, rel.To, err))
		}
	}

	if err := tx.Commit(); err != nil {
		_ = db.Close()
		return Summary{}, fmt.Errorf("commit: %w", err)
	}
	if _, err := db.Exec("VACUUM"); err != nil {
		_ = db.Close()
		return Summary{}, fmt.Errorf("vacuum: %w", err)
	}
	if _, err := db.Exec("ANALYZE"); err != nil {
		_ = db.Close()
		return Summary{}, fmt.Errorf("analyze: %w", err)
	}
	if err := db.Close(); err != nil {
		return Summary{}, err
	}
	if err := os.Rename(tmpPath, path); err != nil {
		return Summary{}, fmt.Errorf("replace database: %w", err)
	}

	info, err := os.Stat(path)
	if err != nil {
		return Summary{}, err
	}
	summary := Summary{
		FileSize:    info.Size(),
		RowsPerBand: bandCounts,
		Words:       len(res.Words),
		Senses:      senses,
		Examples:    examples,
		Related:     len(res.Related),
	}
	summary.WordsWithRelated, summary.WordsWithSynonym, summary.WordsWithBroader = relatedCoverage(res)
	if summary.Words > 0 {
		summary.RelatedCoverage = float64(summary.WordsWithRelated) / float64(summary.Words)
	}
	return summary, nil
}

func validate(res *Result) error {
	if len(res.Words) == 0 {
		return errors.New("build produced no words")
	}
	bands := map[int]int{}
	slugs := make(map[string]bool, len(res.Words))
	for _, w := range res.Words {
		if w.Slug == "" || w.Lemma == "" || w.Pos == "" {
			return fmt.Errorf("word %q has missing required fields", w.Slug)
		}
		if strings.TrimSpace(w.Gloss) == "" {
			return fmt.Errorf("word %q has an empty gloss", w.Slug)
		}
		if slugs[w.Slug] {
			return fmt.Errorf("duplicate slug %q", w.Slug)
		}
		slugs[w.Slug] = true
		if _, ok := BandLabels[w.Band]; !ok {
			return fmt.Errorf("word %q has unknown band %d", w.Slug, w.Band)
		}
		bands[w.Band]++
	}
	for _, band := range []int{BandUncommon, BandRare, BandObscure} {
		if bands[band] == 0 {
			return fmt.Errorf("band %d (%s) is empty", band, BandLabels[band])
		}
	}
	return nil
}

func relatedCoverage(res *Result) (anyRelated, withSynonym, withBroader int) {
	any := map[string]bool{}
	syn := map[string]bool{}
	bro := map[string]bool{}
	for _, r := range res.Related {
		any[r.From] = true
		if r.Kind == "synonym" {
			syn[r.From] = true
		}
		if r.Kind == "broader" {
			bro[r.From] = true
		}
	}
	return len(any), len(syn), len(bro)
}

func nullableString(s string) any {
	if s == "" {
		return nil
	}
	return s
}

// SortedRelated returns related links in deterministic order (used by tests).
func SortedRelated(related []Related) []Related {
	out := append([]Related(nil), related...)
	sort.Slice(out, func(i, j int) bool {
		if out[i].From != out[j].From {
			return out[i].From < out[j].From
		}
		if out[i].Kind != out[j].Kind {
			return out[i].Kind < out[j].Kind
		}
		return out[i].To < out[j].To
	})
	return out
}
