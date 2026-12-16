# CrossGuard

**Composable Cross-Realm & Session-Key Policy Firewall for Gno.land (`v1.8.1` / Onyx-1 & Mainnet)**

- **Live Interactive Web Console**: https://ashunfeiyu.github.io/crossguard-gno/
- **Live On-Chain `gnoweb` Realm (`onyx-1`)**: https://onyx.testnets.gno.land/r/g15qt4lka99m98p367f93876glkzzp7ggwyy35fz/crossguard_hub
- **GitHub Repository**: https://github.com/AshunFeiyu/crossguard-gno

![CrossGuard Live Console](./assets/screenshot-console.png)

---

## Live Gno.land Onyx Testnet (`onyx-1`) Deployment Receipts

Deployer Namespace: `g15qt4lka99m98p367f93876glkzzp7ggwyy35fz` (`onyx-1`, `v1.9.0-rc.2`)

| Module | On-Chain Path | Block Height | Tx Hash (Base64 / Hex) | GPAS / `gnoweb` Status |
| :--- | :--- | :--- | :--- | :--- |
| **Pure Policy Engine** | `gno.land/p/g15qt4lka99m98p367f93876glkzzp7ggwyy35fz/crossguard` | `1900041` | `G31kZDVBcZqDHASR9FsMgs8RHiEDZQ4KEL+EqaN6cXo=`<br>`0x1b7d64643541719a831c0491f45b0c82cf111e2103650e0a10bf84a9a37a717a` | Committed (`in review queue`) |
| **Ecosystem Hub Realm** | `gno.land/r/g15qt4lka99m98p367f93876glkzzp7ggwyy35fz/crossguard_hub` | `1900043` | `mBIE038Y/jY/EVu4zpIX60UYAP3heX0eBfGr6uVhkCQ=`<br>`0x981204d37f18fe363f115bb8ce9217eb451800fde1797d1e05f1abeae5619024` | **PASSED & LIVE**: [View on `gnoweb`](https://onyx.testnets.gno.land/r/g15qt4lka99m98p367f93876glkzzp7ggwyy35fz/crossguard_hub) |
| **Protected Vault Realm** | `gno.land/r/g15qt4lka99m98p367f93876glkzzp7ggwyy35fz/crossguard_vault` | `1900046` | `gR7LCliBAE4crdNIKrBfIfKppwBVZW43NlExEu1V3K4=`<br>`0x811ecb0a5881004e1cadd3482ab05f21f2a9a70055656e3736513112ed55dcae` | Committed (`in review queue`) |
| **Autonomous Agent Realm** | `gno.land/r/g15qt4lka99m98p367f93876glkzzp7ggwyy35fz/crossguard_agent` | `1900048` | `Zq9MXJelYo1IpcVohHI5Jl4uCQzqN2tGXI37rjHDcd0=`<br>`0x66af4c5c97a5628d48a5c568847239265e2e090cea376b465c8dfbae31c371dd` | Committed (`in review queue`) |

### Native `gnoweb` On-Chain Render (`onyx-1`)

![CrossGuard Live gnoweb Realm](./assets/screenshot-gnoweb.png)

CrossGuard is a deterministic, importable security middleware for Gno.land treasuries, DAOs, and autonomous AI agent workflows. Instead of building isolated single-purpose vaults or handing out irrevocable `banker.Banker` capabilities, any Gno realm can import `crossguard` in 5 lines of Go to enforce unforgeable crossing-boundary allowlists, native `v1.8.1` protocol Session Key limits, rolling spend/velocity caps, high-value timelocks, and guardian circuit breakers.

---

## Why CrossGuard Is Uniquely Gno.land Native

CrossGuard is engineered directly around Gno `v1.8.1` runtime primitives rather than ported EVM patterns:

1. **Unforgeable Non-Crossing Verification (`rlm.IsCurrent()` + `rlm.Previous()`)**
   Following Gno `v1.8.1`'s `ownable/v0` capability discipline, every policy evaluation takes `(_ int, rlm realm)` and asserts `rlm.IsCurrent()`. Callers cannot synthesize or replay stale realm handles.
2. **Native Protocol Session Key Enforcement (`chain/runtime.GetSessionInfo()`)**
   Gno `v1.8.1` ships protocol-level Session Keys and explicitly calls for realm-side policy enforcement. CrossGuard reads `runtime.GetSessionInfo()` directly to enforce per-session spend caps, call limits, expiry requirements (`RequireSessionExpiry`), and instant Guardian revocation (`RevokeSession`).
3. **Caller-Class Boundary Firewall (`prev.IsUserCall()` / `prev.IsEphemeral()` / `prev.IsCode()`)**
   Explicitly separates direct EOA `MsgCall` transactions, ad-hoc ephemeral `gnokey maketx run` (`/e/`) scripts (`DenyEphemeralRun`), and deployed on-chain `CodeRealm` callers (`AllowedRealms`).
4. **Zero Banker Capability Leakage**
   Gno `v1.8.1`'s `chain/banker` warns that persisting or passing a `banker.Banker` grants irrevocable spending authority that bypasses pause/allowlist checks. CrossGuard never receives or stores a `banker` or `realm`; host vaults mint `banker.NewBanker(banker.BankerTypeRealmSend, cur)` ephemerally only after `CheckAndRecord` returns `ALLOWED`.
5. **Dust-DoS-Safe Accounting & Native `gnoweb` Dashboards**
   Protected vaults read balances via single-denom `banker.NewReadonlyBanker().GetCoin(addr, "ugnot")`, emit `chain.Emit` telemetry, and render interactive Markdown dashboards (`mdalert/v0`, `mdtable/v0`, `mux/v0`, `txlink/v0`) natively inside `gnoweb`.

---

## Architecture (4 Composable Modules)

```text
+-------------------------------------------------------------------+
|  r/crossguard_agent (Autonomous AI Agent CodeRealm)               |
|  - ExecutePayout(cross(cur), to, amount, memo)                    |
|  - SimulateRunawayBurst(cross(cur), to, eachAmount, count)        |
+-------------------------------+-----------------------------------+
                                | cross(cur)
                                v
+-------------------------------------------------------------------+
|  r/crossguard_vault (Protected ugnot Treasury Realm)              |
|  - Keeps cur & banker.Banker strictly private                     |
|  - Calls guard.CheckAndRecord(0, cur, Request{...})               |
|  - Moves real ugnot ONLY on ALLOWED; logs BLOCKED with 0 loss     |
+---------------+-----------------------------------+---------------+
                | imports (pure pkg)                | cross(cur) telemetry
                v                                   v
+-------------------------------+   +-------------------------------+
|  p/crossguard (Pure Package)  |   |  r/crossguard_hub (Registry)  |
|  - Policy Engine & AVL trees  |   |  - Unforgeable CodeRealm IDs  |
|  - Rolling window & timelock  |   |  - Global threat & audit feed |
|  - v1.8.1 GetSessionInfo()    |   |  - Multi-route mux Render()   |
|  - Reusable RenderSummary()   |   |  - GetSnapshotJSON() for RPC  |
+-------------------------------+   +-------------------------------+
                                                    |
                                                    v
                                    +-------------------------------+
                                    |  web/ (Interactive Console)   |
                                    |  - Live Onyx-1 ABCI RPC       |
                                    |  - Adena Wallet + gnokey CLI  |
                                    |  - 6-Scenario Attack Lab      |
                                    +-------------------------------+
```

---

## Integrate CrossGuard in 5 Lines of Gno

```go
import (
	"chain"
	"chain/banker"
	"gno.land/p/ashunfeiyu/crossguard"
)

var guard = crossguard.NewEngine("MyTreasury", owner, guardian, crossguard.DefaultAgentPolicy())

func GuardedSpend(cur realm, to address, amount int64, memo string) string {
	dec, err := guard.CheckAndRecord(0, cur, crossguard.Request{
		Action: "spend", Recipient: to, Amount: amount, Memo: memo,
	})
	if err != nil {
		return "BLOCKED: " + string(dec.Reason)
	}
	b := banker.NewBanker(banker.BankerTypeRealmSend, cur)
	b.SendCoins(cur.Address(), to, chain.Coins{{Denom: "ugnot", Amount: amount}})
	return "ALLOWED"
}
```

---

## Local Verification & Test Suite

All 4 Gno modules pass 100% on Gno `v1.8.1`:

```bash
cd contracts
gno test -v -root-dir /path/to/gnolang-gno ./...
```

Test coverage (`15/15 PASS`):
- `contracts/p/crossguard` (12 tests): EOA allowlist, anti-forgery `IsCurrent()`, ephemeral `MsgRun` block, cross-realm `PkgPath` allowlist, recipient exfiltration block, timelock threshold & per-tx cap, rolling window budget + call velocity + block-time recovery, native `v1.8.1` Session Key enforcement (immortal rejection, expiry, spend cap, guardian revocation), guardian freeze-only separation, timelock queue/execute/cancel, bounded 50-entry audit ring buffer, `RenderSummary()` Markdown.
- `contracts/r/hub` (1 test): unforgeable CodeRealm registration, EOA spoof rejection, global telemetry & `GetSnapshotJSON()`, multi-route `mux` `Render()`.
- `contracts/r/vault` (1 test): real `ugnot` custody & `banker.NewBanker(BankerTypeRealmSend, cur)` transfers, zero-loss blocked exfiltration, timelocked large grant execution, guardian emergency pause, live Hub telemetry sync.
- `contracts/r/agentbot` (1 test): full 3-realm cross-call chain (`agentbot -> vault -> hub`), halting a 7-tx runaway AI burst at `5 allowed, 2 blocked (ERR_WINDOW_BUDGET_EXCEEDED)` with exact balance preservation.

---

## Interactive Web Console

```bash
cd web
npm install
npm run dev
```

Features:
- Connects directly to Onyx-1 RPC (`https://rpc.onyx.testnets.gno.land:443`) for live chain status and `vm/qeval` realm state (`GetStateJSON()` / `GetSnapshotJSON()`).
- Supports Adena browser wallet signing plus copy-paste `gnokey maketx call` commands.
- Includes a deterministic **Attack Lab** mirroring `engine.go` for instant dry-run verification of all 6 threat vectors.

---

## Deploying to Gno.land Onyx Testnet (`onyx-1`) & Mainnet (`gnoland-1`)

1. Fund a local `gnokey` address with free testnet `ugnot` from https://onyx.testnets.gno.land/faucet (or https://faucet.gno.land).
2. Run the keyless deployment script (never stores mnemonics or passwords):

```bash
chmod +x scripts/set-namespace.sh scripts/deploy-onyx.sh scripts/deploy-mainnet.sh

# Testnet (onyx-1)
./scripts/deploy-onyx.sh <your_gnokey_name>

# Mainnet (gnoland-1)
./scripts/deploy-mainnet.sh <your_gnokey_name>
```

The script deploys `p/crossguard`, `r/crossguard_hub`, `r/crossguard_vault`, and `r/crossguard_agent` in dependency order, allowlists `crossguard_agent` on `crossguard_vault`, deposits testnet `ugnot`, and executes live allowed + blocked verification calls on `onyx-1`.

---

## License

MIT — see [LICENSE](./LICENSE).
