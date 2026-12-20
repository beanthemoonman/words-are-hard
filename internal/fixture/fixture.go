// Package fixture builds the small deterministic vocab.db used by tests and E2E.
package fixture

import (
	"database/sql"
	"fmt"
	"math"

	"words-are-hard/internal/api"
	"words-are-hard/internal/store"
)

// DataBuild is the fixed meta.data_build stamped into every fixture database.
const DataBuild = "2026-12-01.f1c7a0"

type sense struct {
	gloss   string
	example *string
}

type word struct {
	slug      string
	lemma     string
	pos       string
	ipa       *string
	etymology *string
	freqRank  int
	senses    []sense
}

type band struct {
	band  int
	label string
	words []word
}

func ptr(s string) *string { return &s }

func nullable(s *string) any {
	if s == nil {
		return nil
	}
	return *s
}

var bands = []band{
	{
		band:  api.BandUncommon,
		label: api.BandLabelUncommon,
		words: []word{
			{
				slug: "gap", lemma: "gap", pos: "noun", freqRank: 15900,
				senses: []sense{{gloss: "An opening or unfilled space between things."}},
			},
			{
				slug: "hiatus", lemma: "hiatus", pos: "noun",
				ipa: ptr("/haɪˈeɪtəs/"), etymology: ptr("Latin hiatus, 'opening'"), freqRank: 17800,
				senses: []sense{{gloss: "A pause or gap in a sequence or activity.", example: ptr("There was a brief hiatus in the conversation.")}},
			},
			{
				slug: "apocryphal", lemma: "apocryphal", pos: "adjective",
				ipa: ptr("/əˈpɒkrɪfəl/"), etymology: ptr("Greek apokryphos, 'hidden'"), freqRank: 18400,
				senses: []sense{{gloss: "Widely told, but probably not true.", example: ptr("The apocryphal story that he never lost a game.")}},
			},
			{
				slug: "omission", lemma: "omission", pos: "noun",
				ipa: ptr("/əˈmɪʃən/"), etymology: ptr("Latin omissionem, 'a leaving out'"), freqRank: 20300,
				senses: []sense{{gloss: "A thing left out or not included.", example: ptr("An omission from the final report.")}},
			},
			{
				slug: "quotidian", lemma: "quotidian", pos: "adjective",
				ipa: ptr("/kwɒˈtɪdiən/"), etymology: ptr("Latin quotidianus, 'daily'"), freqRank: 22100,
				senses: []sense{{gloss: "Ordinary; part of everyday life.", example: ptr("The quotidian business of answering email.")}},
			},
			{
				slug: "ephemeral", lemma: "ephemeral", pos: "adjective",
				ipa: ptr("/ɪˈfɛmərəl/"), etymology: ptr("Greek ephemeros, 'lasting a day'"), freqRank: 26800,
				senses: []sense{{gloss: "Lasting for a very short time."}},
			},
		},
	},
	{
		band:  api.BandRare,
		label: api.BandLabelRare,
		words: []word{
			{
				slug: "lacuna", lemma: "lacuna", pos: "noun",
				ipa: ptr("/ləˈkjuːnə/"), etymology: ptr("From Latin lacuna, 'hollow, pool'."), freqRank: 31500,
				senses: []sense{
					{gloss: "A gap or missing part, especially in a text or an argument.", example: ptr("The diary has a lacuna covering the whole summer.")},
					{gloss: "A small cavity or depression.", example: ptr("The bone shows a small lacuna.")},
				},
			},
			{
				slug: "idiosyncratic", lemma: "idiosyncratic", pos: "adjective",
				ipa: ptr("/ˌɪdɪəsɪŋˈkrætɪk/"), etymology: ptr("Greek idiosynkrasia, 'peculiar temperament'"), freqRank: 35600,
				senses: []sense{{gloss: "Peculiar to an individual; distinctive in an unusual way.", example: ptr("An idiosyncratic style of dress.")}},
			},
			{
				slug: "obstreperous", lemma: "obstreperous", pos: "adjective",
				ipa: ptr("/əbˈstrɛpərəs/"), etymology: ptr("Latin obstreperus, 'clamorous'"), freqRank: 39200,
				senses: []sense{{gloss: "Noisy and difficult to control.", example: ptr("An obstreperous crowd at the back of the hall.")}},
			},
			{
				slug: "sedulous", lemma: "sedulous", pos: "adjective",
				ipa: ptr("/ˈsɛdjʊləs/"), etymology: ptr("Latin sedulus, 'careful'"), freqRank: 44800,
				senses: []sense{{gloss: "Showing steady, careful attention and effort.", example: ptr("A sedulous editor who checked every citation.")}},
			},
			{
				slug: "recalcitrant", lemma: "recalcitrant", pos: "adjective",
				ipa: ptr("/rɪˈkælsɪtrənt/"), etymology: ptr("Latin recalcitrans, 'kicking back'"), freqRank: 47800,
				senses: []sense{{gloss: "Stubbornly resistant to authority or control.", example: ptr("A recalcitrant student refused to sit down.")}},
			},
			{
				slug: "perspicacious", lemma: "perspicacious", pos: "adjective",
				ipa: ptr("/ˌpɜːspɪˈkeɪʃəs/"), etymology: ptr("Latin perspicax, 'sharp-sighted'"), freqRank: 52300,
				senses: []sense{{gloss: "Having keen insight and good judgment.", example: ptr("A perspicacious judge of character.")}},
			},
		},
	},
	{
		band:  api.BandObscure,
		label: api.BandLabelObscure,
		words: []word{
			{
				slug: "velleity", lemma: "velleity", pos: "noun",
				ipa: ptr("/vəˈliːəti/"), etymology: ptr("Latin velle, 'to wish'"), freqRank: 62100,
				senses: []sense{{gloss: "A wish or inclination not strong enough to act on.", example: ptr("He had a velleity for travel but never left town.")}},
			},
			{
				slug: "obfuscate", lemma: "obfuscate", pos: "verb",
				ipa: ptr("/ˈɒbfʌskeɪt/"), etymology: ptr("Latin obfuscare, 'to darken'"), freqRank: 64500,
				senses: []sense{{gloss: "To make something unclear or hard to understand.", example: ptr("The report obfuscated the real costs.")}},
			},
			{
				slug: "susurrus", lemma: "susurrus", pos: "noun",
				ipa: ptr("/sjuːˈsʌrəs/"), etymology: ptr("Latin susurrus, 'whisper'"), freqRank: 71300,
				senses: []sense{{gloss: "A soft whispering or rustling sound.", example: ptr("The susurrus of wind through dry grass.")}},
			},
			{
				slug: "apricate", lemma: "apricate", pos: "verb",
				ipa: ptr("/ˈæprɪkeɪt/"), etymology: ptr("Latin apricari, 'to sun oneself'"), freqRank: 78000,
				senses: []sense{{gloss: "To bask in the sun.", example: ptr("Cats apricating on the warm windowsill.")}},
			},
			{
				slug: "pusillanimous", lemma: "pusillanimous", pos: "adjective",
				ipa: ptr("/ˌpjuːsɪˈlænɪməs/"), etymology: ptr("Latin pusillanimis, 'faint-hearted'"), freqRank: 88400,
				senses: []sense{{gloss: "Showing a lack of courage or determination.", example: ptr("A pusillanimous reply to a direct question.")}},
			},
			{
				slug: "defenestrate", lemma: "defenestrate", pos: "verb",
				ipa: ptr("/diːˈfɛnɪstreɪt/"), etymology: ptr("Latin de + fenestra, 'out of the window'"), freqRank: 95100,
				senses: []sense{{gloss: "To throw someone or something out of a window.", example: ptr("They threatened to defenestrate the printer.")}},
			},
		},
	},
}

