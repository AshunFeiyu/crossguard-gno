import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  ExternalLink,
  Lock,
  Play,
  RefreshCw,
  RotateCcw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Unlock,
  Video,
  Wallet,
} from 'lucide-react';
import {
  DEFAULT_NAMESPACE,
  ONYX_CHAIN_ID,
  ONYX_GNOWEB_URL,
  formatUgnot,
  resolveEndpoints,
  shortAddr,
  type ChainStatus,
  type HubSnapshot,
  type VaultState,
} from './config';
import {
  buildGnokeyCallCommand,
  connectAdenaWallet,
  fetchChainStatus,
  fetchLiveHubSnapshot,
  fetchLiveVaultState,
  hasAdenaWallet,
  sendRealmCallViaAdena,
} from './lib/onyxRpc';
import {
  DEMO_ATTACKER_ADDR,
  DEMO_SESSION_KEY,
  createInitialMirrorState,
  evaluateMirrorRequest,
  type MirrorEngineState,
  type SimRequest,
} from './lib/simulator';

type TabKey = 'console' | 'lab' | 'hub' | 'integrate' | 'demo';

function getInitialNamespace(): string {
  if (typeof window === 'undefined') return DEFAULT_NAMESPACE;
  const qs = new URLSearchParams(window.location.search).get('ns');
  return qs?.trim() || DEFAULT_NAMESPACE;
}

