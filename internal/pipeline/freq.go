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
}

// ParseFreq reads a SUBTLEX-US style TSV and returns lowercase word -> rank.
// Words are ranked by FREQcount descending; ties keep the file's order.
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
	wordCol, countCol := -1, -1
	for i, col := range header {
		col = strings.TrimSpace(strings.TrimPrefix(col, "\ufeff"))
		switch strings.ToLower(col) {
		case "word":
			wordCol = i
		case "freqcount":
			countCol = i
		}
	}
	if wordCol < 0 || countCol < 0 {
		return nil, fmt.Errorf("frequency file needs Word and FREQcount columns")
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
		if wordCol >= len(rec) || countCol >= len(rec) {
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
		if i, ok := index[word]; ok {
			if count > rows[i].count {
				rows[i].count = count
			}
			continue
		}
		index[word] = len(rows)
		rows = append(rows, freqRow{word: word, count: count})
	}

	sort.SliceStable(rows, func(i, j int) bool {
		return rows[i].count > rows[j].count
	})
	ranks := make(map[string]int, len(rows))
	for i, row := range rows {
		ranks[row.word] = i + 1
	}
	return ranks, nil
}
