import type { ReactNode } from "react";
import { present } from "../../lib/present.ts";

const keyed = (texts: readonly string[]) => {
  const seen = new Map<string, number>();

  return texts.map((text) => {
    const count = seen.get(text) ?? 0;
    seen.set(text, count + 1);

    return { text, key: `${count}:${text}` };
  });
};

const inline = (text: string): ReactNode[] =>
  keyed(text.split(/(?<span>\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/gu)).map(({ text: part, key }) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={key}>{part.slice(2, -2)}</strong>;
    }

    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code key={key} className="rounded bg-muted px-1 font-mono text-[0.9em]">
          {part.slice(1, -1)}
        </code>
      );
    }

    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return <em key={key}>{part.slice(1, -1)}</em>;
    }

    return part;
  });

const LIST_ITEM = /^\s*(?:[-*]|\d+\.)\s+/u;

const Block = ({ block }: { block: string }) => {
  const lines = block.split("\n");
  const heading = /^(?<marks>#{1,6})\s+(?<title>.*)$/u.exec(present(lines[0]))?.groups;

  if (heading !== undefined) {
    const rest = lines.slice(1).join(" ");

    return (
      <>
        <p
          className={
            present(heading.marks).length <= 2 ? "text-base font-semibold" : "text-sm font-semibold"
          }
        >
          {inline(present(heading.title))}
        </p>
        {rest !== "" && <p>{inline(rest)}</p>}
      </>
    );
  }

  if (lines.every((line) => LIST_ITEM.test(line))) {
    const items = keyed(lines).map(({ text, key }) => (
      <li key={key}>{inline(text.replace(LIST_ITEM, ""))}</li>
    ));

    return /^\s*\d+\./u.test(present(lines[0])) ? (
      <ol className="list-decimal ps-5">{items}</ol>
    ) : (
      <ul className="list-disc ps-5">{items}</ul>
    );
  }

  return <p>{inline(lines.join(" "))}</p>;
};

export const Markdown = ({
  source,
  align = "left",
}: {
  source: string;
  align?: "left" | "right" | "center" | undefined;
}) => (
  <div className="grid gap-2 text-[13px] leading-relaxed" style={{ textAlign: align }}>
    {keyed(source.trim().split(/\n{2,}/u)).map(({ text, key }) => (
      <Block key={key} block={text} />
    ))}
  </div>
);
