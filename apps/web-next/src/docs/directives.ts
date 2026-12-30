const BLOCK_TAG = /^<(?<name>[A-Z]\w*) \/>$/gmu;

export const asDirectives = (source: string): string => source.replaceAll(BLOCK_TAG, "::$<name>");
