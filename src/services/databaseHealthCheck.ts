/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { supabase } from '../lib/supabase.ts';
import { CORE_TABLES, checkCoreTablesWithClient } from '../utils/coreTableHealth.js';

export type CoreTableName = (typeof CORE_TABLES)[number];
export type CoreTableCheckStatus =
  | 'verified'
  | 'permission_denied'
  | 'auth_required'
  | 'not_found'
  | 'network_unavailable'
  | 'query_error'
  | 'not_checked';

export interface CoreTableDiagnostic {
  status: CoreTableCheckStatus;
  message?: string;
  code?: string;
  httpStatus?: number;
}

/**
 * This is an authenticated core-table access check, not a schema certificate.
 * It cannot prove the completeness of views, RPCs, policies, storage, or realtime.
 */
export interface DatabaseHealthStatus {
  isConnected: boolean;
  projectUrl: string;
  projectRef: string;
  tableCount: number;
  hasUserRoles: boolean;
  hasProfiles: boolean;
  hasModels: boolean;
  hasProductionOrders: boolean;
  hasSerialNumbers: boolean;
  hasWarrantyActivations: boolean;
  hasCoreTables: boolean;
  requiresAuthentication: boolean;
  tableDiagnostics: Record<CoreTableName, CoreTableDiagnostic>;
  errorMessage?: string;
}

function projectDetails() {
  const projectUrl = import.meta.env.VITE_SUPABASE_URL || '';
  const matchRef = projectUrl.match(/https:\/\/([a-z0-9-]+)\.supabase\.co/i);
  return { projectUrl, projectRef: matchRef ? matchRef[1] : 'unknown-ref' };
}

function emptyDiagnostics(status: CoreTableCheckStatus): Record<CoreTableName, CoreTableDiagnostic> {
  return Object.fromEntries(CORE_TABLES.map((name) => [name, { status }])) as Record<CoreTableName, CoreTableDiagnostic>;
}

function unavailableStatus(errorMessage: string, requiresAuthentication = false): DatabaseHealthStatus {
  const { projectUrl, projectRef } = projectDetails();
  return {
    isConnected: false,
    projectUrl,
    projectRef,
    tableCount: 0,
    hasUserRoles: false,
    hasProfiles: false,
    hasModels: false,
    hasProductionOrders: false,
    hasSerialNumbers: false,
    hasWarrantyActivations: false,
    hasCoreTables: false,
    requiresAuthentication,
    tableDiagnostics: emptyDiagnostics(requiresAuthentication ? 'not_checked' : 'network_unavailable'),
    errorMessage
  };
}

export async function checkDatabaseHealth(): Promise<DatabaseHealthStatus> {
  const { projectUrl, projectRef } = projectDetails();

  if (!supabase) {
    return unavailableStatus('Supabase client is not initialized. Check VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.');
  }

  // Never probe RLS-protected business tables before an authenticated session exists.
  try {
    const { data: sessionResult, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) {
      return unavailableStatus(`Could not read the Supabase session: ${sessionError.message}`);
    }
    if (!sessionResult.session?.access_token) {
      return unavailableStatus('Sign in with an authorized Sleepee account before checking protected core tables.', true);
    }

    const result = await checkCoreTablesWithClient(supabase);
    const diagnostic = (name: CoreTableName) => result.tableDiagnostics[name];

    return {
      isConnected: result.isConnected,
      projectUrl,
      projectRef,
      tableCount: result.tableCount,
      hasUserRoles: diagnostic('user_roles').status === 'verified',
      hasProfiles: diagnostic('profiles').status === 'verified',
      hasModels: diagnostic('models').status === 'verified',
      hasProductionOrders: diagnostic('production_orders').status === 'verified',
      hasSerialNumbers: diagnostic('serial_numbers').status === 'verified',
      hasWarrantyActivations: diagnostic('warranty_activations').status === 'verified',
      hasCoreTables: result.hasCoreTables,
      requiresAuthentication: false,
      tableDiagnostics: result.tableDiagnostics,
      errorMessage: result.errorMessage
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unexpected Supabase health-check failure.';
    return unavailableStatus(`Supabase core-table diagnostic failed: ${message}`);
  }
}
