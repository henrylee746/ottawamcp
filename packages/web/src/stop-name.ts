import type { Language } from './language.ts';

const ACRONYMS = new Set(['HS', 'IKEA', 'NRC', 'OC', 'OCDC', 'RCMP', 'TD', 'P&R', 'E/B', 'W/B', 'N/B', 'S/B']);
/** Lowercase inside a name, capitalized at its start. */
const SMALL_WORDS = new Set(['of', 'the', 'and', 'at', 'on', 'de', 'des', 'du', 'et', 'aux', 'sur']);
/** Names where the letter before the apostrophe is not the French "de". */
const NAMES_IN_D = new Set(["D'AOUST", "D'ARCY"]);

/** The timetable writes stop names in capitals ("PLACE D'ORLÉANS / LA CITÉ"). This gives them the case people write. */
export function readableName(name: string): string {
  if (/\p{Ll}/u.test(name)) return name;
  let start = true;
  return name
    .trim()
    .split(/\s+/)
    .map((word, i, words) => {
      // "La" stays capitalized in "La Cité", but not in "De la Salle".
      const readable = word === 'LA' && words[i - 1] === 'DE' ? 'la' : readableWord(word, start);
      start = /^[/~-]$/.test(word) || word.endsWith('/');
      return readable;
    })
    .join(' ');
}

function readableWord(word: string, start: boolean): string {
  if (ACRONYMS.has(word.replace(/[()]/g, ''))) return word;
  // "D.R.D.C.", "H.S" and "R.R.174" are initials. A platform such as "2A" has one letter after its digits.
  if (/^\(?(\p{Lu}\.)+\p{Lu}?\d*\)?$/u.test(word) || /^\(?\d+\p{Lu}\)?$/u.test(word)) return word;
  let atStart = start;
  return word
    .split(/([/-])/)
    .map((part) => {
      if (part === '/') atStart = true;
      if (part === '/' || part === '-' || part === '') return part;
      const readable = readablePart(part, atStart);
      atStart = false;
      return readable;
    })
    .join('');
}

function readablePart(part: string, start: boolean): string {
  const lower = part.toLocaleLowerCase('fr-CA');
  if (!start && SMALL_WORDS.has(lower)) return lower;
  const elided = /^([DL])'(\p{Lu}.*)$/u.exec(part);
  if (elided && !NAMES_IN_D.has(part)) return `${start ? elided[1] : elided[1]!.toLowerCase()}'${capitalized(elided[2]!)}`;
  return capitalized(part);
}

function capitalized(part: string): string {
  return part
    .toLocaleLowerCase('fr-CA')
    .replace(/^\P{L}*(mc|o'|d')?\p{L}/u, (opening) =>
      /\d/.test(opening) ? opening : opening.replace(/\p{L}/u, (letter) => letter.toUpperCase()).replace(/\p{L}$/u, (letter) => letter.toUpperCase()),
    );
}

/** The feed writes bilingual text as "Airport ~ Aéroport". */
export function inLanguage(text: string, language: Language): string {
  const [english = text, french = english] = text.split(/\s+~\s+/);
  return language === 'fr' ? french : english;
}

export function stopName(name: string, language: Language): string {
  return readableName(inLanguage(name, language));
}
