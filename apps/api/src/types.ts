export type Env = {
  DB: D1Database;
  ASSETS: Fetcher;
  API_TOKEN: string;
  PRUNE_RETENTION_DAYS?: string;
};
