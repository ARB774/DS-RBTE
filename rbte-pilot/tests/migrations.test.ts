import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';

const migrationsFolder = fileURLToPath(new URL('../db/migrations', import.meta.url));
const manualMigrationNames = [
  '0001_portal_identity.sql',
  '0002_situation_reviews.sql',
  '0003_value_proposition.sql',
  '0004_context_assembly.sql',
];

test('the registered migration chain creates the context assembly tables', async () => {
  const pg = new PGlite();
  try {
    const database = drizzle(pg);
    await migrate(database, { migrationsFolder });
    await migrate(database, { migrationsFolder });

    const tables = await pg.query<{ table_name: string }>(`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name IN ('project_cards', 'context_bundles', 'context_items', 'context_checks')
      ORDER BY table_name
    `);
    assert.deepEqual(
      tables.rows.map((row) => row.table_name),
      ['context_bundles', 'context_checks', 'context_items', 'project_cards'],
    );
  } finally {
    await pg.close();
  }
});

test('manual migrations remain safe when a legacy database receives the journal entries later', async () => {
  const pg = new PGlite();
  try {
    await pg.exec(await readFile(new URL('../db/migrations/0000_boring_strong_guy.sql', import.meta.url), 'utf8'));

    for (let pass = 0; pass < 2; pass += 1) {
      for (const name of manualMigrationNames) {
        await pg.exec(await readFile(new URL(`../db/migrations/${name}`, import.meta.url), 'utf8'));
      }
    }

    const bundleTable = await pg.query<{ table_name: string }>(`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'context_bundles'
    `);
    assert.equal(bundleTable.rows[0]?.table_name, 'context_bundles');
  } finally {
    await pg.close();
  }
});
