import type { Pool } from 'pg';
import type { Actor, Database, Statement } from './core.ts';
import { withCompanyTransaction } from './postgres-context.ts';
import type { PgConnection } from './postgres-context.ts';

/** Only translates the application's existing SQL dialect, never user-supplied SQL. */
export function postgresSql(source: string): string {
  const ignore = /^\s*INSERT OR IGNORE\b/i.test(source);
  let sql = source.replace(/^\s*INSERT OR IGNORE\b/i, 'INSERT');
  sql = sql.replaceAll("date('now','-5 hours')", "to_char(current_timestamp AT TIME ZONE 'America/Lima','YYYY-MM-DD')");
  let parameter = 0;
  // Keep SQL literals/quoted identifiers intact, including escaped quotes and '?' characters.
  sql = sql.split(/('(?:''|[^'])*'|"(?:""|[^"])*")/g).map((part,index) => {
    if (index % 2) return part;
    return part.replace(/\?/g, () => '$' + ++parameter)
      .replace(/\bAS\s+([a-zA-Z_]\w*)/gi, 'AS "$1"')
      .replace(/\bWHERE\s+0\b/gi, 'WHERE false')
      .replace(/\bON CONFLICT\s*\(([^)]+)\)/gi, 'ON CONFLICT(company_id,$1)');
  }).join('');
  if (ignore) sql = sql.replace(/;?\s*$/, ' ON CONFLICT DO NOTHING');
  return sql;
}

function normalizeError(error: unknown): unknown {
  const code = (error as {code?:string})?.code;
  const category = code === '23505' ? 'UNIQUE' : code === '23503' ? 'FOREIGN KEY' : code === '23514' ? 'CHECK' : '';
  return category ? new Error(`${category}: ${String(error)}`, {cause:error}) : error;
}

function databaseFor(connection: PgConnection): Database {
  let savepoint = 0;
  class Query implements Statement {
    readonly owner = connection;
    readonly sql: string;
    readonly values: unknown[];
    constructor(sql: string, values: unknown[] = []) { this.sql=sql; this.values=values; }
    bind(...values: unknown[]): Statement { return new Query(this.sql,values); }
    async all<T>() {
      try {
        const result = await connection.query(postgresSql(this.sql),this.values);
        const numeric = new Set((result.fields || []).filter(f=>[20,1700].includes(f.dataTypeID)).map(f=>f.name));
        return {results:result.rows.map(row=>Object.fromEntries(Object.entries(row).map(([key,value])=>{
          if (numeric.has(key) && value !== null) {
            const n=Number(value);
            if (!Number.isFinite(n) || Math.abs(n)>Number.MAX_SAFE_INTEGER) throw new Error('Importe PostgreSQL fuera del rango seguro del backend.');
            return [key,n];
          }
          return [key,value];
        }))) as T[]};
      } catch (error) { throw normalizeError(error); }
    }
    async first<T>() { return (await this.all<T>()).results[0] ?? null; }
    async run() { return this.all(); }
  }
  return {
    prepare(sql) { return new Query(sql); },
    async batch<T>(statements: Statement[]) {
      if (statements.some(s=>!(s instanceof Query) || s.owner!==connection)) throw new Error('No se pueden mezclar conexiones o empresas en un lote.');
      const name='vega_batch_'+ ++savepoint;
      await connection.query(`SAVEPOINT ${name}`);
      try {
        const results=[];
        for (const statement of statements) results.push(await statement.all<T>());
        await connection.query(`RELEASE SAVEPOINT ${name}`);
        return results;
      } catch (error) {
        await connection.query(`ROLLBACK TO SAVEPOINT ${name}`);
        await connection.query(`RELEASE SAVEPOINT ${name}`);
        throw error;
      }
    },
  };
}

/** accountId must be resolved from server-verified authentication before calling this. */
export async function withCompanyDatabase<T>(pool: Pool, accountId: string, companyId: string, work: (db: Database, actor: Actor)=>Promise<T>): Promise<T> {
  return withCompanyTransaction(pool,accountId,companyId,async(connection,member)=>{
    const privileges=await connection.query('SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user');
    if (privileges.rows[0]?.rolsuper || privileges.rows[0]?.rolbypassrls) throw new Error('El backend PostgreSQL requiere un usuario sin privilegios de superusuario ni BYPASSRLS.');
    await connection.query('SET LOCAL search_path = vega, pg_catalog');
    const db=databaseFor(connection);
    const actor=await db.prepare('SELECT * FROM app_user WHERE id=?').bind(member.userId).first<Actor>();
    if (!actor) throw new Error('Usuario de empresa inexistente.');
    return work(db,actor);
  });
}
