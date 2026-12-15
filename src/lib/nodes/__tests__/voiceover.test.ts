import { describe, it, expect } from "vitest";
import { voiceoverMappingIssue, renderVoiceover, joinVoLines, multishotVoiceover, foldMultishotVoiceover, secondsToSay, describeVoLineForWriter, linesTooLong } from "../voiceover";
import { soundDesignClause } from "@/lib/video-gen/compose-omni-prompt";
import type { ReelScript } from "../reel-script";

const script = (voiceover: string, lines: string[][] | null): ReelScript => ({
  voiceover,
  visual_script: {
    shots: (lines ?? [[], []]).map((l, i) => ({
      description: `shot ${i}`,
      ...(lines ? { voiceover: l.map((text) => ({ text, speaker: "narrator" })) } : {}),
    })),
  },
});

describe("voiceoverMappingIssue", () => {
  it("is null when the mapped lines reproduce the reel VO (timecodes and labels ignored)", () => {
    expect(
      voiceoverMappingIssue(
        script('VO (0-2s): "Every day takes you somewhere." 4-8s: "To work." "To chill."', [
          ["Every day takes you somewhere."],
          ["To work.", "To chill."],
        ]),
      ),
    ).toBeNull();
  });

  it("flags a dropped line", () => {
    expect(
      voiceoverMappingIssue(script("Every day takes you somewhere. To work. Step out different.", [
        ["Every day takes you somewhere."],
        ["To work."],
      ])),
    ).toBe("VO mapping dropped or changed a line — re-parse or edit the shot lines.");
  });

  it("flags a changed line", () => {
    expect(
      voiceoverMappingIssue(script("Every day takes you somewhere.", [["Every day takes you anywhere."], []])),
    ).toBe("VO mapping dropped or changed a line — re-parse or edit the shot lines.");
  });

  it("is null for a script with no voiceover and no mapped lines", () => {
    expect(voiceoverMappingIssue(script("None. Let the product carry it.", [[], []]))).toBeNull();
    expect(voiceoverMappingIssue(script("", [[], []]))).toBeNull();
  });

  it("flags lines mapped onto a script that says there is no voiceover", () => {
    expect(voiceoverMappingIssue(script("No voiceover", [["Hello."], []]))).toBe(
      "VO mapping dropped or changed a line — re-parse or edit the shot lines.",
    );
  });

  it("is null for an old parse with no per-shot voiceover key", () => {
    expect(voiceoverMappingIssue(script("Every day takes you somewhere.", null))).toBeNull();
  });

  it("is null for a null script", () => {
    expect(voiceoverMappingIssue(null)).toBeNull();
  });

  it("flags a changed word even when it's a prefix of the reel word (whole-word match)", () => {
    expect(
      voiceoverMappingIssue(script("Come to workshop now.", [["Come to work"], []])),
    ).toBe("VO mapping dropped or changed a line — re-parse or edit the shot lines.");
  });

  it("is null for a bare numeric range that isn't a timecode", () => {
    expect(
      voiceoverMappingIssue(
        script("Save 20-30% this week only.", [["Save 20-30% this week only."], []]),
      ),
    ).toBeNull();
  });

  it("is null when a descriptive label surrounds a quoted line", () => {
    expect(
      voiceoverMappingIssue(
        script(
          'Voiceover, off-screen male narrator, warm and unhurried: at 0-2s "Every day takes you somewhere."',
          [["Every day takes you somewhere."], []],
        ),
      ),
    ).toBeNull();
  });

  it("is null when curly quotes in the reel match straight quotes in the mapped line", () => {
    expect(
      voiceoverMappingIssue(
        script("Don’t stop, you’re almost there.", [
          ["Don't stop, you're almost there."],
          [],
        ]),
      ),
    ).toBeNull();
  });

  it("flags a dropped quoted line even when another quoted line on the same reel is mapped", () => {
    expect(
      voiceoverMappingIssue(
        script('VO: "Every day takes you somewhere." then "To work."', [
          ["Every day takes you somewhere."],
          [],
        ]),
      ),
    ).toBe("VO mapping dropped or changed a line — re-parse or edit the shot lines.");
  });

  it("flags plain sentences dropped outside a reel's only quoted span", () => {
    expect(
      voiceoverMappingIssue(
        script('"Every day takes you somewhere." To work. To chill.', [
          ["Every day takes you somewhere."],
          [],
        ]),
      ),
    ).toBe("VO mapping dropped or changed a line — re-parse or edit the shot lines.");
  });

  it("is null when the plain sentences outside the quote are also mapped", () => {
    expect(
      voiceoverMappingIssue(
        script('"Every day takes you somewhere." To work. To chill.', [
          ["Every day takes you somewhere."],
          ["To work.", "To chill."],
        ]),
      ),
    ).toBeNull();
  });

  it("is null for Chupps-style labels around several quotes, all lines mapped", () => {
    expect(
      voiceoverMappingIssue(
        script(
          'Voiceover, off-screen male narrator, warm neutral Indian English, unhurried and low-key confident, not an announcer: at 0-2s "Every day takes you somewhere." Then one short beat per cut from 4s: "To work." "To chill."',
          [["Every day takes you somewhere."], ["To work.", "To chill."]],
        ),
      ),
    ).toBeNull();
  });

  it("is null for MM:SS timecodes in unquoted prose", () => {
    expect(
      voiceoverMappingIssue(
        script(
          "0:00.4 – 0:02.4 Every day takes you somewhere. 0:04.0 – 0:08.0 To work. To chill.",
          [["Every day takes you somewhere."], ["To work.", "To chill."]],
        ),
      ),
    ).toBeNull();
  });

  it("flags a dropped sentence outside the quote even though it contains a colon", () => {
    expect(
      voiceoverMappingIssue(
        script(
          '"Hook line." This is a long meaningful sentence that was dropped entirely: ok.',
          [["Hook line."], []],
        ),
      ),
    ).toBe("VO mapping dropped or changed a line — re-parse or edit the shot lines.");
  });

  it("flags a ratio colon in trailing prose that isn't a quote label", () => {
    expect(
      voiceoverMappingIssue(script('"Intro line." Ratio: 3:1 test.', [["Intro line."], []])),
    ).toBe("VO mapping dropped or changed a line — re-parse or edit the shot lines.");
  });

  it("is null for a trailing bracketed production note", () => {
    expect(
      voiceoverMappingIssue(script('"To chill." (Music ducks under the line.)', [["To chill."]])),
    ).toBeNull();
  });

  it("is null for Chupps-style labels ending in colon + at + timecode before each quote", () => {
    expect(
      voiceoverMappingIssue(
        script(
          'Voiceover, off-screen male narrator, warm neutral Indian English, unhurried and low-key confident, not an announcer: at 0-2s "Every day takes you somewhere." Then one short beat per cut from 4s: "To work." "To chill."',
          [["Every day takes you somewhere."], ["To work.", "To chill."]],
        ),
      ),
    ).toBeNull();
  });

  it("is null for a connective word between two quotes", () => {
    expect(
      voiceoverMappingIssue(
        script('VO: "Every day takes you somewhere." then "To work."', [
          ["Every day takes you somewhere."],
          ["To work."],
        ]),
      ),
    ).toBeNull();
  });

  it("is null for a bracketed note between two quotes", () => {
    expect(
      voiceoverMappingIssue(
        script('"Hello there." [beat] "Welcome back."', [["Hello there."], ["Welcome back."]]),
      ),
    ).toBeNull();
  });
});

