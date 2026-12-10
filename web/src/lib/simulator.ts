import type { DecisionRecord, HubSnapshot, PolicyConfig, VaultState } from '../config';

export interface SimRequest {
  label: string;
  callerClass: 'USER_CALL' | 'EPHEMERAL_RUN' | 'CODE_REALM';
  callerAddr: string;
  callerPkg: string;
  recipient: string;
  amount: number;
  memo: string;
  isSession?: boolean;
  sessionKey?: string;
  sessionExpiresAt?: number; // unix sec; 0 = immortal
}

export interface MirrorEngineState {
  vault: VaultState;
  hub: HubSnapshot;
  sessionSpent: Record<string, number>;
  sessionCalls: Record<string, number>;
}

const DEMO_OWNER = 'g1ashunfeiyuowner00000000000000000000001';
const DEMO_GUARDIAN = 'g1guardianmonitor00000000000000000000002';
const DEMO_VAULT_ADDR = 'g1vaulttreasury0000000000000000000000003';
const DEMO_SAFE_RECIPIENT = 'g1saferecipient0000000000000000000000004';
export const DEMO_ATTACKER_ADDR = 'g1evilattacker0000000000000000000000099';
export const DEMO_SESSION_KEY = 'g1sessionkey000000000000000000000000007';

export function createInitialMirrorState(
  vaultPath: string,
  agentPath: string
): MirrorEngineState {
  const now = Math.floor(Date.now() / 1000);
  const policy: PolicyConfig = {
    deny_ephemeral_run: true,
    allow_code_realms: true,
    restrict_callers: true,
    restrict_recipients: true,
    max_per_tx: 250_000,
    window_seconds: 3600,
    max_per_window: 1_000_000,
    max_calls_per_window: 10,
    timelock_threshold: 200_000,
    timelock_delay_sec: 60,
    require_session_expiry: true,
    session_max_spend: 500_000,
    session_max_calls: 5,
  };

  const initialDecisions: DecisionRecord[] = [
    {
      id: 2,
      timestamp: now - 45,
      height: 1756165,
      allowed: false,
      reason: 'ERR_RECIPIENT_NOT_ALLOWED',
      caller_addr: DEMO_OWNER,
      caller_pkg: agentPath,
      caller_class: 'CODE_REALM',
      is_session: false,
      action: 'spend',
      recipient: DEMO_ATTACKER_ADDR,
      amount: 120_000,
      memo: 'prompt_injection_exfil',
    },
    {
      id: 1,
      timestamp: now - 120,
      height: 1756150,
      allowed: true,
      reason: 'ALLOWED',
      caller_addr: DEMO_OWNER,
      caller_pkg: agentPath,
      caller_class: 'CODE_REALM',
      is_session: false,
      action: 'spend',
      recipient: DEMO_SAFE_RECIPIENT,
      amount: 150_000,
      memo: 'scheduled_agent_payout',
    },
  ];

  const vault: VaultState = {
    vault_address: DEMO_VAULT_ADDR,
    pkg_path: vaultPath,
    balance_ugnot: 2_850_000,
    total_spent_ugnot: 150_000,
    owner: DEMO_OWNER,
    guardian: DEMO_GUARDIAN,
    paused: false,
    pause_reason: '',
    stats: {
      window_spend_used: 150_000,
      window_spend_cap: 1_000_000,
      window_calls_used: 1,
      window_calls_cap: 10,
      total_allowed: 1,
      total_denied: 1,
      total_volume_allowed: 150_000,
      total_volume_blocked: 120_000,
      pending_queued: 0,
    },
    policy,
    allowed_realms: [agentPath],
    allowed_recipients: [DEMO_OWNER, DEMO_SAFE_RECIPIENT],
    revoked_sessions: [],
    decisions: initialDecisions,
  };

  const hub: HubSnapshot = {
    registered_count: 1,
    total_allowed: 1,
    total_blocked: 1,
    volume_allowed_ugnot: 150_000,
    volume_blocked_ugnot: 120_000,
    realms: [
      {
        pkg_path: vaultPath,
        display_name: 'Agent Treasury Vault',
        description: 'Live ugnot treasury protected by CrossGuard v1.8.1 policy firewall',
        max_per_tx: policy.max_per_tx,
        max_per_window: policy.max_per_window,
        window_sec: policy.window_seconds,
        paused: false,
        allowed_count: 1,
        blocked_count: 1,
        volume_allowed: 150_000,
        volume_blocked: 120_000,
      },
    ],
    recent_events: initialDecisions.map((d) => ({
      id: d.id,
      timestamp: d.timestamp,
      height: d.height,
      realm_path: vaultPath,
      realm_name: 'Agent Treasury Vault',
      allowed: d.allowed,
      reason: d.reason,
      caller_class: d.caller_class,
      amount: d.amount,
      memo: d.memo,
    })),
  };

  return {
    vault,
    hub,
    sessionSpent: {},
    sessionCalls: {},
  };
}

/**
 * Exact deterministic TypeScript mirror of `contracts/p/crossguard/engine.go` evaluate().
 */
