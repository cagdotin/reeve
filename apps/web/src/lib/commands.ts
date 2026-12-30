import { createContext, useContext } from "react";

export const CommandsContext = createContext<(open: boolean) => void>((): void => undefined);

export const useCommands = () => useContext(CommandsContext);

export const ShortcutsContext = createContext<() => void>((): void => undefined);

export const useShowShortcuts = () => useContext(ShortcutsContext);
