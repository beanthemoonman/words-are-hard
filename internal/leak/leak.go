// Package leak tells whether a definition gives a word away by using the word or
// part of it.
package leak

import (
	"strings"
	"unicode"
	"unicode/utf8"
)

// fillers say nothing about a word that happens to contain them, as "the" in
// "bathe" or "other" in "smother".
var fillers = map[string]bool{
	"all": true, "and": true, "any": true, "are": true, "but": true, "can": true,
	"for": true, "had": true, "has": true, "her": true, "his": true, "its": true,
	"not": true, "one": true, "per": true, "the": true, "was": true, "who": true,
	"each": true, "from": true, "have": true, "other": true, "some": true,
	"than": true, "that": true, "there": true, "these": true, "this": true,
	"those": true, "used": true, "where": true, "with": true,
}

const sharedStart = 5 // letters in common that make two words relatives

// Leaks reports whether definition uses word or part of it, ignoring case.
//
// ponytail: compares spelling, so "envy" does not match "envious" and "variable"
// matches "variance". A stemmer or Wiktionary's etymology links would do better.
func Leaks(word, definition string) bool {
	word = strings.ToLower(word)
	for _, d := range letters(definition) {
		if d == word {
			return true
		}
		for _, w := range letters(word) {
			if related(w, d) {
				return true
			}
		}
	}
	return false
}

func letters(s string) []string {
	return strings.FieldsFunc(strings.ToLower(s), func(r rune) bool {
		return !unicode.IsLetter(r) && !unicode.IsMark(r)
	})
}

// stem drops a final s, e or y, so "messy" is found in "messily" and "ships" in
// "shipbuilding". Words that would end up shorter than four letters stay whole.
func stem(s string) string {
	if utf8.RuneCountInString(s) > 4 && strings.ContainsRune("sey", rune(s[len(s)-1])) {
		return s[:len(s)-1]
	}
	return s
}

// related reports whether a, from the word, and b, from the definition, look
// like they share a root.
func related(a, b string) bool {
	if fillers[a] || fillers[b] {
		return false
	}
	short, long := a, b
	if utf8.RuneCountInString(short) > utf8.RuneCountInString(long) {
		short, long = long, short
	}
	switch n := utf8.RuneCountInString(short); {
	case n < 3:
		return false
	case n == 3:
		// Three letters in the middle of a word are mostly chance.
		return strings.HasPrefix(long, short) || strings.HasSuffix(long, short)
	case strings.Contains(long, short), strings.Contains(a, stem(b)):
		return true
	case n < sharedStart:
		return false
	}
	return strings.HasPrefix(long, string([]rune(short)[:sharedStart]))
}
