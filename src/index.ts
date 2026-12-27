import "dotenv/config";

import { GitHubApi } from "./github-api";

const token = process.env.GITHUB_TOKEN;

if (!token) {
  throw new Error("GITHUB_TOKEN is required");
}

const github = new GitHubApi(token);

void github;
