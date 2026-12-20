package pipeline

import (
	"encoding/xml"
	"fmt"
	"io"
	"sort"
	"strings"
)

type oewnLexicalEntry struct {
	ID     string `xml:"id,attr"`
	Lemmas []struct {
		WrittenForm string `xml:"writtenForm,attr"`
	} `xml:"Lemma"`
}

type oewnSynset struct {
	ID        string `xml:"id,attr"`
	Members   string `xml:"members,attr"`
	Relations []struct {
		RelType string `xml:"relType,attr"`
		Target  string `xml:"target,attr"`
	} `xml:"SynsetRelation"`
}

type synsetInfo struct {
	members   []string
	hypernyms []string
}

// ParseOEWN extracts synonym and broader (hypernym) links from an OEWN LMF XML
// stream, keeping only links whose target is a word in words and never self.
func ParseOEWN(r io.Reader, words []Word) ([]Related, error) {
	wordSet := make(map[string]bool, len(words))
	for _, w := range words {
		if w.Slug != "" {
			wordSet[w.Slug] = true
		}
	}

	dec := xml.NewDecoder(r)
	entrySlug := make(map[string]string)
	synsets := make(map[string]*synsetInfo)
	var order []string

	for {
		tok, err := dec.Token()
		if err == io.EOF {
			break
		}
		if err != nil {
			return nil, fmt.Errorf("parse OEWN: %w", err)
		}
		start, ok := tok.(xml.StartElement)
		if !ok {
			continue
		}
		switch start.Name.Local {
		case "LexicalEntry":
			var entry oewnLexicalEntry
			if err := dec.DecodeElement(&entry, &start); err != nil {
				return nil, fmt.Errorf("parse OEWN lexical entry: %w", err)
			}
			for _, lemma := range entry.Lemmas {
				slug := strings.ToLower(strings.TrimSpace(lemma.WrittenForm))
				if wordSet[slug] {
					entrySlug[entry.ID] = slug
					break
				}
			}
		case "Synset":
			var syn oewnSynset
			if err := dec.DecodeElement(&syn, &start); err != nil {
				return nil, fmt.Errorf("parse OEWN synset: %w", err)
			}
			info := &synsetInfo{members: strings.Fields(syn.Members)}
			for _, rel := range syn.Relations {
				if rel.RelType == "hypernym" {
					info.hypernyms = append(info.hypernyms, rel.Target)
				}
			}
			synsets[syn.ID] = info
			order = append(order, syn.ID)
		}
	}

	synsetWords := make(map[string][]string, len(synsets))
	for id, info := range synsets {
		seen := make(map[string]bool)
		var slugs []string
		for _, member := range info.members {
			slug, ok := entrySlug[member]
			if !ok || seen[slug] || !wordSet[slug] {
				continue
			}
			seen[slug] = true
			slugs = append(slugs, slug)
		}
		synsetWords[id] = slugs
	}

	edges := make(map[Related]bool)
	add := func(from, to, kind string) {
		if from == "" || to == "" || from == to {
			return
		}
		if !wordSet[from] || !wordSet[to] {
			return
		}
		edges[Related{From: from, To: to, Kind: kind}] = true
	}

	for _, id := range order {
		info := synsets[id]
		slugs := synsetWords[id]
		for _, from := range slugs {
			for _, to := range slugs {
				add(from, to, "synonym")
			}
			for _, target := range info.hypernyms {
				for _, to := range synsetWords[target] {
					add(from, to, "broader")
				}
			}
		}
	}

	related := make([]Related, 0, len(edges))
	for e := range edges {
		related = append(related, e)
	}
	sort.Slice(related, func(i, j int) bool {
		if related[i].From != related[j].From {
			return related[i].From < related[j].From
		}
		if related[i].Kind != related[j].Kind {
			return related[i].Kind < related[j].Kind
		}
		return related[i].To < related[j].To
	})
	return related, nil
}
