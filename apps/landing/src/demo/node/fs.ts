export const existsSync = () => false;

export const readdirSync = () => [];

export const statSync = () => null;

export const constants = {};

export const promises = {};

export {
  refuse as chmodSync,
  refuse as closeSync,
  refuse as copyFileSync,
  refuse as cpSync,
  refuse as fstatSync,
  refuse as fsyncSync,
  refuse as linkSync,
  refuse as lstatSync,
  refuse as mkdirSync,
  refuse as mkdtempSync,
  refuse as openSync,
  refuse as readFileSync,
  refuse as readSync,
  refuse as realpathSync,
  refuse as renameSync,
  refuse as rmdirSync,
  refuse as rmSync,
  refuse as unlinkSync,
  refuse as utimesSync,
  refuse as writeFileSync,
} from "./refuse.ts";
