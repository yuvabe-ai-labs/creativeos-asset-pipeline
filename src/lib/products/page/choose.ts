import { PRODUCT_PICTURES_MAX } from "../constants";
import type { ProductPage, ProductPicture } from "../schema";
import type { PagePicture } from "./types";

// Which of a page's pictures a product uses (D682). Pure: the Add product screen asks.

export const PICTURES_FULL = `A product holds ${PRODUCT_PICTURES_MAX} pictures.`;

/** The offered pictures to tick when a page's pictures first arrive: the gallery ones, in order,
 *  that fit under PRODUCT_PICTURES_MAX. Empty when the product already has one of the offered
 *  pictures: someone has chosen among them already. */
export function firstGuess(offered: readonly PagePicture[], have: readonly ProductPicture[]): ProductPicture[] {
  if (offered.some((o) => have.some((p) => p.url === o.url))) return [];
  const room = Math.max(0, PRODUCT_PICTURES_MAX - have.length);
  return offered.filter((o) => o.gallery).slice(0, room).map((o) => ({ url: o.url }));
}

/** Ticking adds at the end; unticking removes. Null when one more than a product holds is ticked. */
export function togglePicture(pictures: readonly ProductPicture[], url: string): ProductPicture[] | null {
  if (pictures.some((p) => p.url === url)) return pictures.filter((p) => p.url !== url);
  return pictures.length >= PRODUCT_PICTURES_MAX ? null : [...pictures, { url }];
}

/** The product's pictures that the page did not offer: shown as "Your pictures". */
export function ownPictures(pictures: readonly ProductPicture[], offered: readonly PagePicture[]): ProductPicture[] {
  return pictures.filter((p) => !offered.some((o) => o.url === p.url));
}

/**
 * A form once a page read's pictures are here. A read this page started (`mine`) sets the page and
 * ticks the first guess, unless it is the same link read `again`: then the pictures chosen before
 * stay and nothing is ticked twice. A read the page was opened again on is the form's page too: it
 * is the product's own, or the address names a later Get pictures, and what is on screen is what is
 * used and saved. It guesses only for a new product with no reading yet: after Fill in details, the
 * reading's own pictures are the ones chosen.
 */
export function landPage<F extends { page: ProductPage | null; pictures: ProductPicture[] }>(
  form: F, read: ProductPage, offered: readonly PagePicture[],
  how: { mine: boolean; again: boolean; isNew: boolean; hasReading: boolean },
): F {
  const guesses = how.mine ? !how.again : how.isNew && !how.hasReading;
  const guess = guesses ? firstGuess(offered, form.pictures) : [];
  return { ...form, page: read, pictures: [...form.pictures, ...guess] };
}

/** Whether Get pictures starts the screen over: a product still being added, and a link other than
 *  the one read before. The pictures chosen, the details and the reading were all of that other
 *  page, so none of them is kept. A first link (nothing read before) keeps uploaded pictures; the
 *  same link read again keeps everything; a saved product is never emptied. */
export function startsOver(isNew: boolean, before: string | null, link: string): boolean {
  return isNew && before !== null && before !== link;
}

/** Whether Get pictures is reading the link the product already holds: its pictures were chosen
 *  from once, so they are not ticked a second time (each read stores its own copies). */
export function readAgain(held: ProductPage | null, link: string): boolean {
  return held !== null && held.url === link;
}
