const MIGRATION_NAME = '20261224_sales_address';

async function recoverSalesMigrationOrder(db, resolveRolledBack) {
  const history = await db.query("SELECT to_regclass('public._prisma_migrations') AS name");
  if (!history.rows[0]?.name) return false;
  const { rows } = await db.query(`SELECT finished_at, rolled_back_at FROM "_prisma_migrations"
    WHERE migration_name = $1 ORDER BY started_at DESC LIMIT 1`, [MIGRATION_NAME]);
  if (!rows.length || rows[0].finished_at || rows[0].rolled_back_at) return false;

  // This exact published migration failed before its SalesRecords table existed.
  // A partially applied address migration requires manual inspection instead.
  const salesTable = await db.query("SELECT to_regclass('public.\"SalesRecords\"') AS name");
  if (salesTable.rows[0]?.name) {
    throw new Error('The failed sales address migration needs manual review; SalesRecords already exists.');
  }
  await resolveRolledBack(MIGRATION_NAME);
  return true;
}

module.exports = { recoverSalesMigrationOrder, MIGRATION_NAME };
