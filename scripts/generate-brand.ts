import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { Console, DateTime, Effect, FileSystem, Path, Schema } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { chromium } from "playwright-core";
import type { Browser } from "playwright-core";
import { browserPath } from "../packages/e2e/src/browser.ts";
import colorTokens from "../docs/brand/tokens/colors.json" with { type: "json" };
import outlineTokens from "./brand-outlines.json" with { type: "json" };

const Colors = Schema.Array(Schema.Struct({ name: Schema.String, hex: Schema.String }));

const Outline = Schema.Struct({ d: Schema.String, width: Schema.Finite });

const Outlines = Schema.Struct({ word: Outline, tagline: Outline }).annotate({
  description:
    '"reeve" in Nunito Bold and the tagline in Inter Medium, as outlines at 100 units per em.',
});

const colors = Schema.decodeUnknownSync(Colors)(colorTokens);

const outlines = Schema.decodeUnknownSync(Outlines)(outlineTokens);

const colorNamed = (name: string) => {
  const entry = colors.find((each) => each.name === name);

  if (entry === undefined) {
    throw new TypeError(`docs/brand/tokens/colors.json has no color ${name}`);
  }

  return entry.hex;
};

const FOREST = colorNamed("Forest");

const PARCHMENT = colorNamed("Parchment");

const SAGE = colorNamed("Sage");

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

type Plate = "light" | "dark";

const plateFill = {
  light: { fill: PARCHMENT, ink: FOREST },
  dark: { fill: FOREST, ink: PARCHMENT },
} as const;

const icon = (plate: Plate, pixels?: number) =>
  svg(
    1024,
    1024,
    `<rect width="1024" height="1024" rx="229" fill="${plateFill[plate].fill}"/>
${placedMark(plateFill[plate].ink, { x: 208, y: 220, scale: 1 }, pixels)}`,
  );

