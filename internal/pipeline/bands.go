package pipeline

import (
	"fmt"
	"math"
	"sort"
)

const (
	BandUncommon = 1
	BandRare     = 2
	BandObscure  = 3

	MinRank      = 15000
	RareStart    = 30000
	ObscureStart = 60000
)

// BandLabels are the lowercase labels stored in the bands table.
var BandLabels = map[int]string{
	BandUncommon: "uncommon",
	BandRare:     "rare",
	BandObscure:  "obscure",
}

// BandForRank returns the rarity band for a frequency rank, or 0 if too common.
func BandForRank(rank int) int {
	switch {
	case rank < MinRank:
		return 0
	case rank < RareStart:
		return BandUncommon
	case rank < ObscureStart:
		return BandRare
	default:
		return BandObscure
	}
}

// Score is the round(rank / 1000) points value stored with a word.
func Score(rank int) int {
	return int(math.Round(float64(rank) / 1000))
}

// AssignBands sets score, band and contiguous band_seq (1..count, sorted by
// freq_rank) and orders words by band then band_seq.
func AssignBands(words []Word) error {
	counts := map[int]int{}
	for i := range words {
		band := BandForRank(words[i].FreqRank)
		if band == 0 {
			return fmt.Errorf("word %q: rank %d is below %d", words[i].Slug, words[i].FreqRank, MinRank)
		}
		words[i].Band = band
		words[i].Score = Score(words[i].FreqRank)
		counts[band]++
	}
	for _, band := range []int{BandUncommon, BandRare, BandObscure} {
		if counts[band] == 0 {
			return fmt.Errorf("band %d (%s) is empty", band, BandLabels[band])
		}
	}

	sort.Slice(words, func(i, j int) bool {
		if words[i].Band != words[j].Band {
			return words[i].Band < words[j].Band
		}
		if words[i].FreqRank != words[j].FreqRank {
			return words[i].FreqRank < words[j].FreqRank
		}
		return words[i].Slug < words[j].Slug
	})
	for i, w := range words {
		seq := 1
		if i > 0 && words[i-1].Band == w.Band {
			seq = words[i-1].BandSeq + 1
		}
		words[i].BandSeq = seq
	}
	for _, band := range []int{BandUncommon, BandRare, BandObscure} {
		var count int
		for _, w := range words {
			if w.Band == band {
				count++
			}
		}
		if count != counts[band] {
			return fmt.Errorf("internal band count mismatch for band %d", band)
		}
	}
	return nil
}
