package pipeline

import (
	"bufio"
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"strings"
)

type kaikkiEntry struct {
	Word          string        `json:"word"`
	LangCode      string        `json:"lang_code"`
	Pos           string        `json:"pos"`
	EtymologyText string        `json:"etymology_text"`
	Senses        []kaikkiSense `json:"senses"`
	Sounds        []kaikkiSound `json:"sounds"`
}

type kaikkiSense struct {
	Glosses  []string        `json:"glosses"`
	Examples []kaikkiExample `json:"examples"`
	Tags     []string        `json:"tags"`
	FormOf   json.RawMessage `json:"form_of"`
	AltOf    json.RawMessage `json:"alt_of"`
}

type kaikkiExample struct {
	Text string `json:"text"`
}

type kaikkiSound struct {
	IPA string `json:"ipa"`
}

var excludedTags = map[string]bool{
	"archaic":       true,
	"obsolete":      true,
	"slang":         true,
	"vulgar":        true,
	"form-of":       true,
	"alt-of":        true,
	"alternative":   true,
	"misspelling":   true,
	"nonstandard":   true,
	"non-standard":  true,
	"inflection-of": true,
	"plural":        true,
	"singular":      true,
	"past":          true,
	"participle":    true,
	"gerund":        true,
	"comparative":   true,
	"superlative":   true,
	"proper-noun":   true,
}

// Form-of gloss notices are written by wiktextract without tags for many
// inflections and spelling variants (e.g. "plural of khaki", "simple past and
// past participle of dial"). Match a leading form-of notice, not definitions
// that merely contain the words "form of" later in the sentence.
var formOfHeads = map[string]bool{
	"form": true, "forms": true, "spelling": true, "misspelling": true,
	"mis-spelling": true, "plural": true, "singular": true, "dual": true,
	"past": true, "present": true, "participle": true, "gerund": true,
	"inflection": true, "contraction": true, "comparative": true,
	"superlative": true, "diminutive": true, "augmentative": true,
	"indicative": true, "subjunctive": true, "imperative": true,
	"tense": true, "ordinal": true, "cardinal": true, "plural-only": true,
}

var formOfQualifiers = map[string]bool{
	"a": false, "an": false, "the": false, // explicitly never part of a notice
	"and": true, "or": true, "chiefly": true, "especially": true,
	"mainly": true, "mostly": true, "sometimes": true, "rarely": true,
	"formerly": true, "historically": true, "now": true, "largely": true,
	"alternative": true, "letter-case": true, "pronunciation": true,
	"obsolete": true, "archaic": true, "dated": true, "rare": true,
	"dialectal": true, "dialect": true, "informal": true, "colloquial": true,
	"proscribed": true, "eye": true, "nonstandard": true, "non-standard": true,
	"slang": true, "formal": true, "humorous": true, "regional": true,
	"standard": true, "simple": true, "active": true, "passive": true,
	"third-person": true, "second-person": true, "first-person": true,
	"us": true, "uk": true, "american": true, "british": true,
	"canadian": true, "canada": true, "australian": true, "australia": true,
	"indian": true, "scottish": true, "irish": true, "english": true,
	"oxford": true, "cambridge": true, "new": true, "zealand": true,
	"south": true, "african": true, "africa": true, "caribbean": true,
	"northern": true, "southern": true, "west": true, "east": true,
	"midlands": true, "north": true, "philippine": true, "philippines": true,
	"singapore": true, "malaysian": true, "nigeria": true, "nigerian": true,
	"pakistan": true, "pakistani": true,
	"welsh": true, "scots": true, "scotland": true, "wales": true,
	"england": true, "britain": true, "america": true, "aotearoa": true,
	"māori": true, "maori": true,
	"commonwealth": true, "non-oxford": true, "ireland": true, "india": true,
	"variant": true, "fanciful": true, "elongated": true, "aphetic": true,
	"euphemistic": true, "intensive": true, "pseudo-archaic": true,
	"filter-avoidance": true,
}

func isFormOfNotice(gloss string) bool {
	s := strings.ToLower(strings.TrimSpace(gloss))
	for _, segment := range strings.FieldsFunc(s, func(r rune) bool {
		return r == ';' || r == '(' || r == ')' || r == '\n'
	}) {
		if matchesFormOfSegment(segment) {
			return true
		}
	}
	// Also check a form-of notice introduced after a sentence break.
	for _, part := range strings.Split(s, ". ") {
		if matchesFormOfSegment(part) {
			return true
		}
	}
	return false
}

