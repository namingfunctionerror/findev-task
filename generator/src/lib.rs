//! Simulated market-data generator, compiled to WebAssembly and run in a Web Worker.

pub mod market;
pub mod rng;
pub mod symbols;

use wasm_bindgen::prelude::*;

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

#[cfg(test)]
mod tests {
    use super::*;

    /// GEN-01: one update is encoded as seven ints
    #[test]
    fn one_update_is_encoded_as_seven_ints() {
        assert_eq!(UPDATE_STRIDE, 7);
        assert_eq!(update_stride(), 7);
    }
}
