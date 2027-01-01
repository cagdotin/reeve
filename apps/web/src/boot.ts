import { Schema } from "effect";
import { HostFeaturesSchema } from "#host/components/HostFeatures";
import { ThemeChoiceSchema } from "#theme/theme";

export const BootSchema = Schema.Struct({
  theme: ThemeChoiceSchema,
  systemDark: Schema.Boolean,
  phone: Schema.Boolean,
  windowWidth: Schema.Finite,
  historyIndex: Schema.Finite,
  sidebarFolded: Schema.Boolean,
  paneWidth: Schema.NullOr(Schema.String),
  launcherRecent: Schema.NullOr(Schema.String),
  shell: Schema.Literals(["full", "quiet"]),
  host: HostFeaturesSchema,
});

export type Boot = typeof BootSchema.Type;
