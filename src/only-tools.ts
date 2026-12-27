import type { McpServer } from "@modelcontextprotocol/server";

// Set TOOLS=name1,name2 to offer only those tools. Without it, all are offered.
export function offerOnlyChosenTools(server: McpServer) {
  const chosen = (process.env.TOOLS ?? "")
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);

  if (chosen.length === 0) return;

  const register = server.registerTool.bind(server) as any;
  const notFound = new Set(chosen);

  server.registerTool = ((name: string, ...rest: unknown[]) => {
    const tool = register(name, ...rest);
    if (!chosen.includes(name)) tool.disable();
    notFound.delete(name);
    return tool;
  }) as any;

  // Runs after all tools are registered. stdout is only for MCP messages.
  setImmediate(() => {
    if (notFound.size > 0) {
      console.error(`Unknown names in TOOLS: ${[...notFound].join(", ")}`);
    }
  });
}
