import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { Effect, FileSystem, Path, Schema } from "effect";

const SYMBOLS = {
  BanknoteArrowDown: "payments",
  Calculator: "calculate",
  CalendarDays: "calendar-month",
  ChartNoAxesCombined: "finance",
  Clock: "schedule",
  Dices: "casino",
  GitFork: "hub",
  LineChart: "show-chart",
  Sigma: "functions",
  Tags: "sell",
  TrendingUp: "trending-up",
  Circle: "circle",
  Archive: "archive",
  ArchiveRestore: "unarchive",
  ArrowDown: "arrow-downward",
  ArrowDownRight: "south-east",
  ArrowLeft: "arrow-back",
  ArrowLeftRight: "swap-horiz",
  ArrowRightLeft: "swap-horiz",
  ArrowUp: "arrow-upward",
  ArrowUpRight: "north-east",
  ArrowUpToLine: "vertical-align-top",
  Ban: "block",
  BookCopy: "library-books",
  BookOpen: "menu-book",
  Bot: "smart-toy",
  Box: "package-2",
  CalendarCheck: "event-available",
  CalendarCheck2: "event-available",
  CalendarClock: "schedule",
  CalendarRange: "date-range",
  ChartArea: "area-chart",
  ChartBar: "bar-chart",
  ChartBarStacked: "stacked-bar-chart",
  ChartColumn: "bar-chart",
  ChartLine: "show-chart",
  ChartPie: "pie-chart",
  Check: "check",
  ChevronDown: "keyboard-arrow-down",
  ChevronLeft: "keyboard-arrow-left",
  ChevronRight: "keyboard-arrow-right",
  ChevronUp: "keyboard-arrow-up",
  ChevronsUpDown: "unfold-more",
  CircleAlert: "error",
  CircleCheck: "check-circle",
  CircleDot: "radio-button-checked",
  CircleQuestionMark: "help",
  ConciergeBell: "room-service",
  Copy: "content-copy",
  CornerDownLeft: "keyboard-return",
  CornerUpRight: "turn-right",
  Download: "download",
  Ellipsis: "more-horiz",
  EllipsisVertical: "more-vert",
  ExternalLink: "open-in-new",
  Eye: "visibility",
  EyeOff: "visibility-off",
  FastForward: "fast-forward",
  FileText: "description",
  FileUp: "upload-file",
  Filter: "filter-alt",
  Flag: "flag",
  FolderTree: "account-tree",
  Globe: "public",
  GripVertical: "drag-indicator",
  History: "history",
  House: "home",
  Image: "image",
  ImagePlus: "add-photo-alternate",
  IndentDecrease: "format-indent-decrease",
  IndentIncrease: "format-indent-increase",
  Info: "info",
  Landmark: "account-balance",
  LayoutGrid: "grid-view",
  Library: "library-books",
  Link: "link",
  List: "list",
  ListFilter: "filter-list",
  Lock: "lock",
  Merge: "call-merge",
  Minus: "remove",
  Moon: "dark-mode",
  Package: "package-2",
  PackageOpen: "inventory-2",
  Palette: "palette",
  PanelLeft: "dock-to-right",
  Paperclip: "attach-file",
  Pencil: "edit",
  Percent: "percent",
  PiggyBank: "savings",
  Plus: "add",
  Receipt: "receipt",
  ReceiptText: "receipt-long",
  Redo2: "redo",
  RefreshCw: "refresh",
  Repeat: "repeat",
  RotateCcw: "undo",
  RotateCw: "rotate-right",
  Save: "save",
  Search: "search",
  SendHorizontal: "send",
  ServerOff: "cloud-off",
  Settings: "settings",
  Settings2: "tune",
  Shield: "shield",
  ShoppingBasket: "shopping-basket",
  SlidersHorizontal: "tune",
  Sparkles: "star-shine",
  Split: "call-split",
  Star: "star",
  StickyNote: "sticky-note-2",
  Store: "store",
  Table: "table",
  Tag: "label",
  Target: "target",
  Trash2: "delete",
  TriangleAlert: "warning",
  Undo2: "undo",
  Unlink: "link-off",
  Users: "group",
  Wallet: "account-balance-wallet",
  WandSparkles: "wand-stars",
  X: "close",
  ZoomIn: "zoom-in",
  ZoomOut: "zoom-out",
};

const DRAWING = /"0 -960 960 960", "(?<path>[^"]+)"/u;

class NoSuchSymbol extends Schema.TaggedError<NoSuchSymbol>()("NoSuchSymbol", {
  symbol: Schema.String,
}) {
  override get message(): string {
    return `elanor-icons-react has no drawing of ${this.symbol}. Fix: name another Material symbol in scripts/pi-icons.ts.`;
  }
}

const drawIcons = Effect.gen(function* drawIcons() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const app = path.join(import.meta.dirname, "../apps/pi");
  const from = path.join(app, "node_modules/@earendil-works/elanor-icons-react/dist");
  const lines = yield* Effect.forEach(Object.entries(SYMBOLS), ([icon, symbol]) =>
    fs.readFileString(path.join(from, `${symbol}.js`)).pipe(
      Effect.flatMap((source) => {
        const drawing = DRAWING.exec(source)?.groups?.path;
        return drawing === undefined
          ? Effect.fail(new NoSuchSymbol({ symbol }))
          : Effect.succeed(`  ${icon}:\n    "${drawing}",`);
      }),
    ),
  );
  yield* fs.writeFileString(
    path.join(app, "src/icons.gen.ts"),
    `export const MATERIAL_SYMBOLS: Readonly<Record<string, string>> = {\n${lines.join("\n")}\n};\n`,
  );
});

NodeRuntime.runMain(drawIcons.pipe(Effect.provide(NodeServices.layer)));
