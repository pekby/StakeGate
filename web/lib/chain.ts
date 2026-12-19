import {
  createPublicClient,
  createWalletClient,
  custom,
  defineChain,
  http,
  isAddress,
  zeroAddress,
  type Abi,
  type Address,
  type EIP1193Provider,
  type Hash,
} from "viem";
import stakeGateAbi from "./StakeGate.abi.json";
import type { Bond } from "./model.ts";

const rpc =
  process.env.NEXT_PUBLIC_RPC_URL || "https://monad-testnet.drpc.org";
const chainId = Number(process.env.NEXT_PUBLIC_CHAIN_ID) || 10143;
export const explorer = (
  process.env.NEXT_PUBLIC_EXPLORER_URL || "https://testnet.monadvision.com"
).replace(/\/$/, "");
const raw = process.env.NEXT_PUBLIC_CONTRACT_ADDRESS || "";
export const contract =
  isAddress(raw) && raw !== zeroAddress ? raw : undefined;

export const chain = defineChain({
  id: chainId,
  name: "Monad Testnet",
  nativeCurrency: { name: "Monad", symbol: "MON", decimals: 18 },
  rpcUrls: { default: { http: [rpc] } },
  blockExplorers: { default: { name: "MonadVision", url: explorer } },
  testnet: true,
});

const abi = stakeGateAbi as Abi;

const client = createPublicClient({
  chain,
  transport: http(rpc, { batch: true, retryCount: 2, timeout: 8000 }),
  pollingInterval: 700,
});

type AnnouncedProvider = {
  info?: { rdns?: string; name?: string; uuid?: string };
  provider: EIP1193Provider;
};

const discovered: AnnouncedProvider[] = [];
let listening = false;

function requestProviders() {
  if (typeof window === "undefined") return;
  if (!listening) {
    listening = true;
    window.addEventListener("eip6963:announceProvider", (event: Event) => {
      const detail = (event as CustomEvent<AnnouncedProvider>).detail;
      if (!detail?.provider) return;
      if (
        !discovered.some(
          (item) =>
            item.provider === detail.provider ||
            (detail.info?.uuid && item.info?.uuid === detail.info.uuid),
        )
      ) {
        discovered.push(detail);
      }
    });
  }
  window.dispatchEvent(new Event("eip6963:requestProvider"));
}

const noWalletMessage =
  "No EVM wallet detected. Open http://localhost:3000 in Chrome/Brave/Edge (normal tab, not Incognito or IDE preview) with MetaMask or Rabby installed and unlocked.";

export function injected(): EIP1193Provider | undefined {
  if (typeof window === "undefined") return undefined;
  requestProviders();
  if (discovered.length) {
    const mm = discovered.find((d) => d.info?.rdns === "io.metamask");
    return (mm ?? discovered[0]).provider;
  }
  const eth = (
    window as Window & {
      ethereum?: EIP1193Provider & {
        providers?: (EIP1193Provider & { isMetaMask?: boolean })[];
      };
    }
  ).ethereum;
  if (eth?.providers?.length) {
    return eth.providers.find((p) => p.isMetaMask) ?? eth.providers[0];
  }
  return eth;
}

function isUnaddedChainError(e: unknown): boolean {
  const err = e as {
    code?: number;
    cause?: { code?: number; data?: { originalError?: { code?: number } } };
    data?: { originalError?: { code?: number } };
  };
  return (
    err?.code === 4902 ||
    err?.cause?.code === 4902 ||
    err?.data?.originalError?.code === 4902 ||
    err?.cause?.data?.originalError?.code === 4902
  );
}

async function ensureChain(w: ReturnType<typeof createWalletClient>) {
  if ((await w.getChainId()) !== chain.id) {
    try {
      await w.switchChain({ id: chain.id });
    } catch (e) {
      if (!isUnaddedChainError(e)) throw e;
      await w.addChain({ chain });
      await w.switchChain({ id: chain.id });
    }
  }
  if ((await w.getChainId()) !== chain.id)
    throw Error("Select Monad Testnet in your wallet.");
}

async function wallet() {
  const p = injected();
  if (!p) throw Error(noWalletMessage);
  const w = createWalletClient({ chain, transport: custom(p) });
  await ensureChain(w);
  return w;
}

export async function connect() {
  let p = injected();
  if (!p && typeof window !== "undefined") {
    requestProviders();
    await new Promise((resolve) => setTimeout(resolve, 150));
    p = injected();
  }
  if (!p) throw Error(noWalletMessage);
  const w = createWalletClient({ chain, transport: custom(p) });
  const [account] = await w.requestAddresses();
  if (!account) throw Error("Select an account in your wallet.");
  await ensureChain(w);
  return account;
}

export async function sign(account: Address, message: string) {
  const w = await wallet();
  return w.signMessage({ account, message });
}

function target() {
  if (!contract)
    throw Error(
      "Set NEXT_PUBLIC_CONTRACT_ADDRESS in web/.env.local and restart.",
    );
  return { address: contract, abi };
}

export async function readBonds(addresses: Address[]) {
  const t = target();
  const [id, block] = await Promise.all([
    client.getChainId(),
    client.getBlock(),
  ]);
  if (id !== chain.id)
    throw Error("Wrong RPC chain. Expected Monad Testnet (" + chain.id + ").");
  const bonds = await Promise.all(
    addresses.map(async (a) => {
      const [amount, start, accessUntil, unlock] = (await client.readContract({
        ...t,
        functionName: "getBond",
        args: [a],
        blockNumber: block.number,
      })) as readonly [bigint, bigint, bigint, bigint];
      return {
        amount,
        start: Number(start),
        accessUntil: Number(accessUntil),
        unlock: Number(unlock),
      } satisfies Bond;
    }),
  );
  return { bonds, now: Number(block.timestamp), block: block.number };
}

export async function chainCaps(addresses: Address[], blockNumber: bigint) {
  const t = target();
  return Promise.all(
    addresses.map(async (a) =>
      Number(
        (await client.readContract({
          ...t,
          functionName: "getCapacity",
          args: [a],
          blockNumber,
        })) as bigint,
      ),
    ),
  );
}

export async function transact(
  account: Address,
  kind: "deposit" | "withdraw",
  value?: bigint,
) {
  const t = target();
  const w = await wallet();
  const code = await client.getCode({ address: t.address });
  if ((await client.getChainId()) !== chain.id || !code || code === "0x")
    throw Error("Check RPC and deployed contract address.");
  const params = { ...t, account, chain };
  if (kind === "deposit") {
    if (value === undefined) throw Error("Deposit amount is required.");
    const { request } = await client.simulateContract({
      ...params,
      functionName: "deposit",
      value,
    });
    return w.writeContract(request);
  }
  try {
    const { request } = await client.simulateContract({
      ...params,
      functionName: "withdraw",
    });
    return w.writeContract(request);
  } catch (e) {
    const msg = String(
      (e as { shortMessage?: string })?.shortMessage ||
        (e instanceof Error ? e.message : ""),
    );
    if (!msg.toLowerCase().includes("locked or empty")) throw e;
    await new Promise((resolve) => setTimeout(resolve, 1200));
    const { request } = await client.simulateContract({
      ...params,
      functionName: "withdraw",
    });
    return w.writeContract(request);
  }
}

export async function receipt(hash: Hash) {
  return client.waitForTransactionReceipt({ hash, timeout: 45000 });
}
