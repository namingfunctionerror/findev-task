//! Seeded pseudo-random number generator (SplitMix64) and unbiased ranges.

/// SplitMix64 pseudo-random number generator (Steele, Lea and Flood, 2014;
/// reference code by Sebastiano Vigna).
///
/// Deterministic: the same seed always produces the same sequence. The state
/// is one `u64`, so a generator is cheap to create and to pass around.
#[derive(Debug, Clone)]
pub struct SplitMix64 {
    state: u64,
}

impl SplitMix64 {
    /// Creates a generator from a seed. Any 64-bit value is a valid seed.
    pub fn new(seed: u64) -> Self {
        Self { state: seed }
    }

    /// Returns the next 64-bit output and advances the state.
    pub fn next_u64(&mut self) -> u64 {
        // Wrapping arithmetic is part of the algorithm, not an overflow risk.
        self.state = self.state.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let mut z = self.state;
        z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        z ^ (z >> 31)
    }

    /// Returns a uniformly distributed integer in `0..n`, without modulo bias
    /// (Lemire's multiply-and-reject method).
    ///
    /// The range `0..0` is empty; `below(0)` returns 0 so that the function
    /// never panics.
    pub fn below(&mut self, n: u32) -> u32 {
        if n == 0 {
            return 0;
        }
        // Map a 32-bit draw `x` to `x * n / 2^32`. The low 32 bits of the
        // product tell whether `x` fell into one of the `2^32 mod n` slots that
        // would make some results more likely; those draws are rejected.
        let threshold = n.wrapping_neg() % n;
        loop {
            let x = self.next_u32();
            let product = u64::from(x) * u64::from(n);
            let low = product as u32; // keep the low 32 bits by design
            if low >= threshold {
                return (product >> 32) as u32; // < n, so it fits in u32
            }
        }
    }

    /// Returns a uniformly distributed integer in `low..=high`.
    ///
    /// Callers pass `low <= high`. A reversed range returns `low`. The range
    /// holds at most `u32::MAX` values: for the full `i32::MIN..=i32::MAX`
    /// range, `high` is never returned. The generator only uses small ranges.
    pub fn uniform_i32(&mut self, low: i32, high: i32) -> i32 {
        if high < low {
            return low;
        }
        let span = high.abs_diff(low).saturating_add(1);
        low.saturating_add_unsigned(self.below(span))
    }

    /// Returns the upper 32 bits of the next output (the better-mixed half).
    fn next_u32(&mut self) -> u32 {
        (self.next_u64() >> 32) as u32 // keeps exactly the upper 32 bits
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// GEN-02: SplitMix64 matches the published reference outputs
    #[test]
    fn splitmix64_matches_published_reference_outputs() {
        // Reference: Rosetta Code, "Pseudo-random numbers/Splitmix64",
        // first five outputs for seed 1234567.
        let mut rng = SplitMix64::new(1_234_567);
        let outputs: Vec<u64> = (0..5).map(|_| rng.next_u64()).collect();
        assert_eq!(
            outputs,
            [
                6_457_827_717_110_365_317,
                3_203_168_211_198_807_973,
                9_817_491_932_198_370_423,
                4_593_380_528_125_082_431,
                16_408_922_859_458_223_821,
            ]
        );
    }

    /// GEN-03: below(n) always returns a value in 0..n
    #[test]
    fn below_stays_in_range() {
        let mut rng = SplitMix64::new(42);
        for n in [1_u32, 2, 3, 5, 7, 10, 100, 1_000, 5_001, u32::MAX] {
            for _ in 0..10_000 {
                assert!(rng.below(n) < n, "below({n}) out of range");
            }
        }
    }

    /// GEN-04: below(0) returns 0 instead of panicking
    #[test]
    fn below_zero_returns_zero() {
        let mut rng = SplitMix64::new(42);
        assert_eq!(rng.below(0), 0);
    }

    /// GEN-05: below(n) hits every value with about equal frequency
    #[test]
    fn below_is_uniform_over_small_range() {
        let mut rng = SplitMix64::new(7);
        let mut counts = [0_u32; 5];
        for _ in 0..100_000 {
            let value = rng.below(5);
            counts[value as usize] += 1;
        }
        // Expected 20,000 each; ±3% is far outside random noise (σ ≈ 126).
        for (value, &count) in counts.iter().enumerate() {
            assert!(
                (19_400..=20_600).contains(&count),
                "value {value} drawn {count} times"
            );
        }
    }

    /// GEN-06: uniform_i32 covers both ends of an inclusive range and nothing outside
    #[test]
    fn uniform_i32_covers_inclusive_range() {
        let mut rng = SplitMix64::new(3);
        let mut seen = [false; 5];
        for _ in 0..1_000 {
            let value = rng.uniform_i32(-2, 2);
            assert!((-2..=2).contains(&value), "{value} out of -2..=2");
            seen[(value + 2) as usize] = true;
        }
        assert_eq!(seen, [true; 5]);
    }

    /// GEN-07: uniform_i32 with a reversed range returns the low bound
    #[test]
    fn uniform_i32_reversed_range_returns_low() {
        let mut rng = SplitMix64::new(3);
        assert_eq!(rng.uniform_i32(5, 4), 5);
    }
}