describe("renderVoiceover", () => {
  it("renders a narrator line", () => {
    expect(renderVoiceover([{ text: "Part of my cooking now.", speaker: "narrator" }])).toBe(
      'Voiceover, off-screen: "Part of my cooking now."',
    );
  });

  it("names an on-screen speaker", () => {
    expect(renderVoiceover([{ text: "Try it.", speaker: "Riya" }])).toBe('Riya says on camera: "Try it."');
  });

  it("puts a stated delivery in parentheses and a non-English language after it", () => {
    expect(
      renderVoiceover([
        { text: "Sollunga.", speaker: "narrator", delivery: "warm, unhurried", language: "Tamil" },
      ]),
    ).toBe('Voiceover, off-screen (warm, unhurried) in Tamil: "Sollunga."');
  });

  it("treats empty strings from strict-mode output as absent, and English as unremarkable", () => {
    expect(
      renderVoiceover([{ text: "Hello.", speaker: "narrator", delivery: "", language: "English" }]),
    ).toBe('Voiceover, off-screen: "Hello."');
  });

  it("joins several lines in order with one space", () => {
    expect(
      renderVoiceover([
        { text: "First.", speaker: "narrator" },
        { text: "Second.", speaker: "Riya" },
      ]),
    ).toBe('Voiceover, off-screen: "First." Riya says on camera: "Second."');
  });

  it("is empty for no lines, an empty list, or blank text", () => {
    expect(renderVoiceover(undefined)).toBe("");
    expect(renderVoiceover([])).toBe("");
    expect(renderVoiceover([{ text: "   ", speaker: "narrator" }])).toBe("");
  });
});

