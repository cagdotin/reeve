// @effect-diagnostics nodeBuiltinImport:off -- Bank credentials are read and written synchronously beside a node:sqlite transaction, and checking an RSA key needs node:crypto key parsing.
import { InvalidRequest } from "@reeve/contract";
import { Schema } from "effect";
import { createPrivateKey } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import nodePath from "node:path";
import { writeFileAtomic } from "../home.ts";

export interface BankCredentials {
  readonly applicationId: string;
  readonly redirectUrl: string;
  readonly key: string;
}

const Stored = Schema.Struct({ applicationId: Schema.String, redirectUrl: Schema.String });

const decodeStored = Schema.decodeSync(Schema.fromJsonString(Stored));

const folder = (home: string) => nodePath.join(home, "bank");

const keyFile = (home: string) => nodePath.join(folder(home), "enable-banking.pem");

const appFile = (home: string) => nodePath.join(folder(home), "enable-banking.json");

export const readCredentials = (home: string): BankCredentials | null => {
  if (!existsSync(keyFile(home)) || !existsSync(appFile(home))) {
    return null;
  }
  try {
    const app = decodeStored(readFileSync(appFile(home), "utf-8"));
    return { ...app, key: readFileSync(keyFile(home), "utf-8") };
  } catch {
    return null;
  }
};

const isRsaKey = (key: string): boolean => {
  try {
    return createPrivateKey(key).asymmetricKeyType === "rsa";
  } catch {
    return false;
  }
};

export const checkKey = (key: string): void => {
  if (!isRsaKey(key)) {
    throw new InvalidRequest({ message: "That is not an RSA private key in PEM form" });
  }
};

export const saveCredentials = (home: string, credentials: BankCredentials): void => {
  mkdirSync(folder(home), { recursive: true, mode: 0o700 });
  chmodSync(folder(home), 0o700);
  writeFileAtomic(keyFile(home), credentials.key, 0o600);
  const { applicationId, redirectUrl } = credentials;
  writeFileAtomic(
    appFile(home),
    `${JSON.stringify({ applicationId, redirectUrl }, null, 2)}\n`,
    0o600,
  );
};

export const removeCredentials = (home: string): boolean => {
  const had = existsSync(keyFile(home)) || existsSync(appFile(home));
  rmSync(keyFile(home), { force: true });
  rmSync(appFile(home), { force: true });
  return had;
};
