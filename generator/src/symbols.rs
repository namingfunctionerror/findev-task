//! Ticker symbols of the fictional instruments.

/// Ticker symbols of the fictional instruments, in instrument-index order.
///
/// The length is the maximum instrument count. The names are made up; any
/// match with a real listing is a coincidence.
pub const SYMBOLS: [&str; 50] = [
    "ALFA", "BETA", "GAMA", "DELT", "EPSI", "ZETA", "THET", "IOTA", "KAPA", "LAMB", "OMIC", "SIGM",
    "UPSI", "OMEG", "BRAV", "CHAR", "ECHO", "FOXT", "HOTL", "INDI", "JULI", "KILO", "LIMA", "MIKE",
    "NOVM", "OSCR", "PAPA", "QUEB", "ROMO", "SIER", "TANG", "UNIF", "VICT", "WHSK", "XRAY", "YANK",
    "ZULU", "AQUA", "BORE", "CIRR", "DUNE", "EMBR", "FJRD", "GLAC", "HALO", "ISLE", "JADE", "KELP",
    "LUNA", "MESA",
];

/// Returns the symbol of the instrument at `index`, or `None` when the index
/// is outside [`SYMBOLS`].
pub fn symbol(index: usize) -> Option<&'static str> {
    SYMBOLS.get(index).copied()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    /// GEN-08: there are 50 unique symbols of four uppercase letters
    #[test]
    fn fifty_unique_four_letter_symbols() {
        assert_eq!(SYMBOLS.len(), 50);
        let unique: HashSet<&str> = SYMBOLS.iter().copied().collect();
        assert_eq!(unique.len(), 50, "duplicate symbols");
        for s in SYMBOLS {
            assert!(
                s.len() == 4 && s.bytes().all(|b| b.is_ascii_uppercase()),
                "{s:?} is not four uppercase letters"
            );
        }
    }

    /// GEN-09: symbol(index) maps an instrument index to its ticker
    #[test]
    fn symbol_maps_index_to_ticker() {
        assert_eq!(symbol(0), Some("ALFA"));
        assert_eq!(symbol(1), Some("BETA"));
        assert_eq!(symbol(49), Some(SYMBOLS[49]));
    }

    /// GEN-10: symbol(index) returns None past the last instrument
    #[test]
    fn symbol_out_of_range_is_none() {
        assert_eq!(symbol(50), None);
        assert_eq!(symbol(usize::MAX), None);
    }
}
