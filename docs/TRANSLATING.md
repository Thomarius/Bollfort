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
   fetches only what its text uses; `style.css` already chooses it by the page's `lang`.
5. The texts, translated and recorded (`--mark`); `npm run check` passes.
6. Looked at in the game with `&lang=<code>`, every screen, at 1024×768 and 1280×800:
   `GAME_LANG=<code> SIZE=1280,800 tools/screenshots.sh` for the fixed scenes, then by hand.
   `&pseudo=long` and `&pseudo=cjk` show the same before a translation exists.
7. `draft` taken out: the language is offered in the chooser, by the browser's and Steam's
   language, and in the Steamworks files (`tools/steamworks`).

A draft may lack texts, shown in English meanwhile; it may not lack a placeholder or add a key.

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
