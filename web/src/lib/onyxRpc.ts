import {
  ONYX_CHAIN_ID,
  ONYX_RPC_URL,
  type ChainStatus,
  type HubSnapshot,
  type VaultState,
} from '../config';

function utf8ToHex(str: string): string {
  const bytes = new TextEncoder().encode(str);
  return '0x' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function decodeBase64Utf8(b64: string): string {
  const bin = atob(b64);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/**
 * Parses Gno vm/qeval string return format: ("<escaped>" string)
 */
function parseGnoStringEval(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^\((".*")\s+string\)$/s);
  if (!match) {
    throw new Error(`Unexpected vm/qeval output: ${trimmed.slice(0, 120)}`);
  }
  return JSON.parse(match[1]) as string;
}

export async function fetchChainStatus(rpcUrl = ONYX_RPC_URL): Promise<ChainStatus> {
  const res = await fetch(`${rpcUrl}/status`);
  if (!res.ok) {
    throw new Error(`RPC /status failed (${res.status})`);
  }
  const payload = await res.json();
  const r = payload.result;
  return {
    network: r?.node_info?.network ?? ONYX_CHAIN_ID,
    height: Number(r?.sync_info?.latest_block_height ?? 0),
    buildVersion: r?.build_version ?? 'v1.8.1',
    latestTime: r?.sync_info?.latest_block_time ?? '',
  };
}

export async function evalRealmString(
  pkgPath: string,
  expr: string,
  rpcUrl = ONYX_RPC_URL
): Promise<string> {
  const queryData = `${pkgPath}.${expr}`;
  const url = `${rpcUrl}/abci_query?path=%22vm/qeval%22&data=${utf8ToHex(queryData)}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`ABCI query failed (${res.status})`);
  }
  const payload = await res.json();
  const base = payload?.result?.response?.ResponseBase;
  if (base?.Error) {
    throw new Error(typeof base.Error === 'string' ? base.Error : JSON.stringify(base.Error));
  }
  if (!base?.Data) {
    throw new Error(`Empty response for ${queryData}`);
  }
  return parseGnoStringEval(decodeBase64Utf8(base.Data));
}

export async function fetchLiveVaultState(vaultPath: string): Promise<VaultState> {
  const jsonStr = await evalRealmString(vaultPath, 'GetStateJSON()');
  return JSON.parse(jsonStr) as VaultState;
}

export async function fetchLiveHubSnapshot(hubPath: string): Promise<HubSnapshot> {
  const jsonStr = await evalRealmString(hubPath, 'GetSnapshotJSON()');
  return JSON.parse(jsonStr) as HubSnapshot;
}

// --- Adena Wallet Integration ---

interface AdenaAccountResponse {
  status: string;
  data?: {
    address: string;
    coins: string;
    chainId: string;
  };
  message?: string;
}

interface AdenaDoContractResponse {
  status: string;
  data?: { hash?: string };
  message?: string;
}

interface AdenaWindow {
  adena?: {
    AddEstablish: (siteName: string) => Promise<{ status: string; message?: string }>;
    GetAccount: () => Promise<AdenaAccountResponse>;
    DoContract: (params: {
      messages: Array<{
        type: string;
        value: {
          caller: string;
          send: string;
          pkg_path: string;
          func: string;
          args: string[];
        };
      }>;
      gasFee: number;
      gasWanted: number;
      memo?: string;
    }) => Promise<AdenaDoContractResponse>;
  };
}

export function hasAdenaWallet(): boolean {
  return typeof window !== 'undefined' && Boolean((window as unknown as AdenaWindow).adena);
}

export async function connectAdenaWallet(): Promise<{ address: string; chainId: string }> {
  const adena = (window as unknown as AdenaWindow).adena;
  if (!adena) {
    throw new Error('Adena wallet extension not detected. Install Adena or use gnokey CLI commands below.');
  }
  await adena.AddEstablish('CrossGuard Console');
  const acc = await adena.GetAccount();
  if (acc.status !== 'success' || !acc.data?.address) {
    throw new Error(acc.message || 'Failed to read Adena account');
  }
  return {
    address: acc.data.address,
    chainId: acc.data.chainId || ONYX_CHAIN_ID,
  };
}

export async function sendRealmCallViaAdena(params: {
  caller: string;
  pkgPath: string;
  func: string;
  args: string[];
  send?: string;
  memo?: string;
}): Promise<string> {
  const adena = (window as unknown as AdenaWindow).adena;
  if (!adena) {
    throw new Error('Adena wallet extension not detected');
  }
  const resp = await adena.DoContract({
    messages: [
      {
        type: '/vm.m_call',
        value: {
          caller: params.caller,
          send: params.send ?? '',
          pkg_path: params.pkgPath,
          func: params.func,
          args: params.args,
        },
      },
    ],
    gasFee: 1_000_000,
    gasWanted: 5_000_000,
    memo: params.memo ?? 'CrossGuard Console',
  });
  if (resp.status !== 'success') {
    throw new Error(resp.message || 'Transaction rejected by wallet');
  }
  return resp.data?.hash || 'broadcasted';
}

export function buildGnokeyCallCommand(params: {
  pkgPath: string;
  func: string;
  args: string[];
  send?: string;
  keyName?: string;
}): string {
  const key = params.keyName || 'mykey';
  const argFlags = params.args.map((a) => `-args ${JSON.stringify(a)}`).join(' ');
  const sendFlag = params.send ? `-send ${params.send} ` : '';
  return [
    `gnokey maketx call -pkgpath ${JSON.stringify(params.pkgPath)}`,
    `-func ${JSON.stringify(params.func)}`,
    argFlags,
    `${sendFlag}-gas-fee 1000000ugnot -gas-wanted 5000000`,
    `-chainid ${ONYX_CHAIN_ID} -remote ${ONYX_RPC_URL} -broadcast ${key}`,
  ]
    .filter(Boolean)
    .join(' \\\n  ');
}
