//! Market model: per-instrument state and one simulated update at a time
//! (ADR 0004).

use std::fmt;

use crate::UPDATE_STRIDE;
use crate::rng::SplitMix64;

/// Smallest allowed instrument count.
pub const MIN_INSTRUMENTS: u32 = 1;
/// Largest allowed instrument count; equals the number of symbols.
pub const MAX_INSTRUMENTS: u32 = 50;
/// Smallest allowed number of updates in one batch.
pub const MIN_BATCH_SIZE: u32 = 1;
/// Largest allowed number of updates in one batch.
pub const MAX_BATCH_SIZE: u32 = 1_000;

/// Lowest mid, bid and trade price, in cents. Keeps every price positive.
pub const MIN_PRICE_CENTS: i32 = 1;
/// Highest mid price, in cents ($10,737,418.23).
///
/// Not part of the model: a guard so that `ask = bid + spread` always fits in
/// an `i32`. Only a very long run at the maximum rate can get near it.
pub const MAX_MID_CENTS: i32 = i32::MAX / 2;
/// Internal units of the mid price per cent: the mid is kept in millionths
/// of a cent, so steps smaller than a cent accumulate instead of being lost.
pub const MICROCENTS_PER_CENT: i64 = 1_000_000;
/// Largest move of the mid price in one update, in basis points of the
/// mid; the step is uniform in `-MAX_STEP_BPS..=MAX_STEP_BPS` (±0.02%).
pub const MAX_STEP_BPS: i32 = 2;
/// Lowest start price, in cents ($10).
pub const START_PRICE_MIN_CENTS: i32 = 1_000;
/// Highest start price, in cents ($500).
pub const START_PRICE_MAX_CENTS: i32 = 50_000;
/// Narrowest spread, in basis points of the mid.
pub const MIN_SPREAD_BPS: i32 = 1;
/// Widest spread, in basis points of the mid.
pub const MAX_SPREAD_BPS: i32 = 10;
/// [`MIN_PRICE_CENTS`] in internal units.
const MIN_MID_MICROCENTS: i64 = MIN_PRICE_CENTS as i64 * MICROCENTS_PER_CENT;
/// [`MAX_MID_CENTS`] in internal units.
const MAX_MID_MICROCENTS: i64 = MAX_MID_CENTS as i64 * MICROCENTS_PER_CENT;
/// Basis points in one whole (100%).
const BPS_PER_UNIT: i64 = 10_000;
/// Largest quantity on either side of the book.
pub const MAX_BOOK_QUANTITY: i32 = 5_000;
/// Largest change of a book quantity in one update; the change is uniform in
/// `-BOOK_QUANTITY_STEP..=BOOK_QUANTITY_STEP`. A full swing from 0 to
/// [`MAX_BOOK_QUANTITY`] takes at least 50 updates of one instrument.
pub const BOOK_QUANTITY_STEP: i32 = 100;
/// Smallest regular trade quantity.
pub const MIN_TRADE_QUANTITY: i32 = 1;
/// Largest regular trade quantity.
pub const MAX_TRADE_QUANTITY: i32 = 100;
/// Chance that a trade is a block trade, in per-mille (5%).
pub const BLOCK_TRADE_PER_MILLE: u32 = 50;
/// Factor that turns a regular trade quantity into a block trade quantity.
pub const BLOCK_TRADE_MULTIPLIER: i32 = 10;
/// One whole, in per-mille.
const PER_MILLE: u32 = 1_000;
/// Chance of a trade at the ask with a balanced or empty book (50%).
const FAIR_PER_MILLE: u64 = 500;
/// Largest shift of that chance by the book imbalance (±25%).
const MAX_TILT_PER_MILLE: u64 = 250;

/// Why the generator cannot produce updates.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GeneratorError {
    /// The instrument count is outside
    /// [`MIN_INSTRUMENTS`]..=[`MAX_INSTRUMENTS`]. Carries the rejected count.
    InstrumentCount(u32),
    /// The batch size is outside [`MIN_BATCH_SIZE`]..=[`MAX_BATCH_SIZE`].
    /// Carries the rejected size.
    BatchSize(u32),
    /// The market holds no instruments, so there is nothing to update.
    NoInstruments,
    /// A generated value does not fit in the 32-bit transport format.
    ValueOverflow,
}

