import { describe, it, expect } from "vitest";
import { isPinterestHost, parsePinUrl } from "../pin";

describe("parsePinUrl", () => {
  it("accepts public pin links only", () => {
    for (const ok of ["https://www.pinterest.com/pin/1085156472747837666/", "https://in.pinterest.com/pin/1085156472747837666/", "https://pinterest.co.uk/pin/123/", "https://pin.it/4AbCdEf", "https://www.pinterest.com.au/pin/123/"])
      expect(parsePinUrl(ok)).not.toBeNull();
    for (const bad of ["", "not a link", "http://www.pinterest.com/pin/1/", "https://www.pinterest.com/someone/board/", "https://pinterest.com.evil.example/pin/1/",
      "https://example.com/pin/1/", "https://localhost/pin/1/", "https://169.254.169.254/pin/1/", "https://user:pw@www.pinterest.com/pin/1/",
      "https://pinterest.evil.com/pin/1/", "https://pinterest.com.evil/pin/1/", "https://x.pinterest.attacker.io/pin/1/", "https://www.pinterest.com:8443/pin/1/", "https://evilpinterest.com/pin/1/", "https://sub.pin.it/abc"])
      expect(parsePinUrl(bad)).toBeNull();
  });
  it("checks a host on its own", () => {
    for (const h of ["pin.it", "in.pinterest.com", "pinterest.co.uk"]) expect(isPinterestHost(h)).toBe(true);
    for (const h of ["pinterest.evil.com", "evilpinterest.com", "localhost"]) expect(isPinterestHost(h)).toBe(false);
  });
});
