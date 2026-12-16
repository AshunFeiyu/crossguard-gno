# DoraHacks Submission Copy & 90s Demo Video Script — CrossGuard

> **Naming compliance check**: Project name is **`CrossGuard`** (does NOT start with `"Gno"` — 100% compliant with official naming rules).

---

## 1. DoraHacks Form Fields (Copy-Paste Ready)

- **Project Name**: `CrossGuard`
- **Logo**: `assets/logo.png` (`512x512` PNG in repo)
- **Tagline / Short Description**:
  `Composable cross-realm and native Gno v1.8.1 session-key policy firewall for autonomous AI agent treasuries and DAOs.`
- **Track**: `Default Track`
- **Categories / Tags**: `Appchain Infrastructure`, `Security`, `DeFi`, `AI`
- **GitHub Repository URL**: `https://github.com/AshunFeiyu/crossguard-gno`
- **Website / Live Demo URL**: `https://onyx.testnets.gno.land/r/g15qt4lka99m98p367f93876glkzzp7ggwyy35fz/crossguard_hub`
- **Interactive Web Console**: `https://ashunfeiyu.github.io/crossguard-gno/`
- **Demo Video URL**: *(Paste unlisted YouTube / Loom URL recorded using Section 3 below)*

---

## 2. DoraHacks `Details` Markdown Body

*(Replace `<NAMESPACE>` below with your deployed address or username after running `./scripts/deploy-onyx.sh` and `./scripts/deploy-mainnet.sh`)*

```markdown
Mainnet deployment link: https://gno.land/r/<NAMESPACE>/crossguard_hub
Mainnet realm or package path: gno.land/r/<NAMESPACE>/crossguard_hub

Testnet (Onyx-1) verified deployments (`g15qt4lka99m98p367f93876glkzzp7ggwyy35fz`):
- Live Ecosystem Registry Hub (`gnoweb`, GPAS passed): https://onyx.testnets.gno.land/r/g15qt4lka99m98p367f93876glkzzp7ggwyy35fz/crossguard_hub (Height `1900043`, Tx `0x981204d37f18fe363f115bb8ce9217eb451800fde1797d1e05f1abeae5619024`)
- Composable Pure Package: `gno.land/p/g15qt4lka99m98p367f93876glkzzp7ggwyy35fz/crossguard` (Height `1900041`, Tx `0x1b7d64643541719a831c0491f45b0c82cf111e2103650e0a10bf84a9a37a717a`)
- Protected Treasury Vault: `gno.land/r/g15qt4lka99m98p367f93876glkzzp7ggwyy35fz/crossguard_vault` (Height `1900046`, Tx `0x811ecb0a5881004e1cadd3482ab05f21f2a9a70055656e3736513112ed55dcae`)
- Autonomous Agent Caller: `gno.land/r/g15qt4lka99m98p367f93876glkzzp7ggwyy35fz/crossguard_agent` (Height `1900048`, Tx `0x66af4c5c97a5628d48a5c568847239265e2e090cea376b465c8dfbae31c371dd`)
- Interactive Web Console: https://ashunfeiyu.github.io/crossguard-gno/

## What Is CrossGuard?

CrossGuard is a deterministic, importable security firewall built natively for **Gno v1.8.1**. Any treasury, DAO, or autonomous AI agent realm can import `p/.../crossguard` in **5 lines of Go** to enforce unforgeable crossing-boundary allowlists, protocol-level Session Key budgets, rolling spend/velocity caps, high-value timelocks, and guardian circuit breakers — without ever leaking `cur realm` or a persistent `banker.Banker`.

## 5 Gno v1.8.1 Native Innovations

1. **Unforgeable Non-Crossing Context (`rlm.IsCurrent()`)**: Every state evaluation accepts `(_ int, rlm realm)` and verifies `rlm.IsCurrent()`, preventing synthetic realm handle forgery.
2. **Native Protocol Session Key Guards (`chain/runtime.GetSessionInfo()`)**: Enforces per-session spend caps, call limits, expiry requirements (`RequireSessionExpiry`), and instant Guardian revocation natively on top of Gno v1.8.1 Session Keys.
3. **Caller-Class Boundary Firewall (`IsUserCall` / `IsEphemeral` / `IsCode`)**: Separates direct EOA `MsgCall`, ad-hoc `gnokey maketx run` (`/e/`) scripts, and allowlisted `CodeRealm` contracts.
4. **Zero Banker Capability Leakage**: Prevents the irrevocable persistent-banker vulnerability warned about in `chain/banker` by minting `banker.NewBanker(banker.BankerTypeRealmSend, cur)` ephemerally only after `CheckAndRecord` returns `ALLOWED`.
5. **Dust-DoS-Safe Accounting & Dual UI**: Uses single-denom `banker.GetCoin(addr, "ugnot")`, renders full interactive `gnoweb` Markdown dashboards (`mdalert`, `mdtable`, `mux`, `txlink`), and exposes structured JSON snapshots for the React console.

## Verification

- **15 / 15 unit & adversarial tests passing** on Gno `v1.8.1` (`gno test -v ./...`), including a 3-realm cross-call burst test (`agentbot -> vault -> hub`) that halts a 7-tx runaway AI agent drain mid-transaction at `5 allowed, 2 blocked (ERR_WINDOW_BUDGET_EXCEEDED)` with zero excess coin loss.
```

---

## 3. 90-Second Demo Video Recording Script (macOS `Cmd + Shift + 5`)

1. **0:00 – 0:20 (Problem & Live Console)**: Show `https://ashunfeiyu.github.io/crossguard-gno/` (`Firewall console` tab). Highlight Onyx-1 live block height (`v1.8.1`), protected vault balance, rolling spend/velocity bars, and on-chain audit trail.
2. **0:20 – 0:50 (Attack Lab Live Demo)**: Switch to `Attack lab` tab:
   - Click **Run** on *Safe autonomous agent payout* (`ALLOWED`, rolling budget bar increments).
   - Click **Simulate** on *Prompt-injection recipient exfiltration* (`BLOCKED [ERR_RECIPIENT_NOT_ALLOWED]`, zero coin loss).
   - Click **Simulate burst** on *Runaway agent velocity burst (6 x 0.20 GNOT)* (`BLOCKED [ERR_WINDOW_BUDGET_EXCEEDED]` mid-burst!).
   - Click **Emergency freeze** in the top banner (`Circuit breaker engaged`).
3. **0:50 – 1:15 (On-Chain `gnoweb` + 5-Line Integration)**: Show the `Integrate` tab (`5-line Go snippet` + `runtime.GetSessionInfo()` explanation) and open the deployed `gnoweb` realm page (`crossguard_hub` & `crossguard_vault`) showing native Markdown alerts, tables, and `txlink` actions.
4. **1:15 – 1:30 (`gno test` Terminal Proof)**: Show terminal running `gno test -v ./...` with all `15/15 PASS` across `p/crossguard`, `r/hub`, `r/vault`, and `r/agentbot`.
