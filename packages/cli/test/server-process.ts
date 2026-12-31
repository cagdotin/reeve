import { startServer } from "@reeve/server";

const [home = ""] = process.argv.slice(2);

const { url } = await startServer({ home, port: 0 });

process.stdout.write(url);
