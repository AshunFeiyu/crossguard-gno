export const ONYX_RPC_URL = 'https://rpc.onyx.testnets.gno.land:443';
export const ONYX_GNOWEB_URL = 'https://onyx.testnets.gno.land';
export const ONYX_CHAIN_ID = 'onyx-1';

// Default namespace (updated automatically once deployed to onyx-1, or overridden via ?ns=<namespace>)
export const DEFAULT_NAMESPACE = 'g15qt4lka99m98p367f93876glkzzp7ggwyy35fz';

export interface CrossGuardEndpoints {
  namespace: string;
  pkgPath: string;
  hubPath: string;
  vaultPath: string;
  agentPath: string;
}

export function resolveEndpoints(namespace = DEFAULT_NAMESPACE): CrossGuardEndpoints {
  const ns = namespace.trim() || DEFAULT_NAMESPACE;
  return {
    namespace: ns,
    pkgPath: `gno.land/p/${ns}/crossguard`,
    hubPath: `gno.land/r/${ns}/crossguard_hub`,
    vaultPath: `gno.land/r/${ns}/crossguard_vault`,
    agentPath: `gno.land/r/${ns}/crossguard_agent`,
  };
}

export interface PolicyConfig {
  deny_ephemeral_run: boolean;
  allow_code_realms: boolean;
  restrict_callers: boolean;
  restrict_recipients: boolean;
  max_per_tx: number;
  window_seconds: number;
  max_per_window: number;
  max_calls_per_window: number;
  timelock_threshold: number;
  timelock_delay_sec: number;
  require_session_expiry: boolean;
  session_max_spend: number;
  session_max_calls: number;
}

export interface FirewallStats {
  window_spend_used: number;
  window_spend_cap: number;
  window_calls_used: number;
  window_calls_cap: number;
  total_allowed: number;
  total_denied: number;
  total_volume_allowed: number;
  total_volume_blocked: number;
  pending_queued: number;
}

export interface DecisionRecord {
  id: number;
  timestamp: number;
  height: number;
  allowed: boolean;
  reason: string;
  caller_addr: string;
  caller_pkg: string;
  caller_class: 'USER_CALL' | 'EPHEMERAL_RUN' | 'CODE_REALM' | 'UNKNOWN';
  is_session: boolean;
  action: string;
  recipient: string;
  amount: number;
  memo: string;
}

export interface VaultState {
  vault_address: string;
  pkg_path: string;
  balance_ugnot: number;
  total_spent_ugnot: number;
  owner: string;
  guardian: string;
  paused: boolean;
  pause_reason: string;
  stats: FirewallStats;
  policy: PolicyConfig;
  allowed_realms: string[];
  allowed_recipients: string[];
  revoked_sessions: string[];
  decisions: DecisionRecord[];
}

export interface HubRealmProfile {
  pkg_path: string;
  display_name: string;
  description: string;
  max_per_tx: number;
  max_per_window: number;
  window_sec: number;
  paused: boolean;
  allowed_count: number;
  blocked_count: number;
  volume_allowed: number;
  volume_blocked: number;
}

export interface HubTelemetryEvent {
  id: number;
  timestamp: number;
  height: number;
  realm_path: string;
  realm_name: string;
  allowed: boolean;
  reason: string;
  caller_class: string;
  amount: number;
  memo: string;
}

export interface HubSnapshot {
  registered_count: number;
  total_allowed: number;
  total_blocked: number;
  volume_allowed_ugnot: number;
  volume_blocked_ugnot: number;
  realms: HubRealmProfile[];
  recent_events: HubTelemetryEvent[];
}

export interface ChainStatus {
  network: string;
  height: number;
  buildVersion: string;
  latestTime: string;
}

export function formatUgnot(ugnot: number): string {
  const gnot = ugnot / 1_000_000;
  return `${gnot.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })} GNOT`;
}

export function shortAddr(addr: string): string {
  if (!addr || addr.length <= 16) return addr || '—';
  return `${addr.slice(0, 10)}...${addr.slice(-5)}`;
}
