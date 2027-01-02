import type { Html } from "effect/ui/html";

const FILES = import.meta.glob<string>("./img/*.webp", {
  eager: true,
  query: "?url",
  import: "default",
});

interface PictureOptions {
  readonly name: string;
  readonly alt: string;
  readonly width: number;
  readonly height: number;
  readonly onPhones?: boolean;
}

const fileOf = (name: string) => FILES[`./img/${name}.webp`];

export const Picture = <M>(h: Html.H<M>, options: PictureOptions) => {
  const { alt, height, name, onPhones = false, width } = options;
  const drawn = (theme: "light" | "dark") =>
    h.picture.class(`in-${theme}`).children(
      onPhones
        ? h.source.attrs({
            media: "(max-width: 60rem)",
            srcset: fileOf(`${name}-m-${theme}`),
            width: "1600",
            height: "1240",
          })
        : null,
      h.img.attrs({
        src: fileOf(`${name}-${theme}`),
        alt,
        width: String(width),
        height: String(height),
        loading: "lazy",
      }),
    );
  return [drawn("light"), drawn("dark")];
};
