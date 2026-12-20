-- vocab.db: built offline by cmd/builddata, opened read-only by cmd/server.
CREATE TABLE meta (
  data_build TEXT NOT NULL             -- reported by /healthz
);
CREATE TABLE bands (
  band  INTEGER PRIMARY KEY,           -- 1 uncommon, 2 rare, 3 obscure
  count INTEGER NOT NULL,
  label TEXT NOT NULL
);
CREATE TABLE words (
  id        INTEGER PRIMARY KEY,
  slug      TEXT NOT NULL UNIQUE,      -- "lacuna"
  lemma     TEXT NOT NULL,
  pos       TEXT NOT NULL,
  ipa       TEXT,
  etymology TEXT,
  freq_rank INTEGER NOT NULL,
  score     INTEGER NOT NULL,          -- round(freq_rank / 1000)
  band      INTEGER NOT NULL REFERENCES bands(band),
  band_seq  INTEGER NOT NULL,          -- contiguous 1..count within band
  UNIQUE (band, band_seq)
);
CREATE TABLE senses (
  id      INTEGER PRIMARY KEY,
  word_id INTEGER NOT NULL REFERENCES words(id),
  n       INTEGER NOT NULL,
  gloss   TEXT NOT NULL,
  UNIQUE (word_id, n)
);
CREATE TABLE examples (
  sense_id INTEGER NOT NULL REFERENCES senses(id),
  n        INTEGER NOT NULL,
  text     TEXT NOT NULL,
  ref      TEXT,                       -- citation when text is a quotation
  PRIMARY KEY (sense_id, n)
);
CREATE TABLE related (
  word_id  INTEGER NOT NULL REFERENCES words(id),
  other_id INTEGER NOT NULL REFERENCES words(id),
  kind     TEXT NOT NULL CHECK (kind IN ('synonym', 'broader')),
  PRIMARY KEY (word_id, other_id, kind)
);
