// @effect-diagnostics-next-line nodeBuiltinImport:off -- The engine asks its host for no process service, so the converter is started with Node's own.
import { execFile } from "node:child_process";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- The engine asks its host for no FileSystem service, so the temporary files are Node's own.
import { existsSync, promises as files } from "node:fs";
import { tmpdir } from "node:os";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- The engine asks its host for no Path service.
import nodePath from "node:path";
import { InvalidRequest } from "@reeve/contract";
import { Context, Effect, Schema } from "effect";
import { failure } from "../run-in-book.ts";
import type { DomainError } from "../run-in-book.ts";
import { isWholeJpeg } from "./photo-kind.ts";
import type { PhotoKind } from "./photo-kind.ts";
import { tiffPages } from "./tiff.ts";

export const PhotoConverter = Context.Reference<{
  readonly program: string;
  readonly timeoutMs: number;
}>("@reeve/engine/receipts/photo-conversion/PhotoConverter", {
  defaultValue: () => ({ program: "/usr/bin/sips", timeoutMs: 30_000 }),
});

const io = <A>(work: () => Promise<A>) => Effect.tryPromise({ try: work, catch: failure });

const refused = (message: string) => new InvalidRequest({ message });

const damaged = (name: string) =>
  refused(
    `reeve could not read ${name}: the file may be damaged. Save it as JPEG or PNG and attach that`,
  );

export const isConverted = (kind: PhotoKind) => kind === "image/heic" || kind === "image/tiff";

class NotConverted extends Schema.TaggedError<NotConverted>()("NotConverted", {
  cause: Schema.Defect(),
}) {}

const convert = (program: string, timeoutMs: number, source: string, target: string) =>
  Effect.callback<string, NotConverted>((resume) => {
    execFile(
      program,
      ["-s", "format", "jpeg", source, "--out", target],
      { timeout: timeoutMs, killSignal: "SIGKILL" },
      (cause) => {
        resume(cause === null ? Effect.succeed(target) : Effect.fail(new NotConverted({ cause })));
      },
    );
  }).pipe(
    Effect.flatMap((written) =>
      Effect.tryPromise({
        try: () => files.readFile(written),
        catch: (cause) => new NotConverted({ cause }),
      }),
    ),
  );

export const toJpeg = Effect.fn("receipts.toJpeg")(function* toJpeg(
  bytes: Buffer,
  kind: PhotoKind,
  name: string,
): Effect.fn.Return<Buffer, DomainError> {
  const { program, timeoutMs } = yield* PhotoConverter;
  if (!existsSync(program)) {
    return yield* refused(
      `reeve cannot convert ${name} on this computer: only macOS can read a HEIC or TIFF photo. Save it as JPEG or PNG and attach that`,
    );
  }
  const pages = kind === "image/tiff" ? tiffPages(bytes) : 1;
  if (pages === "damaged") {
    return yield* damaged(name);
  }
  if (pages > 1) {
    return yield* refused(
      `${name} has several pages, and a photo holds one. Save it as a PDF and attach that`,
    );
  }
  const jpeg = yield* Effect.acquireUseRelease(
    io(() => files.mkdtemp(nodePath.join(tmpdir(), "reeve-photo-"))),
    (folder) => {
      const source = nodePath.join(folder, "source");
      return io(() => files.writeFile(source, bytes)).pipe(
        Effect.andThen(
          convert(program, timeoutMs, source, nodePath.join(folder, "photo.jpg")).pipe(
            Effect.tapError(({ cause }) => Effect.logWarning(`Could not convert ${name}`, cause)),
            Effect.orElseSucceed(() => Buffer.alloc(0)),
          ),
        ),
        Effect.uninterruptible,
      );
    },
    (folder) => Effect.promise(() => files.rm(folder, { recursive: true, force: true })),
  );
  return isWholeJpeg(jpeg) ? jpeg : yield* damaged(name);
});
