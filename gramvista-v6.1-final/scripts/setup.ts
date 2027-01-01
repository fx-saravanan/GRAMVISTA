import './load-env';
import { getDb, dataDir } from '../src/lib/db/client';
import { seedDemoData } from '../src/lib/db/seed';
import { seedV4Enhancements } from '../src/lib/db/seed-v4';

async function main() {
  await getDb();
  console.log(`Database schema ready at ${dataDir()}`);
  const res = await seedDemoData();
  if (res.skipped) {
    console.log('Base seed skipped:', res.message);
  } else {
    console.log('Demo data seeded:', JSON.stringify(res.summary, null, 2));
    console.log('\nDemo accounts (password for all: GramVista@2026):');
    for (const a of res.accounts ?? []) console.log(`  ${a.email.padEnd(26)} ${a.role.padEnd(18)} ${a.name}`);
  }
  const v4 = await seedV4Enhancements();
  console.log('v4 enhancements applied:', JSON.stringify(v4));
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error('Setup failed:', e);
    process.exit(1);
  });
