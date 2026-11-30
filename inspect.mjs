#!/usr/bin/env node
// deepbook-inspector — dump the state of a DeepBook V3 BalanceManager.
//
// Read-only: it simulates view calls over Sui gRPC and never signs or
// submits a transaction. No wallet key needed — just the object id.
//
//   node inspect.mjs <managerId>
//   BALANCE_MANAGER_ID=0x… node inspect.mjs
//
// Why three states matter: on DeepBook V3 your trading funds live inside a
// BalanceManager in three buckets — free (usable), locked (in open orders)
// and settled (proceeds of fills, idle until withdrawn). Bots that read only
// one of them mis-size orders or strand fill proceeds. Background:
// https://suikit.dev/blog/deepbook-balancemanager-locked-balances.html

import 'dotenv/config';
import { DeepBookClient } from '@mysten/deepbook-v3';
import { SuiGrpcClient } from '@mysten/sui/grpc';
import { shouldPayWithDeep } from './src/feeGate.mjs';

const COINS = ['SUI', 'USDC', 'DEEP', 'WAL', 'USDSUI', 'NS'];
const POOLS = ['SUI_USDC', 'DEEP_USDC', 'WAL_USDC', 'NS_USDC', 'USDSUI_USDC'];
const MANAGER_KEY = 'MAIN'; // local alias registered for this run
const GRPC_URL = process.env.SUI_GRPC_URL || 'https://fullnode.mainnet.sui.io:443';

const managerId = process.argv[2] || process.env.BALANCE_MANAGER_ID;
if (!managerId || !managerId.startsWith('0x')) {
    console.error('Usage: node inspect.mjs <balanceManagerId>');
    console.error('   or: BALANCE_MANAGER_ID=0x… node inspect.mjs');
    process.exit(1);
}

const fmt = (n, d = 4) =>
    Number(n).toLocaleString('en-US', { maximumFractionDigits: d });

const db = new DeepBookClient({
    address: '0x0000000000000000000000000000000000000000000000000000000000000000',
    network: 'mainnet',
    client: new SuiGrpcClient({ network: 'mainnet', baseUrl: GRPC_URL }),
    balanceManagers: { [MANAGER_KEY]: { address: managerId } },
});

console.log(`BalanceManager ${managerId}`);
console.log(`transport: ${GRPC_URL}\n`);

// ---------- free balances (manager-held, uncommitted) ----------
console.log('FREE BALANCES');
let freeDeep = 0;
for (const coin of COINS) {
    try {
        const b = await db.checkManagerBalanceWithAddress(managerId, coin);
        const v = Number(b.balance ?? b);
        if (coin === 'DEEP') freeDeep = v;
        if (v > 0) console.log(`  ${coin.padEnd(7)} ${fmt(v)}`);
    } catch { /* coin not registered on this manager — skip */ }
}

// ---------- per-pool locked + settled + open orders ----------
console.log('\nPOOLS (locked = committed to open orders, settled = fill proceeds)');
let anyPool = false;
for (const pool of POOLS) {
    try {
        const [locked, orders, acct] = await Promise.all([
            db.lockedBalance(pool, MANAGER_KEY).catch(() => null),
            db.accountOpenOrders(pool, MANAGER_KEY).catch(() => null),
            db.account(pool, MANAGER_KEY).catch(() => null),
        ]);
        const nOrders = orders?.order_ids?.length ?? 0;
        const settled = acct?.settled_balances;
        const hasSettled = settled && (Number(settled.base) > 0 || Number(settled.quote) > 0);
        const hasLocked = locked && (Number(locked.base) > 0 || Number(locked.quote) > 0);
        if (!nOrders && !hasSettled && !hasLocked) continue;
        anyPool = true;
        console.log(`\n  ${pool}`);
        console.log(`    open orders: ${nOrders}`);
        if (hasLocked) console.log(`    locked:      ${fmt(locked.base)} base / ${fmt(locked.quote)} quote`);
        if (hasSettled) console.log(`    settled:     ${fmt(settled.base)} base / ${fmt(settled.quote)} quote  ← withdraw_settled_amounts to reclaim`);
    } catch { /* pool untouched by this manager — skip */ }
}
if (!anyPool) console.log('  (no open orders, locked or settled balances on tracked pools)');

// ---------- DEEP fee health (MoveAbort code=3 risk) ----------
console.log('\nDEEP FEE CHECK (MoveAbort code=3 risk)');
try {
    const mid = await db.midPrice('SUI_USDC');
    const { deepRequiredTaker } = await db.getOrderDeepRequired('SUI_USDC', 1, mid);
    const fee = Number(deepRequiredTaker);
    console.log(`  free DEEP: ${fmt(freeDeep)}   ~fee for a 1-SUI taker order: ${fmt(fee, 6)} DEEP`);
    if (fee > 0 && freeDeep === 0) {
        console.log('  status: N/A — no DEEP held. Place orders with pay_with_deep=false.');
    } else {
        const ok = shouldPayWithDeep({ freeDeep, feeDeep: fee });
        console.log(`  status: ${ok ? 'OK — free DEEP covers the fee with margin'
            : 'RISK — free DEEP below the buffered fee line → pay_with_deep=true would abort (code=3)'}`);
    }
} catch (e) {
    console.log(`  (skipped: ${String(e.message || e).slice(0, 100)})`);
}

console.log('\nDone. Read-only inspection — nothing was signed or submitted.');
