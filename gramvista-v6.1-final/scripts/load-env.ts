// Loads .env.local then .env for CLI scripts (Node >= 20.12 built-in loader).
import fs from 'node:fs';
import path from 'node:path';

for (const name of ['.env.local', '.env']) {
  const p = path.resolve(process.cwd(), name);
  if (fs.existsSync(p)) {
    try {
      (process as unknown as { loadEnvFile: (p: string) => void }).loadEnvFile(p);
    } catch {
      // ignore malformed file
    }
  }
}
