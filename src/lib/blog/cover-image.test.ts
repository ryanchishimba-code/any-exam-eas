import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { sizedCoverSrc } from "./cover-src";
import { coverResizeWidth, resizeCoverToWebp } from "./cover-image";

describe("coverResizeWidth", () => {
  it("clamps display widths into the range the page requests", () => {
    expect(coverResizeWidth(null)).toBeNull();
    expect(coverResizeWidth("nope")).toBeNull();
    expect(coverResizeWidth("100")).toBe(320);
    expect(coverResizeWidth("800")).toBe(800);
    expect(coverResizeWidth("4000")).toBe(1200);
  });
});

describe("sizedCoverSrc", () => {
  it("adds a width only for the cover route", () => {
    expect(sizedCoverSrc("/api/blog/why/cover", 800)).toBe("/api/blog/why/cover?w=800");
    expect(sizedCoverSrc("/api/blog/why/cover?v=1", 480)).toBe("/api/blog/why/cover?v=1&w=480");
    expect(sizedCoverSrc("https://cdn.example/a.jpg", 800)).toBe("https://cdn.example/a.jpg");
    expect(sizedCoverSrc(null, 800)).toBeNull();
  });
});

describe("resizeCoverToWebp", () => {
  it("returns a smaller webp than the source jpeg", async () => {
    const jpeg = await sharp({
      create: { width: 1168, height: 784, channels: 3, background: { r: 20, g: 90, b: 80 } },
    })
      .jpeg()
      .toBuffer();
    const resized = await resizeCoverToWebp(jpeg, 480);
    expect(resized?.contentType).toBe("image/webp");
    expect(resized && resized.body.length).toBeLessThan(jpeg.length);
    const meta = await sharp(resized!.body).metadata();
    expect(meta.width).toBe(480);
    expect(meta.format).toBe("webp");
  });
});
