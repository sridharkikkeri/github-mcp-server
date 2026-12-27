import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";

import { githubRequest } from "./github-api.js";

const MAX_TEXT = 50_000;
const MAX_PATCH = 3_000;

// Inputs that most tools share
const owner = z.string().min(1).describe("GitHub repository owner");
const repo = z.string().min(1).describe("Repository name");
const perPage = z
  .number()
  .int()
  .min(1)
  .max(30)
  .default(10)
  .describe("How many results, 1 to 30. Default: 10");

const repoPath = (owner: string, repo: string) =>
  `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

// Runs a tool. Returns its result as text, or the error message if it fails.
async function run(handler: () => Promise<unknown>) {
  try {
    return {
      content: [
        { type: "text" as const, text: JSON.stringify(await handler()) }
      ]
    };
  } catch (error) {
    return {
      isError: true,
      content: [
        {
          type: "text" as const,
          text: error instanceof Error ? error.message : String(error)
        }
      ]
    };
  }
}

// Long text is cut, so one answer cannot fill the AI model's memory
const cut = (text: string | null) => text?.slice(0, MAX_TEXT) ?? null;

export function registerMoreTools(server: McpServer) {
  // Tool 4: Get one issue
  server.registerTool(
    "get_issue",
    {
      description:
        "Get one GitHub issue or pull request by number, including its full description.",
      inputSchema: z.object({
        owner,
        repo,
        number: z.number().int().min(1).describe("Issue number")
      })
    },
    ({ owner, repo, number }) =>
      run(async () => {
        const issue = await githubRequest<any>(
          `${repoPath(owner, repo)}/issues/${number}`
        );

        return {
          number: issue.number,
          title: issue.title,
          state: issue.state,
          author: issue.user?.login ?? null,
          labels: issue.labels.map((label: { name: string }) => label.name),
          comments: issue.comments,
          isPullRequest: Boolean(issue.pull_request),
          url: issue.html_url,
          createdAt: issue.created_at,
          closedAt: issue.closed_at,
          body: cut(issue.body)
        };
      })
  );

  // Tool 5: List pull requests
  server.registerTool(
    "list_pull_requests",
    {
      description:
        "List pull requests from a GitHub repository. Can filter by open, closed or all.",
      inputSchema: z.object({
        owner,
        repo,
        state: z.enum(["open", "closed", "all"]).default("open"),
        perPage
      })
    },
    ({ owner, repo, state, perPage }) =>
      run(async () => {
        const pulls = await githubRequest<any[]>(
          `${repoPath(owner, repo)}/pulls?state=${state}&per_page=${perPage}`
        );

        return pulls.map((pull) => ({
          number: pull.number,
          title: pull.title,
          state: pull.state,
          draft: pull.draft,
          merged: pull.merged_at !== null,
          author: pull.user?.login ?? null,
          fromBranch: pull.head.ref,
          toBranch: pull.base.ref,
          url: pull.html_url,
          createdAt: pull.created_at
        }));
      })
  );

  // Tool 6: List the files changed in a pull request
  server.registerTool(
    "list_pull_request_files",
    {
      description:
        "List the files changed in a pull request, with the changed lines. Useful to find a bug or decide what to test.",
      inputSchema: z.object({
        owner,
        repo,
        number: z.number().int().min(1).describe("Pull request number"),
        perPage
      })
    },
    ({ owner, repo, number, perPage }) =>
      run(async () => {
        const files = await githubRequest<any[]>(
          `${repoPath(owner, repo)}/pulls/${number}/files?per_page=${perPage}`
        );

        return files.map((file) => ({
          file: file.filename,
          status: file.status,
          additions: file.additions,
          deletions: file.deletions,
          changes: file.patch?.slice(0, MAX_PATCH) ?? null,
          changesCut: (file.patch?.length ?? 0) > MAX_PATCH
        }));
      })
  );

  // Tool 7: List commits
  server.registerTool(
    "list_commits",
    {
      description:
        "List the latest commits of a GitHub repository, newest first. Can use another branch.",
      inputSchema: z.object({
        owner,
        repo,
        branch: z
          .string()
          .min(1)
          .optional()
          .describe("Branch name. Omit to use the default branch"),
        perPage
      })
    },
    ({ owner, repo, branch, perPage }) =>
      run(async () => {
        const commits = await githubRequest<any[]>(
          `${repoPath(owner, repo)}/commits?per_page=${perPage}` +
            (branch ? `&sha=${encodeURIComponent(branch)}` : "")
        );

        return commits.map((commit) => ({
          sha: commit.sha.slice(0, 7),
          message: commit.commit.message.split("\n")[0],
          author: commit.author?.login ?? commit.commit.author?.name ?? null,
          date: commit.commit.author?.date ?? null,
          url: commit.html_url
        }));
      })
  );

  // Tool 8: Read a text file
  server.registerTool(
    "get_file_content",
    {
      description:
        "Read one text file from a GitHub repository. Long files are cut after 50,000 characters.",
      inputSchema: z.object({
        owner,
        repo,
        path: z.string().min(1).describe("File path, for example src/index.ts"),
        branch: z
          .string()
          .min(1)
          .optional()
          .describe("Branch name. Omit to use the default branch")
      })
    },
    ({ owner, repo, path, branch }) =>
      run(async () => {
        const file = await githubRequest<any>(
          `${repoPath(owner, repo)}/contents/` +
            path.split("/").map(encodeURIComponent).join("/") +
            (branch ? `?ref=${encodeURIComponent(branch)}` : "")
        );

        if (file.type !== "file" || file.encoding !== "base64") {
          throw new Error(`${path} is a folder, or too large to read`);
        }

        const text = Buffer.from(file.content, "base64").toString("utf8");

        if (text.includes("\0")) {
          throw new Error(`${path} is not a text file`);
        }

        return {
          path: file.path,
          size: file.size,
          url: file.html_url,
          truncated: text.length > MAX_TEXT,
          content: cut(text)
        };
      })
  );

  // Tool 9: List GitHub Actions runs
  server.registerTool(
    "list_workflow_runs",
    {
      description:
        "List the latest GitHub Actions runs of a repository. Can filter by status, for example only failed runs.",
      inputSchema: z.object({
        owner,
        repo,
        status: z
          .enum(["success", "failure", "cancelled", "in_progress", "queued"])
          .optional()
          .describe("Omit to list runs with any status"),
        perPage
      })
    },
    ({ owner, repo, status, perPage }) =>
      run(async () => {
        const data = await githubRequest<any>(
          `${repoPath(owner, repo)}/actions/runs?per_page=${perPage}` +
            (status ? `&status=${status}` : "")
        );

        return data.workflow_runs.map((item: any) => ({
          runId: item.id,
          workflow: item.name,
          title: item.display_title,
          branch: item.head_branch,
          event: item.event,
          status: item.status,
          conclusion: item.conclusion,
          url: item.html_url,
          createdAt: item.created_at
        }));
      })
  );

  // Tool 10: List the jobs of one run, with the steps that failed
  server.registerTool(
    "list_workflow_jobs",
    {
      description:
        "List the jobs of one GitHub Actions run and the steps that failed. Get the runId from list_workflow_runs.",
      inputSchema: z.object({
        owner,
        repo,
        runId: z.number().int().min(1).describe("Run ID from list_workflow_runs"),
        perPage
      })
    },
    ({ owner, repo, runId, perPage }) =>
      run(async () => {
        const data = await githubRequest<any>(
          `${repoPath(owner, repo)}/actions/runs/${runId}/jobs?per_page=${perPage}`
        );

        return data.jobs.map((job: any) => ({
          name: job.name,
          status: job.status,
          conclusion: job.conclusion,
          failedSteps: (job.steps ?? [])
            .filter((step: any) => step.conclusion === "failure")
            .map((step: any) => step.name),
          url: job.html_url,
          startedAt: job.started_at,
          completedAt: job.completed_at
        }));
      })
  );
}
