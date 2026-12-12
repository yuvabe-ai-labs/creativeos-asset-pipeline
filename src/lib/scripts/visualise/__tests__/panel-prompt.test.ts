import { describe, it, expect } from "vitest";
import { drawsAsGrid, isGraphicShot, isSheetPrompt, mentionsBackAgain, PANEL_BACK_CLAUSE, PANEL_GRAPHIC_CLAUSE, panelFrames, shotPictures, mentionsGraphic, mentionsScreen, PANEL_NOBODY_CLAUSE, panelGridClause, sequenceSteps, shotMoments } from "../panel-prompt";

// D463 — Reel 32 (staging): a shot whose action has several moments is drawn as a 2 by 2 sheet.
// D470 — checked against every brand's scripts on staging, not one reel's: the shots below are theirs.
describe("a storyboard sheet for a shot with several moments", () => {
  const CAST = ["Anjali", "Hemant"];

  it("counts each action after its doer, and each one that continues the doer's sentence", () => {
    expect(shotMoments({ visual: "Evening at home. Anjali holds up the pack and asks a question. Hemant takes it from her and reads the label." }, CAST)).toBe(4);
    expect(shotMoments({ visual: "He flips the printed study page and points at the journal name." })).toBe(2);
  });

  it("does not count an article, a camera move or a thing as a doer", () => {
    expect(shotMoments({ visual: "Hemant smiles. The plates are the same as always." }, CAST)).toBe(1);
    expect(shotMoments({ visual: "Pan across the festive living room. Camera tilts down to the sandals." }, ["Shashi"])).toBe(0);
    expect(shotMoments({ visual: "Sliced onions sizzling in oil. Walking shots on the street. Different angles showing the design." })).toBe(0);
  });

  it("knows the script's own cast however the shot writes them", () => {
    expect(drawsAsGrid({ visual: "LEAD hands the box to the mother. Mother opens it." }, ["Lead", "Mother"])).toBe(true);
  });

  it("draws one frame for a single action", () => {
    expect(drawsAsGrid({ visual: "Hemant and Anjali at the table. He gives her a quiet nod." }, CAST)).toBe(false);
    expect(drawsAsGrid({ visual: "Pack on the table." })).toBe(false);
  });

  it("draws one frame for each of one person's actions (D632)", () => {
    expect(panelFrames({ visual: "Shobha lifts the lid of the batter bowl and smiles at camera." }, ["Shobha"])).toBe(2);
    expect(panelFrames({ visual: "Rajan holds up the pack and reads the back label, nodding." }, ["Rajan"])).toBe(2);
    expect(panelFrames({ visual: "Mother smiles as she opens a delivery box on the kitchen counter." }, ["Mother", "Son"])).toBe(2);
  });

  it("draws a sheet when the action passes between people or runs three or more steps", () => {
    expect(drawsAsGrid({ visual: "Anjali puts chapatis on the table. Hemant smiles." }, CAST)).toBe(true);
    expect(drawsAsGrid({ visual: "She applies her favourite shade, puts on her earrings, and admires her finished makeup." }, ["Lead"])).toBe(true);
  });

  it("asks for the frames in order, in the reel's aspect, with no numbers or arrows", () => {
    const clause = panelGridClause("9:16");
    expect(clause).toContain("four frames of this one shot in a 2 by 2 grid, read left to right, top to bottom");
    expect(clause).toContain("Each frame is 9:16");
    expect(clause).toContain("No numbers, arrows or notes.");
  });
});

describe("what the edit lays over a shot (D470)", () => {
  it("finds a logo, a tagline, a card, on-screen text or a split screen", () => {
    for (const visual of [
      "Final full-length portrait of the Lead. The brand logo and tagline elegantly appear on screen.",
      "Hold on the claim card over the pack.",
      "Quick transitions showing her applying each shade, with the shade name appearing on screen.",
      "Split screen: she zips up the school bag on the left, a review on the right.",
      "orange end card with the logo.",
    ]) expect(mentionsGraphic({ visual })).toBe(true);
  });

  it("leaves a real card, a logo printed on the pack and a note that there is none", () => {
    for (const visual of [
      "He taps his debit card on the reader.",
      "She taps the claim line on the pack.",
      "She holds up the snack pack, tapping the front logo.",
      "Neha places a diya by the door, then turns to camera. No logo on screen.",
    ]) expect(mentionsGraphic({ visual })).toBe(false);
  });
});

describe("a screen in the shot (D470)", () => {
  it("finds a phone, laptop or app screen, but not 'on screen' as a place in the frame", () => {
    expect(mentionsScreen({ visual: "Close-up on Papa's phone screen. A notification chime sounds." })).toBe(true);
    expect(mentionsScreen({ visual: "A gift box on a bed, a phone beside it showing the website." })).toBe(true);
    expect(mentionsScreen({ visual: "LEAD is back on screen, checking off items on her fingers." })).toBe(false);
    expect(mentionsScreen({ visual: "Aarti hands a mug off-screen to a family member." })).toBe(false);
  });
});

