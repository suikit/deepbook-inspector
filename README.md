# deepbook-inspector

Read-only inspector for a **DeepBook V3 BalanceManager** on Sui mainnet.
Dumps the three balance states every bot needs to reconcile — **free**,
**locked**, and **settled** — plus open orders and a **DEEP fee health check**
(the MoveAbort code=3 trap).

No wallet key, no signing, no transactions — it only simulates view calls
over the Sui gRPC endpoint.

## Why

On DeepBook V3 your trading funds do not sit in your wallet — they live in a
`BalanceManager` object in three states:

| State | Meaning | Classic failure |
|---|---|---|
| **free** | usable — backs new orders, withdrawable | sizing orders off the wrong state |
| **locked** | committed to open orders | "insufficient balance" despite funds on-chain |
| **settled** | fill proceeds, idle until `withdraw_settled_amounts` | profits silently never coming back |

And `pay_with_deep=true` aborts with **MoveAbort code=3** whenever *free* DEEP
can't cover the fee — locked DEEP doesn't count.

Background reading (our engineering notes):

- [DeepBook V3 BalanceManager — free vs locked vs settled](https://suikit.dev/blog/deepbook-balancemanager-locked-balances.html)
- [MoveAbort code 3 — the silent pay_with_deep failure](https://suikit.dev/blog/deepbook-moveabort-paywithdeep.html)

## Install

```bash
npm install
cp .env.example .env   # put your BalanceManager object id in .env
```

Requires Node.js ≥ 20.

## Usage

```bash
node inspect.mjs 0xYourBalanceManagerId
# or
BALANCE_MANAGER_ID=0x… node inspect.mjs
```

Example output:

```
BalanceManager 0x…
transport: https://fullnode.mainnet.sui.io:443

FREE BALANCES
  USDC    350
  SUI     950
  DEEP    300

POOLS (locked = committed to open orders, settled = fill proceeds)

  SUI_USDC
    open orders: 4
    locked:      210 base / 95.4 quote

DEEP FEE CHECK (MoveAbort code=3 risk)
  free DEEP: 300   ~fee for a 1-SUI taker order: 0.5 DEEP
  status: OK — free DEEP covers the fee with margin
```

## `shouldPayWithDeep` helper

`src/feeGate.mjs` exports the minimal fee-asset decision used above — gate
`pay_with_deep` per order against the **free** DEEP balance, never the total:

```js
import { shouldPayWithDeep } from './src/feeGate.mjs';

const payWithDeep = shouldPayWithDeep({ freeDeep, feeDeep, buffer: 1.5 });
// tx.pure.bool(payWithDeep)
```

## Scope

This is the *inspection* slice only — it never places, cancels, or settles
orders. The full execution engine (atomic cancel+place PTBs, settled sweeps,
object-version discipline, quant decision layer, ops dashboard) is part of
**[SuiKit](https://suikit.dev)** — a source-available DeepBook V3 bot kit.

## License

MIT — see [LICENSE](LICENSE). Not affiliated with Mysten Labs or DeepBook.
