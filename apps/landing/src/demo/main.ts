import "./node/buffer.ts";
import { Effect } from "effect";

const { openDemo } = await import("./open-demo.ts");

Effect.runFork(openDemo);
