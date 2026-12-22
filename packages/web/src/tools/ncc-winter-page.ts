import type { Season } from '../park-and-cycle.ts';

export const WINTER_PAGE_URL = 'https://ncc-ccn.gc.ca/places/winter-parking-lots';

export type WinterPage = {
  readonly listed: { readonly ontario: ReadonlySet<string>; readonly quebec: ReadonlySet<string> };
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

/** Throws unless the page still has the shape these rules were read from, so that a redesign cannot close every lot. */
export function parseWinterPage(html: string): WinterPage {
  const [, ontario, quebec] = /<h2[^>]*>\s*Ontario\s*<\/h2>([\s\S]*?)<h2[^>]*>\s*Quebec\s*<\/h2>([\s\S]*?)<\/main>/.exec(html) ?? [];
  const all = plain(html);
  const greenbelt = /Greenbelt parking lots remain open during the winter([^.]*)\./.exec(all)?.[1];
  const listed = (section = '') => new Set([...section.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)].map(([, item = '']) => key(plain(item).replace(/\s*\([^()]*\bspaces\b[^()]*\)$/, ''))));
  const page = { listed: { ontario: listed(ontario), quebec: listed(quebec) }, greenbeltClosed: new Set([...(greenbelt ?? '').matchAll(/\bP(\d+)\b/g)].map(([, number = '']) => number)) };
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
export function winterPageSeason({ listed, greenbeltClosed }: WinterPage, { name, number, portfolio }: NccLot): Season | null {
  if (portfolio === 'GATINEAU PARK') return null;
  if (portfolio === 'GREENBELT') return greenbeltClosed.has(number) ? 'summer' : 'year-round';
  const province = /\s*\((Ontario|Quebec)\)$/.exec(name)?.[1];
  const lot = key(name.replace(/\s*\((Ontario|Quebec)\)$/, '') + (number ? ` P${number}` : ''));
  const open = (province !== 'Quebec' && listed.ontario.has(lot)) || (province !== 'Ontario' && listed.quebec.has(lot));
  return open ? 'year-round' : 'summer';
}