export function evaluateMirrorRequest(
  state: MirrorEngineState,
  req: SimRequest
): { nextState: MirrorEngineState; decision: DecisionRecord } {
  const now = Math.floor(Date.now() / 1000);
  const v = structuredClone(state.vault);
  const h = structuredClone(state.hub);
  const sessSpent = { ...state.sessionSpent };
  const sessCalls = { ...state.sessionCalls };
  const p = v.policy;

  let reason = 'ALLOWED';

  if (v.paused) {
    reason = 'ERR_CIRCUIT_BREAKER_PAUSED';
  } else if (req.amount < 0) {
    reason = 'ERR_INVALID_AMOUNT';
  } else if (req.callerClass === 'EPHEMERAL_RUN') {
    if (p.deny_ephemeral_run) {
      reason = 'ERR_EPHEMERAL_RUN_BLOCKED';
    }
  } else if (req.callerClass === 'CODE_REALM') {
    if (!p.allow_code_realms || !v.allowed_realms.includes(req.callerPkg)) {
      reason = 'ERR_CALLER_REALM_NOT_ALLOWED';
    }
  } else if (req.callerClass === 'USER_CALL') {
    if (p.restrict_callers && req.callerAddr !== v.owner) {
      reason = 'ERR_CALLER_ADDR_NOT_ALLOWED';
    }
  }

  if (reason === 'ALLOWED' && req.isSession) {
    const key = req.sessionKey || DEMO_SESSION_KEY;
    const spent = sessSpent[key] || 0;
    const calls = sessCalls[key] || 0;
    if (v.revoked_sessions.includes(key)) {
      reason = 'ERR_SESSION_REVOKED';
    } else if (p.require_session_expiry && (!req.sessionExpiresAt || req.sessionExpiresAt <= 0)) {
      reason = 'ERR_SESSION_IMMORTAL_BLOCKED';
    } else if (req.sessionExpiresAt && req.sessionExpiresAt <= now) {
      reason = 'ERR_SESSION_EXPIRED';
    } else if (p.session_max_calls > 0 && calls + 1 > p.session_max_calls) {
      reason = 'ERR_SESSION_CALL_CAP_EXCEEDED';
    } else if (p.session_max_spend > 0 && spent + req.amount > p.session_max_spend) {
      reason = 'ERR_SESSION_SPEND_CAP_EXCEEDED';
    }
  }

  if (reason === 'ALLOWED' && p.restrict_recipients && req.recipient) {
    if (!v.allowed_recipients.includes(req.recipient)) {
      reason = 'ERR_RECIPIENT_NOT_ALLOWED';
    }
  }

  if (reason === 'ALLOWED' && p.timelock_threshold > 0 && req.amount > p.timelock_threshold) {
    reason = 'ERR_TIMELOCK_REQUIRED';
  }

  if (reason === 'ALLOWED' && p.max_per_tx > 0 && req.amount > p.max_per_tx) {
    reason = 'ERR_PER_TX_CAP_EXCEEDED';
  }

  if (reason === 'ALLOWED' && p.window_seconds > 0) {
    if (p.max_calls_per_window > 0 && v.stats.window_calls_used + 1 > p.max_calls_per_window) {
      reason = 'ERR_RATE_LIMIT_EXCEEDED';
    } else if (p.max_per_window > 0 && v.stats.window_spend_used + req.amount > p.max_per_window) {
      reason = 'ERR_WINDOW_BUDGET_EXCEEDED';
    }
  }

  const allowed = reason === 'ALLOWED' && v.balance_ugnot >= req.amount;
  if (reason === 'ALLOWED' && v.balance_ugnot < req.amount) {
    reason = 'ERR_INSUFFICIENT_VAULT_BALANCE';
  }

  const nextId = (v.decisions[0]?.id ?? 0) + 1;
  const decision: DecisionRecord = {
    id: nextId,
    timestamp: now,
    height: (v.decisions[0]?.height ?? 1756165) + 1,
    allowed,
    reason,
    caller_addr: req.callerAddr,
    caller_pkg: req.callerPkg,
    caller_class: req.callerClass,
    is_session: Boolean(req.isSession),
    action: 'spend',
    recipient: req.recipient,
    amount: req.amount,
    memo: req.memo,
  };

  if (allowed) {
    v.balance_ugnot -= req.amount;
    v.total_spent_ugnot += req.amount;
    v.stats.window_spend_used += req.amount;
    v.stats.window_calls_used += 1;
    v.stats.total_allowed += 1;
    v.stats.total_volume_allowed += req.amount;
    if (req.isSession) {
      const key = req.sessionKey || DEMO_SESSION_KEY;
      sessSpent[key] = (sessSpent[key] || 0) + req.amount;
      sessCalls[key] = (sessCalls[key] || 0) + 1;
    }
    h.total_allowed += 1;
    h.volume_allowed_ugnot += req.amount;
    if (h.realms[0]) {
      h.realms[0].allowed_count += 1;
      h.realms[0].volume_allowed += req.amount;
    }
  } else {
    v.stats.total_denied += 1;
    v.stats.total_volume_blocked += req.amount;
    h.total_blocked += 1;
    h.volume_blocked_ugnot += req.amount;
    if (h.realms[0]) {
      h.realms[0].blocked_count += 1;
      h.realms[0].volume_blocked += req.amount;
    }
  }

  v.decisions = [decision, ...v.decisions].slice(0, 30);
  h.recent_events = [
    {
      id: decision.id,
      timestamp: decision.timestamp,
      height: decision.height,
      realm_path: v.pkg_path,
      realm_name: 'Agent Treasury Vault',
      allowed: decision.allowed,
      reason: decision.reason,
      caller_class: decision.caller_class,
      amount: decision.amount,
      memo: decision.memo,
    },
    ...h.recent_events,
  ].slice(0, 30);

  return {
    nextState: {
      vault: v,
      hub: h,
      sessionSpent: sessSpent,
      sessionCalls: sessCalls,
    },
    decision,
  };
}
