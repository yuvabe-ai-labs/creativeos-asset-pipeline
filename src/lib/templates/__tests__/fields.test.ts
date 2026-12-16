import { describe, it, expect } from "vitest";
import { fieldKeyFor, withFieldKeys, moveItem, typesStillInUse, variablesStillInUse, conceptVariableError, variableFields } from "../fields";
import { skinFields } from "./fixtures";

describe("template field helpers", () => {
  it("makes a key from the name, unique among the taken ones", () => {
    expect(fieldKeyFor("Can't claim", [])).toBe("cant_claim");
    expect(fieldKeyFor("Visible on camera", [])).toBe("visible_on_camera");
    expect(fieldKeyFor("Concern", ["concern"])).toBe("concern_2");
    expect(fieldKeyFor("—", [])).toBe("field");
  });
  it("keeps an existing field's key when it is renamed, and keys new ones without clashing", () => {
    const out = withFieldKeys([{ key: "concern", name: "Skin concern", hint: "", kind: "variable" }, { name: "Concern", hint: "", kind: "variable" }]);
    expect(out.map((f) => f.key)).toEqual(["concern", "concern_2"]);
  });
  it("moves an item and leaves the list alone when the move is out of range", () => {
    expect(moveItem(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
    expect(moveItem(["a", "b"], 0, 5)).toEqual(["a", "b"]);
  });
  it("lists only the variable fields", () => {
    expect(variableFields(skinFields).map((f) => f.key)).toEqual(["concern", "skin_type", "moment_of_use", "visible_on_camera", "who"]);
  });
  it("names the concept that still suits a removed type", () => {
    expect(typesStillInUse(["Serum"], [{ name: "Night routine", productTypes: ["Night cream", "Serum"] }]))
      .toBe("Night routine still suits Serum. Take Serum off the concept first.");
    expect(typesStillInUse(["Toner"], [{ name: "Night routine", productTypes: ["Serum"] }])).toBeNull();
  });
  const who = { key: "who", name: "Who", hint: "", kind: "variable" } as const;
  const concern = { key: "concern", name: "Concern", hint: "", kind: "variable" } as const;
  it("names the concept that still uses a variable that was removed or made fixed", () => {
    const concepts = [{ name: "Mirror talk", variables: [{ key: "who", example: "" }] }];
    expect(variablesStillInUse([who, concern], [concern], concepts)).toBe("Mirror talk still uses Who. Untick Who on the concept first.");
    expect(variablesStillInUse([who], [{ ...who, kind: "fixed" }], concepts)).toBe("Mirror talk still uses Who. Untick Who on the concept first.");
    expect(variablesStillInUse([who, concern], [who], concepts)).toBeNull();
  });
  it("checks a concept's variables against its category and its own beats", () => {
    const skin = { name: "Skin", fields: [who, concern, { key: "what_it_is", name: "What it is", hint: "", kind: "fixed" as const }] };
    const beat = (variables: string[]) => ({ label: "HOOK" as const, shot: "Close-up", at: null, variables });
    expect(conceptVariableError({ variables: [{ key: "who", example: "" }], beats: [beat(["who"])] }, skin)).toBeNull();
    expect(conceptVariableError({ variables: [{ key: "price", example: "" }], beats: [beat([])] }, skin)).toBe("Skin has no variable called price.");
    expect(conceptVariableError({ variables: [{ key: "what_it_is", example: "" }], beats: [beat([])] }, skin)).toBe("What it is is a fixed detail, so a concept can't change it.");
    expect(conceptVariableError({ variables: [{ key: "who", example: "" }], beats: [beat(["concern"])] }, skin)).toBe("The HOOK beat draws on Concern, which this concept doesn't use. Tick Concern or take it off the beat.");
  });
});
