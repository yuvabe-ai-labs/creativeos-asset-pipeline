import { describe, it, expect } from "vitest";
import { fieldKeyFor, withFieldKeys, typesStillInUse, angleFields, emptyBeat } from "../fields";
import { skinFields } from "./fixtures";

describe("template field helpers", () => {
  it("makes a key from the name, unique among the taken ones", () => {
    expect(fieldKeyFor("Can't claim", [])).toBe("cant_claim");
    expect(fieldKeyFor("Visible on camera", [])).toBe("visible_on_camera");
    expect(fieldKeyFor("Concern", ["concern"])).toBe("concern_2");
    expect(fieldKeyFor("—", [])).toBe("field");
  });
  it("keeps an existing detail's key when it is renamed, and keys new ones without clashing", () => {
    const out = withFieldKeys([{ key: "concern", name: "Skin concern", hint: "", changes: true }, { name: "Concern", hint: "", changes: true }]);
    expect(out.map((f) => f.key)).toEqual(["concern", "concern_2"]);
  });
  it("withFieldKeys keeps both ticks", () => expect(withFieldKeys([{ name: "Season", hint: "", changes: true, suggest: true }])[0]).toEqual({ key: "season", name: "Season", hint: "", changes: true, suggest: true }));
  it("angleFields are the ticked details", () => expect(angleFields(skinFields).map((f) => f.key)).toEqual(["concern", "moment_of_use", "who"]));
  it("emptyBeat is a BODY with nothing written", () => {
    expect(emptyBeat()).toEqual({ label: "BODY", at: null, job: "", happens: "", begins: "", camera: "", light: "", framing: "", movement: "", product: "", sample: "" });
  });
  it("names the concept that still suits a removed type", () => {
    expect(typesStillInUse(["Serum"], [{ name: "Night routine", productTypes: ["Night cream", "Serum"] }]))
      .toBe("Night routine still suits Serum. Take Serum off the concept first.");
    expect(typesStillInUse(["Toner"], [{ name: "Night routine", productTypes: ["Serum"] }])).toBeNull();
  });
});