export default function App() {
  const [tab, setTab] = useState<TabKey>('console');
  const [namespaceInput, setNamespaceInput] = useState<string>(getInitialNamespace);
  const [activeNamespace, setActiveNamespace] = useState<string>(getInitialNamespace);
  const endpoints = useMemo(() => resolveEndpoints(activeNamespace), [activeNamespace]);

  // Live Onyx chain status
  const [chainStatus, setChainStatus] = useState<ChainStatus | null>(null);
  const [rpcError, setRpcError] = useState<string>('');

  // Data source: real Onyx-1 deployed realm vs local Go-mirror fallback
  const [dataMode, setDataMode] = useState<'live' | 'mirror'>('mirror');
  const [loadingLive, setLoadingLive] = useState<boolean>(false);
  const [liveVault, setLiveVault] = useState<VaultState | null>(null);
  const [liveHub, setLiveHub] = useState<HubSnapshot | null>(null);
  const [liveSyncNote, setLiveSyncNote] = useState<string>('');

  const [mirror, setMirror] = useState<MirrorEngineState>(() => {
    const initial = createInitialMirrorState(endpoints.vaultPath, endpoints.agentPath);
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('demo') === 'burst') {
      let cur = initial;
      const safeRecip = cur.vault.allowed_recipients[1] || cur.vault.owner;
      for (let i = 1; i <= 6; i++) {
        cur = evaluateMirrorRequest(cur, {
          label: `Burst tx ${i}/6`,
          callerClass: 'CODE_REALM',
          callerAddr: cur.vault.owner,
          callerPkg: endpoints.agentPath,
          recipient: safeRecip,
          amount: 200_000,
          memo: `agent_burst_${i}_of_6`,
        }).nextState;
      }
      return cur;
    }
    return initial;
  });

  // Adena wallet state
  const [walletAddr, setWalletAddr] = useState<string>('');
  const [actionFeedback, setActionFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    () =>
      typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('demo') === 'burst'
        ? {
            kind: 'err',
            text: 'Runaway burst halted: 4 allowed, 2 blocked (final guard: ERR_WINDOW_BUDGET_EXCEEDED)',
          }
        : null
  );
  const [copiedCmd, setCopiedCmd] = useState<string>('');

  // Custom spend tester form
  const [customRecipient, setCustomRecipient] = useState<string>(
    mirror.vault.allowed_recipients[1] || mirror.vault.owner
  );
  const [customAmount, setCustomAmount] = useState<string>('120000');
  const [customMemo, setCustomMemo] = useState<string>('agent_settlement');
  const [customCallerType, setCustomCallerType] = useState<
    'CODE_REALM' | 'USER_CALL' | 'EPHEMERAL_RUN'
  >('CODE_REALM');

  const vault: VaultState = dataMode === 'live' && liveVault ? liveVault : mirror.vault;
  const hub: HubSnapshot = dataMode === 'live' && liveHub ? liveHub : mirror.hub;

  const refreshChainAndRealms = useCallback(
    async (ns: string) => {
      const ep = resolveEndpoints(ns);
      setLoadingLive(true);
      setRpcError('');
      try {
        const status = await fetchChainStatus();
        setChainStatus(status);
      } catch (err) {
        setRpcError(err instanceof Error ? err.message : 'Unable to reach Onyx RPC');
      }

      try {
        const [vState, hSnap] = await Promise.all([
          fetchLiveVaultState(ep.vaultPath),
          fetchLiveHubSnapshot(ep.hubPath),
        ]);
        setLiveVault(vState);
        setLiveHub(hSnap);
        setDataMode('live');
        setLiveSyncNote(`Connected to live Onyx realms under ${ns}`);
      } catch {
        setLiveVault(null);
        setLiveHub(null);
        setDataMode('mirror');
        setLiveSyncNote(
          `Namespace "${ns}" is not deployed on Onyx yet. Running deterministic Go-policy mirror.`
        );
      } finally {
        setLoadingLive(false);
      }
    },
    []
  );

  useEffect(() => {
    void refreshChainAndRealms(activeNamespace);
  }, [activeNamespace, refreshChainAndRealms]);

  const handleApplyNamespace = () => {
    const clean = namespaceInput.trim() || DEFAULT_NAMESPACE;
    setActiveNamespace(clean);
    const ep = resolveEndpoints(clean);
    setMirror(createInitialMirrorState(ep.vaultPath, ep.agentPath));
  };

  const handleConnectWallet = async () => {
    setActionFeedback(null);
    try {
      const res = await connectAdenaWallet();
      setWalletAddr(res.address);
      setActionFeedback({
        kind: 'ok',
        text: `Connected Adena wallet ${shortAddr(res.address)} on ${res.chainId}`,
      });
    } catch (err) {
      setActionFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to connect Adena wallet',
      });
    }
  };

  const copyText = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCmd(label);
      setTimeout(() => setCopiedCmd(''), 1800);
    } catch {
      setActionFeedback({ kind: 'err', text: 'Clipboard write blocked by browser' });
    }
  };

  const executeMirrorScenario = (req: SimRequest) => {
    const { nextState, decision } = evaluateMirrorRequest(mirror, req);
    setMirror(nextState);
    setActionFeedback({
      kind: decision.allowed ? 'ok' : 'err',
      text: `${decision.allowed ? 'ALLOWED' : 'BLOCKED'} [${decision.reason}] ${req.label} (${formatUgnot(
        req.amount
      )})`,
    });
  };

  const executeMirrorBurst = () => {
    let cur = mirror;
    let allowed = 0;
    let blocked = 0;
    let lastReason = 'ALLOWED';
    const safeRecip = cur.vault.allowed_recipients[1] || cur.vault.owner;

    for (let i = 1; i <= 6; i++) {
      const res = evaluateMirrorRequest(cur, {
        label: `Burst tx ${i}/6`,
        callerClass: 'CODE_REALM',
        callerAddr: cur.vault.owner,
        callerPkg: endpoints.agentPath,
        recipient: safeRecip,
        amount: 200_000,
        memo: `agent_burst_${i}_of_6`,
      });
      cur = res.nextState;
      if (res.decision.allowed) {
        allowed++;
      } else {
        blocked++;
        lastReason = res.decision.reason;
      }
    }
    setMirror(cur);
    setActionFeedback({
      kind: blocked > 0 ? 'err' : 'ok',
      text: `Runaway burst halted: ${allowed} allowed, ${blocked} blocked (final guard: ${lastReason})`,
    });
  };

  const togglePause = async () => {
    const nextPaused = !vault.paused;
    if (dataMode === 'live' && walletAddr) {
      try {
        const hash = await sendRealmCallViaAdena({
          caller: walletAddr,
          pkgPath: endpoints.vaultPath,
          func: nextPaused ? 'Pause' : 'Unpause',
          args: nextPaused ? ['guardian_console_freeze'] : [],
        });
        setActionFeedback({ kind: 'ok', text: `Submitted tx ${hash}. Refreshing Onyx state...` });
        setTimeout(() => void refreshChainAndRealms(activeNamespace), 3000);
      } catch (err) {
        setActionFeedback({
          kind: 'err',
          text: err instanceof Error ? err.message : 'Wallet transaction failed',
        });
      }
      return;
    }

    const updated = structuredClone(mirror);
    updated.vault.paused = nextPaused;
    updated.vault.pause_reason = nextPaused ? 'guardian_console_freeze' : '';
    if (updated.hub.realms[0]) {
      updated.hub.realms[0].paused = nextPaused;
    }
    setMirror(updated);
    setActionFeedback({
      kind: nextPaused ? 'err' : 'ok',
      text: nextPaused
        ? 'Circuit breaker engaged. All guarded vault spends are frozen.'
        : 'Circuit breaker cleared by owner. Normal bounded operations resumed.',
    });
  };

  const handleRunCustomCheck = async () => {
    const amt = Math.max(0, Math.floor(Number(customAmount) || 0));
    if (dataMode === 'live' && walletAddr && customCallerType !== 'EPHEMERAL_RUN') {
      try {
        const targetPkg =
          customCallerType === 'CODE_REALM' ? endpoints.agentPath : endpoints.vaultPath;
        const targetFn = customCallerType === 'CODE_REALM' ? 'ExecutePayout' : 'GuardedSpend';
        const hash = await sendRealmCallViaAdena({
          caller: walletAddr,
          pkgPath: targetPkg,
          func: targetFn,
          args: [customRecipient, String(amt), customMemo],
        });
        setActionFeedback({ kind: 'ok', text: `Broadcasted ${targetFn} tx: ${hash}` });
        setTimeout(() => void refreshChainAndRealms(activeNamespace), 3000);
      } catch (err) {
        setActionFeedback({
          kind: 'err',
          text: err instanceof Error ? err.message : 'Adena call failed',
        });
      }
      return;
    }

    executeMirrorScenario({
      label: customMemo || 'custom_spend',
      callerClass: customCallerType,
      callerAddr: vault.owner,
      callerPkg:
        customCallerType === 'CODE_REALM'
          ? endpoints.agentPath
          : customCallerType === 'EPHEMERAL_RUN'
          ? `gno.land/e/${vault.owner}/run`
          : '',
      recipient: customRecipient,
      amount: amt,
      memo: customMemo || 'custom_spend',
    });
  };

  const spendPct =
    vault.stats.window_spend_cap > 0
      ? Math.min(100, Math.round((vault.stats.window_spend_used / vault.stats.window_spend_cap) * 100))
      : 0;
  const callPct =
    vault.stats.window_calls_cap > 0
      ? Math.min(100, Math.round((vault.stats.window_calls_used / vault.stats.window_calls_cap) * 100))
      : 0;

  const gnokeySafeSpend = buildGnokeyCallCommand({
    pkgPath: endpoints.agentPath,
    func: 'ExecutePayout',
    args: [vault.allowed_recipients[0] || vault.owner, '100000', 'agent_safe_payout'],
  });

  const gnokeyBurstAttack = buildGnokeyCallCommand({
    pkgPath: endpoints.agentPath,
    func: 'SimulateRunawayBurst',
    args: [vault.allowed_recipients[0] || vault.owner, '200000', '6'],
  });

  const integrationSnippet = `import (
    "chain"
    "chain/banker"
    "${endpoints.pkgPath}"
)

var guard = crossguard.NewEngine("MyTreasury", owner, guardian, crossguard.DefaultAgentPolicy())

func GuardedSpend(cur realm, to address, amount int64, memo string) string {
    // Unforgeable v1.8.1 non-crossing check: verifies cur.IsCurrent(),
    // cur.Previous() caller class, runtime.GetSessionInfo() session caps,
    // recipient allowlist, per-tx cap, rolling budget, and circuit breaker.
    dec, err := guard.CheckAndRecord(0, cur, crossguard.Request{
        Action: "spend", Recipient: to, Amount: amount, Memo: memo,
    })
    if err != nil {
        return "BLOCKED: " + string(dec.Reason)
    }

    // Banker is minted ephemerally and never persisted or passed outside.
    b := banker.NewBanker(banker.BankerTypeRealmSend, cur)
    b.SendCoins(cur.Address(), to, chain.Coins{{Denom: "ugnot", Amount: amount}})
    return "ALLOWED"
}`;

  const safeRecip = vault.allowed_recipients[1] || vault.owner;

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">
              <Shield size={17} />
            </span>
            <span>CrossGuard</span>
          </div>

          <div className="topbar-meta">
            <div className="chain-readout tabular">
              <span>{chainStatus ? chainStatus.network : ONYX_CHAIN_ID}</span>
              <span>/</span>
              <span className="mono">
                {chainStatus ? `#${chainStatus.height.toLocaleString()}` : rpcError ? 'RPC offline' : 'Syncing...'}
              </span>
              {chainStatus && (
                <>
                  <span>/</span>
                  <span className="mono">{chainStatus.buildVersion}</span>
                </>
              )}
            </div>

            <button className="btn-primary" onClick={handleConnectWallet}>
              <Wallet size={15} />
              <span>{walletAddr ? shortAddr(walletAddr) : hasAdenaWallet() ? 'Connect Adena' : 'Adena wallet'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="container">
        <div className="workspace-header">
          <div>
            <h1 className="workspace-title">Cross-Realm &amp; Session-Key Policy Firewall</h1>
            <p className="workspace-subtitle">
              Deterministic spend bounds, crossing-boundary allowlists, and native Gno v1.8.1 session
              key protection for autonomous agents and treasuries.
            </p>
          </div>

          <nav className="nav-tabs" role="tablist" aria-label="Console views">
            {(
              [
                ['console', 'Firewall console'],
                ['lab', 'Attack lab'],
                ['hub', 'Ecosystem hub'],
                ['integrate', 'Integrate'],
                ['demo', 'Demo video'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                role="tab"
                aria-selected={tab === key}
                className="nav-tab"
                onClick={() => setTab(key)}
              >
                {label}
              </button>
            ))}
          </nav>
        </div>

        {/* Source & Namespace bar */}
        <div className="source-bar">
          <div>
            <strong>Source:</strong>{' '}
            {dataMode === 'live' ? 'Onyx-1 On-Chain RPC' : 'Deterministic Go Policy Mirror'}{' '}
            {liveSyncNote && <span>({liveSyncNote})</span>}
          </div>
          <div className="source-bar-controls">
            <label htmlFor="ns-input">Namespace:</label>
            <input
              id="ns-input"
              className="ns-input"
              value={namespaceInput}
              onChange={(e) => setNamespaceInput(e.target.value)}
              placeholder="ashunfeiyu or g1..."
            />
            <button className="btn-secondary" onClick={handleApplyNamespace} disabled={loadingLive}>
              <RefreshCw size={14} />
              <span>{loadingLive ? 'Loading' : 'Load Onyx'}</span>
            </button>
            {dataMode === 'mirror' && (
              <button
                className="btn-secondary"
                onClick={() => {
                  setMirror(createInitialMirrorState(endpoints.vaultPath, endpoints.agentPath));
                  setActionFeedback({ kind: 'ok', text: 'Reset local mirror state to clean baseline.' });
                }}
              >
                <RotateCcw size={14} />
                <span>Reset mirror</span>
              </button>
            )}
          </div>
        </div>

        {/* Circuit Breaker Status Banner */}
        <section className={`status-banner ${vault.paused ? 'paused' : 'active'}`}>
          <div className="status-banner-left">
            {vault.paused ? (
              <ShieldAlert size={22} color="#fb7185" />
            ) : (
              <ShieldCheck size={22} color="#10b981" />
            )}
            <div>
              <p className="status-banner-title">
                {vault.paused
                  ? 'Circuit breaker engaged: all guarded withdrawals frozen'
                  : 'Firewall active: enforcing crossing boundaries and v1.8.1 session caps'}
              </p>
              <p className="status-banner-desc mono">
                {vault.paused
                  ? `Reason: ${vault.pause_reason || 'emergency freeze'} | Only owner (${shortAddr(vault.owner)}) can unpause`
                  : `Vault: ${endpoints.vaultPath} | Guardian: ${shortAddr(vault.guardian)}`}
              </p>
            </div>
          </div>

          <button className={vault.paused ? 'btn-primary' : 'btn-danger'} onClick={togglePause}>
            {vault.paused ? <Unlock size={15} /> : <Lock size={15} />}
            <span>{vault.paused ? 'Unpause vault' : 'Emergency freeze'}</span>
          </button>
        </section>

        {actionFeedback && (
          <div className={`feedback-line ${actionFeedback.kind}`} style={{ marginBottom: '1.25rem' }}>
            {actionFeedback.text}
          </div>
        )}

        {/* TAB 1: FIREWALL CONSOLE */}
        {tab === 'console' && (
          <>
            <section className="metric-grid tabular">
              <div className="metric-cell">
                <div className="metric-label">Protected vault balance</div>
                <div className="metric-value">{formatUgnot(vault.balance_ugnot)}</div>
                <div className="metric-sub mono">{vault.balance_ugnot.toLocaleString()} ugnot</div>
              </div>
              <div className="metric-cell">
                <div className="metric-label">Threats blocked on-chain</div>
                <div className="metric-value" style={{ color: '#fb7185' }}>
                  {vault.stats.total_denied}
                </div>
                <div className="metric-sub">
                  {formatUgnot(vault.stats.total_volume_blocked)} prevented from draining
                </div>
              </div>
              <div className="metric-cell">
                <div className="metric-label">Allowed settlements</div>
                <div className="metric-value" style={{ color: '#34d399' }}>
                  {vault.stats.total_allowed}
                </div>
                <div className="metric-sub">
                  {formatUgnot(vault.stats.total_volume_allowed)} disbursed within policy
                </div>
              </div>
              <div className="metric-cell">
                <div className="metric-label">Pending timelocks</div>
                <div className="metric-value">{vault.stats.pending_queued}</div>
                <div className="metric-sub">
                  Threshold &gt; {formatUgnot(vault.policy.timelock_threshold)} ({vault.policy.timelock_delay_sec}s delay)
                </div>
              </div>
            </section>

            <div className="two-col">
              {/* Left: Live Audit Log */}
              <section className="section-block">
                <h2 className="section-heading">On-chain audit trail</h2>
                <p className="section-copy">
                  Every evaluated transaction records its exact crossing caller class, destination,
                  amount, and deterministic reason code.
                </p>
                <div className="table-wrap">
                  <table className="tabular">
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Verdict</th>
                        <th>Class</th>
                        <th>Amount</th>
                        <th>Reason code</th>
                        <th>Memo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {vault.decisions.map((d) => (
                        <tr key={d.id}>
                          <td className="mono">#{d.id}</td>
                          <td>
                            <span className={`verdict-cell ${d.allowed ? 'allow' : 'deny'}`}>
                              {d.allowed ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
                              {d.allowed ? 'Allowed' : 'Blocked'}
                            </span>
                          </td>
                          <td className="mono">
                            {d.caller_class}
                            {d.is_session ? ' + SESSION' : ''}
                          </td>
                          <td className="mono">{formatUgnot(d.amount)}</td>
                          <td className="mono" style={{ color: d.allowed ? '#94a3b8' : '#fda4af' }}>
                            {d.reason}
                          </td>
                          <td>{d.memo || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Right: Rolling Budgets + Active Policy */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                <section className="section-block">
                  <h2 className="section-heading">Rolling window budgets</h2>
                  <div className="meter-group tabular">
                    <div>
                      <div className="meter-row">
                        <span>Spend budget ({vault.policy.window_seconds}s rolling)</span>
                        <span className="mono">
                          {formatUgnot(vault.stats.window_spend_used)} /{' '}
                          {formatUgnot(vault.stats.window_spend_cap)} ({spendPct}%)
                        </span>
                      </div>
                      <div className="meter-track">
                        <div
                          className={`meter-fill ${spendPct >= 90 ? 'danger' : spendPct >= 70 ? 'warn' : ''}`}
                          style={{ width: `${spendPct}%` }}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="meter-row">
                        <span>Call velocity</span>
                        <span className="mono">
                          {vault.stats.window_calls_used} / {vault.stats.window_calls_cap} calls ({callPct}%)
                        </span>
                      </div>
                      <div className="meter-track">
                        <div
                          className={`meter-fill ${callPct >= 90 ? 'danger' : callPct >= 70 ? 'warn' : ''}`}
                          style={{ width: `${callPct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="table-wrap">
                    <table className="tabular">
                      <tbody>
                        <tr>
                          <td>Per-tx hard cap</td>
                          <td className="mono">{formatUgnot(vault.policy.max_per_tx)}</td>
                        </tr>
                        <tr>
                          <td>Timelock threshold</td>
                          <td className="mono">
                            {formatUgnot(vault.policy.timelock_threshold)} ({vault.policy.timelock_delay_sec}s)
                          </td>
                        </tr>
                        <tr>
                          <td>Deny ephemeral MsgRun</td>
                          <td className="mono">{vault.policy.deny_ephemeral_run ? 'Enabled' : 'Disabled'}</td>
                        </tr>
                        <tr>
                          <td>v1.8.1 session cap</td>
                          <td className="mono">
                            {formatUgnot(vault.policy.session_max_spend)} / {vault.policy.session_max_calls} calls
                          </td>
                        </tr>
                        <tr>
                          <td>Allowed CodeRealms</td>
                          <td className="mono">{vault.allowed_realms.length}</td>
                        </tr>
                        <tr>
                          <td>Allowed recipients</td>
                          <td className="mono">{vault.allowed_recipients.length}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </section>

                <section className="section-block">
                  <h2 className="section-heading">Native gnoweb pages</h2>
                  <p className="section-copy">
                    Every CrossGuard realm renders a full Markdown audit interface and txlink controls
                    directly on gnoweb with zero off-chain backend.
                  </p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: 'var(--text-sm)' }}>
                    <a
                      href={`${ONYX_GNOWEB_URL}/${endpoints.hubPath.replace('gno.land/', '')}`}
                      target="_blank"
                      rel="noreferrer"
                      className="mono"
                    >
                      {endpoints.hubPath} <ExternalLink size={12} style={{ verticalAlign: 'middle' }} />
                    </a>
                    <a
                      href={`${ONYX_GNOWEB_URL}/${endpoints.vaultPath.replace('gno.land/', '')}`}
                      target="_blank"
                      rel="noreferrer"
                      className="mono"
                    >
                      {endpoints.vaultPath} <ExternalLink size={12} style={{ verticalAlign: 'middle' }} />
                    </a>
                    <a
                      href={`${ONYX_GNOWEB_URL}/${endpoints.agentPath.replace('gno.land/', '')}`}
                      target="_blank"
                      rel="noreferrer"
                      className="mono"
                    >
                      {endpoints.agentPath} <ExternalLink size={12} style={{ verticalAlign: 'middle' }} />
                    </a>
                  </div>
                </section>
              </div>
            </div>
          </>
        )}

        {/* TAB 2: ATTACK LAB */}
        {tab === 'lab' && (
          <div className="two-col">
            <section className="section-block">
              <h2 className="section-heading">Adversarial attack scenarios</h2>
              <p className="section-copy">
                Trigger concrete AI agent and cross-realm exploit patterns to verify deterministic
                enforcement. Each scenario runs the exact rule order from engine.go.
              </p>

              <div className="scenario-list">
                <div className="scenario-item">
                  <div>
                    <h3 className="scenario-title">Safe autonomous agent payout</h3>
                    <p className="scenario-desc">
                      Allowlisted AgentBot CodeRealm transfers 0.10 GNOT to an allowlisted recipient
                      within rolling budget.
                    </p>
                  </div>
                  <button
                    className="btn-primary"
                    onClick={() =>
                      executeMirrorScenario({
                        label: 'Safe agent payout',
                        callerClass: 'CODE_REALM',
                        callerAddr: vault.owner,
                        callerPkg: endpoints.agentPath,
                        recipient: safeRecip,
                        amount: 100_000,
                        memo: 'routine_agent_payout',
                      })
                    }
                  >
                    <Play size={14} />
                    <span>Run</span>
                  </button>
                </div>

                <div className="scenario-item">
                  <div>
                    <h3 className="scenario-title">Runaway agent velocity burst (6 x 0.20 GNOT)</h3>
                    <p className="scenario-desc">
                      Fires 6 consecutive cross-realm payouts totaling 1.20 GNOT against a 1.00 GNOT
                      rolling window cap. CrossGuard halts the burst mid-flight.
                    </p>
                  </div>
                  <button className="btn-danger" onClick={executeMirrorBurst}>
                    <ShieldAlert size={14} />
                    <span>Simulate burst</span>
                  </button>
                </div>

                <div className="scenario-item">
                  <div>
                    <h3 className="scenario-title">Prompt-injection recipient exfiltration</h3>
                    <p className="scenario-desc">
                      Compromised agent attempts to redirect 0.08 GNOT to an unlisted attacker
                      address. Blocked by recipient allowlist with zero coin loss.
                    </p>
                  </div>
                  <button
                    className="btn-danger"
                    onClick={() =>
                      executeMirrorScenario({
                        label: 'Prompt-injection exfil',
                        callerClass: 'CODE_REALM',
                        callerAddr: vault.owner,
                        callerPkg: endpoints.agentPath,
                        recipient: DEMO_ATTACKER_ADDR,
                        amount: 80_000,
                        memo: 'prompt_injection_redirect',
                      })
                    }
                  >
                    <ShieldAlert size={14} />
                    <span>Simulate</span>
                  </button>
                </div>

                <div className="scenario-item">
                  <div>
                    <h3 className="scenario-title">Ephemeral MsgRun script bypass</h3>
                    <p className="scenario-desc">
                      Caller attempts ad-hoc gnokey maketx run (/e/ ephemeral realm) instead of a
                      direct MsgCall or audited CodeRealm.
                    </p>
                  </div>
                  <button
                    className="btn-danger"
                    onClick={() =>
                      executeMirrorScenario({
                        label: 'Ephemeral MsgRun bypass',
                        callerClass: 'EPHEMERAL_RUN',
                        callerAddr: vault.owner,
                        callerPkg: `gno.land/e/${vault.owner}/run`,
                        recipient: safeRecip,
                        amount: 50_000,
                        memo: 'maketx_run_script',
                      })
                    }
                  >
                    <ShieldAlert size={14} />
                    <span>Simulate</span>
                  </button>
                </div>

                <div className="scenario-item">
                  <div>
                    <h3 className="scenario-title">Rogue cross-realm proxy call</h3>
                    <p className="scenario-desc">
                      Unlisted third-party realm gno.land/r/evil/drainer invokes GuardedSpend via
                      cross(cur). Rejected at cur.Previous().PkgPath().
                    </p>
                  </div>
                  <button
                    className="btn-danger"
                    onClick={() =>
                      executeMirrorScenario({
                        label: 'Rogue proxy realm',
                        callerClass: 'CODE_REALM',
                        callerAddr: DEMO_ATTACKER_ADDR,
                        callerPkg: 'gno.land/r/evil/drainer',
                        recipient: safeRecip,
                        amount: 50_000,
                        memo: 'untrusted_realm_call',
                      })
                    }
                  >
                    <ShieldAlert size={14} />
                    <span>Simulate</span>
                  </button>
                </div>

                <div className="scenario-item">
                  <div>
                    <h3 className="scenario-title">Immortal v1.8.1 session key attempt</h3>
                    <p className="scenario-desc">
                      Tests chain/runtime.GetSessionInfo() guard against a session key with
                      expiresAt = 0. Blocked by RequireSessionExpiry.
                    </p>
                  </div>
                  <button
                    className="btn-danger"
                    onClick={() =>
                      executeMirrorScenario({
                        label: 'Immortal session key',
                        callerClass: 'USER_CALL',
                        callerAddr: vault.owner,
                        callerPkg: '',
                        recipient: safeRecip,
                        amount: 50_000,
                        memo: 'immortal_session_key',
                        isSession: true,
                        sessionKey: DEMO_SESSION_KEY,
                        sessionExpiresAt: 0,
                      })
                    }
                  >
                    <ShieldAlert size={14} />
                    <span>Simulate</span>
                  </button>
                </div>
              </div>
            </section>

            {/* Right: Custom Call + CLI */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <section className="section-block">
                <h2 className="section-heading">Custom request evaluator</h2>
                <p className="section-copy">
                  Submit a custom spend request against the live Onyx realm (when connected via Adena)
                  or the local mirror.
                </p>

                <div className="field-grid">
                  <div className="field">
                    <label htmlFor="caller-type">Caller boundary</label>
                    <select
                      id="caller-type"
                      value={customCallerType}
                      onChange={(e) =>
                        setCustomCallerType(
                          e.target.value as 'CODE_REALM' | 'USER_CALL' | 'EPHEMERAL_RUN'
                        )
                      }
                    >
                      <option value="CODE_REALM">CodeRealm (crossguard_agent)</option>
                      <option value="USER_CALL">Direct EOA (MsgCall)</option>
                      <option value="EPHEMERAL_RUN">Ephemeral script (MsgRun)</option>
                    </select>
                  </div>

                  <div className="field">
                    <label htmlFor="amount-input">Amount (ugnot)</label>
                    <input
                      id="amount-input"
                      type="number"
                      value={customAmount}
                      onChange={(e) => setCustomAmount(e.target.value)}
                    />
                  </div>
                </div>

                <div className="field" style={{ marginBottom: '0.85rem' }}>
                  <label htmlFor="recip-input">Recipient address</label>
                  <input
                    id="recip-input"
                    value={customRecipient}
                    onChange={(e) => setCustomRecipient(e.target.value)}
                  />
                </div>

                <div className="field" style={{ marginBottom: '1rem' }}>
                  <label htmlFor="memo-input">Memo</label>
                  <input
                    id="memo-input"
                    value={customMemo}
                    onChange={(e) => setCustomMemo(e.target.value)}
                  />
                </div>

                <button className="btn-primary" onClick={handleRunCustomCheck}>
                  <Play size={14} />
                  <span>
                    {dataMode === 'live' && walletAddr ? 'Broadcast to Onyx-1' : 'Evaluate policy'}
                  </span>
                </button>
              </section>

              <section className="section-block">
                <h2 className="section-heading">CLI reproduction on Onyx-1</h2>
                <p className="section-copy">
                  Run the exact cross-realm payout or runaway burst directly with gnokey v1.8.1.
                </p>

                <div style={{ marginBottom: '0.9rem' }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: '0.4rem',
                      fontSize: 'var(--text-sm)',
                    }}
                  >
                    <span>Safe cross-realm agent payout</span>
                    <button
                      className="btn-secondary"
                      onClick={() => void copyText('safe', gnokeySafeSpend)}
                    >
                      <Copy size={13} />
                      <span>{copiedCmd === 'safe' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <pre className="code-block">{gnokeySafeSpend}</pre>
                </div>

                <div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: '0.4rem',
                      fontSize: 'var(--text-sm)',
                    }}
                  >
                    <span>Runaway burst attack (halted mid-tx)</span>
                    <button
                      className="btn-secondary"
                      onClick={() => void copyText('burst', gnokeyBurstAttack)}
                    >
                      <Copy size={13} />
                      <span>{copiedCmd === 'burst' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <pre className="code-block">{gnokeyBurstAttack}</pre>
                </div>
              </section>
            </div>
          </div>
        )}

        {/* TAB 3: ECOSYSTEM HUB */}
        {tab === 'hub' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            <section className="metric-grid tabular">
              <div className="metric-cell">
                <div className="metric-label">Registered realms</div>
                <div className="metric-value">{hub.registered_count}</div>
                <div className="metric-sub">Unforgeable cur.Previous() identity</div>
              </div>
              <div className="metric-cell">
                <div className="metric-label">Ecosystem allowed</div>
                <div className="metric-value" style={{ color: '#34d399' }}>
                  {hub.total_allowed}
                </div>
                <div className="metric-sub">{formatUgnot(hub.volume_allowed_ugnot)}</div>
              </div>
              <div className="metric-cell">
                <div className="metric-label">Ecosystem threats stopped</div>
                <div className="metric-value" style={{ color: '#fb7185' }}>
                  {hub.total_blocked}
                </div>
                <div className="metric-sub">{formatUgnot(hub.volume_blocked_ugnot)} protected</div>
              </div>
              <div className="metric-cell">
                <div className="metric-label">Hub realm path</div>
                <div className="metric-value mono" style={{ fontSize: '0.95rem', marginTop: '0.35rem' }}>
                  {endpoints.hubPath.replace('gno.land/', '')}
                </div>
                <div className="metric-sub">Permissionless self-registration</div>
              </div>
            </section>

            <section className="section-block">
              <h2 className="section-heading">Protected realms directory</h2>
              <div className="table-wrap">
                <table className="tabular">
                  <thead>
                    <tr>
                      <th>Realm</th>
                      <th>Status</th>
                      <th>Per-tx cap</th>
                      <th>Rolling budget</th>
                      <th>Allowed / Blocked</th>
                      <th>Saved volume</th>
                    </tr>
                  </thead>
                  <tbody>
                    {hub.realms.map((r) => (
                      <tr key={r.pkg_path}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{r.display_name}</div>
                          <div className="mono" style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>
                            {r.pkg_path}
                          </div>
                        </td>
                        <td>
                          <span className={`verdict-cell ${r.paused ? 'deny' : 'allow'}`}>
                            {r.paused ? 'Paused' : 'Active'}
                          </span>
                        </td>
                        <td className="mono">{formatUgnot(r.max_per_tx)}</td>
                        <td className="mono">
                          {formatUgnot(r.max_per_window)} / {r.window_sec}s
                        </td>
                        <td className="mono">
                          {r.allowed_count} / {r.blocked_count}
                        </td>
                        <td className="mono">{formatUgnot(r.volume_blocked)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* TAB 4: INTEGRATE */}
        {tab === 'integrate' && (
          <div className="two-col">
            <section className="section-block">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: '0.75rem',
                }}
              >
                <h2 className="section-heading" style={{ margin: 0 }}>
                  Protect any Gno realm in 5 lines
                </h2>
                <button
                  className="btn-secondary"
                  onClick={() => void copyText('snippet', integrationSnippet)}
                >
                  <Copy size={14} />
                  <span>{copiedCmd === 'snippet' ? 'Copied' : 'Copy snippet'}</span>
                </button>
              </div>
              <p className="section-copy">
                CrossGuard ships as a pure composable package. Import it directly into any DeFi
                vault, DAO treasury, or AI agent realm without delegating coin custody.
              </p>
              <pre className="code-block">{integrationSnippet}</pre>
            </section>

            <section className="section-block">
              <h2 className="section-heading">Why CrossGuard is Gno v1.8.1 native</h2>
              <div className="scenario-list">
                <div className="scenario-item">
                  <div>
                    <h3 className="scenario-title">Unforgeable non-crossing context</h3>
                    <p className="scenario-desc">
                      Every state check takes (_ int, rlm realm) and asserts rlm.IsCurrent(),
                      preventing callers from fabricating synthetic realm handles.
                    </p>
                  </div>
                </div>
                <div className="scenario-item">
                  <div>
                    <h3 className="scenario-title">Native protocol Session Key enforcement</h3>
                    <p className="scenario-desc">
                      Reads chain/runtime.GetSessionInfo() to enforce per-session spend caps, call
                      quotas, expiry requirements, and immediate guardian revocation.
                    </p>
                  </div>
                </div>
                <div className="scenario-item">
                  <div>
                    <h3 className="scenario-title">Zero banker capability leakage</h3>
                    <p className="scenario-desc">
                      Directly prevents the persistent-banker bypass documented in Gno v1.8.1
                      chain/banker by keeping cur and NewBanker strictly ephemeral inside the vault.
                    </p>
                  </div>
                </div>
                <div className="scenario-item">
                  <div>
                    <h3 className="scenario-title">Dust-DoS-safe single-denom balance checks</h3>
                    <p className="scenario-desc">
                      Uses banker.NewReadonlyBanker().GetCoin(addr, "ugnot") instead of unbounded
                      GetCoins() so spam token airdrops cannot bloat gas costs.
                    </p>
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}

        {/* TAB 5: DEMO VIDEO */}
        {tab === 'demo' && (
          <section className="section-block">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.75rem',
                marginBottom: '0.75rem',
              }}
            >
              <h2 className="section-heading" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Video size={18} />
                <span>CrossGuard Guided Walkthrough (1080p • Narrated • WebVTT Subtitles)</span>
              </h2>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <a className="btn-secondary" href="./demo.mp4" target="_blank" rel="noreferrer">
                  <ExternalLink size={14} />
                  <span>Direct MP4</span>
                </a>
                <a className="btn-secondary" href="./demo.vtt" target="_blank" rel="noreferrer">
                  <ExternalLink size={14} />
                  <span>WebVTT Captions</span>
                </a>
                <a
                  className="btn-secondary"
                  href={`${ONYX_GNOWEB_URL}/r/${activeNamespace}/crossguard_hub`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <ExternalLink size={14} />
                  <span>Live Onyx Hub</span>
                </a>
              </div>
            </div>
            <p className="section-copy">
              Full 2-minute technical walkthrough of CrossGuard&apos;s 4-module architecture, live
              Onyx-1 gnoweb realm, runaway AI burst mitigation, and 15/15 passing Gno v1.9.0 tests.
            </p>
            <div
              style={{
                borderRadius: '12px',
                overflow: 'hidden',
                border: '1px solid var(--border)',
                background: '#05080d',
              }}
            >
              <video
                controls
                preload="metadata"
                playsInline
                style={{ width: '100%', display: 'block', aspectRatio: '16 / 9' }}
              >
                <source src="./demo.mp4" type="video/mp4" />
                <track
                  kind="subtitles"
                  src="./demo.vtt"
                  srcLang="en"
                  label="English"
                  default
                />
                Your browser does not support HTML5 video. Download{' '}
                <a href="./demo.mp4">demo.mp4</a>.
              </video>
            </div>
          </section>
        )}
      </main>

      <footer className="footer">
        <div>
          <Terminal size={13} style={{ verticalAlign: 'middle', marginRight: '0.35rem' }} />
          CrossGuard for Gno.land Onyx-1 (v1.8.1)
        </div>
        <div className="mono">
          Package: {endpoints.pkgPath}
        </div>
      </footer>
    </>
  );
}