impl fmt::Display for GeneratorError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::InstrumentCount(count) => write!(
                f,
                "instrument count must be between {MIN_INSTRUMENTS} and {MAX_INSTRUMENTS}, got {count}"
            ),
            Self::BatchSize(size) => write!(
                f,
                "batch size must be between {MIN_BATCH_SIZE} and {MAX_BATCH_SIZE}, got {size}"
            ),
            Self::NoInstruments => write!(f, "the market has no instruments"),
            Self::ValueOverflow => write!(f, "a generated value does not fit in 32 bits"),
        }
    }
}

impl std::error::Error for GeneratorError {}

/// State of one instrument between updates.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Instrument {
    /// Mid price, in millionths of a cent ([`MICROCENTS_PER_CENT`]). The bid
    /// and ask are placed around it after rounding to a whole cent.
    pub mid_microcents: i64,
    /// Quantity waiting on the bid side of the book.
    pub bid_quantity: i32,
    /// Quantity waiting on the ask side of the book.
    pub ask_quantity: i32,
}

impl Instrument {
    /// Mid price rounded to the nearest whole cent (halves round up).
    ///
    /// Fails when the rounded price does not fit in an `i32`.
    pub fn mid_cents(&self) -> Result<i32, GeneratorError> {
        let cents = self
            .mid_microcents
            .saturating_add(MICROCENTS_PER_CENT / 2)
            .div_euclid(MICROCENTS_PER_CENT);
        i32::try_from(cents).map_err(|_| GeneratorError::ValueOverflow)
    }
}

/// One market update: a simulated trade plus the current bid/ask snapshot.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Update {
    /// Index of the instrument, `0..instrument_count`.
    pub instrument: i32,
    /// Trade price, in cents; equal to `bid_cents` or `ask_cents`.
    pub price_cents: i32,
    /// Trade quantity, at least 1.
    pub trade_quantity: i32,
    /// Best bid, in cents.
    pub bid_cents: i32,
    /// Best ask, in cents; always above `bid_cents`.
    pub ask_cents: i32,
    /// Quantity on the bid side, `0..=MAX_BOOK_QUANTITY`.
    pub bid_quantity: i32,
    /// Quantity on the ask side, `0..=MAX_BOOK_QUANTITY`.
    pub ask_quantity: i32,
}

impl Update {
    /// Encodes the update in the [`UPDATE_STRIDE`] layout.
    pub fn to_ints(&self) -> [i32; UPDATE_STRIDE] {
        [
            self.instrument,
            self.price_cents,
            self.trade_quantity,
            self.bid_cents,
            self.ask_cents,
            self.bid_quantity,
            self.ask_quantity,
        ]
    }
}

/// Simulated market: a seeded generator and the state of every instrument.
#[derive(Debug, Clone)]
pub struct Market {
    rng: SplitMix64,
    instruments: Vec<Instrument>,
}

impl Market {
    /// Creates a market with `instrument_count` instruments whose start
    /// prices and book quantities are drawn from `seed`.
    pub fn new(seed: u64, instrument_count: u32) -> Result<Self, GeneratorError> {
        if !(MIN_INSTRUMENTS..=MAX_INSTRUMENTS).contains(&instrument_count) {
            return Err(GeneratorError::InstrumentCount(instrument_count));
        }
        let mut rng = SplitMix64::new(seed);
        let instruments = (0..instrument_count)
            .map(|_| Instrument {
                mid_microcents: i64::from(
                    rng.uniform_i32(START_PRICE_MIN_CENTS, START_PRICE_MAX_CENTS),
                ) * MICROCENTS_PER_CENT,
                bid_quantity: rng.uniform_i32(0, MAX_BOOK_QUANTITY),
                ask_quantity: rng.uniform_i32(0, MAX_BOOK_QUANTITY),
            })
            .collect();
        Ok(Self { rng, instruments })
    }

