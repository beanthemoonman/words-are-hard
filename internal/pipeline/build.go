package pipeline

import (
	"fmt"
	"io"
)

// Word is one row of the words table plus its first sense and optional example.
type Word struct {
	Slug      string
	Lemma     string
	Pos       string
	IPA       string
	Etymology string
	FreqRank  int
	Score     int
	Band      int
	BandSeq   int
	Gloss     string
	Example   string
	// ExampleRef is the citation when Example is a quotation.
	ExampleRef string
}

// Related is a synonym or broader link between two word slugs.
type Related struct {
	From string
	To   string
	Kind string
}

// Result is everything a build produces before writing SQLite.
type Result struct {
	Words   []Word
	Related []Related
}

// Sources are the decompressed input streams for one build.
type Sources struct {
	Kaikki io.Reader
	Freq   io.Reader
	OEWN   io.Reader
}

// Build parses frequency ranks, streams kaikki entries, assigns bands and joins
// OEWN related links.
func Build(s Sources) (*Result, error) {
	ranks, err := ParseFreq(s.Freq)
	if err != nil {
		return nil, err
	}
	words, err := LoadKaikki(s.Kaikki, ranks)
	if err != nil {
		return nil, err
	}
	if err := AssignBands(words); err != nil {
		return nil, err
	}
	related, err := ParseOEWN(s.OEWN, words)
	if err != nil {
		return nil, fmt.Errorf("related words: %w", err)
	}
	return &Result{Words: words, Related: related}, nil
}
