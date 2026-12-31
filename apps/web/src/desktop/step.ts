import { Schema } from "effect";

export const StepSchema = Schema.Literals(["back", "forward"]);

export type Step = typeof StepSchema.Type;
