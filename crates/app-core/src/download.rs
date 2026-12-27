/// Validate that a 206 response covers the exact remaining byte range.
pub fn range_total(header: &str, offset: u64) -> Option<u64> {
    let (span, total) = header.strip_prefix("bytes ")?.split_once('/')?;
    let (first, last) = span.split_once('-')?;
    let total = total.parse::<u64>().ok()?;
    (first.parse::<u64>().ok()? == offset
        && total > offset
        && last.parse::<u64>().ok()?.checked_add(1)? == total)
        .then_some(total)
}

#[cfg(test)]
mod tests {
    #[test]
    fn requires_the_exact_remaining_range() {
        use super::range_total;
        assert_eq!(range_total("bytes 5-9/10", 5), Some(10));
        for invalid in ["bytes 0-9/10", "bytes 5-6/10", "bytes 5-9/*", "bytes 5-4/5"] {
            assert_eq!(range_total(invalid, 5), None);
        }
    }
}
