# StakeGate core | Monad Testnet 10143

Use a separate checkout of feat/core. Only contracts/ and gateway/ are owned here.
Node >=22.18, npm and Foundry required. Pin dependencies with the generated
package-lock.json after the first online npm install. Run from repository root:

    cd contracts
    forge test -vv
    forge inspect src/StakeGate.sol:StakeGate abi --json
    export RPC_URL=https://testnet-rpc.monad.xyz
    cast chain-id --rpc-url "$RPC_URL" # stop unless 10143
    forge create src/StakeGate.sol:StakeGate --account stakegate-test --rpc-url "$RPC_URL" --broadcast
    cd ../gateway
    cp .env.example .env
    # Set CONTRACT_ADDRESS to the confirmed deployment, and RPC_URL if needed.
    npm install
    npm test
    npm start

Use an already funded disposable testnet signer in the local Foundry keystore
(cast wallet import stakegate-test --interactive). Never paste keys into chat,
commit .env, or give a private key to the gateway. No deployment is bundled.
Set the identical public address on the frontend. ABI: contracts/StakeGate.abi.json.
deposit() payable >= 10^16 wei, no arguments. Wait for receipt. getBond(user)
returns [amount, depositedAt, accessUntil, unlockAt] as uint256 (wei and Unix
seconds). getCapacity(user) is floor(amount / 10^16) until second 45, then zero.
withdraw() from the depositor at second 60 works even if the gateway is down.
No transaction per API call. No automatic withdrawal.

## Frontend contract

Base http://127.0.0.1:8787/api, origins http://localhost:3000 and http://127.0.0.1:3000.
JSON POST /auth/challenge {address} -> {challengeId,message,expiresAt}.
Sign exact message with viem signMessage (EOA personal_sign), never hash it first.
POST /auth/verify {challengeId,signature} -> {token,address,expiresAt}.
Challenge valid 120 seconds once, bearer valid 1 hour. Keep token in memory.
Send Authorization: Bearer <token> on GETs. All analytics refer to this signer.

GET /status (free) -> {address,contract,amountWei,units,capacity,available,
depositedAt,accessUntil,unlockAt,blockNumber,cost,recovery:[{cost,recoverAt}]}.
amountWei and blockNumber are decimal strings. Bond timestamps in seconds.
expiresAt and recoverAt in Unix milliseconds. capacity = active limit, available =
remaining after this call. Refresh status after receipt or session change.
GET /balance (1) adds balanceWei and balanceMON (decimal strings).
GET /profile (2) also adds transactionCount (outgoing nonce, number).
GET /report (5) also adds isContract (boolean, nonempty bytecode).
401 sign again, 402 no active capacity, 429 insufficient units, 503 RPC/storage
unavailable. 402/429 include status fields. Counted reservations expire separately
after 15 seconds even when the downstream data RPC fails. Clock must be synced.
Use one SQLite file for all processes on one host. Public RPC calls to verify
bonds still cost resources. This is a local MVP, not perimeter DDoS protection.

## Controlled testnet experiment

Use only your own 11 distinct disposable funded testnet wallets. First needs
0.10 MON, others 0.01 MON each plus gas for both calls. No existing bonds.
In a separate local shell supply DEMO_KEYS (comma-separated 0x keys) through a
secret manager, never in the server environment or shell history. From gateway/:

    npm run demo -- deposit
    # After the last deposit is 60 seconds old, stop the server if desired.
    npm run demo -- withdraw

First command broadcasts 11 deposits totalling 0.20 test MON plus gas. It compares
20 balance calls per group, rejects runs >=15s or unexpected results. Use withdraw
even after partial failure and check receipts. No real private keys in source.
npm test uses isolated SQLite and a test-only chain adapter, not actual RPC
or cryptographic signatures. Existing repository CI does not invoke gateway/
tests. Run npm test separately. No web or workflow changes in this branch.
