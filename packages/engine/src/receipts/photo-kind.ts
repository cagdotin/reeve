export type PhotoKind =
  | "image/jpeg"
  | "image/png"
  | "image/webp"
  | "image/gif"
  | "image/heic"
  | "image/tiff"
  | "application/pdf";

const JPEG = Buffer.from("ffd8ff", "hex");

const JPEG_END = Buffer.from("ffd9", "hex");

const SIGNATURES: readonly (readonly [PhotoKind, Buffer])[] = [
  ["image/jpeg", JPEG],
  ["image/png", Buffer.from("89504e470d0a1a0a", "hex")],
  ["image/gif", Buffer.from("GIF87a")],
  ["image/gif", Buffer.from("GIF89a")],
  ["image/tiff", Buffer.from("49492a00", "hex")],
  ["image/tiff", Buffer.from("4d4d002a", "hex")],
  ["application/pdf", Buffer.from("%PDF-")],
];

const HEIF_BRANDS = new Set([
  "heic",
  "heix",
  "heim",
  "heis",
  "hevc",
  "hevx",
  "hevm",
  "hevs",
  "mif1",
  "msf1",
]);

const startsWith = (bytes: Buffer, signature: Buffer) =>
  bytes.subarray(0, signature.length).equals(signature);

const textAt = (bytes: Buffer, start: number, end: number) => bytes.toString("latin1", start, end);

export const photoKindOf = (bytes: Buffer): PhotoKind | undefined => {
  if (textAt(bytes, 4, 8) === "ftyp" && HEIF_BRANDS.has(textAt(bytes, 8, 12))) {
    return "image/heic";
  }
  if (textAt(bytes, 0, 4) === "RIFF" && textAt(bytes, 8, 12) === "WEBP") {
    return "image/webp";
  }
  return SIGNATURES.find(([, signature]) => startsWith(bytes, signature))?.[0];
};

export const isWholeJpeg = (bytes: Buffer) =>
  startsWith(bytes, JPEG) && bytes.subarray(-JPEG_END.length).equals(JPEG_END);