const macIcon = (pixels?: number) =>
  svg(
    1024,
    1024,
    `<defs><filter id="shadow" x="-10%" y="-10%" width="120%" height="125%"><feDropShadow dx="0" dy="12" stdDeviation="14" flood-color="#000" flood-opacity="0.28"/></filter></defs>
<rect x="100" y="100" width="824" height="824" rx="185" fill="${plateFill.light.fill}" filter="url(#shadow)"/>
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

const wordmark = (color: string) => {
  const scale = 4.23;
  const overshoot = 6;
  const height = X_HEIGHT * scale;

  return svg(
    Math.ceil(outlines.word.width * scale),
    Math.ceil(height + overshoot * 2),
    `<path fill="${color}" transform="translate(0 ${height + overshoot}) scale(${scale})" d="${outlines.word.d}"/>`,
  );
};

const socialCard = svg(
  1200,
  630,
  `<rect width="1200" height="630" fill="${FOREST}"/>
<g fill="none" stroke="${SAGE}" stroke-opacity="0.16" stroke-width="2"><path d="M1200 40C1010 150 880 340 830 630"/><path d="M1200 170C1070 260 980 420 950 630"/></g>
<g transform="translate(110 175) scale(0.273)">${icon("light").replaceAll(/<\/?svg[^>]*>/gu, "")}</g>
<path fill="${PARCHMENT}" transform="translate(440 322) scale(2.31)" d="${outlines.word.d}"/>
<path fill="${PARCHMENT}" fill-opacity="0.85" transform="translate(444 392) scale(0.26)" d="${outlines.tagline.d}"/>`,
);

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

const SIZED_SVG = /width="\d+" height="\d+" viewBox/u;

const render = (browser: Browser, source: string, width: number, height = width) =>
  Effect.acquireUseRelease(
    Effect.tryPromise({
      try: () => browser.newPage({ viewport: { width, height } }),
      catch: (cause) => new BrandStepFailed({ step: "open a page", cause }),
    }),
    (page) =>
      Effect.tryPromise({
        try: () =>
          page.setContent(
            `<!doctype html><html style="margin:0;background:transparent"><body style="margin:0;background:transparent;width:${width}px;height:${height}px">${source.replace(SIZED_SVG, 'width="100%" height="100%" viewBox')}</body></html>`,
          ),
        catch: (cause) => new BrandStepFailed({ step: "lay out a page", cause }),
      }).pipe(
        Effect.andThen(
          Effect.tryPromise({
            try: () => page.screenshot({ omitBackground: true, type: "png" }),
            catch: (cause) => new BrandStepFailed({ step: "render a PNG", cause }),
          }),
        ),
      ),
    (page) => Effect.promise(() => page.close()),
  );

const widthOf = (source: string) => Number(/width="(?<width>\d+)"/u.exec(source)?.groups?.width);

const heightOf = (source: string) =>
  Number(/height="(?<height>\d+)"/u.exec(source)?.groups?.height);

const generateBrand = Effect.gen(function* generateBrand() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const root = path.resolve(import.meta.dirname, "..");
  const brand = path.join(root, "docs/brand");
  const web = path.join(root, "apps/web/public");
  const desktop = path.join(root, "apps/desktop/build");

  const run = (program: string, args: readonly string[], options?: ChildProcess.CommandOptions) =>
    spawner
      .exitCode(ChildProcess.make(program, args, options))
      .pipe(
        Effect.flatMap((status) =>
          status === 0
            ? Effect.void
            : Effect.fail(
                new BrandStepFailed({ step: `run ${program}`, cause: `exit code ${status}` }),
              ),
        ),
      );

  yield* fs.makeDirectory(path.join(brand, "svg"), { recursive: true });
  yield* fs.makeDirectory(path.join(brand, "png"), { recursive: true });

  const svgs = new Map([
    ["mark.svg", mark(FOREST)],
    ["mark-parchment.svg", mark(PARCHMENT)],
    ["logo-light.svg", lockup(FOREST)],
    ["logo-dark.svg", lockup(PARCHMENT)],
    ["wordmark.svg", wordmark(FOREST)],
    ["wordmark-parchment.svg", wordmark(PARCHMENT)],
    ["icon-light.svg", icon("light")],
    ["icon-dark.svg", icon("dark")],
    ["social-card.svg", socialCard],
  ]);

  for (const [name, source] of svgs) {
    yield* fs.writeFileString(path.join(brand, "svg", name), source);
  }

  yield* fs.writeFileString(
    path.join(brand, "tokens/colors.css"),
    `:root {\n${colors.map((entry) => `  --reeve-${entry.name.toLowerCase()}: ${entry.hex.toLowerCase()};`).join("\n")}\n}\n`,
  );

  const executablePath = yield* browserPath();

  const browser = yield* Effect.acquireRelease(
    Effect.tryPromise({
      try: () => chromium.launch({ executablePath }),
      catch: (cause) => new BrandStepFailed({ step: "launch Chromium", cause }),
    }),
    (launched) => Effect.promise(() => launched.close()),
  );

  const png = (source: string, width: number, height = width) =>
    render(browser, source, width, height);

  const writePng = (file: string, source: string, width: number, height = width) =>
    png(source, width, height).pipe(Effect.flatMap((bytes) => fs.writeFile(file, bytes)));

  for (const plate of ["light", "dark"] as const) {
    for (const size of [16, 32, 64, 128, 256, 512, 1024]) {
      yield* writePng(
        path.join(brand, "png", `icon-${plate}-${size}.png`),
        icon(plate, size),
        size,
      );
    }
  }

  yield* writePng(path.join(brand, "png", "mark-1024.png"), mark(FOREST), 1024, 946);
  yield* writePng(path.join(brand, "png", "mark-parchment-1024.png"), mark(PARCHMENT), 1024, 946);
  const logoHeight = 240;
  const logoPixels = Math.round((widthOf(lockup(FOREST)) * logoHeight) / MARK_HEIGHT);
  yield* writePng(
    path.join(brand, "png", "logo-light.png"),
    lockup(FOREST),
    logoPixels,
    logoHeight,
  );
  yield* writePng(
    path.join(brand, "png", "logo-dark.png"),
    lockup(PARCHMENT),
    logoPixels,
    logoHeight,
  );

  const wordPixels = Math.round(
    (widthOf(wordmark(FOREST)) * logoHeight) / heightOf(wordmark(FOREST)),
  );

  yield* writePng(
    path.join(brand, "png", "wordmark.png"),
    wordmark(FOREST),
    wordPixels,
    logoHeight,
  );

  yield* writePng(
    path.join(brand, "png", "wordmark-parchment.png"),
    wordmark(PARCHMENT),
    wordPixels,
    logoHeight,
  );

  const card = yield* png(socialCard, 1200, 630);
  yield* fs.writeFile(path.join(brand, "png", "social-card.png"), card);
  yield* fs.writeFile(path.join(web, "social-card.png"), card);
  yield* fs.writeFileString(path.join(web, "favicon.svg"), icon("light"));

  const small = yield* Effect.all(
    [16, 32, 48].map((size) =>
      png(icon("light", size), size).pipe(Effect.map((bytes) => ({ size, png: bytes }))),
    ),
  );

  yield* fs.writeFile(path.join(web, "favicon.ico"), ico(small));

  for (const { size, png: bytes } of small) {
    if (size !== 48) {
      yield* fs.writeFile(path.join(web, `favicon-${size}.png`), bytes);
    }
  }

  yield* writePng(path.join(web, "apple-touch-icon.png"), maskable, 180);
  yield* writePng(path.join(web, "icon-192.png"), icon("light"), 192);
  yield* writePng(path.join(web, "icon-512.png"), icon("light"), 512);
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

  const kitTemp = yield* fs.makeTempDirectoryScoped({ prefix: "reeve-kit-" });
  const kit = path.join(kitTemp, "reeve-brand-kit");

  for (const folder of ["svg", "png", "tokens"]) {
    yield* fs.copy(path.join(brand, folder), path.join(kit, folder));
  }

  const epoch = DateTime.toDate(DateTime.makeUnsafe("2026-01-01T00:00:00Z"));

  for (const entry of yield* fs.readDirectory(kit, { recursive: true })) {
    yield* fs.utimes(path.join(kit, entry), epoch, epoch);
  }

  yield* fs.utimes(kit, epoch, epoch);
  yield* fs.remove(path.join(web, "reeve-brand-kit.zip"), { force: true });

  yield* run("zip", ["-X", "-q", "-r", path.join(web, "reeve-brand-kit.zip"), "reeve-brand-kit"], {
    cwd: kitTemp,
    env: { TZ: "UTC" },
    extendEnv: true,
  });

  yield* Console.log("Wrote the brand to docs/brand, apps/web/public and apps/desktop/build");
});

NodeRuntime.runMain(generateBrand.pipe(Effect.scoped, Effect.provide(NodeServices.layer)));
