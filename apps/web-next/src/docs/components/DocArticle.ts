import { Schema } from "effect";
import { Html, Markdown } from "effect/ui/html";
import { cn } from "@reeve/ui-next/cn";
import { CopiedSchema, copy, CopyMessage, forgetCopied } from "#components/copying";
import { notifyFailure } from "#toasts/services/Notify";
import { BrandBlocks } from "../brand/vocabulary.ts";
import { bodyOf } from "../headings.ts";
import { ColorMosaic, ColorPairings, DataColors } from "./brand/colors.ts";
import { BrandKit } from "./brand/kit.ts";
import { AppIcons, LogoCards, LogoConstruction } from "./brand/logos.ts";
import { BrandGlance, BrandHero, BrandNav } from "./brand/overview.ts";
import { Typography } from "./brand/typography.ts";
import { BestPractices, InUse } from "./brand/usage.ts";
import { docViews } from "./doc-views.ts";
import type { DocContent } from "./doc-views.ts";

export const DocArticle = Html.component({
  name: "DocArticle",
  props: Schema.Struct({
    file: Schema.String,
    document: Markdown.Document,
    wide: Schema.Boolean,
  }),
  model: Schema.Struct({ copied: CopiedSchema }),
  message: CopyMessage,
}).make({
  init: () => ({ copied: null }),
  update: {
    ClickedCopy: ($, { text }) => $.run(copy(text)),
    SucceededCopy: ($, { text }) => $.evolve({ copied: text }).run(forgetCopied),
    FailedCopy: ($, problem) => $.run(notifyFailure(problem)),
    CompletedCopied: ($) => $.evolve({ copied: null }),
  },
  view: (h, { copied }) => {
    const { document, file, wide } = h.props;

    const copying = {
      copied,
      onCopy: (text: string) => CopyMessage.ClickedCopy({ text }),
    };

    return h.article.class(cn("text-sm text-foreground", !wide && "leading-relaxed")).children(
      Markdown.viewBlocks(h, bodyOf(document), {
        views: docViews(file, wide),
        islands: Markdown.islandsFor(BrandBlocks, {
          AppIcons: (): DocContent<typeof CopyMessage.Type> => AppIcons(h, copying),
          BestPractices: () => BestPractices(h),
          BrandGlance: () => BrandGlance(h),
          BrandHero: () => BrandHero(h),
          BrandKit: () => BrandKit(h),
          BrandNav: () => BrandNav(h),
          ColorMosaic: () => ColorMosaic(h, copying),
          ColorPairings: () => ColorPairings(h),
          DataColors: () => DataColors(h, copying),
          InUse: () => InUse(h),
          LogoCards: () => LogoCards(h, copying),
          LogoConstruction: () => LogoConstruction(h),
          Typography: () => Typography(h),
        }),
      }),
    );
  },
});
