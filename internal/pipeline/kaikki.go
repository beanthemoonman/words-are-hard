package pipeline

import (
	"bufio"
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"strings"

	"words-are-hard/internal/leak"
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
	Ref  string `json:"ref"` // citation, set when the example is a quotation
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
	"proper-noun":   true,
	// Number and tense tags are deliberately absent: they also mark real
	// headwords such as "tongs" and "optics". Inflections carry form-of.
}

// A word whose leading sense has one of these tags is dropped outright. Moving on
// to its next sense would still put a slur on a card, now without context.
var droppedWordTags = map[string]bool{"slur": true, "offensive": true}

// posNames expands kaikki's part-of-speech codes for display. Codes that are
// already words ("noun", "verb", "article") are stored as they are.
var posNames = map[string]string{
	"adj":         "adjective",
	"adv":         "adverb",
	"conj":        "conjunction",
	"det":         "determiner",
	"intj":        "interjection",
	"num":         "numeral",
	"prep":        "preposition",
	"prep_phrase": "prepositional phrase",
	"pron":        "pronoun",
}

func posName(code string) string {
	if name, ok := posNames[code]; ok {
		return name
	}
	return code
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
	// A definition built on the word's own root gives the answer away.
	if !ok || leak.Leaks(lemma, gloss) {
		return Word{}, false
	}
	return Word{
		Slug:       slug,
		Lemma:      lemma,
		Pos:        posName(entry.Pos),
		IPA:        pickIPA(entry.Sounds),
		Etymology:  cleanEtymology(lemma, entry.EtymologyText),
		FreqRank:   rank,
		Gloss:      gloss,
		Example:    example.Text,
		ExampleRef: example.Ref,
	}, true
}

// cleanEtymology removes the flattened "Etymology tree" and "PIE word" blocks
// that kaikki puts around the prose. A tree always ends at the line for the
// English word itself.
func cleanEtymology(lemma, text string) string {
	lines := strings.Split(strings.TrimSpace(text), "\n")
	for i, line := range lines {
		if strings.TrimSpace(line) != "Etymology tree" {
			continue
		}
		end := len(lines) // no end marker: better no origin than a raw tree
		for j := len(lines) - 1; j > i; j-- {
			if strings.HasPrefix(lines[j], "English "+lemma) {
				end = j + 1
				break
			}
		}
		lines = append(lines[:i:i], lines[end:]...)
		break
	}
	var kept []string
	for i := 0; i < len(lines); i++ {
		if strings.TrimSpace(lines[i]) == "PIE word" {
			for i+1 < len(lines) && strings.HasPrefix(strings.TrimSpace(lines[i+1]), "*") {
				i++
			}
			continue
		}
		kept = append(kept, lines[i])
	}
	return strings.TrimSpace(strings.Join(kept, "\n"))
}

// pickGloss chooses from one sense's glosses, which run from parent to child.
// The parent is the broader definition, unless it is only a heading such as
// "Literal senses:", in which case the definition is the last gloss.
func pickGloss(glosses []string) string {
	var levels []string
	for _, g := range glosses {
		if g = strings.TrimSpace(g); g == "" {
			continue
		}
		if isFormOfNotice(g) {
			return ""
		}
		levels = append(levels, g)
	}
	if len(levels) == 0 {
		return ""
	}
	if !isHeading(levels[0]) {
		return levels[0]
	}
	last := levels[len(levels)-1]
	if isHeading(last) {
		return ""
	}
	return last
}

func isHeading(gloss string) bool {
	if strings.HasSuffix(gloss, ":") {
		return true
	}
	lower := strings.ToLower(gloss)
	return strings.HasPrefix(lower, "senses ") || strings.HasSuffix(strings.TrimRight(lower, "."), " senses")
}

const maxExample = 300 // bytes; longer passages do not fit a card

// pickExample prefers an example written for Wiktionary over a quotation, which
// must keep its citation.
func pickExample(examples []kaikkiExample) kaikkiExample {
	var quote kaikkiExample
	for _, ex := range examples {
		ex.Text = strings.TrimSpace(ex.Text)
		ex.Ref = strings.TrimRight(strings.TrimSpace(ex.Ref), ":")
		if ex.Text == "" || len(ex.Text) > maxExample {
			continue
		}
		if ex.Ref == "" {
			return ex
		}
		if quote.Text == "" {
			quote = ex
		}
	}
	return quote
}

func pickSense(senses []kaikkiSense) (gloss string, example kaikkiExample, ok bool) {
	for _, s := range senses {
		if hasRawValue(s.FormOf) || hasRawValue(s.AltOf) {
			continue
		}
		skip := false
		for _, tag := range s.Tags {
			if droppedWordTags[strings.ToLower(tag)] {
				return "", kaikkiExample{}, false
			}
			if excludedTags[strings.ToLower(tag)] {
				skip = true
				break
			}
		}
		if skip {
			continue
		}
		if gloss = pickGloss(s.Glosses); gloss == "" {
			continue
		}
		return gloss, pickExample(s.Examples), true
	}
	return "", kaikkiExample{}, false
}

func pickIPA(sounds []kaikkiSound) string {
	for _, s := range sounds {
		if ipa := strings.TrimSpace(s.IPA); ipa != "" {
			return ipa
		}
	}
	return ""
}