func matchesFormOfSegment(segment string) bool {
	s := strings.TrimSpace(segment)
	s = strings.TrimLeft(s, ",;:.!? ")
	if strings.HasPrefix(s, "(") {
		if end := strings.Index(s, ")"); end >= 0 {
			s = strings.TrimSpace(strings.TrimLeft(s[end+1:], ",;: "))
		}
	}
	i := strings.Index(s, " of ")
	if i <= 0 {
		return false
	}
	left := strings.NewReplacer(",", " ", ";", " ", ":", " ").Replace(s[:i])
	fields := strings.Fields(left)
	if len(fields) == 0 {
		return false
	}
	hasHead := false
	for _, field := range fields {
		field = strings.Trim(field, "().[]")
		if field == "" {
			continue
		}
		if formOfHeads[field] {
			hasHead = true
			continue
		}
		if ok, exists := formOfQualifiers[field]; !exists || !ok {
			return false
		}
	}
	return hasHead
}

func hasRawValue(raw json.RawMessage) bool {
	trimmed := bytes.TrimSpace(raw)
	return len(trimmed) > 0 && string(trimmed) != "null"
}

// LoadKaikki streams a kaikki.org English JSONL file, filters entries and joins
// them with frequency ranks. Only entries in a band (rank >= 15000) are kept.
func LoadKaikki(r io.Reader, ranks map[string]int) ([]Word, error) {
	br := bufio.NewReaderSize(r, 1<<20)
	seenLemma := make(map[string]bool)
	seenSlug := make(map[string]bool)
	var words []Word
	lineNo := 0
	for {
		line, err := br.ReadBytes('\n')
		if len(line) > 0 {
			lineNo++
			line = bytes.TrimSpace(line)
			if len(line) > 0 {
				var entry kaikkiEntry
				if err := json.Unmarshal(line, &entry); err != nil {
					return nil, fmt.Errorf("kaikki line %d: %w", lineNo, err)
				}
				if entry.LangCode != "" && entry.LangCode != "en" {
					continue
				}
				lemma := strings.TrimSpace(entry.Word)
				if lemma == "" || strings.ContainsAny(lemma, " \t\r\n") {
					continue
				}
				// Only the first Wiktionary entry for a lemma is considered.
				if seenLemma[lemma] {
					continue
				}
				seenLemma[lemma] = true
				w, ok := entryToWord(entry, ranks)
				if !ok || seenSlug[w.Slug] {
					continue
				}
				seenSlug[w.Slug] = true
				words = append(words, w)
			}
		}
		if err == io.EOF {
			break
		}
		if err != nil {
			return nil, fmt.Errorf("read kaikki line %d: %w", lineNo, err)
		}
	}
	return words, nil
}

func entryToWord(entry kaikkiEntry, ranks map[string]int) (Word, bool) {
	lemma := strings.TrimSpace(entry.Word)
	if lemma == "" || strings.ContainsAny(lemma, " \t\r\n") {
		return Word{}, false
	}
	if entry.Pos == "name" || lemma != strings.ToLower(lemma) {
		return Word{}, false
	}
	slug := strings.ToLower(lemma)
	rank, ok := ranks[slug]
	if !ok || rank < MinRank {
		return Word{}, false
	}
	gloss, example, ok := pickSense(entry.Senses)
	if !ok {
		return Word{}, false
	}
	return Word{
		Slug:      slug,
		Lemma:     lemma,
		Pos:       entry.Pos,
		IPA:       pickIPA(entry.Sounds),
		Etymology: strings.TrimSpace(entry.EtymologyText),
		FreqRank:  rank,
		Gloss:     gloss,
		Example:   example,
	}, true
}

func pickSense(senses []kaikkiSense) (gloss, example string, ok bool) {
	for _, s := range senses {
		if hasRawValue(s.FormOf) || hasRawValue(s.AltOf) {
			continue
		}
		skip := false
		for _, tag := range s.Tags {
			if excludedTags[strings.ToLower(tag)] {
				skip = true
				break
			}
		}
		if skip {
			continue
		}
		gloss = ""
		for _, g := range s.Glosses {
			if g = strings.TrimSpace(g); g != "" {
				gloss = g
				break
			}
		}
		if gloss == "" || isFormOfNotice(gloss) {
			continue
		}
		for _, ex := range s.Examples {
			if ex.Text = strings.TrimSpace(ex.Text); ex.Text != "" {
				example = ex.Text
				break
			}
		}
		return gloss, example, true
	}
	return "", "", false
}

func pickIPA(sounds []kaikkiSound) string {
	for _, s := range sounds {
		if ipa := strings.TrimSpace(s.IPA); ipa != "" {
			return ipa
		}
	}
	return ""
}
