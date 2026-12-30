// The two ways a finish stops for good (D730). Anything else that goes wrong is tried once more.

/** A failure that must not be tried again: the speech service answered, and may have billed (rule 12). */
export class FinalFinishFailure extends Error {
  constructor(detail: string) {
    super(detail);
    this.name = "FinalFinishFailure";
  }
}

/** HyperFrames is not installed where this is running: a laptop's `trigger dev`. It is in the deployed worker's image only. */
export class FinishNotHere extends Error {
  constructor() {
    super("HyperFrames is not installed here: a reel is finished on the deployed worker only, not on a laptop's trigger dev");
    this.name = "FinishNotHere";
  }
}
