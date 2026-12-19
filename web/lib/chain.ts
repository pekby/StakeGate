import {
  createPublicClient,
  createWalletClient,
  custom,
  defineChain,
  http,
  isAddress,
  parseAbi,
  zeroAddress,
  type Address,
  type EIP1193Provider,
  type Hash,
} from "viem";
import type { Bond } from "./model.ts";
const rpc = process.env.NEXT_PUBLIC_RPC_URL || "https://testnet-rpc.monad.xyz";
export const explorer = (
  process.env.NEXT_PUBLIC_EXPLORER_URL || "https://testnet.monadvision.com"
).replace(/\/$/, "");
const raw = process.env.NEXT_PUBLIC_CONTRACT_ADDRESS || "";
export const contract = isAddress(raw) && raw !== zeroAddress ? raw : undefined;
export const chain = defineChain({
  id: 10143,
  name: "Monad Testnet",
  nativeCurrency: { name: "Monad", symbol: "MON", decimals: 18 },
  rpcUrls: { default: { http: [rpc] } },
  blockExplorers: { default: { name: "MonadVision", url: explorer } },
  testnet: true,
});
const abi = parseAbi([
  "function deposit() payable",
  "function withdraw()",
  "function getCapacity(address) view returns (uint256)",
  "function getBond(address) view returns (uint128 amount,uint64 startTime,uint64 unlockTime)",
]);
const client = createPublicClient({
  chain,
  transport: http(rpc, { retryCount: 1, timeout: 5500 }),
  pollingInterval: 700,
});
export function injected() {
  return (window as Window & { ethereum?: EIP1193Provider }).ethereum;
}
async function wallet() {
  const p = injected();
  if (!p)
    throw Error(
      "Open this page in a browser with MetaMask or another injected EVM wallet.",
    );
  const w = createWalletClient({ chain, transport: custom(p) });
  if ((await w.getChainId()) !== chain.id) {
    try {
      await w.switchChain({ id: chain.id });
    } catch (e) {
      if ((e as { code?: number }).code !== 4902) throw e;
      await w.addChain({ chain });
      await w.switchChain({ id: chain.id });
    }
  }
  if ((await w.getChainId()) !== 10143)
    throw Error("Select Monad Testnet in your wallet.");
  return w;
}
export async function connect() {
  const w = await wallet();
  const [account] = await w.requestAddresses();
  if (!account) throw Error("Select an account in your wallet.");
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
    throw Error("Wrong RPC chain. Expected Monad Testnet (10143).");
  const bonds = await Promise.all(
    addresses.map(async (a) => {
      const [amount, start, unlock] = await client.readContract({
        ...t,
        functionName: "getBond",
        args: [a],
        blockNumber: block.number,
      });
      return {
        amount,
        start: Number(start),
        unlock: Number(unlock),
      } satisfies Bond;
    }),
  );
  return { bonds, now: Number(block.timestamp), block: block.number };
}
export async function chainCaps(addresses: Address[], blockNumber: bigint) {
  return Promise.all(
    addresses.map(async (a) =>
      Number(
        await client.readContract({
          ...target(),
          functionName: "getCapacity",
          args: [a],
          blockNumber,
        }),
      ),
    ),
  );
}
export async function transact(
  account: Address,
  kind: "deposit" | "withdraw",
  value: bigint,
) {
  const t = target();
  const w = await wallet();
  if (
    (await client.getChainId()) !== chain.id ||
    !(await client.getCode({ address: t.address }))
  )
    throw Error("Check RPC and deployed contract address.");
  const params = { ...t, account, chain };
  if (kind === "deposit") {
    const { request } = await client.simulateContract({
      ...params,
      functionName: "deposit",
      value,
    });
    return w.writeContract(request);
  }
  const { request } = await client.simulateContract({
    ...params,
    functionName: "withdraw",
  });
  return w.writeContract(request);
}
export async function receipt(hash: Hash) {
  return client.waitForTransactionReceipt({ hash, timeout: 45000 });
}
