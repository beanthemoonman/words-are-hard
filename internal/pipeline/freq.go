package pipeline

import (
	"bufio"
	"encoding/csv"
	"fmt"
	"io"
	"sort"
	"strconv"
	"strings"
)

type freqRow struct {
	word  string
	count int
	low   int
}

// Below minNameCount uses, the capitalization split is too noisy to judge.
const minNameCount = 5

// mostlyName reports whether at least 90% of a word's uses are capitalized, as
// with "kensington": its rank measures a name, not the dictionary word.
func (r freqRow) mostlyName() bool {
	return r.count >= minNameCount && r.low*10 <= r.count
}

// ParseFreq reads a SUBTLEX-US style TSV and returns lowercase word -> rank.
// Words are ranked by FREQcount descending and equal counts share a rank, so the
// file's alphabetical order never decides a score or band. Words used mostly as
// names are left out, without moving the ranks of the others.
func ParseFreq(r io.Reader) (map[string]int, error) {
	br := bufio.NewReader(r)
	cr := csv.NewReader(br)
	cr.Comma = '\t'
	cr.FieldsPerRecord = -1
	cr.LazyQuotes = true

	header, err := cr.Read()
	if err != nil {
		return nil, fmt.Errorf("read frequency header: %w", err)
	}
	wordCol, countCol, lowCol := -1, -1, -1
	for i, col := range header {
		col = strings.TrimSpace(strings.TrimPrefix(col, "\ufeff"))
		switch strings.ToLower(col) {
		case "word":
			wordCol = i
		case "freqcount":
			countCol = i
		case "freqlow":
			lowCol = i
		}
	}
	if wordCol < 0 || countCol < 0 || lowCol < 0 {
		return nil, fmt.Errorf("frequency file needs Word, FREQcount and FREQlow columns")
	}

	var rows []freqRow
	index := make(map[string]int)
	for line := 2; ; line++ {
		rec, err := cr.Read()
		if err == io.EOF {
			break
		}
		if err != nil {
			return nil, fmt.Errorf("frequency line %d: %w", line, err)
		}
		if max(wordCol, countCol, lowCol) >= len(rec) {
			return nil, fmt.Errorf("frequency line %d: too few columns", line)
		}
		word := strings.ToLower(strings.TrimSpace(rec[wordCol]))
		if word == "" {
			continue
		}
		count, err := strconv.Atoi(strings.TrimSpace(rec[countCol]))
		if err != nil || count < 0 {
			return nil, fmt.Errorf("frequency line %d: bad FREQcount %q", line, rec[countCol])
		}
		low, err := strconv.Atoi(strings.TrimSpace(rec[lowCol]))
		if err != nil || low < 0 {
			return nil, fmt.Errorf("frequency line %d: bad FREQlow %q", line, rec[lowCol])
		}
		if i, ok := index[word]; ok {
			if count > rows[i].count {
				rows[i].count, rows[i].low = count, low
			}
			continue
		}
		index[word] = len(rows)
		rows = append(rows, freqRow{word: word, count: count, low: low})
	}

	sort.SliceStable(rows, func(i, j int) bool {
		return rows[i].count > rows[j].count
	})
	ranks := make(map[string]int, len(rows))
	rank := 0
	for i, row := range rows {
		if i == 0 || row.count != rows[i-1].count {
			rank = i + 1
		}
		if !row.mostlyName() {
			ranks[row.word] = rank
		}
	}
	return ranks, nil
}
