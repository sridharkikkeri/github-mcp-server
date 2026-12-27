export class GitHubApi {
  constructor(private readonly token: string) {}

  getAuthorizationHeader(): string {
    return `Bearer ${this.token}`;
  }
}
