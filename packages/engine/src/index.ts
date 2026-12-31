export { bankAutoSync, syncDueBankAccounts } from "./bank/auto-sync.ts";

export { Books } from "./books.ts";

export { VERSION } from "./build.ts";

export { DEFAULT_BOOK, handlers, runOperation } from "./operations.ts";

export type {
  DomainHandlers,
  Handler,
  OperationError,
  OperationInput,
  OperationSuccess,
} from "./handler.ts";

export type { Book } from "./book.ts";

export {
  defaultHome,
  isRunning,
  readServerInfo,
  removeServerInfo,
  writeServerInfo,
} from "./home.ts";
