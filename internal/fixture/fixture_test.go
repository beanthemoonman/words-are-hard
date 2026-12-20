package fixture_test

import (
	"database/sql"
	"fmt"
	"math"
	"path/filepath"
	"strings"
	"testing"

	"words-are-hard/internal/fixture"
)

func openFixture(t *testing.T) *sql.DB {
	t.Helper()
	db, err := fixture.Create(filepath.Join(t.TempDir(), "vocab.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	return db
}

func count(t *testing.T, db *sql.DB, query string, args ...any) int {
	t.Helper()
	var n int
	if err := db.QueryRow(query, args...).Scan(&n); err != nil {
		t.Fatalf("%s: %v", query, err)
	}
	return n
}

func TestCreateFixtureContents(t *testing.T) {
	db := openFixture(t)

	var build string
	if err := db.QueryRow("SELECT data_build FROM meta").Scan(&build); err != nil {
		t.Fatal(err)
	}
	if build != fixture.DataBuild {
		t.Errorf("data_build = %q, want %q", build, fixture.DataBuild)
	}

	labels := map[int]string{1: "uncommon", 2: "rare", 3: "obscure"}
	for band, label := range labels {
		var bandCount int
		var gotLabel string
		if err := db.QueryRow("SELECT count, label FROM bands WHERE band = ?", band).Scan(&bandCount, &gotLabel); err != nil {
			t.Fatalf("band %d: %v", band, err)
		}
		if bandCount < 6 {
			t.Errorf("band %d has %d words, want at least 6", band, bandCount)
		}
		if gotLabel != label {
			t.Errorf("band %d label = %q, want %q", band, gotLabel, label)
		}

		var rows, minSeq, maxSeq, distinct int
		if err := db.QueryRow(
			"SELECT COUNT(*), MIN(band_seq), MAX(band_seq), COUNT(DISTINCT band_seq) FROM words WHERE band = ?",
			band,
		).Scan(&rows, &minSeq, &maxSeq, &distinct); err != nil {
			t.Fatal(err)
		}
		if rows != bandCount || minSeq != 1 || maxSeq != bandCount || distinct != bandCount {
			t.Errorf("band %d band_seq rows=%d min=%d max=%d distinct=%d, want %d contiguous from 1",
				band, rows, minSeq, maxSeq, distinct, bandCount)
		}
	}

	if n := count(t, db, `SELECT COUNT(*) FROM words w
		WHERE NOT EXISTS (SELECT 1 FROM senses s WHERE s.word_id = w.id AND s.n = 1 AND s.gloss <> '')`); n != 0 {
		t.Errorf("%d words lack a non-empty first sense", n)
	}

	rows, err := db.Query("SELECT slug, freq_rank, score FROM words")
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var slug string
		var rank, score int
		if err := rows.Scan(&slug, &rank, &score); err != nil {
			t.Fatal(err)
		}
		if want := int(math.Round(float64(rank) / 1000)); score != want {
			t.Errorf("%s score = %d, want %d", slug, score, want)
		}
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}

	if n := count(t, db, `SELECT COUNT(*) FROM words w
		JOIN senses s ON s.word_id = w.id AND s.n = 1
		LEFT JOIN examples e ON e.sense_id = s.id AND e.n = 1
		WHERE w.ipa IS NULL AND w.etymology IS NULL AND e.text IS NULL`); n < 1 {
		t.Error("fixture has no word with null ipa, etymology and example")
	}
	if n := count(t, db, `SELECT COUNT(*) FROM words w
		JOIN senses s ON s.word_id = w.id AND s.n = 1
		LEFT JOIN examples e ON e.sense_id = s.id AND e.n = 1
		WHERE w.ipa IS NOT NULL AND w.etymology IS NOT NULL AND e.text IS NULL`); n < 1 {
		t.Error("fixture has no word with a null example")
	}
	if n := count(t, db, `SELECT COUNT(*) FROM (
		SELECT word_id FROM senses GROUP BY word_id HAVING COUNT(*) > 1)`); n < 1 {
		t.Error("fixture has no word with multiple senses")
	}

	if n := count(t, db, "SELECT COUNT(*) FROM related WHERE kind NOT IN ('synonym', 'broader')"); n != 0 {
		t.Errorf("%d related rows have an invalid kind", n)
	}
	if n := count(t, db, "SELECT COUNT(*) FROM related WHERE word_id = other_id"); n != 0 {
		t.Errorf("%d related rows link a word to itself", n)
	}
	if n := count(t, db, `SELECT COUNT(*) FROM related r
		LEFT JOIN words o ON o.id = r.other_id WHERE o.id IS NULL`); n != 0 {
		t.Errorf("%d related rows point at missing words", n)
	}
	var maxLinks int
	if err := db.QueryRow(`SELECT COALESCE(MAX(c), 0) FROM (
		SELECT COUNT(*) AS c FROM related GROUP BY word_id)`).Scan(&maxLinks); err != nil {
		t.Fatal(err)
	}
	if maxLinks < 9 {
		t.Errorf("most related rows for one word = %d, want at least 9", maxLinks)
	}
}

func TestCreateDeterministic(t *testing.T) {
	a := openFixture(t)
	b := openFixture(t)
	for _, table := range []string{"meta", "bands", "words", "senses", "examples", "related"} {
		if da, db := dump(t, a, table), dump(t, b, table); da != db {
			t.Errorf("table %s differs between builds:\n%s\nvs\n%s", table, da, db)
		}
	}
}

func TestCreateReplacesExistingFile(t *testing.T) {
	path := filepath.Join(t.TempDir(), "vocab.db")
	for i := 0; i < 2; i++ {
		db, err := fixture.Create(path)
		if err != nil {
			t.Fatalf("build %d: %v", i, err)
		}
		if err := db.Close(); err != nil {
			t.Fatal(err)
		}
	}
}

func TestCreateInvalidPath(t *testing.T) {
	path := filepath.Join(t.TempDir(), "missing", "vocab.db")
	db, err := fixture.Create(path)
	if err == nil {
		if db != nil {
			_ = db.Close()
		}
		t.Fatal("expected an error for a path in a missing directory")
	}
	if db != nil {
		t.Errorf("db = %v, want nil on error", db)
	}
}

func dump(t *testing.T, db *sql.DB, table string) string {
	t.Helper()
	rows, err := db.Query("SELECT * FROM " + table)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = rows.Close() }()
	cols, err := rows.Columns()
	if err != nil {
		t.Fatal(err)
	}
	var b strings.Builder
	for rows.Next() {
		vals := make([]any, len(cols))
		ptrs := make([]any, len(cols))
		for i := range vals {
			ptrs[i] = &vals[i]
		}
		if err := rows.Scan(ptrs...); err != nil {
			t.Fatal(err)
		}
		fmt.Fprintln(&b, vals...)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	return b.String()
}
