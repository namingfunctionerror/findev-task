/**
 * Layout of one market update in the flat `Int32Array` that the Wasm generator
 * returns. Mirrors `UPDATE_STRIDE` and its documented field order in
 * `generator/src/lib.rs`; change both together.
 */

/** Number of `i32` values that encode one market update. */
export const UPDATE_STRIDE = 7;

/** Offset of the instrument index (`0..instrumentCount - 1`). */
export const INSTRUMENT = 0;
/** Offset of the trade price, in cents. */
export const PRICE_CENTS = 1;
/** Offset of the trade quantity. */
export const TRADE_QTY = 2;
/** Offset of the bid price, in cents. */
export const BID_CENTS = 3;
/** Offset of the ask price, in cents. */
export const ASK_CENTS = 4;
/** Offset of the quantity on the bid side of the book. */
export const BID_QTY = 5;
/** Offset of the quantity on the ask side of the book. */
export const ASK_QTY = 6;
