import { InvalidRequest } from "@reeve/contract";
import { HttpServerRespondable, HttpServerResponse } from "effect/http";

export const refuse = (): never => {
  const error = new InvalidRequest({
    message: "The demo runs inside this page and cannot do that. reeve on your computer can.",
  });
  throw Object.assign(error, {
    [HttpServerRespondable.symbol]: () =>
      HttpServerResponse.json({ _tag: error._tag, message: error.message }, { status: 400 }),
  });
};
