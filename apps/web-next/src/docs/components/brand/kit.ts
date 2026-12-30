import type { Html } from "effect/ui/html";
import { ButtonLink } from "@reeve/ui-next/button";
import { Icon } from "@reeve/ui-next/icon";
import { Download } from "@reeve/ui-next/icons";
import { assetUrl, FOREST, KIT_FILES, KIT_ZIP, PARCHMENT, SAGE } from "../../brand/assets.ts";
import { isImage, KIT_GROUPS, nameOf, sharperPreview, tileColor } from "../../brand/kit.ts";

const kitFile = <M>(h: Html.H<M>, path: string) => {
  const name = nameOf(path);

  return h.li.key(path).children(
    h.a
      .class(
        "group block rounded-lg border bg-card outline-hidden hover:border-(--ink)/50 focus-visible:ring-2 focus-visible:ring-ring",
      )
      .attrs({ href: assetUrl(path), download: name, "aria-label": `Download ${name}` })
      .children(
        h.span
          .class("flex h-24 items-center justify-center rounded-t-lg p-3")
          .style({ backgroundColor: tileColor(path) })
          .children(
            isImage(path)
              ? h.img.class("max-h-full max-w-full object-contain").attrs({
                  src: assetUrl(path),
                  alt: "",
                  loading: "lazy",
                  srcset: sharperPreview(path),
                })
              : h.span
                  .class("font-mono text-xs")
                  .style({ color: FOREST })
                  .children(name.split(".").at(-1) ?? name),
          ),
        h.span
          .class("flex items-center gap-1.5 border-t px-2.5 py-1.5 text-[11px]")
          .children(
            h.span.class("min-w-0 flex-1 truncate").attr("title", name).children(name),
            Icon(
              h,
              Download,
              "size-3.5 shrink-0 text-muted-foreground group-hover:text-foreground",
            ),
          ),
      ),
  );
};

export const BrandKit = <M>(h: Html.H<M>) =>
  h.div.class("contents").children(
    h.div
      .class(
        "my-6 flex items-center justify-between border gap-6 rounded-2xl p-10 max-md:flex-col max-md:items-start max-md:p-7",
      )
      .style({ backgroundColor: FOREST, color: PARCHMENT })
      .children(
        h.div.children(
          h.div
            .class("text-2xl font-semibold tracking-tight")
            .children("Download the ", h.span.style({ color: SAGE }).children("brand kit")),
          h.p
            .class("mt-1 text-sm opacity-80")
            .children(
              `${KIT_FILES.length} files: logos, marks, app icons, a link preview and color tokens.`,
            ),
        ),
        ButtonLink(h, KIT_ZIP, { variant: "outline", class: "shrink-0" })
          .attrs({ download: "reeve-brand-kit.zip", "aria-label": "Download kit" })
          .children(Icon(h, Download), "Download kit"),
      ),
    KIT_GROUPS.map(({ files, label }) =>
      h.section
        .key(label)
        .class("mt-6")
        .children(
          h.h3.class("mb-2 text-[15px] font-semibold").children(label),
          h.ul
            .class("grid grid-cols-5 gap-2.5 max-lg:grid-cols-3 max-md:grid-cols-2")
            .children(files.map((path) => kitFile(h, path))),
        ),
    ),
  );
