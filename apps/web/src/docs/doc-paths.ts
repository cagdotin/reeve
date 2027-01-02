import { inApp } from "#routes";

export const docSlug = (file: string) => file.replace(/\.md$/u, "").replace(/(?:^|\/)README$/u, "");

export const docPath = (slug: string) => inApp(slug === "" ? "/docs" : `/docs/${slug}`);

type DocLink =
  | { readonly kind: "external"; readonly href: string }
  | { readonly kind: "anchor"; readonly hash: string }
  | { readonly kind: "doc"; readonly to: string; readonly hash: string | undefined }
  | { readonly kind: "outside" };

const resolveInDocs = (file: string, path: string): string | null => {
  const parts = file.split("/").slice(0, -1);
  for (const part of path.split("/")) {
    if (part === "" || part === ".") {
      continue;
    }
    if (part === "..") {
      if (parts.length === 0) {
        return null;
      }
      parts.pop();
    } else {
      parts.push(part);
    }
  }
  return parts.join("/");
};

export const resolveDocLink = (file: string, href: string): DocLink => {
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/iu.test(href)) {
    return { kind: "external", href };
  }
  const [path = "", hash] = href.split("#");
  if (path === "") {
    return hash !== undefined && hash !== "" ? { kind: "anchor", hash } : { kind: "outside" };
  }
  const target = resolveInDocs(file, path);
  if (target === null) {
    return { kind: "outside" };
  }
  if (path.endsWith(".md")) {
    return { kind: "doc", to: docPath(docSlug(target)), hash };
  }
  return path.endsWith("/") ? { kind: "doc", to: docPath(target), hash } : { kind: "outside" };
};