// quotidian intentionally has ten links so tests cover the eight-link limit.
var related = []struct {
	from string
	to   string
	kind string
}{
	{from: "lacuna", to: "gap", kind: "broader"},
	{from: "lacuna", to: "hiatus", kind: "synonym"},
	{from: "lacuna", to: "omission", kind: "synonym"},
	{from: "quotidian", to: "gap", kind: "synonym"},
	{from: "quotidian", to: "hiatus", kind: "synonym"},
	{from: "quotidian", to: "apocryphal", kind: "synonym"},
	{from: "quotidian", to: "omission", kind: "synonym"},
	{from: "quotidian", to: "ephemeral", kind: "synonym"},
	{from: "quotidian", to: "lacuna", kind: "synonym"},
	{from: "quotidian", to: "obstreperous", kind: "broader"},
	{from: "quotidian", to: "sedulous", kind: "broader"},
	{from: "quotidian", to: "velleity", kind: "broader"},
	{from: "quotidian", to: "defenestrate", kind: "broader"},
	{from: "obstreperous", to: "recalcitrant", kind: "synonym"},
	{from: "sedulous", to: "perspicacious", kind: "synonym"},
}

// Create replaces path with a small deterministic fixture database and returns it open.
func Create(path string) (*sql.DB, error) {
	db, err := store.Create(path, DataBuild)
	if err != nil {
		return nil, err
	}
	if err := populate(db); err != nil {
		_ = db.Close()
		return nil, err
	}
	return db, nil
}

func populate(db *sql.DB) error {
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	ids := make(map[string]int64)
	for _, b := range bands {
		if _, err := tx.Exec(
			"INSERT INTO bands (band, count, label) VALUES (?, ?, ?)",
			b.band, len(b.words), b.label,
		); err != nil {
			return fmt.Errorf("insert band %d: %w", b.band, err)
		}
		for i, w := range b.words {
			score := int(math.Round(float64(w.freqRank) / 1000))
			res, err := tx.Exec(
				`INSERT INTO words (slug, lemma, pos, ipa, etymology, freq_rank, score, band, band_seq)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
				w.slug, w.lemma, w.pos, nullable(w.ipa), nullable(w.etymology),
				w.freqRank, score, b.band, i+1,
			)
			if err != nil {
				return fmt.Errorf("insert word %s: %w", w.slug, err)
			}
			id, err := res.LastInsertId()
			if err != nil {
				return err
			}
			ids[w.slug] = id

			for j, s := range w.senses {
				res, err := tx.Exec(
					"INSERT INTO senses (word_id, n, gloss) VALUES (?, ?, ?)",
					id, j+1, s.gloss,
				)
				if err != nil {
					return fmt.Errorf("insert sense %s/%d: %w", w.slug, j+1, err)
				}
				if s.example == nil {
					continue
				}
				senseID, err := res.LastInsertId()
				if err != nil {
					return err
				}
				if _, err := tx.Exec(
					"INSERT INTO examples (sense_id, n, text) VALUES (?, 1, ?)",
					senseID, *s.example,
				); err != nil {
					return fmt.Errorf("insert example %s/%d: %w", w.slug, j+1, err)
				}
			}
		}
	}

	for _, r := range related {
		from, ok := ids[r.from]
		if !ok {
			return fmt.Errorf("unknown related source %q", r.from)
		}
		to, ok := ids[r.to]
		if !ok {
			return fmt.Errorf("unknown related target %q", r.to)
		}
		if _, err := tx.Exec(
			"INSERT INTO related (word_id, other_id, kind) VALUES (?, ?, ?)",
			from, to, r.kind,
		); err != nil {
			return fmt.Errorf("insert related %s -> %s: %w", r.from, r.to, err)
		}
	}
	return tx.Commit()
}
