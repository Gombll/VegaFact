/** PostgreSQL integration boundary. Not wired to the legacy D1 routes yet. */
export interface PgConnection {
  query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[]; fields?: {name:string; dataTypeID:number}[] }>;
  release(error?: Error): void;
}
export interface PgPool { connect(): Promise<PgConnection> }

/** accountId MUST come from a verified server-side session, never from request data.
 * companyId may be selected by the user: membership is checked inside the transaction.
 * All queries in work must use this connection, not the pool or another connection.
 */
export async function withCompanyTransaction<T>(
  pool: PgPool,
  accountId: string,
  companyId: string,
  work: (connection: PgConnection, member: { userId: string; role: string }) => Promise<T>,
): Promise<T> {
  if (!accountId || !companyId) throw new Error('Se requiere una sesión y una empresa.');
  const connection = await pool.connect();
  let discard: Error | undefined;
  try {
    await connection.query('BEGIN');
    // Transaction-local settings cannot leak when a pooled connection is reused.
    await connection.query("SELECT set_config('vega.account_id', $1, true), set_config('vega.company_id', $2, true)", [accountId, companyId]);
    await connection.query('SELECT pg_advisory_xact_lock_shared(76432111)');
    const result = await connection.query(`SELECT u.id, u.role FROM vega.company_membership m
      JOIN vega.app_user u ON u.company_id=m.company_id AND u.id=m.user_id
      WHERE m.account_id=$1 AND m.company_id=$2 AND m.active AND u.state='Activo'`, [accountId, companyId]);
    const member = result.rows[0];
    if (!member) throw new Error('No tienes acceso activo a esta empresa.');
    // Serializes balance/revision changes within a company, without blocking other companies.
    // A request waiting for the lock still holds a pooled connection, so the wait is bounded:
    // a long ApiFact call in one request cannot drain the pool every company shares.
    await connection.query("SET LOCAL lock_timeout = '8s'");
    const settings = await connection.query("SELECT id FROM vega.company_settings WHERE company_id=$1 AND id='main' FOR UPDATE", [companyId]);
    if (!settings.rows.length) throw new Error('La empresa no está inicializada.');
    const value = await work(connection, { userId: String(member.id), role: String(member.role) });
    await connection.query('COMMIT');
    return value;
  } catch (error) {
    try { await connection.query('ROLLBACK'); }
    catch { discard = new Error('No se pudo limpiar la transacción PostgreSQL.'); }
    throw error;
  } finally {
    connection.release(discard);
  }
}
