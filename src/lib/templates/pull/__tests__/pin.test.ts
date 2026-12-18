import { describe, it, expect } from "vitest";
import { parsePinUrl } from "../pin";

describe("parsePinUrl", () => {
  it("accepts public pin links only", () => {
    for (const ok of ["https://www.pinterest.com/pin/1085156472747837666/", "https://in.pinterest.com/pin/1085156472747837666/", "https://pinterest.co.uk/pin/123/", "https://pin.it/4AbCdEf"])
      expect(parsePinUrl(ok)).not.toBeNull();
    for (const bad of ["", "not a link", "http://www.pinterest.com/pin/1/", "https://www.pinterest.com/someone/board/", "https://pinterest.com.evil.example/pin/1/",
      "https://example.com/pin/1/", "https://localhost/pin/1/", "https://169.254.169.254/pin/1/", "https://user:pw@www.pinterest.com/pin/1/"])
      expect(parsePinUrl(bad)).toBeNull();
  });
});
