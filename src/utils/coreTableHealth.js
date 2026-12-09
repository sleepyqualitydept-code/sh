/**
 * Core-table access diagnostics for the Sleepee Supabase client.
 * This reports whether the active authenticated principal can issue a
 * non-row-returning SELECT against each core table. It does not certify the
 * entire schema, and a permission denial is never described as a missing table.
 */
export const CORE_TABLES = Object.freeze([
  'user_roles',
  'profiles',
  'models',
  'production_orders',
  'serial_numbers',
  'warranty_activations'
]);

/** @typedef {'verified' | 'permission_denied' | 'auth_required' | 'not_found' | 'network_unavailable' | 'query_error'} CoreTableCheckStatus */

/**
 * @typedef {object} CoreTableDiagnostic
 * @property {CoreTableCheckStatus} status
 * @property {string} [message]
 * @property {string} [code]
 * @property {number} [httpStatus]
 */

function errorStatus(error) {
  const status = Number(error?.status);
  return Number.isFinite(status) ? status : 0;
}

/**
 * @param {unknown} error
 * @returns {CoreTableCheckStatus}
 */
export function classifyCoreTableError(error) {
  const code = String(error?.code || '').toUpperCase();
  const message = String(error?.message || '').toLowerCase();
  const status = errorStatus(error);

  if (code === 'PGRST205' || code === '42P01' || status === 404 || /relation .* does not exist|table .* not found|could not find the table/i.test(message)) {
    return 'not_found';
  }
  if (code === '42501' || status === 403 || /permission denied|row-level security|rls policy/i.test(message)) {
    return 'permission_denied';
  }
  if (status === 401 || code === 'PGRST301' || /jwt expired|invalid jwt|not authenticated/i.test(message)) {
    return 'auth_required';
  }
  if (/failed to fetch|networkerror|network request failed|fetch failed/i.test(message)) {
    return 'network_unavailable';
  }
  if (!code && status === 0) return 'network_unavailable';
  return 'query_error';
}

/**
 * @param {{from: (tableName: string) => {select: (columns: string, options: {head: boolean}) => PromiseLike<{error: ({message?: string, code?: string, status?: number} | null)}>} }} client
 * @returns {Promise<{isConnected: boolean, tableCount: number, hasCoreTables: boolean, tableDiagnostics: Record<string, CoreTableDiagnostic>, errorMessage?: string}>}
 */
export async function checkCoreTablesWithClient(client) {
  const settled = await Promise.all(CORE_TABLES.map(
    /** @returns {Promise<[string, CoreTableDiagnostic]>} */
    async (tableName) => {
      try {
        const { error } = await client
          .from(tableName)
          .select('*', { head: true });

        if (!error) return [tableName, { status: 'verified' }];

        const status = classifyCoreTableError(error);
        const httpStatus = errorStatus(error);
        return [tableName, {
          status,
          message: String(error.message || 'Supabase did not verify this table.'),
          code: error.code ? String(error.code) : undefined,
          httpStatus: httpStatus || undefined
        }];
      } catch (error) {
        return [tableName, {
          status: classifyCoreTableError(error),
          message: error instanceof Error ? error.message : 'Unexpected table-check failure.'
        }];
      }
    }
  ));

  /** @type {Record<string, CoreTableDiagnostic>} */
  const tableDiagnostics = Object.fromEntries(settled);
  const tableCount = CORE_TABLES.filter((name) => tableDiagnostics[name]?.status === 'verified').length;
  const hasCoreTables = tableCount === CORE_TABLES.length;
  const statuses = Object.values(tableDiagnostics).map((item) => item.status);
  const isConnected = statuses.some((status) => !['network_unavailable'].includes(status));

  const grouped = {
    permission_denied: CORE_TABLES.filter((name) => tableDiagnostics[name]?.status === 'permission_denied'),
    auth_required: CORE_TABLES.filter((name) => tableDiagnostics[name]?.status === 'auth_required'),
    not_found: CORE_TABLES.filter((name) => tableDiagnostics[name]?.status === 'not_found'),
    network_unavailable: CORE_TABLES.filter((name) => tableDiagnostics[name]?.status === 'network_unavailable'),
    query_error: CORE_TABLES.filter((name) => tableDiagnostics[name]?.status === 'query_error')
  };

  const messages = [];
  if (grouped.permission_denied.length) messages.push(`RLS/permission denied: ${grouped.permission_denied.join(', ')}`);
  if (grouped.auth_required.length) messages.push(`Authentication required or expired: ${grouped.auth_required.join(', ')}`);
  if (grouped.not_found.length) messages.push(`Table not found in the exposed schema: ${grouped.not_found.join(', ')}`);
  if (grouped.network_unavailable.length) messages.push(`Network unavailable: ${grouped.network_unavailable.join(', ')}`);
  if (grouped.query_error.length) messages.push(`Other query errors: ${grouped.query_error.join(', ')}`);

  return {
    isConnected,
    tableCount,
    hasCoreTables,
    tableDiagnostics,
    errorMessage: hasCoreTables ? undefined : `Core-table access verified for ${tableCount}/${CORE_TABLES.length}. ${messages.join('; ')}`
  };
}