    /// Creates a market with the given instrument states (tests only).
    #[cfg(test)]
    pub(crate) fn with_instruments(seed: u64, instruments: Vec<Instrument>) -> Self {
        Self {
            rng: SplitMix64::new(seed),
            instruments,
        }
    }

    /// Current state of every instrument, in index order.
    pub fn instruments(&self) -> &[Instrument] {
        &self.instruments
    }

    /// Generates one update for a random instrument and advances its state.
    ///
    /// Fails only when the market has no instruments, or when a value would
    /// not fit in an `i32` (prevented by [`MAX_MID_CENTS`]).
    pub fn next_update(&mut self) -> Result<Update, GeneratorError> {
        let Self { rng, instruments } = self;
        let count = u32::try_from(instruments.len()).map_err(|_| GeneratorError::ValueOverflow)?;
        let index = rng.below(count);
        let slot = usize::try_from(index).map_err(|_| GeneratorError::ValueOverflow)?;
        let instrument = instruments
            .get_mut(slot)
            .ok_or(GeneratorError::NoInstruments)?;

        // mid × (1 + step / 10,000), kept in micro-cents so that sub-cent
        // steps of cheap instruments accumulate. Truncation toward zero loses
        // under one micro-cent per step.
        let step_bps = i64::from(rng.uniform_i32(-MAX_STEP_BPS, MAX_STEP_BPS));
        let mid = instrument.mid_microcents;
        let step = mid.saturating_mul(step_bps) / BPS_PER_UNIT;
        instrument.mid_microcents = mid
            .saturating_add(step)
            .clamp(MIN_MID_MICROCENTS, MAX_MID_MICROCENTS);

        // i64 keeps `mid × bps` and `bid + spread` free of overflow.
        let mid = i64::from(instrument.mid_cents()?);
        let spread_bps = i64::from(rng.uniform_i32(MIN_SPREAD_BPS, MAX_SPREAD_BPS));
        let spread = (mid * spread_bps / BPS_PER_UNIT).max(1);
        let bid = (mid - spread / 2).max(i64::from(MIN_PRICE_CENTS));
        let ask = bid + spread;
        let bid_cents = i32::try_from(bid).map_err(|_| GeneratorError::ValueOverflow)?;
        let ask_cents = i32::try_from(ask).map_err(|_| GeneratorError::ValueOverflow)?;

        instrument.bid_quantity = step_book_quantity(rng, instrument.bid_quantity);
        instrument.ask_quantity = step_book_quantity(rng, instrument.ask_quantity);

        let at_ask = trade_at_ask(rng, instrument.bid_quantity, instrument.ask_quantity);
        Ok(Update {
            instrument: i32::try_from(index).map_err(|_| GeneratorError::ValueOverflow)?,
            price_cents: if at_ask { ask_cents } else { bid_cents },
            trade_quantity: trade_quantity(rng),
            bid_cents,
            ask_cents,
            bid_quantity: instrument.bid_quantity,
            ask_quantity: instrument.ask_quantity,
        })
    }

    /// Generates `size` updates and returns them as a flat buffer of
    /// `size * UPDATE_STRIDE` ints. State carries over to the next call.
    pub fn next_batch(&mut self, size: u32) -> Result<Vec<i32>, GeneratorError> {
        if !(MIN_BATCH_SIZE..=MAX_BATCH_SIZE).contains(&size) {
            return Err(GeneratorError::BatchSize(size));
        }
        let capacity = usize::try_from(size).map_or(0, |n| n.saturating_mul(UPDATE_STRIDE));
        let mut buffer = Vec::with_capacity(capacity);
        for _ in 0..size {
            let update = self.next_update()?;
            buffer.extend_from_slice(&update.to_ints());
        }
        Ok(buffer)
    }
}

