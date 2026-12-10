/*
 * Pseudo-localisation, a developer's tool (PLAN §11 item 19, L6; docs/TOOLS.md): every text the
 * page shows, through `t`, made into a stand-in for a language not yet translated, so a screen
 * can be looked at for what translations will do to it before they exist.
 *
 * - `?pseudo=long`: each letter accented and the text a third longer, in brackets — a text that
 *   overflows or is cut shows it, and English left unaccented is a text that never went
 *   through `t` and so can never be translated.
 * - `?pseudo=cjk`: words become Chinese characters, without the spaces between them, and the
 *   page declares Japanese — the fonts and the line breaking of Chinese, Japanese and Korean.
 *
 * Placeholders are left as they are, so what fills them reads as it will.
 */

export type PseudoMode = 'long' | 'cjk';

export function isPseudoMode(mode: string | null): mode is PseudoMode {
  return mode === 'long' || mode === 'cjk';
}

const PLAIN = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const ACCENTED = 'åƀçđéƒĝĥîĵķļɱñöþǫŕšţûṽŵẋýžÅƁÇĐÉƑĜĤÎĴĶĻṀÑÖÞǪŔŠŢÛṼŴẊÝŽ';
const accent = new Map([...PLAIN].map((letter, i) => [letter, [...ACCENTED][i]!]));

/** Common characters, a word drawn from them by its letters: the same word, the same characters. */
const HANZI =
  '城壁砲撃建築島海兵船塔王冠時間勝負得点試合遊戯設定言語開始終了次前後上下左右大小新古';
const CJK_PUNCTUATION: Record<string, string> = {
  '.': '。',
  ',': '、',
  '!': '！',
  '?': '？',
  ':': '：',
  ';': '；',
  '(': '（',
  ')': '）',
};

function longForm(part: string): string {
  return [...part].map((c) => accent.get(c) ?? c).join('');
}

function cjkForm(part: string): string {
  return (
    part
      .replace(/[A-Za-z]+/g, (word) => {
        let out = '';
        for (let i = 0; i < word.length; i += 2) {
          const code = word.charCodeAt(i) * 7 + (word.charCodeAt(i + 1) || 0) * 13 + i;
          out += HANZI[code % HANZI.length];
        }
        return out;
      })
      .replace(/[.,!?:;()]/g, (mark) => CJK_PUNCTUATION[mark] ?? mark)
      // No space between characters, nor after the full-width punctuation.
      .replace(/([\p{Script=Han}。、！？：；（）])\s+(?=[\p{Script=Han}（])/gu, '$1')
  );
}

/** A text's template as the pseudo-language writes it, its `{placeholders}` untouched. */
export function pseudoText(template: string, mode: PseudoMode): string {
  const parts = template.split(/(\{\w+\})/);
  const written = parts
    .map((part, i) => (i % 2 === 1 ? part : mode === 'long' ? longForm(part) : cjkForm(part)))
    .join('');
  if (mode === 'cjk') return written;
  const letters = template.replace(/\{\w+\}/g, '').length;
  return `⟦${written}${'·'.repeat(Math.ceil(letters / 3))}⟧`;
}
