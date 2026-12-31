// @effect-diagnostics-next-line nodeBuiltinImport:off -- a child process that boots in milliseconds, so a test can freeze and kill it within its time limit.
import { createServer } from "node:http";

const server = createServer((_request, response) => {
  response.end(
    JSON.stringify({
      version: process.env.REEVE_TEST_VERSION,
      contract: process.env.REEVE_TEST_CONTRACT,
      pid: process.pid,
    }),
  );
});

server.listen(Number(process.env.REEVE_PORT), "127.0.0.1", () => {
  const address = server.address();
  if (address instanceof Object) {
    process.send?.({ listening: `http://127.0.0.1:${address.port}` });
  }
});

process.once("disconnect", () => {
  process.exit(0);
});