/// Chance, in per-mille, that the next trade is buyer-initiated (at the ask):
/// `500 + 250 × imbalance`, where
/// `imbalance = (bid_quantity - ask_quantity) / (bid_quantity + ask_quantity)`.
/// An empty book gives a fair 500.
pub fn trade_at_ask_per_mille(bid_quantity: i32, ask_quantity: i32) -> u64 {
    // Negative quantities never occur; treat them as empty. u64 holds every
    // intermediate value, so no conversion can fail.
    let bid = u64::from(bid_quantity.max(0).unsigned_abs());
    let ask = u64::from(ask_quantity.max(0).unsigned_abs());
    let total = bid + ask;
    if total == 0 {
        return FAIR_PER_MILLE;
    }
    // |tilt| = 250 × |bid - ask| / total ≤ 250, truncated toward zero on both sides.
    if bid >= ask {
        FAIR_PER_MILLE + MAX_TILT_PER_MILLE * (bid - ask) / total
    } else {
        FAIR_PER_MILLE - MAX_TILT_PER_MILLE * (ask - bid) / total
    }
}

/// Decides the side of the next trade: `true` for a trade at the ask
/// (buyer-initiated), `false` for a trade at the bid.
pub fn trade_at_ask(rng: &mut SplitMix64, bid_quantity: i32, ask_quantity: i32) -> bool {
    u64::from(rng.below(PER_MILLE)) < trade_at_ask_per_mille(bid_quantity, ask_quantity)
}

/// Moves a book quantity by a small random step, clamped to
/// `0..=MAX_BOOK_QUANTITY`.
fn step_book_quantity(rng: &mut SplitMix64, quantity: i32) -> i32 {
    let step = rng.uniform_i32(-BOOK_QUANTITY_STEP, BOOK_QUANTITY_STEP);
    quantity.saturating_add(step).clamp(0, MAX_BOOK_QUANTITY)
}

