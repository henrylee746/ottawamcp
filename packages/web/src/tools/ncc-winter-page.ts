import type { Season } from '../park-and-cycle.ts';

export const WINTER_PAGE_URL = 'https://ncc-ccn.gc.ca/places/winter-parking-lots';

/** What the page prints beside a lot it lists, such as "(135 spaces, $)". */
type Listed = { readonly capacity: number | null; readonly paid: boolean };

export type WinterPage = {
  readonly listed: { readonly ontario: ReadonlyMap<string, Listed>; readonly quebec: ReadonlyMap<string, Listed> };
  readonly greenbeltClosed: ReadonlySet<string>;
};

export type NccLot = { readonly name: string; readonly number: string; readonly portfolio: string };

const plain = (html: string) =>
  html
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&rsquo;|&#0?39;|&#8217;|’/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

const key = (name: string) => plain(name).normalize('NFC').toLowerCase();

function listedIn(section = ''): ReadonlyMap<string, Listed> {
  return new Map(
    [...section.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)].map(([, item = '']): [string, Listed] => {
      const text = plain(item);
      const note = /\s*\(([^()]*\bspaces\b[^()]*)\)$/.exec(text);
      const spaces = /(\d+)\s+spaces/.exec(note?.[1] ?? '')?.[1];
      return [key(text.slice(0, note?.index)), { capacity: spaces ? Number(spaces) : null, paid: note?.[1]?.includes('$') ?? false }];
    }),
  );
}

/** Throws unless the page still has the shape these rules were read from, so that a redesign cannot close every lot. */
export function parseWinterPage(html: string): WinterPage {
  const [, ontario, quebec] = /<h2[^>]*>\s*Ontario\s*<\/h2>([\s\S]*?)<h2[^>]*>\s*Quebec\s*<\/h2>([\s\S]*?)<\/main>/.exec(html) ?? [];
  const all = plain(html);
  const greenbelt = /Greenbelt parking lots remain open during the winter([^.]*)\./.exec(all)?.[1];
  const page = { listed: { ontario: listedIn(ontario), quebec: listedIn(quebec) }, greenbeltClosed: new Set([...(greenbelt ?? '').matchAll(/\bP(\d+)\b/g)].map(([, number = '']) => number)) };
  const readable =
    all.includes('open and maintained in winter') &&
    all.includes('other parking lots close') &&
    page.listed.ontario.size > 0 &&
    page.listed.quebec.size > 0 &&
    greenbelt !== undefined &&
    (greenbelt === '' || page.greenbeltClosed.size > 0);
  if (!readable) throw new Error('the NCC winter parking page has changed shape');
  return page;
}

/** What the page says about a lot, or null for Gatineau Park, whose lots it does not name. */
export function winterPageLot({ listed, greenbeltClosed }: WinterPage, { name, number, portfolio }: NccLot): ({ readonly season: Season } & Partial<Listed>) | null {
  if (portfolio === 'GATINEAU PARK') return null;
  if (portfolio === 'GREENBELT') return { season: greenbeltClosed.has(number) ? 'summer' : 'year-round' };
  const province = /\s*\((Ontario|Quebec)\)$/.exec(name)?.[1];
  const lot = key(name.replace(/\s*\((Ontario|Quebec)\)$/, '') + (number ? ` P${number}` : ''));
  const open = (province !== 'Quebec' ? listed.ontario.get(lot) : undefined) ?? (province !== 'Ontario' ? listed.quebec.get(lot) : undefined);
  return open ? { season: 'year-round', ...open } : { season: 'summer' };
}
