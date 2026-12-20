# Data licenses and attribution

`data/vocab.db` is built offline by `cmd/builddata` from the three sources below.
The raw downloads are not redistributed in the repository;
`data/sources.lock.json` is the single source of truth for each source's URL and
current SHA-256 checksum, so this notice does not duplicate those values. The built
database is a derivative work of these sources, so the attribution and share-alike
duties below apply whenever the database or content from it is redistributed.

## Wiktionary via kaikki.org English JSONL

- **Source:** kaikki.org English dictionary JSONL
  <https://kaikki.org/dictionary/English/kaikki.org-dictionary-English.jsonl.gz>.
  The pinned snapshot was extracted on 2026-10-30 from the English Wiktionary
  dump dated 2026-10-01 using
  [wiktextract](https://github.com/tatuylonen/wiktextract).
- **Attribution:** Wiktionary contributors, Wikimedia Foundation; structured
  extraction by kaikki.org / Tatu Ylonen (wiktextract).
- **License:** Wiktionary text is available under the Creative Commons
  Attribution-ShareAlike 4.0 International License (CC BY-SA 4.0),
  <https://creativecommons.org/licenses/by-sa/4.0/>, and the GNU Free
  Documentation License (GFDL), <https://www.gnu.org/licenses/fdl-1.3.html>.
- **Modifications:** Streamed line by line and filtered by language, single-word
  lemma, part of speech, tags, and form-of/alternative/misspelling notices;
  entries whose lemma was not already lowercase were dropped and slugs are
  lowercase; one entry per lemma was selected; the first usable sense gloss, one
  optional example (with its citation when it is a quotation), one optional IPA, optional etymology and part of speech were
  extracted. Only words in frequency bands 1-3 (rank >= 15000) were kept. The
  shipped database stores only this subset, not the complete Wiktionary dump.
- **Duties:** Give appropriate credit to Wiktionary contributors and kaikki.org,
  link to the license, indicate that changes were made, and distribute any
  redistributed definitions, examples, etymologies or database content under
  CC BY-SA 4.0 (or a compatible license) with the same share-alike terms.

## Open English WordNet 2025

- **Source:** Open English WordNet 2025 LMF XML
  <https://en-word.net/downloads/english-wordnet-2025.xml.gz>,
  project <https://github.com/globalwordnet/english-wordnet>. The XML `Lexicon`
  element declares `license="https://creativecommons.org/licenses/by/4.0"`.
- **Attribution:** The Open English WordNet team and the Global WordNet
  Association, <https://en-word.net/>, and Princeton WordNet,
  <https://wordnet.princeton.edu/>, from which it is derived. Its license asks
  for both to be credited.
- **License:** Creative Commons Attribution 4.0 International License (CC BY
  4.0), <https://creativecommons.org/licenses/by/4.0/>.
- **Modifications:** Parsed synsets, lexical entries and synset relations;
  extracted synonyms from shared synsets and broader words from `hypernym`
  relations; kept only targets present in `words`, removed self-links and
  duplicates, and inserted the result into the `related` table.
- **Duties:** Give appropriate credit to Open English WordNet and Princeton
  WordNet, keep the Princeton notice below with every copy, link to the CC BY
  4.0 license, and indicate that changes were made. No share-alike requirement
  applies to this source, but its notices must be preserved.

The original WordNet license applies to the underlying data:

> Permission to use, copy, modify and distribute this software and database and
> its documentation for any purpose and without fee or royalty is hereby granted,
> provided that you agree to comply with the following copyright notice and
> statements, including the disclaimer, and that the same appear on ALL copies of
> the software, database and documentation, including modifications that you make
> for internal use or for distribution.
>
> WordNet 3.1 Copyright 2011 by Princeton University. All rights reserved.
>
> THIS SOFTWARE AND DATABASE IS PROVIDED "AS IS" AND PRINCETON UNIVERSITY MAKES NO
> REPRESENTATIONS OR WARRANTIES, EXPRESS OR IMPLIED. BY WAY OF EXAMPLE, BUT NOT
> LIMITATION, PRINCETON UNIVERSITY MAKES NO REPRESENTATIONS OR WARRANTIES OF
> MERCHANTABILITY OR FITNESS FOR ANY PARTICULAR PURPOSE OR THAT THE USE OF THE
> LICENSED SOFTWARE, DATABASE OR DOCUMENTATION WILL NOT INFRINGE ANY THIRD PARTY
> PATENTS, COPYRIGHTS, TRADEMARKS OR OTHER RIGHTS.
>
> The name of Princeton University or Princeton may not be used in advertising or
> publicity pertaining to distribution of the software and/or database. Title to
> copyright in this software, database and any associated documentation shall at
> all times remain with Princeton University and LICENSEE agrees to preserve same.

## SUBTLEX-US word frequency list

- **Source:** `SUBTLEXus74286wordstextversion.tsv` from Lexique.org / OpenLexicon,
  <https://www.lexique.org/databases/SUBTLEX-US/SUBTLEXus74286wordstextversion.tsv>.
  Authors: Boris New and Marc Brysbaert. Dataset page:
  <https://www.ugent.be/pp/experimentele-psychologie/en/research/documents/subtlexus>.
- **Attribution and citation:** New, Boris, and Marc Brysbaert. 2009. "Moving
  beyond Kučera and Francis: A Critical Evaluation of Current Word Frequency
  Norms and the Introduction of a New and Improved Word Frequency Measure for
  American English." *Behavior Research Methods* 41 (4): 977-990; Brysbaert,
  Marc, Boris New, and Emmanuel Keuleers. 2012. "Adding Part-of-Speech
  Information to the SUBTLEX-US Word Frequencies." *Behavior Research Methods*
  44 (4): 991-997. Also credit OpenLexicon (Christophe Pallier, Boris New and
  Jessica Bourgin), <https://github.com/chrplr/openlexicon>.
- **License evidence:** The dataset README
  <https://github.com/chrplr/openlexicon/blob/master/datasets-info/SUBTLEX-US/README-SUBTLEXus.md>
  states `LICENSE: CC-BY-SA`. The OpenLexicon repository README
  <https://github.com/chrplr/openlexicon#license> states that unless a directory
  has its own license, the repository is distributed under CC BY-SA 4.0. We
  therefore treat the shipped ranks as CC BY-SA 4.0,
  <https://creativecommons.org/licenses/by-sa/4.0/>, which permits redistribution
  of derived ranks.
- **Modifications:** Parsed the TSV `Word`, `FREQcount` and `FREQlow` columns,
  lowercased words, ranked them by `FREQcount` descending (equal counts share a
  rank), left out words used mostly as names, and kept only ranks >= 15000. The original counts are not redistributed; only the
  derived `freq_rank`, `score`, `band` and `band_seq` values are stored.
- **Duties:** Give appropriate credit to New and Brysbaert and OpenLexicon, link
  to CC BY-SA 4.0, indicate that changes were made, and redistribute the derived
  frequency ranks and band data under CC BY-SA 4.0 with the same share-alike
  terms.

## Not shipped

Norvig's `count_1w` frequency list is not used or shipped because its underlying
LDC terms are restricted. Code license (the `LICENSE` file) is outside this data
notice.
