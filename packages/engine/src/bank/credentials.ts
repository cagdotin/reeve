// @effect-diagnostics nodeBuiltinImport:off -- Bank credentials are read and written synchronously beside a node:sqlite transaction, and checking an RSA key needs node:crypto key parsing.
import { InvalidRequest } from "@reeve/contract";
import { Schema } from "effect";
import { createPrivateKey } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

export interface BankCredentials {
  readonly applicationId: string;
  readonly redirectUrl: string;
  readonly key: string;
}

const Stored = Schema.Struct({ applicationId: Schema.String, redirectUrl: Schema.String });

const folder = (home: string) => join(home, "bank");

const keyFile = (home: string) => join(folder(home), "enable-banking.pem");

const appFile = (home: string) => join(folder(home), "enable-banking.json");

const writePrivate = (file: string, content: string) => {
  // @effect-diagnostics-next-line cryptoRandomUUID:off -- Ids and temp names are drawn synchronously inside a node:sqlite transaction, outside any Effect.
  const temp = `${file}.${crypto.randomUUID()}.tmp`;
  writeFileSync(temp, content, { mode: 0o600 });
  renameSync(temp, file);
};

export const readCredentials = (home: string): BankCredentials | null => {
  if (!existsSync(keyFile(home)) || !existsSync(appFile(home))) {
    return null;
  }

  try {
    const app = Schema.decodeSync(Schema.fromJsonString(Stored))(
      readFileSync(appFile(home), "utf-8"),
    );

    return { ...app, key: readFileSync(keyFile(home), "utf-8") };
  } catch {
    return null;
  }
};

export const checkKey = (key: string): void => {
  try {
    if (createPrivateKey(key).asymmetricKeyType === "rsa") {
      return;
    }
  } catch {}

  throw new InvalidRequest({ message: "That is not an RSA private key in PEM form" });
};

export const saveCredentials = (home: string, credentials: BankCredentials): void => {
  mkdirSync(folder(home), { recursive: true, mode: 0o700 });
  chmodSync(folder(home), 0o700);
  writePrivate(keyFile(home), credentials.key);
  const { applicationId, redirectUrl } = credentials;
  writePrivate(appFile(home), `${JSON.stringify({ applicationId, redirectUrl }, null, 2)}\n`);
};

export const removeCredentials = (home: string): boolean => {
  const had = existsSync(keyFile(home)) || existsSync(appFile(home));
  rmSync(keyFile(home), { force: true });
  rmSync(appFile(home), { force: true });

  return had;
};
