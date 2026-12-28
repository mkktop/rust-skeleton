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

/// Suggest a file name from a URL path. The result is a single, portable file name and
/// falls back to `download.bin` when the path has no usable last segment.
pub fn file_name(path: &str) -> String {
    let segment = path.rsplit('/').next().unwrap_or_default();
    let name: String = percent_decode(segment)
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            c if c.is_control() => '_',
            c => c,
        })
        .take(120)
        .collect();
    let name = name.trim_matches([' ', '.']);
    let stem = name.split('.').next().unwrap_or_default().trim_end();
    if name.is_empty() || reserved(stem) {
        return "download.bin".into();
    }
    name.into()
}

// Windows resolves these to devices, whatever the extension.
fn reserved(stem: &str) -> bool {
    let stem = stem.to_ascii_lowercase();
    matches!(stem.as_str(), "con" | "prn" | "aux" | "nul")
        || stem
            .strip_prefix("com")
            .or_else(|| stem.strip_prefix("lpt"))
            .is_some_and(|n| matches!(n.as_bytes(), [b'0'..=b'9']))
}

fn percent_decode(text: &str) -> String {
    let mut bytes = Vec::with_capacity(text.len());
    let mut rest = text.as_bytes();
    while let Some((&first, tail)) = rest.split_first() {
        let hex = |b: u8| char::from(b).to_digit(16);
        if first == b'%'
            && let [a, b, after @ ..] = tail
            && let (Some(high), Some(low)) = (hex(*a), hex(*b))
        {
            bytes.push((high * 16 + low) as u8);
            rest = after;
        } else {
            bytes.push(first);
            rest = tail;
        }
    }
    String::from_utf8_lossy(&bytes).into_owned()
}

#[cfg(test)]
mod tests {
    #[test]
    fn suggests_one_safe_file_name() {
        use super::file_name;
        for (path, expected) in [
            ("/a/tool-1.2.zip", "tool-1.2.zip"),
            ("/%E5%9B%BA%E4%BB%B6%20v2.bin", "固件 v2.bin"),
            ("/a%2F..%5Cb.txt", "a_.._b.txt"),
            ("/100%.txt", "100%.txt"),
            ("/a/", "download.bin"),
            ("/..", "download.bin"),
            ("/CON.txt", "download.bin"),
            ("/com1.log", "download.bin"),
            ("/console.log", "console.log"),
        ] {
            assert_eq!(file_name(path), expected, "{path}");
        }
        assert_eq!(file_name(&"固".repeat(300)).chars().count(), 120);
    }

    #[test]
    fn requires_the_exact_remaining_range() {
        use super::range_total;
        assert_eq!(range_total("bytes 5-9/10", 5), Some(10));
        for invalid in ["bytes 0-9/10", "bytes 5-6/10", "bytes 5-9/*", "bytes 5-4/5"] {
            assert_eq!(range_total(invalid, 5), None);
        }
    }
}
