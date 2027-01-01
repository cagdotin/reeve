export const PICTURE = { width: 120, height: 60 };

const ORIENTATION = 0x01_12;

const exifOrientation = (segment: Buffer): number | undefined => {
  const exif = segment.subarray(6);
  const isLittle = exif.toString("latin1", 0, 2) === "II";
  const short = (at: number) => (isLittle ? exif.readUInt16LE(at) : exif.readUInt16BE(at));
  const first = isLittle ? exif.readUInt32LE(4) : exif.readUInt32BE(4);
  for (let entry = first + 2; entry < first + 2 + short(first) * 12; entry += 12) {
    if (short(entry) === ORIENTATION) {
      return short(entry + 8);
    }
  }
  return undefined;
};

const START_OF_FRAME = new Set([0xc0, 0xc1, 0xc2]);

const START_OF_SCAN = 0xda;

const APP1 = 0xe1;

export const jpegPicture = (jpeg: Buffer) => {
  const picture = { width: 0, height: 0, orientation: 1 };
  let at = 2;
  while (at < jpeg.length && jpeg[at + 1] !== START_OF_SCAN) {
    const marker = jpeg.readUInt8(at + 1);
    const segment = jpeg.subarray(at + 4, at + 2 + jpeg.readUInt16BE(at + 2));
    if (START_OF_FRAME.has(marker)) {
      picture.height = segment.readUInt16BE(1);
      picture.width = segment.readUInt16BE(3);
    } else if (marker === APP1 && segment.toString("latin1", 0, 4) === "Exif") {
      picture.orientation = exifOrientation(segment) ?? 1;
    }
    at += 2 + jpeg.readUInt16BE(at + 2);
  }
  return picture;
};

const WIDTH = 16;

const HEIGHT = 8;

const SHORT = 3;

const LONG = 4;

const LONGS_AFTER = HEIGHT * 4;

const page = (at: number, orientation: number, isLast: boolean) => {
  const tags = 10;
  const directory = Buffer.alloc(2 + tags * 12 + 4);
  const offsetsAt = at + directory.length;
  const sizesAt = offsetsAt + LONGS_AFTER;
  const pixelsAt = sizesAt + LONGS_AFTER;
  const end = pixelsAt + WIDTH * HEIGHT;
  const entries: readonly (readonly [tag: number, type: number, count: number, value: number])[] = [
    [256, SHORT, 1, WIDTH],
    [257, SHORT, 1, HEIGHT],
    [258, SHORT, 1, 8],
    [259, SHORT, 1, 1],
    [262, SHORT, 1, 1],
    [273, LONG, HEIGHT, offsetsAt],
    [274, SHORT, 1, orientation],
    [277, SHORT, 1, 1],
    [278, SHORT, 1, 1],
    [279, LONG, HEIGHT, sizesAt],
  ];
  directory.writeUInt16LE(entries.length, 0);
  for (const [index, [tag, type, count, value]] of entries.entries()) {
    const entry = 2 + index * 12;
    directory.writeUInt16LE(tag, entry);
    directory.writeUInt16LE(type, entry + 2);
    directory.writeUInt32LE(count, entry + 4);
    directory.writeUInt32LE(value, entry + 8);
  }
  directory.writeUInt32LE(isLast ? 0 : end, directory.length - 4);
  const strips = Buffer.alloc(2 * LONGS_AFTER);
  for (let row = 0; row < HEIGHT; row += 1) {
    strips.writeUInt32LE(pixelsAt + row * WIDTH, row * 4);
    strips.writeUInt32LE(WIDTH, LONGS_AFTER + row * 4);
  }
  return Buffer.concat([directory, strips, Buffer.alloc(WIDTH * HEIGHT, 0x80)]);
};

export const tiff = (orientations: readonly number[]) => {
  let file = Buffer.from("49492a0008000000", "hex");
  for (const [index, orientation] of orientations.entries()) {
    file = Buffer.concat([file, page(file.length, orientation, index === orientations.length - 1)]);
  }
  return file;
};
