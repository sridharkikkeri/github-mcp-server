import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import * as z from "zod/v4";

import { githubRequest } from "./github-api.js";
import { logAndLimitCalls } from "./log-and-limit.js";
import { registerMoreTools } from "./more-tools.js";
import { offerOnlyChosenTools } from "./only-tools.js";

const server = new McpServer({
  name: "github-mcp-server",
  version: "1.0.0"
});

logAndLimitCalls(server);
offerOnlyChosenTools(server);

// Tool 1: Get repository details
server.registerTool(
  "get_repository_details",
  {
    description:
      "Get details of a public GitHub repository, including description, stars, forks and language.",
    inputSchema: z.object({
      owner: z.string().describe("GitHub repository owner"),
      repo: z.string().describe("Repository name")
    })
  },
  async ({ owner, repo }) => {
    try {
      const data = await githubRequest<any>(
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`
      );

      const result = {
        name: data.full_name,
        description: data.description,
        url: data.html_url,
        stars: data.stargazers_count,
        forks: data.forks_count,
        openIssues: data.open_issues_count,
        language: data.language,
        defaultBranch: data.default_branch,
        lastUpdated: data.updated_at
      };

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(result)
          }
        ]
      };
    } catch (error) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: error instanceof Error ? error.message : String(error)
          }
        ]
      };
    }
  }
);

// Tool 2: List repository issues
server.registerTool(
  "list_repository_issues",
  {
    description:
      "List issues from a GitHub repository. Can filter by open, closed or all issues.",
    inputSchema: z.object({
      owner: z.string().describe("GitHub repository owner"),
      repo: z.string().describe("Repository name"),
      state: z.enum(["open", "closed", "all"]).default("open"),
      perPage: z.number().int().min(1).max(30).default(10)
    })
  },
  async ({ owner, repo, state, perPage }) => {
    try {
      const query = new URLSearchParams({
        state,
        per_page: String(perPage)
      });

      const data = await githubRequest<any[]>(
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues?${query}`
      );

      const issues = data.map((issue) => ({
        number: issue.number,
        title: issue.title,
        state: issue.state,
        author: issue.user?.login,
        labels: issue.labels?.map((label: { name: string }) => label.name),
        url: issue.html_url,
        isPullRequest: Boolean(issue.pull_request),
        createdAt: issue.created_at
      }));

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(issues)
          }
        ]
      };
    } catch (error) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: error instanceof Error ? error.message : String(error)
          }
        ]
      };
    }
  }
);

// Tool 3: List repositories
server.registerTool(
  "list_repositories",
  {
    description:
      "List GitHub repositories. With a username, lists that user's public repositories. Without one, lists repositories owned by the authenticated user (requires GITHUB_TOKEN), optionally filtered by visibility.",
    inputSchema: z.object({
      username: z
        .string()
        .min(1)
        .optional()
        .describe(
          "GitHub username. Omit to list the authenticated user's own repositories, including private ones."
        ),
      visibility: z
        .enum(["all", "public", "private"])
        .default("all")
        .describe("Only applies when username is omitted"),
      perPage: z.number().int().min(1).max(100).default(30),
      page: z.number().int().min(1).default(1)
    })
  },
  async ({ username, visibility, perPage, page }) => {
    try {
      const query = new URLSearchParams({
        sort: "updated",
        per_page: String(perPage),
        page: String(page)
      });

      let endpoint: string;

      if (username) {
        endpoint = `/users/${encodeURIComponent(username)}/repos?${query}`;
      } else {
        query.set("visibility", visibility);
        query.set("affiliation", "owner");
        endpoint = `/user/repos?${query}`;
      }

      const data = await githubRequest<any[]>(endpoint);

      const repositories = data.map((repo) => ({
        name: repo.full_name,
        description: repo.description,
        url: repo.html_url,
        private: repo.private,
        fork: repo.fork,
        language: repo.language,
        stars: repo.stargazers_count,
        lastUpdated: repo.updated_at
      }));

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(repositories)
          }
        ]
      };
    } catch (error) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: error instanceof Error ? error.message : String(error)
          }
        ]
      };
    }
  }
);

// Tools 4 to 10: issues, pull requests, commits, files and GitHub Actions
registerMoreTools(server);

// Start MCP server using stdio transport
serveStdio(() => server);
