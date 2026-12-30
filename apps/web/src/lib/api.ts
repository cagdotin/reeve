import type { OperationName } from "@reeve/contract/catalog";
import { createClient } from "@reeve/contract/client";
import { createOperations } from "@reeve/contract/operations";
import type { Input } from "@reeve/contract/operations";

import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { toastManager } from "@reeve/ui/components/toast";

export { type Input, type Output } from "@reeve/contract/operations";

const origin = typeof window === "undefined" ? "" : window.location.origin;

export const api = createClient(origin);

export const { run } = createOperations(origin);

export const bookKey = (book: string) => ["book", book] as const;

export const healthQuery = queryOptions({
  queryKey: ["health"],
  queryFn: () => api.request("GET /api/health", {}),
  retry: 1,
  staleTime: Infinity,
});

export const connectionQuery = queryOptions({
  queryKey: ["connection"],
  queryFn: () => api.request("GET /api/connection", {}),
  staleTime: Infinity,
});

export const booksQuery = queryOptions({
  queryKey: ["books"],
  queryFn: () => run("list_books", {}),
});

export const bookQuery = <K extends OperationName>(
  book: string,
  name: K,
  input: Omit<Input<K>, "book">,
) =>
  queryOptions({
    queryKey: [...bookKey(book), name, input] as const,
    queryFn: () => run(name, { ...input, book } as Input<K>),
  });

export const showError = (error: Error) =>
  toastManager.add({ type: "error", title: error.message });

export const useBookMutation = <K extends OperationName>(
  book: string,
  name: K,
  { quiet = false }: { quiet?: boolean } = {},
) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: Omit<Input<K>, "book">) => run(name, { ...input, book } as Input<K>),
    ...(quiet ? {} : { onError: showError }),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: bookKey(book) });
    },
  });
};

export const useAppMutation = <K extends OperationName>(name: K) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: Input<K>) => run(name, input),
    onError: showError,
    onSettled: () => queryClient.invalidateQueries(),
  });
};

export const useLeavingMutation = <K extends OperationName>(
  book: string,
  name: K,
  leave: (input: Omit<Input<K>, "book">) => Promise<unknown>,
) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: Omit<Input<K>, "book">) => {
      await leave(input);

      return await run(name, { ...input, book } as Input<K>);
    },
    onError: showError,
    onSettled: () => queryClient.invalidateQueries({ queryKey: bookKey(book) }),
  });
};
