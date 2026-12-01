import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";

const storage = new AsyncLocalStorage<string>();

export function currentOmieOperationId() { return storage.getStore(); }

export function withOmieOperation<T>(action: (id: string) => Promise<T>): Promise<T> {
  const existing = storage.getStore();
  return existing ? action(existing) : storage.run(randomUUID(), () => action(storage.getStore()!));
}
