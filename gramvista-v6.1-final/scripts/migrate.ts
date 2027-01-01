import './load-env';
import { getDb, dataDir, migrate } from '../src/lib/db/client';

async function main() {
  const db = await getDb();
  const applied = await migrate(db);
  console.log(`GRAMVISTA database ready at ${dataDir()}`);
  console.log(applied.length ? `Applied migrations: ${applied.join(', ')}` : 'Schema is already up to date.');
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error('Migration failed:', e);
    process.exit(1);
  });
