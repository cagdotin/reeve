import { Category } from "@reeve/contract";
import { Schema } from "effect";

export const TargetRequestSchema = Schema.Struct({ category: Category, month: Schema.String });

export type TargetRequest = typeof TargetRequestSchema.Type;