// D624 — Reel 42 (dev): a montage and a list of steps with no person doing them were drawn as one still.
describe("montages and steps in order are drawn as a sheet (D624)", () => {
  it("draws a montage, arrowed steps and a list closed by then as a sheet", () => {
    expect(drawsAsGrid({ visual: "Quick montage of roti, dosa and an everyday Indian meal." }, ["James"])).toBe(true);
    expect(drawsAsGrid({ visual: "One tablespoon added to atta and batter, mixing, then roti and dosa cooking." }, ["James"])).toBe(true);
    expect(drawsAsGrid({ visual: "James on camera → quick clinical-study visual → 90-day graphic." }, ["James"])).toBe(true);
    expect(sequenceSteps({ visual: "One tablespoon added to atta and batter, mixing, then roti and dosa cooking." })).toBe(3);
    expect(sequenceSteps({ visual: "A → B" })).toBe(2);
  });
  it("keeps a plain list, a single action and a short then as one frame", () => {
    expect(drawsAsGrid({ visual: "Pack, jackfruit and a spoon on the counter." })).toBe(false);
    expect(drawsAsGrid({ visual: "James speaks to camera, holding the pack." }, ["James"])).toBe(false);
    expect(sequenceSteps({ visual: "She smiles and waves." })).toBe(0);
  });
  it("counts two steps joined by then (D632)", () => {
    expect(sequenceSteps({ visual: "She smiles, then waves." })).toBe(2);
  });
  it("tells the sheet to show the montage's pictures or the next step in each frame", () => {
    expect(panelGridClause("9:16")).toContain("A montage gives each frame one of its pictures");
  });
});

describe("hands with nobody on screen (D624)", () => {
  it("makes them one unseen person's two hands, from the near side", () => {
    expect(PANEL_NOBODY_CLAUSE).toContain("at most two hands");
    expect(PANEL_NOBODY_CLAUSE).toContain("Never a third hand");
  });
});

describe("a cut inside a shot is another picture (D632)", () => {
  it("counts each cut after the first picture, and not a cut from the shot before", () => {
    expect(shotPictures({ visual: "Cut to rice and rotis on steel plates, then back to James." })).toBe(2);
    expect(shotPictures({ visual: "James back at the counter. Cut to a family table, hands passing dishes." })).toBe(2);
    expect(shotPictures({ visual: "Cut to the pack on the shelf." })).toBe(1);
    expect(shotPictures({ visual: "James back to camera, softer tone." })).toBe(1);
  });

  it("draws as many frames as the shot has pictures, up to four", () => {
    expect(panelFrames({ visual: "James back at the counter. Cut to a family table, hands passing dishes." }, ["James"])).toBe(2);
    expect(panelFrames({ visual: "A at the door. Cut to B. Cut to C. Cut to D. Cut to E." })).toBe(4);
    expect(panelFrames({ visual: "Quick montage of three dishes." })).toBe(4);
  });

  it("lays two or three frames along the panel's long side, and marks the prompt as a sheet", () => {
    const tall = panelGridClause("9:16", 2);
    expect(tall).toContain("two frames of this one shot stacked in one column, read top to bottom");
    expect(tall).toContain("fills its band edge to edge");
    expect(panelGridClause("16:9", 3)).toContain("three frames of this one shot side by side in one row");
    expect(isSheetPrompt(tall)).toBe(true);
    expect(isSheetPrompt("A single frame of the shot.")).toBe(false);
  });
});

describe("graphic shots and 'back' (D633)", () => {
  const shot = (visual: string, onScreen: string[] = [], products: string[] = []) => ({ visual, onScreen, products });
  it("makes a shot with nobody and no product that names a card or chart a graphic", () => {
    expect(isGraphicShot(shot("Study card with simple text and the journal name. Hold for 3 seconds."))).toBe(true);
    expect(isGraphicShot(shot("A quick clinical-study visual and a 90-day graphic on a clean background."))).toBe(true);
    expect(isGraphicShot(shot("The founder back to camera. Disclaimer card appears.", ["lead"]))).toBe(false);
    expect(isGraphicShot(shot("Pack beside the claim card.", [], ["p1"]))).toBe(false);
    expect(isGraphicShot(shot("Pack shot.", [], ["p1"]))).toBe(false);
    expect(PANEL_GRAPHIC_CLAUSE).toContain("No words, letters, numbers or logos anywhere");
  });
  it("reads 'back to camera' as in frame again, never the person's back", () => {
    expect(mentionsBackAgain({ visual: "The founder back to camera, softer tone." })).toBe(true);
    expect(mentionsBackAgain({ visual: "She is back at the counter." })).toBe(true);
    expect(mentionsBackAgain({ visual: "She turns her back on the room." })).toBe(false);
    expect(PANEL_BACK_CLAUSE).toContain("Never draw their back");
  });
});
