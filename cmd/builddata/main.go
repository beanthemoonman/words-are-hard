// Command builddata turns open dictionary dumps into vocab.db.
//
// It currently writes an empty database with the right schema. The pipeline
// itself is phase 1 of docs/PLAN.md.
package main

import (
	"crypto/sha256"
	"flag"
	"fmt"
	"log"
	"os"
	"time"

	"words-are-hard/internal/store"
)

func main() {
	lock := flag.String("lock", "data/sources.lock.json", "source URLs and checksums")
	out := flag.String("out", "data/vocab.db", "database to write")
	flag.Parse()

	sources, err := os.ReadFile(*lock)
	if err != nil {
		log.Fatal(err)
	}
	id := fmt.Sprintf("%s.%.6x", time.Now().UTC().Format(time.DateOnly), sha256.Sum256(sources))

	db, err := store.Create(*out, id)
	if err != nil {
		log.Fatal(err)
	}
	if err := db.Close(); err != nil {
		log.Fatal(err)
	}
	log.Printf("wrote %s (%s), no words yet", *out, id)
}
