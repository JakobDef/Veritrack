import { describe, expect, it } from "vitest";
import { materialLinks, normalizeMaterialLinks, taskMaterialUrl } from "@/lib/taskMaterials";

describe("task material links", () => {
  it.each([
    "javascript:alert(1)",
    "data:text/html,test",
    "ftp://example.com",
    "//example.com",
    "https://name:password@example.com",
    "https://invalid host",
    "https://",
  ])("rejects %s", (value) => expect(taskMaterialUrl(value)).toBeNull());
  it("combines stored and legacy links without duplicates or surrounding prose", () => {
    expect(
      materialLinks({
        materialLinks: ["https://example.com/audio", "javascript:alert(1)"],
        description:
          "Hörprobe: https://example.com/audio. Zweites Material: https://example.com/video!",
      }),
    ).toEqual(["https://example.com/audio", "https://example.com/video"]);
  });
  it("normalizes typed links and limits the number stored", () => {
    expect(normalizeMaterialLinks([" HTTPS://Example.com "])).toEqual(["https://example.com/"]);
    expect(() =>
      normalizeMaterialLinks(Array.from({ length: 9 }, (_, i) => `https://example.com/${i}`)),
    ).toThrow(/bis zu 8/);
  });
});
