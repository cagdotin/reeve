import { Api } from "@reeve/contract/api";
import { UiHttpApi } from "effect/ui";
import { refreshesBook } from "#api/book-data";
import { ReeveClient } from "#api/services/ReeveClient";

export class DiscoverTags extends UiHttpApi.CommandService<DiscoverTags>()("reports/DiscoverTags", {
  api: Api,
  client: ReeveClient,
  group: "operations",
  endpoint: "discover_tags",
  invalidates: refreshesBook,
}) {}
