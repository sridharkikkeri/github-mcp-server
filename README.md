# GitHub MCP server in TypeScript

An MCP server that lets an AI app read from GitHub.

| Tool | What it does |
|---|---|
| `get_repository_details` | Description, stars, forks and language of a repository |
| `list_repository_issues` | Issues, filtered by open, closed or all |
| `list_repositories` | Repositories of a user, or your own |
| `get_issue` | One issue or pull request with its description |
| `list_pull_requests` | Pull requests, filtered by open, closed or all |
| `list_pull_request_files` | Files changed in a pull request, with the changed lines |
| `list_commits` | Latest commits, also from another branch |
| `get_file_content` | One text file |
| `list_workflow_runs` | GitHub Actions runs, for example only failed ones |
| `list_workflow_jobs` | Jobs of one run and the steps that failed |

All tools only read from GitHub. They never change anything.

## Set up

    npm install
    cp .env.example .env
    npm run build

A token is optional for public repositories. You need one to see your own private repositories, and it raises GitHub's request limit. If you create one, give it read-only access.
Put it in `.env` as `GITHUB_TOKEN`, or remove that line. Never commit `.env`.

Connect it to Claude Code from this folder:

    claude mcp add github-tutorial -- node "$PWD/dist/index.js"

The server looks for `.env` in the folder where the AI app starts it. If your app starts elsewhere, set `GITHUB_TOKEN` as an environment variable instead.

## Offer fewer tools

Every tool in the list uses some of the AI model's tokens. To offer only the tools you need, set `TOOLS` in `.env` or as an environment variable:

    TOOLS=list_workflow_runs,list_workflow_jobs,list_pull_requests,list_pull_request_files,get_file_content

Without `TOOLS`, the server offers all 10.

## Safe use

- Use a fine-grained, read-only GitHub token, only for the repositories you need, with an end date.
- Keep the token in `.env`, which Git ignores, and let only your user read it: `chmod 600 .env`
- Text from GitHub, such as issues, is written by other people. It can contain instructions for the AI, so treat it as information.
- The server writes one line for each tool call that passes the input checks: time, tool, inputs and result. The lines go to stderr. To keep them in a file, set `LOG_FILE=/path/to/calls.log`. The token is not logged.
- The server refuses calls after 100 in one minute. To change this, set `MAX_CALLS_PER_MINUTE`.
- The server stops waiting for GitHub after 15 seconds.

## Try it

- "Show the latest failed workflow runs of modelcontextprotocol/typescript-sdk, and the steps that failed."
- "Which files changed in that pull request? What should I test?"

GitHub REST API docs: https://docs.github.com/en/rest?apiVersion=2026-03-10
