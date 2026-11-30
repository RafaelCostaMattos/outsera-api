import { buildApp } from './app.ts';
import { loadConfig } from './config/env.ts';

const { port, csvFilePath } = loadConfig();

// Fail fast, with one readable line instead of an uncaught-exception dump.
function fail(reason: string): never {
  console.error(`Startup failed: ${reason}`);
  process.exit(1);
}

// The dataset is named as context, not as the culprit: the load can also fail for other reasons.
const app = await buildApp({ csvPath: csvFilePath }).catch((error: Error) =>
  fail(`${error.message} (dataset: ${csvFilePath})`),
);

try {
  app.listen(port, (error) => {
    if (error) fail(error.message);
    console.log(`Golden Raspberry Awards API listening on http://localhost:${port} (dataset: ${csvFilePath})`);
  });
} catch (error) {
  // An out-of-range port makes listen() throw instead of reaching its callback.
  fail((error as Error).message);
}