/// Draws a trade quantity: uniform in
/// `MIN_TRADE_QUANTITY..=MAX_TRADE_QUANTITY`, multiplied by
/// [`BLOCK_TRADE_MULTIPLIER`] for a block trade.
fn trade_quantity(rng: &mut SplitMix64) -> i32 {
    let quantity = rng.uniform_i32(MIN_TRADE_QUANTITY, MAX_TRADE_QUANTITY);
    if rng.below(PER_MILLE) < BLOCK_TRADE_PER_MILLE {
        quantity.saturating_mul(BLOCK_TRADE_MULTIPLIER)
    } else {
        quantity
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::symbols::SYMBOLS;

    const LONG_RUN: usize = 100_000;

    fn decode(buffer: &[i32]) -> Vec<Update> {
        let (chunks, rest) = buffer.as_chunks::<UPDATE_STRIDE>();
        assert!(rest.is_empty(), "buffer is not a whole number of updates");
        chunks
            .iter()
            .map(
                |&[instrument, price, quantity, bid, ask, bid_qty, ask_qty]| Update {
                    instrument,
                    price_cents: price,
                    trade_quantity: quantity,
                    bid_cents: bid,
                    ask_cents: ask,
                    bid_quantity: bid_qty,
                    ask_quantity: ask_qty,
                },
            )
            .collect()
    }

    /// An instrument with the mid at `cents` and an empty book.
    fn at_cents(cents: i32) -> Instrument {
        Instrument {
            mid_microcents: i64::from(cents) * MICROCENTS_PER_CENT,
            bid_quantity: 0,
            ask_quantity: 0,
        }
    }

    fn run(market: &mut Market, updates: usize) -> Vec<Update> {
        (0..updates)
            .map(|_| market.next_update().unwrap())
            .collect()
    }

    fn assert_valid(update: &Update, instrument_count: i32) {
        let u = update;
        assert!((0..instrument_count).contains(&u.instrument), "{u:?}");
        assert!(u.price_cents > 0, "{u:?}");
        assert!(0 < u.bid_cents && u.bid_cents < u.ask_cents, "{u:?}");
        assert!(
            u.price_cents == u.bid_cents || u.price_cents == u.ask_cents,
            "{u:?}"
        );
        assert!(u.trade_quantity >= 1, "{u:?}");
        assert!((0..=MAX_BOOK_QUANTITY).contains(&u.bid_quantity), "{u:?}");
        assert!((0..=MAX_BOOK_QUANTITY).contains(&u.ask_quantity), "{u:?}");
    }

    /// GEN-11: a batch holds exactly size × 7 ints
    #[test]
    fn batch_has_requested_size() {
        let mut market = Market::new(1, 5).unwrap();
        for size in [1, 100, 1_000] {
            let batch = market.next_batch(size).unwrap();
            assert_eq!(batch.len(), size as usize * UPDATE_STRIDE);
        }
    }

    /// GEN-12: every update satisfies the spec's invariants over a long run
    #[test]
    fn long_run_keeps_every_invariant() {
        for seed in [1, 42, 2_026] {
            for count in [1, 5, 50] {
                let mut market = Market::new(seed, count).unwrap();
                for update in decode(&market.next_batch(1_000).unwrap()) {
                    assert_valid(&update, count as i32);
                }
                for update in run(&mut market, LONG_RUN) {
                    assert_valid(&update, count as i32);
                }
            }
        }
    }

    /// GEN-13: an instrument at the 1-cent floor keeps positive prices and bid < ask
    #[test]
    fn mid_never_falls_below_one_cent() {
        let mut market = Market::with_instruments(5, vec![at_cents(MIN_PRICE_CENTS)]);
        let mut hit_floor = false;
        for _ in 0..LONG_RUN {
            let update = market.next_update().unwrap();
            assert_valid(&update, 1);
            let mid = market.instruments()[0].mid_microcents;
            assert!(
                mid >= i64::from(MIN_PRICE_CENTS) * MICROCENTS_PER_CENT,
                "mid {mid}"
            );
            hit_floor |= update.bid_cents == MIN_PRICE_CENTS;
        }
        assert!(hit_floor, "the run never reached the floor");
    }

    /// GEN-14: the same seed produces identical output
    #[test]
    fn same_seed_gives_identical_output() {
        let mut a = Market::new(99, 5).unwrap();
        let mut b = Market::new(99, 5).unwrap();
        assert_eq!(a.next_batch(1_000).unwrap(), b.next_batch(1_000).unwrap());
    }

    /// GEN-15: different seeds produce different output
    #[test]
    fn different_seeds_give_different_output() {
        let mut a = Market::new(99, 5).unwrap();
        let mut b = Market::new(100, 5).unwrap();
        assert_ne!(a.next_batch(1_000).unwrap(), b.next_batch(1_000).unwrap());
    }

    /// GEN-16: state carries over between batches instead of resetting
    #[test]
    fn state_persists_between_batches() {
        let mut split = Market::new(7, 5).unwrap();
        let mut whole = Market::new(7, 5).unwrap();
        let mut two_batches = split.next_batch(500).unwrap();
        two_batches.extend(split.next_batch(500).unwrap());
        assert_eq!(two_batches, whole.next_batch(1_000).unwrap());
        assert_eq!(split.instruments(), whole.instruments());
    }

    /// GEN-17: start prices are $10–$500 and book quantities 0–5000
    #[test]
    fn start_state_is_in_range() {
        for seed in 0..100 {
            let market = Market::new(seed, MAX_INSTRUMENTS).unwrap();
            assert_eq!(market.instruments().len(), MAX_INSTRUMENTS as usize);
            for i in market.instruments() {
                assert!(
                    (START_PRICE_MIN_CENTS..=START_PRICE_MAX_CENTS)
                        .contains(&i.mid_cents().unwrap()),
                    "{i:?}"
                );
                assert!((0..=MAX_BOOK_QUANTITY).contains(&i.bid_quantity), "{i:?}");
                assert!((0..=MAX_BOOK_QUANTITY).contains(&i.ask_quantity), "{i:?}");
            }
        }
    }

    /// GEN-18: start prices differ between instruments
    #[test]
    fn start_prices_differ_between_instruments() {
        let market = Market::new(11, MAX_INSTRUMENTS).unwrap();
        let first = market.instruments()[0].mid_microcents;
        assert!(
            market
                .instruments()
                .iter()
                .any(|i| i.mid_microcents != first)
        );
    }

    /// GEN-20: book quantities move by at most the book step per update
    #[test]
    fn book_quantities_move_by_small_steps() {
        let mut market = Market::new(3, 5).unwrap();
        for _ in 0..LONG_RUN {
            let before = market.instruments().to_vec();
            let update = market.next_update().unwrap();
            let i = update.instrument as usize;
            let after = market.instruments()[i];
            assert!((after.bid_quantity - before[i].bid_quantity).abs() <= BOOK_QUANTITY_STEP);
            assert!((after.ask_quantity - before[i].ask_quantity).abs() <= BOOK_QUANTITY_STEP);
            assert_eq!(update.bid_quantity, after.bid_quantity);
            assert_eq!(update.ask_quantity, after.ask_quantity);
        }
    }

    /// GEN-21: an update changes only the state of its own instrument
    #[test]
    fn update_changes_only_its_instrument() {
        let mut market = Market::new(8, 5).unwrap();
        for _ in 0..10_000 {
            let before = market.instruments().to_vec();
            let update = market.next_update().unwrap();
            for (i, (old, new)) in before.iter().zip(market.instruments()).enumerate() {
                if i != update.instrument as usize {
                    assert_eq!(old, new, "instrument {i} changed");
                }
            }
        }
    }

    /// GEN-22: every instrument index appears in a long run
    #[test]
    fn every_instrument_gets_updates() {
        let mut market = Market::new(4, MAX_INSTRUMENTS).unwrap();
        let mut seen = vec![false; MAX_INSTRUMENTS as usize];
        for update in run(&mut market, 10_000) {
            seen[update.instrument as usize] = true;
        }
        assert!(seen.iter().all(|&s| s));
    }

    /// GEN-23: about 5% of trades are ×10 block trades
    #[test]
    fn about_five_percent_of_trades_are_blocks() {
        let mut market = Market::new(12, 5).unwrap();
        let updates = run(&mut market, 200_000);
        for u in &updates {
            let q = u.trade_quantity;
            let regular = (MIN_TRADE_QUANTITY..=MAX_TRADE_QUANTITY).contains(&q);
            let block = q % BLOCK_TRADE_MULTIPLIER == 0
                && (MIN_TRADE_QUANTITY * BLOCK_TRADE_MULTIPLIER
                    ..=MAX_TRADE_QUANTITY * BLOCK_TRADE_MULTIPLIER)
                    .contains(&q);
            assert!(regular || block, "quantity {q}");
        }
        // Blocks above 100 are 5% × 90% = 4.5% of trades (σ ≈ 0.05%).
        let large = updates
            .iter()
            .filter(|u| u.trade_quantity > MAX_TRADE_QUANTITY)
            .count();
        let per_mille = large * 1_000 / updates.len();
        assert!((40..=50).contains(&per_mille), "{per_mille}‰ large trades");
    }

    /// GEN-24: a book fully on the bid side gives a 75% chance of a trade at the ask
    #[test]
    fn full_bid_side_tilts_trades_to_the_ask() {
        assert_eq!(trade_at_ask_per_mille(MAX_BOOK_QUANTITY, 0), 750);
    }

    /// GEN-25: a book fully on the ask side gives a 25% chance of a trade at the ask
    #[test]
    fn full_ask_side_tilts_trades_to_the_bid() {
        assert_eq!(trade_at_ask_per_mille(0, MAX_BOOK_QUANTITY), 250);
    }

    /// GEN-26: an empty book gives a fair coin
    #[test]
    fn empty_book_gives_fair_coin() {
        assert_eq!(trade_at_ask_per_mille(0, 0), 500);
    }

    /// GEN-27: the spec's book (600 bid, 400 ask, imbalance 0.20) gives 55%
    #[test]
    fn spec_example_imbalance_gives_fifty_five_percent() {
        assert_eq!(trade_at_ask_per_mille(600, 400), 550);
    }

    /// GEN-28: with the book fully on the bid side about 75% of trades hit the ask
    #[test]
    fn trade_side_follows_tilt_with_full_bid_side() {
        let mut rng = SplitMix64::new(21);
        let at_ask = (0..LONG_RUN)
            .filter(|_| trade_at_ask(&mut rng, MAX_BOOK_QUANTITY, 0))
            .count();
        // Expected 75,000 (σ ≈ 137).
        assert!((74_000..=76_000).contains(&at_ask), "{at_ask} at the ask");
    }

    /// GEN-29: with an empty book about 50% of trades hit the ask
    #[test]
    fn trade_side_is_fair_with_empty_book() {
        let mut rng = SplitMix64::new(21);
        let at_ask = (0..LONG_RUN)
            .filter(|_| trade_at_ask(&mut rng, 0, 0))
            .count();
        // Expected 50,000 (σ ≈ 158).
        assert!((49_000..=51_000).contains(&at_ask), "{at_ask} at the ask");
    }

    /// GEN-30: instrument count 0 is rejected
    #[test]
    fn rejects_zero_instruments() {
        assert_eq!(
            Market::new(1, 0).unwrap_err(),
            GeneratorError::InstrumentCount(0)
        );
    }

    /// GEN-31: instrument count 51 is rejected
    #[test]
    fn rejects_fifty_one_instruments() {
        assert_eq!(
            Market::new(1, 51).unwrap_err(),
            GeneratorError::InstrumentCount(51)
        );
    }

    /// GEN-32: batch size 0 is rejected
    #[test]
    fn rejects_empty_batch() {
        let mut market = Market::new(1, 5).unwrap();
        assert_eq!(
            market.next_batch(0).unwrap_err(),
            GeneratorError::BatchSize(0)
        );
    }

    /// GEN-33: batch size 1001 is rejected
    #[test]
    fn rejects_batch_of_1001() {
        let mut market = Market::new(1, 5).unwrap();
        assert_eq!(
            market.next_batch(1_001).unwrap_err(),
            GeneratorError::BatchSize(1_001)
        );
    }

    /// GEN-34: errors explain the allowed range and the rejected value
    #[test]
    fn errors_have_readable_messages() {
        assert_eq!(
            GeneratorError::InstrumentCount(0).to_string(),
            "instrument count must be between 1 and 50, got 0"
        );
        assert_eq!(
            GeneratorError::BatchSize(1_001).to_string(),
            "batch size must be between 1 and 1000, got 1001"
        );
    }

    /// GEN-35: the maximum instrument count equals the number of symbols
    #[test]
    fn max_instruments_matches_symbols() {
        assert_eq!(MAX_INSTRUMENTS as usize, SYMBOLS.len());
    }

    /// GEN-36: a mid at the overflow guard keeps bid < ask without overflow
    #[test]
    fn mid_at_overflow_guard_keeps_bid_below_ask() {
        let mut market = Market::with_instruments(6, vec![at_cents(MAX_MID_CENTS)]);
        for _ in 0..10_000 {
            let update = market.next_update().unwrap();
            assert_valid(&update, 1);
            assert!(market.instruments()[0].mid_cents().unwrap() <= MAX_MID_CENTS);
        }
    }

    /// GEN-37: an update is encoded in the UPDATE_STRIDE field order
    #[test]
    fn update_is_encoded_in_documented_order() {
        let update = Update {
            instrument: 1,
            price_cents: 10_200,
            trade_quantity: 30,
            bid_cents: 10_196,
            ask_cents: 10_200,
            bid_quantity: 600,
            ask_quantity: 400,
        };
        assert_eq!(update.to_ints(), [1, 10_200, 30, 10_196, 10_200, 600, 400]);
    }

    /// GEN-38: a market without instruments returns an error instead of panicking
    #[test]
    fn empty_market_returns_no_instruments_error() {
        let mut market = Market::with_instruments(1, Vec::new());
        assert_eq!(market.next_update(), Err(GeneratorError::NoInstruments));
        assert_eq!(
            market.next_batch(1).unwrap_err(),
            GeneratorError::NoInstruments
        );
    }

    /// GEN-42: internal errors have readable messages
    #[test]
    fn internal_errors_have_readable_messages() {
        assert_eq!(
            GeneratorError::NoInstruments.to_string(),
            "the market has no instruments"
        );
        assert_eq!(
            GeneratorError::ValueOverflow.to_string(),
            "a generated value does not fit in 32 bits"
        );
    }

    /// GEN-43: the emitted bid and ask bracket the instrument's evolving mid
    #[test]
    fn emitted_bid_and_ask_bracket_the_mid() {
        let mut market = Market::new(9, 5).unwrap();
        for _ in 0..LONG_RUN {
            let update = market.next_update().unwrap();
            let mid = market.instruments()[update.instrument as usize]
                .mid_cents()
                .unwrap();
            assert!(
                update.bid_cents <= mid && mid <= update.ask_cents,
                "mid {mid}, {update:?}"
            );
        }
    }

    /// GEN-44: the spread is 1–10 basis points of the mid, at least 1 cent
    #[test]
    fn spread_follows_basis_point_rule() {
        // A cheap instrument hits the 1-cent minimum; an expensive one shows the bps range.
        let mut market = Market::with_instruments(10, vec![at_cents(1_000), at_cents(500_000)]);
        for _ in 0..LONG_RUN {
            let update = market.next_update().unwrap();
            let mid = i64::from(
                market.instruments()[update.instrument as usize]
                    .mid_cents()
                    .unwrap(),
            );
            let spread = i64::from(update.ask_cents - update.bid_cents);
            let allowed = (MIN_SPREAD_BPS..=MAX_SPREAD_BPS)
                .any(|bps| spread == (mid * i64::from(bps) / BPS_PER_UNIT).max(1));
            assert!(allowed, "spread {spread} for mid {mid}");
        }
    }

    /// GEN-46: each update moves the mid by a whole number of basis points in -2..=+2
    #[test]
    fn mid_moves_by_at_most_two_basis_points() {
        let mut market = Market::new(3, 5).unwrap();
        for _ in 0..LONG_RUN {
            let before = market.instruments().to_vec();
            let update = market.next_update().unwrap();
            let i = update.instrument as usize;
            let (old, new) = (
                before[i].mid_microcents,
                market.instruments()[i].mid_microcents,
            );
            let moved_by_bps = (-2..=2_i64).any(|bps| new == old + old * bps / BPS_PER_UNIT);
            assert!(moved_by_bps, "mid {old} -> {new}");
        }
    }

    /// GEN-47: a cheap instrument keeps moving because sub-cent steps accumulate
    #[test]
    fn cheap_instrument_moves_through_accumulated_sub_cent_steps() {
        // At $10 one step is at most 0.2 cents; rounding each step to a cent would freeze it.
        let mut market = Market::with_instruments(13, vec![at_cents(1_000)]);
        let mut seen = std::collections::BTreeSet::new();
        for _ in 0..20_000 {
            market.next_update().unwrap();
            seen.insert(market.instruments()[0].mid_cents().unwrap());
        }
        assert!(seen.len() >= 5, "rounded mids seen: {seen:?}");
    }

    /// GEN-48: the mid is rounded to the nearest cent for output, halves up
    #[test]
    fn mid_rounds_to_nearest_cent() {
        let mid = |mid_microcents| Instrument {
            mid_microcents,
            bid_quantity: 0,
            ask_quantity: 0,
        };
        assert_eq!(mid(1_499_999).mid_cents(), Ok(1));
        assert_eq!(mid(1_500_000).mid_cents(), Ok(2));
        assert_eq!(mid(2_000_000).mid_cents(), Ok(2));
    }

    /// GEN-49: an expensive instrument can move by more than 2 cents in one update
    #[test]
    fn expensive_instrument_moves_in_percent() {
        // At $5,000 one basis point is 50 cents.
        let mut market = Market::with_instruments(14, vec![at_cents(500_000)]);
        let mut largest = 0;
        for _ in 0..1_000 {
            let before = market.instruments()[0].mid_cents().unwrap();
            market.next_update().unwrap();
            let after = market.instruments()[0].mid_cents().unwrap();
            largest = largest.max((after - before).abs());
        }
        // 2 bps of $5,000 is 100 cents; the drifted mid and rounding allow ±1.
        assert!(
            (99..=101).contains(&largest),
            "largest move {largest} cents"
        );
    }

    /// GEN-50: a mid too large for the 32-bit transport is reported as ValueOverflow
    #[test]
    fn oversized_mid_reports_value_overflow() {
        let huge = Instrument {
            mid_microcents: i64::MAX,
            bid_quantity: 0,
            ask_quantity: 0,
        };
        assert_eq!(huge.mid_cents(), Err(GeneratorError::ValueOverflow));
    }
}
