/** A press of Make it that is answered with a sentence and a status, never a crash. Its own file so
 *  the price and the start can both throw it without importing each other. */
export class ClipRefused extends Error {
  constructor(message: string, readonly status: 400 | 402 | 404 | 409 | 502) {
    super(message);
    this.name = "ClipRefused";
  }
}
