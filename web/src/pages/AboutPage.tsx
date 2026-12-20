export function AboutPage() {
  return (
    <div className="page">
      <section className="about-card" aria-label="About">
        <h1 className="about-title">About words are hard</h1>
        <p className="about-text">
          words are hard shows random uncommon English words. There are no accounts, cookies or
          tracking, and your saved words and score stay in this browser.
        </p>

        <h2 className="about-heading">Data and licenses</h2>
        <ul className="about-list">
          <li>
            Definitions, examples, etymologies and pronunciations come from{' '}
            <a href="https://en.wiktionary.org/" target="_blank" rel="noopener noreferrer">
              Wiktionary
            </a>
            , licensed under{' '}
            <a
              href="https://creativecommons.org/licenses/by-sa/4.0/"
              target="_blank"
              rel="noopener noreferrer"
            >
              CC BY-SA 4.0
            </a>{' '}
            (and the{' '}
            <a href="https://www.gnu.org/licenses/fdl-1.3.html" target="_blank" rel="noopener noreferrer">
              GNU Free Documentation License
            </a>
            ). Definitions, examples, etymologies and pronunciations were filtered and adapted from
            Wiktionary for this app.
          </li>
          <li>
            Related words come from{' '}
            <a href="https://en-word.net/" target="_blank" rel="noopener noreferrer">
              Open English WordNet
            </a>
            , licensed under{' '}
            <a
              href="https://creativecommons.org/licenses/by/4.0/"
              target="_blank"
              rel="noopener noreferrer"
            >
              CC BY 4.0
            </a>
            , which is derived from Princeton WordNet. Related links were filtered to words shown in the app.
          </li>
          <li>
            Frequency ranks and rarity bands are derived from{' '}
            <a
              href="https://www.ugent.be/pp/experimentele-psychologie/en/research/documents/subtlexus"
              target="_blank"
              rel="noopener noreferrer"
            >
              SUBTLEX-US
            </a>{' '}
            by Boris New and Marc Brysbaert, distributed by{' '}
            <a href="https://github.com/chrplr/openlexicon" target="_blank" rel="noopener noreferrer">
              OpenLexicon
            </a>
            , licensed under{' '}
            <a
              href="https://creativecommons.org/licenses/by-sa/4.0/"
              target="_blank"
              rel="noopener noreferrer"
            >
              CC BY-SA 4.0
            </a>
            . Ranks were lowercased, sorted by frequency count and filtered to ranks 15,000 and above;
            only the derived ranks, scores and bands are shipped. Source URLs, checksums and license
            notes are recorded in DATA-LICENSES.md in the project&apos;s source repository.
          </li>
        </ul>

        <h2 className="about-heading">Your history</h2>
        <p className="about-text">
          Loading a page records nothing. Words enter your history only when you guess, choose Next,
          Reveal, Share, change rarity or follow a related word. Only a correct guess earns a
          word's points, once. Revisit asks you about the words in your history again. You can view or clear the saved
          JSON on the History page at any time.
        </p>

        <h2 className="about-heading">Links</h2>
        <ul className="about-list">
          <li>
            <a href="https://en.wiktionary.org/" target="_blank" rel="noopener noreferrer">
              Wiktionary
            </a>
          </li>
          <li>
            <a href="https://en-word.net/" target="_blank" rel="noopener noreferrer">
              Open English WordNet
            </a>
          </li>
          <li>
            <a
              href="https://creativecommons.org/licenses/by-sa/4.0/"
              target="_blank"
              rel="noopener noreferrer"
            >
              CC BY-SA 4.0 license
            </a>
          </li>
          <li>
            <a
              href="https://creativecommons.org/licenses/by/4.0/"
              target="_blank"
              rel="noopener noreferrer"
            >
              CC BY 4.0 license
            </a>
          </li>
          <li>
            <a
              href="https://www.ugent.be/pp/experimentele-psychologie/en/research/documents/subtlexus"
              target="_blank"
              rel="noopener noreferrer"
            >
              SUBTLEX-US
            </a>
          </li>
          <li>
            <a
              href="https://www.gnu.org/licenses/fdl-1.3.html"
              target="_blank"
              rel="noopener noreferrer"
            >
              GNU Free Documentation License
            </a>
          </li>
        </ul>
      </section>
    </div>
  )
}