describe("joinVoLines", () => {
  it("joins every shot's lines in order, text only", () => {
    expect(
      joinVoLines([
        { description: "a", voiceover: [{ text: "First.", speaker: "narrator" }] },
        { description: "b", voiceover: [] },
        { description: "c", voiceover: [{ text: "Second.", speaker: "Riya" }] },
      ]),
    ).toBe("First. Second.");
  });

  it("is empty when no shot has a line", () => {
    expect(joinVoLines([{ description: "a" }, { description: "b", voiceover: [] }])).toBe("");
  });

  it("keeps a rewritten reel copy in step with the lines it came from", () => {
    const shots = [{ description: "a", voiceover: [{ text: "Edited line.", speaker: "narrator" }] }];
    expect(
      voiceoverMappingIssue({ voiceover: joinVoLines(shots), visual_script: { shots } }),
    ).toBeNull();
  });
});

describe("multishotVoiceover / foldMultishotVoiceover, off-screen (D307)", () => {
  const line = (text: string, speaker = "narrator") => ({ text, speaker });

  it("is the sequence's lines, then any left on cuts by an older node, cut by cut", () => {
    const data = {
      sequenceVoiceover: [line("Made by hand.")],
      cuts: [
        { id: "a", text: "", seconds: 2, voiceover: [line("One.", "creator")] },
        { id: "b", text: "", seconds: 2 },
        { id: "c", text: "", seconds: 2, voiceover: [line("Two.", "creator")] },
      ],
    };
    expect(multishotVoiceover(data)?.map((l) => l.text)).toEqual(["Made by hand.", "One.", "Two."]);
  });

  it("is undefined when nothing is spoken anywhere", () => {
    expect(multishotVoiceover({ cuts: [{ id: "a", text: "", seconds: 2 }] })).toBeUndefined();
    expect(multishotVoiceover({})).toBeUndefined();
  });

  it("folds cut lines into the sequence and takes them off the cuts", () => {
    const folded = foldMultishotVoiceover({
      cuts: [{ id: "a", text: "x", seconds: 2, voiceover: [line("One.", "creator")] }],
    });
    expect(folded.sequenceVoiceover?.map((l) => l.text)).toEqual(["One."]);
    expect(folded.cuts?.[0]).toEqual({ id: "a", text: "x", seconds: 2 });
  });

  it("leaves data with nothing on its cuts as it is", () => {
    const data = { cuts: [{ id: "a", text: "x", seconds: 2 }], sequenceVoiceover: [line("Hi.")] };
    expect(foldMultishotVoiceover(data)).toBe(data);
  });
});

// D474 — a line longer than the clip is cut off at its end; the card warns from this estimate.
describe("secondsToSay", () => {
  it("takes what the lines need to say by the script's speaking rule (D642)", () => {
    expect(secondsToSay([{ text: "A touch of glow for my everyday", speaker: "narrator" }])).toBe(5);
    // Reel 45's outro: "Jackfruit365" is said as four words, so the line needs 6 s, not 4.
    expect(secondsToSay([{ text: "Jackfruit365 Green Jackfruit Flour. Available on Amazon.", speaker: "James" }])).toBe(6);
    expect(linesTooLong([{ text: "Jackfruit365 Green Jackfruit Flour. Available on Amazon.", speaker: "James" }], 4)).toBe(true);
    expect(linesTooLong([{ text: "Jackfruit365 Green Jackfruit Flour. Available on Amazon.", speaker: "James" }], 6)).toBe(false);
  });

  it("is zero with no words", () => {
    expect(secondsToSay(undefined)).toBe(0);
    expect(secondsToSay([{ text: "  ", speaker: "narrator" }])).toBe(0);
  });
});

describe("off-screen named speaker (D629)", () => {
  const line = { text: "It isn't easy.", speaker: "James", offScreen: true as const };
  it("renders the line as their voice, off-screen", () => {
    expect(renderVoiceover([line])).toBe(`James's voice, off-screen: "It isn't easy."`);
  });
  it("tells the writer they are heard, never shown", () => {
    expect(describeVoLineForWriter(line)).toBe(`James (off-screen, a voice over these shots; never show them): "It isn't easy."`);
  });
  it("gets the voiceover sound rule, so nobody on screen speaks", () => {
    const clause = soundDesignClause(`Spoken over the whole sequence: ${renderVoiceover([line])}`);
    expect(clause).toContain("Nobody on screen speaks");
    expect(clause).not.toContain("on camera");
  });
});
