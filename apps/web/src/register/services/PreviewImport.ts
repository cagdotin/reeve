import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";

import { ReeveClient } from "#api/services/ReeveClient";

export class PreviewImport extends UiHttpApi.CommandService<PreviewImport>()(
  "register/PreviewImport",
  {
    api: Api,
    client: ReeveClient,
    group: "operations",
    endpoint: "preview_import",
    mode: "switch",
  },
) {}
