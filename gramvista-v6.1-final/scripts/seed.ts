import './load-env';
import { getDb } from '../src/lib/db/client';
import { seedDemoData } from '../src/lib/db/seed';

async function main() {
  await getDb();
  const res = await seedDemoData();
  if (res.skipped) {
    console.log('Seed skipped:', res.message);
    return;
  }
  console.log('Seed complete:', JSON.stringify(res.summary, null, 2));
  if (res.accounts?.length) {
    console.log('\nDemo accounts (password for all: GramVista@2026):');
    for (const a of res.accounts) console.log(`  ${a.role.padEnd(18)} ${a.email}  (${a.name})`);
  }
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error('Seed failed:', e);
    process.exit(1);
  });
