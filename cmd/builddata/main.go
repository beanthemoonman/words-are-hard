// Command builddata turns open dictionary dumps into vocab.db.
//
// It verifies/caches the pinned source downloads, streams kaikki.org and OEWN,
// joins the frequency list, assigns rarity bands and writes SQLite.
package main

import (
	"compress/gzip"
	"crypto/sha256"
	"flag"
	"fmt"
	"io"
	"log"
	"os"
	"path/filepath"
	"strings"
	"time"

	"words-are-hard/internal/pipeline"
)

func main() {
	lockPath := flag.String("lock", "data/sources.lock.json", "source URLs and checksums")
	out := flag.String("out", "data/vocab.db", "database to write")
	rawDir := flag.String("raw", "data/raw", "directory for cached source downloads")
	flag.Parse()

	if err := run(*lockPath, *out, *rawDir); err != nil {
		log.Fatal(err)
	}
}

func run(lockPath, out, rawDir string) error {
	lockBytes, err := os.ReadFile(lockPath)
	if err != nil {
		return err
	}
	lock, err := pipeline.ParseLock(lockBytes)
	if err != nil {
		return err
	}
	paths := make(map[string]string, 3)
	for _, name := range []string{"kaikki", "oewn", "subtlex"} {
		src, err := lock.Source(name)
		if err != nil {
			return err
		}
		path, err := pipeline.EnsureSource(rawDir, src)
		if err != nil {
			return err
		}
		paths[name] = path
	}

	freq, err := os.Open(paths["subtlex"])
	if err != nil {
		return err
	}
	defer func() { _ = freq.Close() }()
	kaikki, err := openMaybeGzip(paths["kaikki"])
	if err != nil {
		return err
	}
	defer func() { _ = kaikki.Close() }()
	oewn, err := openMaybeGzip(paths["oewn"])
	if err != nil {
		return err
	}
	defer func() { _ = oewn.Close() }()

	result, err := pipeline.Build(pipeline.Sources{Kaikki: kaikki, Freq: freq, OEWN: oewn})
	if err != nil {
		return err
	}
	id := buildID(time.Now(), result)
	if dir := filepath.Dir(out); dir != "." {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			return err
		}
	}
	summary, err := pipeline.Write(out, id, result)
	if err != nil {
		return err
	}

	log.Printf("wrote %s (%s)", out, id)
	for _, band := range []int{pipeline.BandUncommon, pipeline.BandRare, pipeline.BandObscure} {
		log.Printf("band %d (%s): %d words", band, pipeline.BandLabels[band], summary.RowsPerBand[band])
	}
	log.Printf("rows: words=%d senses=%d examples=%d related=%d", summary.Words, summary.Senses, summary.Examples, summary.Related)
	log.Printf("related coverage: %d/%d words (%.1f%%), synonyms=%d, broader=%d",
		summary.WordsWithRelated, summary.Words, summary.RelatedCoverage*100,
		summary.WordsWithSynonym, summary.WordsWithBroader)
	log.Printf("file size: %d bytes (%.2f MiB)", summary.FileSize, float64(summary.FileSize)/(1024*1024))
	return nil
}

// buildID names a build by date and content, so a change in either the sources or
// the pipeline code shows up in /healthz.
func buildID(now time.Time, result *pipeline.Result) string {
	h := sha256.New()
	_, _ = fmt.Fprintf(h, "%v", *result)
	return fmt.Sprintf("%s.%.6x", now.UTC().Format(time.DateOnly), h.Sum(nil))
}

type multiCloser struct {
	io.Reader
	closers []io.Closer
}

func (m *multiCloser) Close() error {
	var first error
	for _, c := range m.closers {
		if err := c.Close(); err != nil && first == nil {
			first = err
		}
	}
	return first
}

func openMaybeGzip(path string) (io.ReadCloser, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	if !strings.HasSuffix(path, ".gz") {
		return f, nil
	}
	gz, err := gzip.NewReader(f)
	if err != nil {
		_ = f.Close()
		return nil, err
	}
	return &multiCloser{Reader: gz, closers: []io.Closer{gz, f}}, nil
}
