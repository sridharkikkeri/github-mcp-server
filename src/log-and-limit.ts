import { appendFileSync } from "node:fs";
import type { McpServer } from "@modelcontextprotocol/server";

const MAX_CALLS = Number(process.env.MAX_CALLS_PER_MINUTE) || 100;
const LOG_FILE = process.env.LOG_FILE;

// Without LOG_FILE, the log goes to stderr. stdout is only for MCP messages.
function log(entry: object) {
  const line = JSON.stringify(entry) + "\n";
  if (LOG_FILE) appendFileSync(LOG_FILE, line, { mode: 0o600 });
  else process.stderr.write(line);
}

// Log every tool call, and refuse calls when there are too many in one minute
export function logAndLimitCalls(server: McpServer) {
  if (LOG_FILE) appendFileSync(LOG_FILE, "", { mode: 0o600 }); // a wrong path fails now, not later

  const register = server.registerTool.bind(server) as any;
  let recent: number[] = [];

  server.registerTool = ((name: string, config: unknown, handler: any) =>
    register(name, config, async (inputs: unknown, context: unknown) => {
      const start = Date.now();
      recent = recent.filter((time) => start - time < 60_000);

      if (recent.length >= MAX_CALLS) {
        log({ time: new Date(start).toISOString(), tool: name, inputs, result: "refused" });
        const text = `Too many calls. The limit is ${MAX_CALLS} per minute.`;
        return { isError: true, content: [{ type: "text", text }] };
      }
      recent.push(start);

      const answer = await handler(inputs, context);
      const result = answer.isError ? "failed" : "ok";
      log({ time: new Date(start).toISOString(), tool: name, inputs, result, ms: Date.now() - start });
      return answer;
    })) as any;
}
