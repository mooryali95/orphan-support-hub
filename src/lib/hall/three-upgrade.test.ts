import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(__dirname, "../../..");
const read = (p: string) => readFileSync(resolve(root, p), "utf8");
const pkg = JSON.parse(read("package.json"));
const deps = { ...pkg.dependencies, ...pkg.devDependencies } as Record<string, string>;
const HALL = [
  "src/components/hall/hall-scene.js",
  "src/components/hall/architecture.js",
  "src/components/hall/mark3d.js",
];

describe("three.js stack upgrade", () => {
  it("pins the 3D stack exactly, with types matching the runtime", () => {
    for (const name of ["three", "@types/three", "postprocessing", "camera-controls", "n8ao"]) {
      expect(deps[name], name).toMatch(/^\d+\.\d+\.\d+$/);
    }
    expect(deps["@types/three"]).toBe(deps["three"]!);
    expect(Number(deps["three"]!.split(".")[1])).toBeGreaterThanOrEqual(187);
  });

  it("keeps postprocessing within its declared three peer range", () => {
    const peer = JSON.parse(read("node_modules/postprocessing/package.json")).peerDependencies
      .three as string;
    const [lo = NaN, hi = NaN] = (peer.match(/0\.(\d+)\.0/g) ?? []).map((v) =>
      Number(v.split(".")[1]),
    );
    const minor = Number(deps["three"]!.split(".")[1]);
    expect(minor).toBeGreaterThanOrEqual(lo);
    expect(minor).toBeLessThan(hi);
  });

  it("imports addons by their public path and avoids APIs that warn in r187", () => {
    for (const file of HALL) {
      const src = read(file);
      expect(src, file).not.toMatch(/three\/examples\/jsm/);
      expect(src, file).not.toMatch(/new THREE\.Clock\(/);
      expect(src, file).not.toMatch(/outputEncoding|useLegacyLights|sRGBEncoding|LinearEncoding/);
      expect(src, file).not.toMatch(/WebGLMultipleRenderTargets|mergeBufferGeometries/);
      expect(src, file).not.toMatch(/PCFSoftShadowMap/);
    }
  });

  it("marks every colour canvas texture as sRGB (the soft mask is white alpha only)", () => {
    const src = read("src/components/hall/hall-scene.js");
    const names = [...src.matchAll(/const (\w+) = new THREE\.CanvasTexture/g)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(0);
    for (const n of names.filter((n) => n !== "soft")) {
      expect(src, n).toMatch(new RegExp(`${n}\\.colorSpace = THREE\\.SRGBColorSpace`));
    }
  });
});
