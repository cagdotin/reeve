import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { Effect } from "effect";
import { copyBooks, devHome, realHome } from "./dev-home.ts";

NodeRuntime.runMain(copyBooks(realHome, devHome).pipe(Effect.provide(NodeServices.layer)));
