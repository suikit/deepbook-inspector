// feeGate.mjs — the minimal "pay DEEP fees or pay in pool coin" decision.
//
// DeepBook V3 aborts order placement with MoveAbort code=3 when the
// BalanceManager's DEEP balance can't cover the fee — and the check runs
// against the *free* balance, so DEEP committed to open orders (locked)
// doesn't count. The safest default is simply not to use DEEP fees at all.
//
// If you do want DEEP fees (they can be cheaper on some pools), gate it per
// order against the *free* balance — never the total.

/**
 * Decide whether a limit order should set pay_with_deep=true.
 *
 * @param {object} args
 * @param {number} args.freeDeep     Free (unlocked, unsettled) DEEP in the manager.
 * @param {number} args.feeDeep      Estimated DEEP fee for this order
 *                                   (see DeepBookClient.getOrderDeepRequired).
 * @param {number} [args.buffer=1.5] Safety multiplier applied to the estimate.
 * @returns {boolean} true → safe to pass pay_with_deep=true
 */
export function shouldPayWithDeep({ freeDeep, feeDeep, buffer = 1.5 }) {
    if (!Number.isFinite(freeDeep) || !Number.isFinite(feeDeep)) return false;
    return freeDeep > feeDeep * buffer;
}
