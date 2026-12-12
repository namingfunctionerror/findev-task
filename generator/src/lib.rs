//! Simulated market-data generator, compiled to WebAssembly and run in a Web Worker.

pub mod market;
pub mod rng;
pub mod symbols;

use wasm_bindgen::prelude::*;

use market::Market;
use symbols::symbol;

/// Number of `i32` values that encode one market update in the flat buffer
/// passed from Wasm to the Worker.
///
/// Layout of one update, in order:
/// 1. instrument index
/// 2. trade price, in cents
/// 3. trade quantity
/// 4. bid price, in cents
/// 5. ask price, in cents
/// 6. bid quantity
/// 7. ask quantity
pub const UPDATE_STRIDE: usize = 7;

/// [`UPDATE_STRIDE`] exposed to JavaScript, so the Worker decodes the buffer
/// with the same stride the generator writes.
#[wasm_bindgen(js_name = updateStride)]
pub fn update_stride() -> usize {
    UPDATE_STRIDE
}

/// Market data producer for one run, exported to JavaScript.
///
/// A thin layer over [`market::Market`], which validates the settings; this
/// layer turns its errors into JavaScript exceptions. Call `free()` from
/// JavaScript when the run is replaced.
#[wasm_bindgen]
pub struct Producer {
    market: Market,
}

#[wasm_bindgen]
impl Producer {
    /// Creates a producer for `instrument_count` instruments (1–50) with a
    /// seeded generator. Throws when the count is out of range.
    #[wasm_bindgen(constructor)]
    pub fn new(seed: u32, instrument_count: u32) -> Result<Producer, JsError> {
        let market = Market::new(u64::from(seed), instrument_count)?;
        Ok(Self { market })
    }

    /// Generates `size` updates (1–1,000) as a flat `Int32Array` of
    /// `size * updateStride()` ints. Throws when the size is out of range.
    #[wasm_bindgen(js_name = nextBatch)]
    pub fn next_batch(&mut self, size: u32) -> Result<Vec<i32>, JsError> {
        Ok(self.market.next_batch(size)?)
    }

    /// Symbols of this run's instruments, in instrument-index order.
    pub fn symbols(&self) -> Vec<String> {
        (0..self.market.instruments().len())
            .filter_map(symbol)
            .map(str::to_owned)
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::symbols::SYMBOLS;

    /// GEN-01: one update is encoded as seven ints
    #[test]
    fn one_update_is_encoded_as_seven_ints() {
        assert_eq!(UPDATE_STRIDE, 7);
        assert_eq!(update_stride(), 7);
    }

    /// GEN-39: the exported producer returns batches of the requested size
    #[test]
    fn producer_returns_requested_batch_size() {
        let mut producer = Producer::new(1, 5).unwrap();
        let batch = producer.next_batch(100).unwrap();
        assert_eq!(batch.len(), 100 * UPDATE_STRIDE);
    }

    /// GEN-40: the exported producer gives the same output as the market model with the same seed
    #[test]
    fn producer_matches_market_model() {
        let mut producer = Producer::new(77, 5).unwrap();
        let mut market = Market::new(77, 5).unwrap();
        assert_eq!(
            producer.next_batch(1_000).unwrap(),
            market.next_batch(1_000).unwrap()
        );
    }

    /// GEN-41: the exported producer lists the symbols of its instruments in index order
    #[test]
    fn producer_lists_symbols_of_its_instruments() {
        let producer = Producer::new(1, 3).unwrap();
        assert_eq!(producer.symbols(), ["ALFA", "BETA", SYMBOLS[2]]);
    }

    /// GEN-45: at the maximum instrument count every instrument has a symbol
    #[test]
    fn producer_lists_a_symbol_for_every_instrument_at_maximum() {
        let producer = Producer::new(1, market::MAX_INSTRUMENTS).unwrap();
        assert_eq!(producer.symbols(), SYMBOLS);
    }
}
