# Translating Bollfort

How the game's texts are translated, corrected and checked (PLAN §11 item 19). The translations
are made by AI, as well as it can, and players are asked to correct them; this page is for both,
and for whoever takes the corrections in.

## Where the texts are

- `config/locale/<language>.json` — every text of the game, one file a language, English
  (`en.json`) the reference. Flat keys grouped by screen (`menu.*`, `hud.*`, `tournament.*`),
  each a whole sentence or a plural.
- `packages/client/src/styles/*/texts.json` — the texts a style brings itself (the Wild West's),
  every language in one file.
- `config/translation/` — what a translator needs beside the texts, never shipped:
  - `glossary.json`: the game's fixed terms and how each language says them. Use them; a term
    said two ways reads as two things.
  - `notes.json`: notes on keys whose meaning, placeholders or room are not plain from the text.
  - `sources/<language>.json`: the English each text was translated from, written by the tools,
    so a text whose English has changed since shows as **outdated**.

The languages themselves, with their names, `Intl` tags and Steam's words for them, are the rows
of `LANGUAGE_TABLE` in `packages/config/src/languages.ts`.

## The rules

- **Keep every placeholder**, `{name}`, exactly as written, and add none: the test fails
  otherwise. Move it to where your language's word order wants it.
- **Plurals take your language's forms.** A plural is `{ "one": …, "other": … }` in English; your
  language may need `few` and `many` (Polish, Russian), or only `other` (Chinese, Japanese). The
  tool shows a box for each form your language needs, from `Intl.PluralRules`. `ordinal`
  ("1st", "2nd") takes the _ordinal_ forms, not the plural's.
- **Write the count in `one`, not a 1**, where your language's `one` takes other numbers:
  French's and Portuguese's take 0, Russian's 21. English's "1 point" copied over says "1 point"
  for none; a test catches it.
- **A count inside a sentence is a plural of its own**, written as ICU writes it:
  `within {r, plural, one {# block} other {# blocks}}`, `#` standing for the count. Give it every
  form your language needs (`locale.test.ts` checks), in the case the sentence governs
  ("в пределах {r, plural, one {# блока} few {# блоков} many {# блоков} other {# блока}}"); a
  form may drop the number ("once"). A language without plurals (Chinese) writes `{r}` plainly,
  and a language may add an inline plural where English has none.
- **Speak to the player informally** (German _du_, French _tu_, Spanish _tú_) and keep it
  short: clear, concise arcade wording, as in English. A text much longer than English's may
  not fit; the tool marks those.
- **Names stay**: Bollfort is never translated. The disclaimer (`credits.disclaimer`) is a
  lawyer's: keep both names in it exactly, and translate the rest faithfully. A style's name is
  translated where it is a plain word (Night, Chocolate) and kept where it is a name (Cyberpunk,
  Halloween, Sakura, Oktoberfest, Opera).
- **What the placeholders hold**, where the notes say nothing more:

  | Placeholder           | Holds                                                 |
  | --------------------- | ----------------------------------------------------- |
  | `{n}`                 | a count, written as your language writes numbers      |
  | `{name}`, `{who}`     | a player's or a team's name                           |
  | `{round}`, `{rounds}` | a round's number, the rounds in all                   |
  | `{place}`             | a place, usually already written by `ordinal` ("3rd") |
  | `{turn}`, `{accept}`  | a controller's button, drawn as its icon              |
  | `{tower}`             | a special tower's name                                |
  | `{detail}`            | a system's own error message, in English              |

## The tool

```bash
npm run texts                        # the page, at http://localhost:8090
npm run texts -- --status            # how far each language is, and stop
npm run texts -- --mark fr           # record French's texts as made from the English now
npm run texts -- --mark fr --keys menu.play,menu.options
npm run texts -- --suggestions FILE  # corrections to review, as unsaved edits
```

The page shows English beside the languages chosen (all while they fit, one at a time beyond
that), with the key's note and the glossary's terms the English uses. A missing text is an empty
box to fill; an outdated one shows the English it was made from, to change the translation or
mark it **Still right**. Filters: missing, outdated, unsaved, changed since the last commit, much
longer than English, problems. One Save writes every edit, all or nothing, and records each
saved translation as made from the English now.

A translation made outside the page — by AI, editing the files — is recorded with `--mark`
afterwards; otherwise every text of it shows as outdated. Mark only what has been translated
from the English as it now is.

## Adding a language

1. Its row in `LANGUAGE_TABLE` with `draft: true`: its code (lower case, `pt-br`, `zh-cn`), its
   name in itself, its `Intl` tag, the page's `lang`, and Steam's word for it (the Steamworks
   API language code: `french`, `schinese`, `brazilian`, `koreana` …).
2. `config/locale/<code>.json`, starting as `{}`, and its line in
   `packages/config/src/localeFiles.ts`.
3. Its member in every style's `texts.json` (`"fr": {}`), and in the private supporter styles'.
4. Its column in `config/translation/glossary.json`, first: the terms decided before the texts.
   For Chinese, Japanese or Korean, its font too, the first language of its script to come:
   `npm install -w @bollfort/client @fontsource-variable/noto-sans-jp` (`-sc`, `-tc`, `-kr`),
   imported in `packages/client/src/main.ts`, then `npm run licences`. Each adds 4–6 MB to the
   build (measured 2026-12-10: JP 5.5, SC 4.5, TC 4.3, KR 3.7), split by characters so a page
   fetches only what its text uses; `style.css` already chooses it by the page's `lang`. Noto
   Sans SC is in, with Simplified Chinese (2026-12-11): its page `lang` is `zh-CN`, which
   `:lang(zh)` takes, and a browser's `zh`, `zh-Hans` or `zh-SG` is told apart from a
   Traditional tag by `detectLanguage`, so a Traditional reader is never handed Simplified.
5. The texts, translated and recorded (`--mark`, and `--mark <code> --supporter` for the
   supporter styles'); `npm run check` passes. Then the Steamworks files written afresh
   (`npx tsx tools/steamworks/src/write.ts presence` and `… achievements`, `docs/TOOLS.md`),
   and the language added to the declared ones in `docs/STORE_PAGE.md` and the README.
6. Looked at in the game with `&lang=<code>`, at 1024×768 and 1280×800:
   `GAME_LANG=<code> SIZE=1280,800 tools/screenshots.sh <outdir> --texts` for the twenty scenes
   with words in them (menus, tables, banners, the HUD), then by hand for the screens no scene
   reaches (Options, How to play, Credits, the campaign). `&pseudo=long` and `&pseudo=cjk` show
   the same before a translation exists. See **Keeping the machine usable** below first.
7. `draft` taken out: the language is offered in the chooser, by the browser's and Steam's
   language, and in the Steamworks files (`tools/steamworks`).

A draft may lack texts, shown in English meanwhile; it may not lack a placeholder or add a key.

## Keeping the machine usable

French (2026-12-10) slowed the machine to a crawl for most of an hour, for two reasons, both
now guarded against:

- **The screenshots**: `tools/screenshots.sh` once started a headless browser for every scene
  at once — 162 of them, and 370 browser processes when a second run overlapped the first. Every
  scene caught only the loading screen, a few never finished, and every other command timed
  out. It now runs `JOBS=4` at once (the twenty `--texts` scenes take about 3½ minutes) and
  gives a scene up after `SCENE_TIMEOUT=120` seconds. **Run one copy at a time**, and do not run
  all 162 scenes for a language: `--texts` is the check. If a run is killed — stopping a
  background task does not reach the browsers on Windows — look for leftovers before starting
  another: `Get-Process chrome-headless-shell` in PowerShell, `Stop-Process -Name
chrome-headless-shell -Force` to end them; only Playwright starts that program.
- **Nothing heavy side by side**: `npm run check` takes two minutes alone; beside a screenshot
  run, the dev server and Windows' process queries (`tasklist`, `Get-CimInstance`) it took many
  times that. Run the check, then the screenshots, not both.

What worked, to do again: the glossary's column first; the English split into four parts of
about 340 keys, translated side by side by AI (about a minute and a half each), each part told
the glossary, the rules above and to write plain spaces before `! ? : ;`; then one script
joining the parts, setting French-style spacing in one pass, and a search across the result
for the terms the parts chose differently (rooms, raiders, the league, a tower's name). Keep
those scripts outside the repository.

**Spacing before punctuation**, for French and any language that wants it: U+202F (narrow
no-break space) before `! ? ;` and `%`, U+00A0 before `:` and inside « ». Nothing in the client
breaks a line at either, and fonts without U+202F show a whole space, which still reads right.
One test counts them: the twenty-word limit on How to play's captions (`howToPlay.test.ts`)
splits on `\s`, which matches both, so a mark set off counts as a word.

**No test names the languages any more** (2026-12-11): the four French had to edit —
`detectLanguage` in `i18n.test.ts`, the quit dialog's in `quitChoice.test.ts`, a style's texts
in `registry.test.ts` and the Steamworks files in `steamworks.test.ts` — now read
`LANGUAGE_TABLE`, and the language not spoken is Arabic, which never will be.

**A count in a plain text** cannot take a language's plural forms: English wrote "{n} blocks"
and got away with it, save for "1 blocks"; Russian cannot (3 блока, 5 блоков). Since L9
(2026-12-11) such a count is an inline plural in English, each count of a sentence its own, so
the sentence's every noun agrees; write a new one so from the start. A whole-text plural (an
object) is still right for a text with one count, `n`, that changes the whole sentence.

**Agree the terms before the parts are handed out**: Spanish (2026-12-11) gave each part, beside
the glossary, the words French had chosen differently in its parts — room, a campaign's
continue, league, knockout, matchday, ships, raiders, every tower's name, eliminated — and the
parts came back agreeing, with no pass afterwards. The how-to captions' twenty words were
checked by each part too.

## Corrections from players

Players report a wrong or clumsy text with the issue form **Translation correction** on GitHub:
the language, where in the game, what it says, what it should say, and why. Whoever takes them
in collects the reports into a suggestions file —

```json
{
  "suggestions": [
    {
      "key": "menu.play",
      "language": "fr",
      "current": "Jouer",
      "suggested": "Jouer !",
      "reason": "Issue #12: …"
    }
  ]
}
```

— and reviews them in the page with `npm run texts -- --suggestions FILE`: each shows as an
unsaved edit beside the text it replaces, with its reason, to keep or undo; one Save writes the
lot. A suggestion made against a text that has changed since is shown but not put in.

## Before a release

`npm run texts -- --status` shows no offered language with a text missing or outdated; a draft
is not offered and may be either.
