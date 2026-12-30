import { Schema } from "effect";
import { UiStruct } from "effect/ui";
import { answerTo, SAMPLES } from "#steward/samples";

const FileSchema = Schema.Struct({ name: Schema.String, size: Schema.String });

const PickedFileSchema = Schema.Struct({ ...FileSchema.fields, id: Schema.String });

const ThinkingOrLettersShown = Schema.NullOr(Schema.Finite);

const ReplySchema = Schema.Struct({
  id: Schema.String,
  from: Schema.Literal("steward"),
  text: Schema.String,
  shown: ThinkingOrLettersShown,
});

const AskSchema = Schema.Struct({
  id: Schema.String,
  from: Schema.Literal("person"),
  text: Schema.String,
  files: Schema.Array(FileSchema),
});

const ChatSchema = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  group: Schema.String,
  project: Schema.NullOr(Schema.String),
  lines: Schema.Array(Schema.Union([AskSchema, ReplySchema])),
});

const ProjectSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  tone: Schema.Finite,
});

export const DeskSchema = Schema.Struct({
  chats: Schema.Array(ChatSchema),
  projects: Schema.Array(ProjectSchema),
  view: Schema.Literals(["chats", "projects"]),
  chat: Schema.NullOr(Schema.String),
  project: Schema.NullOr(Schema.String),
  draft: Schema.String,
  files: Schema.Array(PickedFileSchema),
  made: Schema.Finite,
});

export type Desk = typeof DeskSchema.Type;

export type Chat = typeof ChatSchema.Type;

export type Project = typeof ProjectSchema.Type;

export type Reply = typeof ReplySchema.Type;

export type Ask = typeof AskSchema.Type;

export type SentFile = typeof FileSchema.Type;

export const MOST_FILES = 5;

export const TONES = 5;

const TITLE_WORDS = 6;

const STOPPED = "Stopped.";

export const isDone = ({ shown, text }: Reply) => shown !== null && shown >= text.length;

export const OPENING: Desk = {
  chats: SAMPLES.map(({ answer, ask, file, group, id, title }) => ({
    id,
    title,
    group,
    project: null,
    lines: [
      { id: `${id}-ask`, from: "person", text: ask, files: file === null ? [] : [file] },
      { id: `${id}-reply`, from: "steward", text: answer, shown: answer.length },
    ],
  })),
  projects: [],
  view: "chats",
  chat: "receipt",
  project: null,
  draft: "",
  files: [],
  made: 0,
};

export const openChat = ({ chat, chats }: Desk) => chats.find(({ id }) => id === chat);

export const openProject = (desk: Desk) => {
  const wanted = openChat(desk)?.project ?? desk.project;

  return desk.projects.find(({ id }) => id === wanted);
};

export const chatsIn = ({ chats }: Desk, project: string) =>
  chats.filter((chat) => chat.project === project);

const isLive = (line: Chat["lines"][number]): line is Reply =>
  line.from === "steward" && !isDone(line);

export const isReplying = ({ lines }: Chat) => lines.some(isLive);

export const liveReply = ({ chats }: Desk) => chats.flatMap(({ lines }) => lines).find(isLive);

export const titleOf = (ask: string) => {
  const words = ask.trim().split(/\s+/u);

  const head = words
    .slice(0, TITLE_WORDS)
    .join(" ")
    .replace(/[.,;:!?]+$/u, "");

  return `${head.charAt(0).toUpperCase()}${head.slice(1)}${words.length > TITLE_WORDS ? "…" : ""}`;
};

export const showChat = (desk: Desk, chat: string): Desk => ({
  ...desk,
  chat,
  project: desk.chats.find(({ id }) => id === chat)?.project ?? null,
  view: "chats",
});

export const newChat = (desk: Desk, project: string | null): Desk => ({
  ...desk,
  chat: null,
  project,
  view: "chats",
});

const changeReply = (desk: Desk, id: string, change: (reply: Reply) => Reply): Desk =>
  UiStruct.evolve(desk, {
    chats: (chats) =>
      chats.map((chat) => ({
        ...chat,
        lines: chat.lines.map((line) =>
          line.from === "steward" && line.id === id ? change(line) : line,
        ),
      })),
  });

