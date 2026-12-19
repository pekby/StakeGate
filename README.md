# StakeGate — Refundable API Capacity on Monad

> **Make spam expensive. Keep access refundable.**

StakeGate is a refundable collateral-backed API rate-limiting gateway on **Monad Testnet**. Instead of charging per-request fees or relying on easily bypassed IP/free-tier quotas, users lock MON once in a non-custodial smart contract to unlock weighted API capacity—and withdraw 100% of their principal on-chain after the lock window.

## Key Innovation: Wallet Splitting Invariance

Splitting collateral across multiple wallets gives **zero extra capacity** (no free per-wallet quotas):

- `1 wallet × 0.10 MON` = **10 capacity units**
- `10 wallets × 0.01 MON` = **10 combined capacity units**

### Live Monad Testnet Experiment Results (11 Wallets)

| Scenario | Wallets | Deposit per Wallet | Total Collateral | Accepted (`200`) | Rejected (`429`) | Other Errors |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| Single Wallet | 1 | 0.10 MON | 0.10 MON | **10** | **10** | 0 |
| Split Wallets | 10 | 0.01 MON | 0.10 MON | **10** | **10** | 0 |

## How It Works

1. **Deposit Once On-Chain:** Lock MON in `StakeGate.sol` (`0.01 MON = 1 capacity unit`, minimum `0.01 MON`, 1 active deposit per wallet).
2. **Off-Chain Weighted API Access:** Authenticate via signed wallet challenge (`POST /api/auth/challenge` → `POST /api/auth/verify`) and call weighted endpoints with **no per-request blockchain transaction**.
3. **Rolling Capacity Recovery:** Consumed units recover automatically after **15 seconds**.
4. **Non-Custodial Withdrawal:** Demo lock is **60 seconds** (API access active for the first **45 seconds**). After 60s, users call `withdraw()` directly on-chain—no admin keys, no slashing, works even if the gateway is offline.

## Protected API Endpoints (`http://127.0.0.1:8787`)

| Endpoint | Cost | Description |
| :--- | :---: | :--- |
| `POST /api/auth/challenge` | 0 | Issue wallet sign-in challenge |
| `POST /api/auth/verify` | 0 | Verify signature and return Bearer token |
| `GET /api/status` | 0 | Active bond, capacity, and remaining units |
| `GET /api/balance` | 1 | Live Monad Testnet MON balance |
| `GET /api/profile` | 2 | Balance + on-chain transaction count |
| `GET /api/report` | 5 | Extended on-chain report (balance, tx count, contract status) |

**Status Codes:** `200` Success · `401` Auth required · `402` No active collateral · `429` Insufficient capacity

## Deployed Contract & On-Chain Proof (Monad Testnet)

- **Network:** Monad Testnet (Chain ID: `10143`)
- **RPC:** `https://monad-testnet.drpc.org`
- **Contract (`StakeGate.sol`):** `0xe0bD01ce3C713DDbbd8903A9d1731d3C3eB98743`
- **Verified Deposit Tx (`0.1 MON`, Block `89500133`, Gas `51,740`):** `0x28cfc8eeb94e22261e74de80edb8863e668139270fb007a9114af5a664272694`
- **Verified Withdraw Tx (`0.1 MON`, Block `89500403`, Gas `43,280`):** `0xa40eeca99e88340705d2789c35e6c4ae22551f6ed79c071803a838b86db436dc`

## Quick Start

### 1. Contracts (Foundry)
```bash
cd contracts
forge test -vvv
```

### 2. Gateway (`http://127.0.0.1:8787`)
Create `gateway/.env`:
```env
RPC_URL=https://monad-testnet.drpc.org
CONTRACT_ADDRESS=0xe0bD01ce3C713DDbbd8903A9d1731d3C3eB98743
DB_PATH=stakegate.sqlite
```
Run:
```bash
cd gateway
npm install
npm start
```

### 3. Web Dashboard (`http://localhost:3000`)
Create `web/.env.local`:
```env
NEXT_PUBLIC_CONTRACT_ADDRESS=0xe0bD01ce3C713DDbbd8903A9d1731d3C3eB98743
NEXT_PUBLIC_RPC_URL=https://monad-testnet.drpc.org
NEXT_PUBLIC_CHAIN_ID=10143
NEXT_PUBLIC_API_URL=http://127.0.0.1:8787
```
Run:
```bash
cd web
npm install
npm run dev
```
