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

const MARK_WIDTH = 632;

const MARK_HEIGHT = 584;

const markStrokes = (
  color: string,
  stem = 224.5,
) => `<g fill="none" stroke="${color}" stroke-linejoin="miter">
<path stroke-width="26" d="M${stem} 13H13V571H${stem}ZM${stem} 13H406.5A167.5 167.5 0 0 1 406.5 348H${stem}M305 348L465.6 571H606L445 348"/>
<path stroke-width="18" stroke-linecap="butt" d="M13 124.6H${stem}M13 236.2H${stem}M13 348H${stem}M13 459.4H${stem}"/>
<path stroke-width="18" stroke-linecap="round" d="M${stem} 124.6H456M${stem} 236.2H456"/>
</g>`;

const ROW = 111.6;

const placedMark = (
  color: string,
  at: { x: number; y: number; scale: number },
  pixels?: number,
) => {
  const pixel = (pixels ?? 1024) / 1024;

  const placed = (x: number, y: number, scale: number, stem?: number) =>
    `<g transform="translate(${x} ${y}) scale(${scale})">${markStrokes(color, stem)}</g>`;

  if (pixels === undefined || at.scale * ROW * pixel >= 8) {
    return placed(at.x, at.y, at.scale);
  }

  const scale = Math.ceil(at.scale * ROW * pixel) / (ROW * pixel);
  const onPixel = (value: number) => (Math.floor(value * pixel) + 0.5) / pixel;

  const origin = (start: number, length: number) =>
    onPixel(start + (length / 2) * (at.scale - scale) + 13 * scale) - 13 * scale;

  return placed(
    origin(at.x, MARK_WIDTH),
    origin(at.y, MARK_HEIGHT),
    scale,
    13 + Math.round(211.5 * scale * pixel) / (scale * pixel),
  );
};

const svg = (width: number, height: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">\n${body}\n</svg>\n`;

const mark = (color: string) => svg(MARK_WIDTH, MARK_HEIGHT, markStrokes(color));

const icon = (pixels?: number) =>
  svg(
    1024,
    1024,
    `<rect width="1024" height="1024" rx="229" fill="${PARCHMENT}"/>
${placedMark(FOREST, { x: 208, y: 220, scale: 1 }, pixels)}`,
  );

const macIcon = (pixels?: number) =>
  svg(
    1024,
    1024,
    `<defs><filter id="shadow" x="-10%" y="-10%" width="120%" height="125%"><feDropShadow dx="0" dy="12" stdDeviation="14" flood-color="#000" flood-opacity="0.28"/></filter></defs>
<rect x="100" y="100" width="824" height="824" rx="185" fill="${PARCHMENT}" filter="url(#shadow)"/>
${placedMark(FOREST, { x: 256.5, y: 277, scale: 0.81 }, pixels)}`,
  );

const maskable = svg(
  1024,
  1024,
  `<rect width="1024" height="1024" fill="${PARCHMENT}"/><g transform="translate(275 293) scale(0.75)">${markStrokes(FOREST)}</g>`,
);

const X_HEIGHT = 49.7;

const lockup = (color: string) => {
  const scale = 5.05;
  const gap = 110;
  const baseline = (MARK_HEIGHT + X_HEIGHT * scale) / 2;

  return svg(
    Math.ceil(MARK_WIDTH + gap + outlines.word.width * scale),
    MARK_HEIGHT,
    `${markStrokes(color)}
<path fill="${color}" transform="translate(${MARK_WIDTH + gap} ${baseline}) scale(${scale})" d="${outlines.word.d}"/>`,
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
    ["docs/logo-light.svg", lockup(FOREST)],
    ["docs/logo-dark.svg", lockup(PARCHMENT)],
    ["apps/web/src/shell/components/mark.svg", mark(FOREST)],
    ["apps/web/public/favicon.svg", icon()],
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
  yield* writePng(path.join(web, "apple-touch-icon.png"), maskable, 180);
  yield* writePng(path.join(web, "icon-192.png"), icon(), 192);
  yield* writePng(path.join(web, "icon-512.png"), icon(), 512);
  yield* writePng(path.join(web, "icon-maskable-512.png"), maskable, 512);
  yield* writePng(path.join(desktop, "icon.png"), macIcon(), 1024);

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