export const send = (desk: Desk, written: string): Desk => {
  const text = written.trim();

  if (text === "" || liveReply(desk) !== undefined) {
    return desk;
  }

  const { chat, files, made, project } = desk;

  const lines: Chat["lines"] = [
    {
      id: `ask-${made}`,
      from: "person",
      text,
      files: files.map(({ name, size }) => ({ name, size })),
    },
    { id: `reply-${made}`, from: "steward", text: answerTo(text, files), shown: null },
  ];

  const sent = { ...desk, draft: "", files: [], made: made + 1 };

  if (chat === null) {
    const id = `chat-${made}`;

    return {
      ...sent,
      chat: id,
      chats: [{ id, title: titleOf(text), group: "Today", project, lines }, ...desk.chats],
    };
  }

  return {
    ...sent,
    chats: desk.chats.map((one) =>
      one.id === chat ? { ...one, lines: [...one.lines, ...lines] } : one,
    ),
  };
};

const TWO_WORDS = /^\s*\S+\s*(?:\S+\s*)?/u;

export const writeOn = (desk: Desk): Desk => {
  const live = liveReply(desk);

  return live === undefined
    ? desk
    : changeReply(desk, live.id, (reply) => {
        const shown = reply.shown ?? 0;
        const next = TWO_WORDS.exec(reply.text.slice(shown))?.[0].length ?? reply.text.length;

        return { ...reply, shown: reply.shown === null ? 0 : shown + next };
      });
};

export const stop = (desk: Desk): Desk => {
  const live = liveReply(desk);

  return live === undefined
    ? desk
    : changeReply(desk, live.id, (reply) => {
        const written = reply.text.slice(0, reply.shown ?? 0).trimEnd();
        const text = written === "" ? STOPPED : written;

        return { ...reply, text, shown: text.length };
      });
};

export const retry = (desk: Desk, id: string): Desk => {
  const lines = openChat(desk)?.lines ?? [];

  const ask = lines
    .slice(
      0,
      lines.findIndex((line) => line.id === id),
    )
    .findLast((line) => line.from === "person");

  return ask === undefined || liveReply(desk) !== undefined
    ? desk
    : changeReply(desk, id, (reply) => ({ ...reply, text: answerTo(ask.text, []), shown: null }));
};

const KB = 1024;

export const sizeOf = (bytes: number) => {
  if (bytes < KB) {
    return `${bytes} B`;
  }

  return bytes < KB * KB ? `${Math.round(bytes / KB)} KB` : `${(bytes / KB / KB).toFixed(1)} MB`;
};

export const attach = (
  desk: Desk,
  picked: readonly { readonly name: string; readonly bytes: number }[],
): Desk => ({
  ...desk,
  made: desk.made + picked.length,
  files: [
    ...desk.files,
    ...picked.map(({ bytes, name }, index) => ({
      id: `file-${desk.made + index}`,
      name,
      size: sizeOf(bytes),
    })),
  ].slice(0, MOST_FILES),
});

const leastUsedTone = (projects: Desk["projects"]) => {
  const uses = Array.from(
    { length: TONES },
    (_none, tone) => projects.filter((project) => project.tone === tone).length,
  );

  return uses.indexOf(Math.min(...uses));
};

export const createProject = (desk: Desk, written: string): Desk => {
  const name = written.trim();

  if (name === "") {
    return desk;
  }

  const id = `project-${desk.made}`;
  const project = { id, name, tone: leastUsedTone(desk.projects) };

  return newChat({ ...desk, made: desk.made + 1, projects: [...desk.projects, project] }, id);
};

export const chatGroups = ({ chats }: Desk, query: string) => {
  const wanted = query.trim().toLowerCase();

  return [
    ...Map.groupBy(
      chats.filter(({ title }) => title.toLowerCase().includes(wanted)),
      ({ group }) => group,
    ),
  ];
};
