import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { Console, Effect, FileSystem, Path, Schema } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { chromium } from "playwright-core";
import type { Page } from "playwright-core";
import { browserPath } from "../packages/e2e/src/browser.ts";
import outlineTokens from "./brand-outlines.json" with { type: "json" };

const Outline = Schema.Struct({ d: Schema.String, width: Schema.Finite });

const Outlines = Schema.Struct({ word: Outline }).annotate({
  description: '"reeve" in Nunito Bold, as an outline at 100 units per em.',
});

const outlines = Schema.decodeUnknownSync(Outlines)(outlineTokens);

const FOREST = "#0B3A2E";

const PARCHMENT = "#F6F4EB";

interface Lettering {
  readonly d: string;
  readonly left: number;
  readonly right: number;
}

const TOP = -50.1;

const BOTTOM = 1;

const WORD: Lettering = { d: outlines.word.d, left: 6.5, right: 248.5 };

const INITIAL: Lettering = {
  d: outlines.word.d.slice(0, outlines.word.d.indexOf("Z") + 1),
  left: 6.5,
  right: 39.1,
};

const SMALLEST_WORD = 128;

const svg = (width: number, height: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">\n${body}\n</svg>\n`;

const lettered = (
  color: string,
  { d, left, right }: Lettering,
  at: { readonly x: number; readonly y: number; readonly scale: number },
) =>
  `<path fill="${color}" transform="translate(${at.x} ${at.y}) scale(${at.scale}) translate(${-(left + right) / 2} ${-(TOP + BOTTOM) / 2})" d="${d}"/>`;

const centered = (pixels: number, share: number) =>
  pixels < SMALLEST_WORD
    ? lettered(FOREST, INITIAL, { x: 512, y: 512, scale: 12 * share })
    : lettered(FOREST, WORD, { x: 512, y: 512, scale: 3.2 * share });

const icon = (pixels: number) =>
  svg(
    1024,
    1024,
    `<rect width="1024" height="1024" rx="229" fill="${PARCHMENT}"/>
${centered(pixels, 1)}`,
  );

const macIcon = (pixels: number) =>
  svg(
    1024,
    1024,
    `<defs><filter id="shadow" x="-10%" y="-10%" width="120%" height="125%"><feDropShadow dx="0" dy="12" stdDeviation="14" flood-color="#000" flood-opacity="0.28"/></filter></defs>
<rect x="100" y="100" width="824" height="824" rx="185" fill="${PARCHMENT}" filter="url(#shadow)"/>
${centered(pixels, 0.81)}`,
  );

const maskable = (pixels: number) =>
  svg(
    1024,
    1024,
    `<rect width="1024" height="1024" fill="${PARCHMENT}"/>
${centered(pixels, 0.85)}`,
  );

const LOGO_SCALE = 5;

const logo = (color: string) => {
  const width = Math.ceil((WORD.right - WORD.left) * LOGO_SCALE);
  const height = Math.ceil((BOTTOM - TOP) * LOGO_SCALE);
  return svg(
    width,
    height,
    lettered(color, WORD, { x: width / 2, y: height / 2, scale: LOGO_SCALE }),
  );
};

const ico = (images: readonly { size: number; png: Uint8Array }[]): Uint8Array => {
  const header = Buffer.alloc(6 + images.length * 16);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  for (const [index, { size, png }] of images.entries()) {
    const entry = 6 + index * 16;
    header.writeUInt8(size % 256, entry);
    header.writeUInt8(size % 256, entry + 1);
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(png.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += png.length;
  }
  return Buffer.concat([header, ...images.map((image) => image.png)]);
};

class BrandStepFailed extends Schema.TaggedError<BrandStepFailed>()("BrandStepFailed", {
  step: Schema.String,
  cause: Schema.Defect(),
}) {
  override get message(): string {
    return `Generating the brand failed to ${this.step}`;
  }
}

const SIZE = /width="\d+" height="\d+"/u;

const drawn = ({ size, source }: { readonly size: number; readonly source: string }) => {
  const image = new Image(size, size);
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`;

  return image.decode().then(() => {
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    canvas.getContext("2d")?.drawImage(image, 0, 0, size, size);

    return canvas.toDataURL("image/png");
  });
};

const render = (page: Page, source: string, size: number) =>
  Effect.tryPromise({
    try: () =>
      page.evaluate(drawn, {
        size,
        source: source.replace(SIZE, `width="${size}" height="${size}"`),
      }),
    catch: (cause) => new BrandStepFailed({ step: "render a PNG", cause }),
  }).pipe(Effect.map((url) => Buffer.from(url.slice(url.indexOf(",") + 1), "base64")));

const generateBrand = Effect.gen(function* generateBrand() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const root = path.resolve(import.meta.dirname, "..");
  const web = path.join(root, "apps/web/public");
  const desktop = path.join(root, "apps/desktop/build");

  const run = (program: string, args: readonly string[]) =>
    spawner
      .exitCode(ChildProcess.make(program, args))
      .pipe(
        Effect.flatMap((status) =>
          status === 0
            ? Effect.void
            : Effect.fail(
                new BrandStepFailed({ step: `run ${program}`, cause: `exit code ${status}` }),
              ),
        ),
      );

  const svgs = new Map([
    ["docs/logo-light.svg", logo(FOREST)],
    ["docs/logo-dark.svg", logo(PARCHMENT)],
    ["apps/web/public/favicon.svg", icon(32)],
  ]);

  for (const [file, source] of svgs) {
    yield* fs.writeFileString(path.join(root, file), source);
  }

  const executablePath = yield* browserPath();
  const browser = yield* Effect.acquireRelease(
    Effect.tryPromise({
      try: () => chromium.launch({ executablePath }),
      catch: (cause) => new BrandStepFailed({ step: "launch Chromium", cause }),
    }),
    (launched) => Effect.promise(() => launched.close()),
  );

  const page = yield* Effect.tryPromise({
    try: () => browser.newPage(),
    catch: (cause) => new BrandStepFailed({ step: "open a page", cause }),
  });

  const writePng = (file: string, source: string, size: number) =>
    render(page, source, size).pipe(Effect.flatMap((bytes) => fs.writeFile(file, bytes)));

  const small = yield* Effect.forEach([16, 32, 48], (size) =>
    render(page, icon(size), size).pipe(Effect.map((png) => ({ size, png }))),
  );
  yield* fs.writeFile(path.join(web, "favicon.ico"), ico(small));
  yield* writePng(path.join(web, "favicon-16.png"), icon(16), 16);
  yield* writePng(path.join(web, "favicon-32.png"), icon(32), 32);
  yield* writePng(path.join(web, "apple-touch-icon.png"), maskable(180), 180);
  yield* writePng(path.join(web, "icon-192.png"), icon(192), 192);
  yield* writePng(path.join(web, "icon-512.png"), icon(512), 512);
  yield* writePng(path.join(web, "icon-maskable-512.png"), maskable(512), 512);
  yield* writePng(path.join(desktop, "icon.png"), macIcon(1024), 1024);
  const iconset = path.join(
    yield* fs.makeTempDirectoryScoped({ prefix: "reeve-iconset-" }),
    "icon.iconset",
  );
  yield* fs.makeDirectory(iconset);
  for (const size of [16, 32, 128, 256, 512]) {
    yield* writePng(path.join(iconset, `icon_${size}x${size}.png`), macIcon(size), size);
    yield* writePng(path.join(iconset, `icon_${size}x${size}@2x.png`), macIcon(size * 2), size * 2);
  }
  yield* run("iconutil", ["-c", "icns", iconset, "-o", path.join(desktop, "icon.icns")]);
  yield* Console.log("Wrote the logos to docs, and the icons to apps/web and apps/desktop/build");
});

NodeRuntime.runMain(generateBrand.pipe(Effect.scoped, Effect.provide(NodeServices.layer)));
