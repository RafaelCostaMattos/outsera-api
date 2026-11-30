// Read on demand (not at import time) so every buildApp() call sees the current environment.
export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  return {
    port: Number(env.PORT) || 3000,
    csvFilePath: env.CSV_FILE_PATH || './Movielist.csv',
  };
}
