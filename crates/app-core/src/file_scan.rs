/// Count LF-delimited lines without decoding or buffering the whole file.
/// Returning false from the callback stops the scan before the next read.
pub fn scan(
    mut input: impl std::io::Read,
    mut progress: impl FnMut(u64) -> bool,
) -> std::io::Result<Option<u64>> {
    let mut buffer = vec![0; 128 * 1024];
    let (mut bytes, mut lines, mut trailing) = (0, 0, false);
    while progress(bytes) {
        let len = input.read(&mut buffer)?;
        if len == 0 {
            return Ok(Some(lines + u64::from(trailing)));
        }
        bytes += len as u64;
        lines += buffer[..len].iter().filter(|&&b| b == b'\n').count() as u64;
        trailing = buffer[len - 1] != b'\n';
    }
    Ok(None)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn handles_boundaries_and_cancellation() {
        for (input, lines) in [("", 0), ("a\r\n", 1), ("\n\n", 2), ("你好\n世界", 2)] {
            assert_eq!(scan(input.as_bytes(), |_| true).unwrap(), Some(lines));
        }
        let content = vec![b'x'; 300000];
        assert_eq!(scan(content.as_slice(), |n| n < 1).unwrap(), None);
    }
}
