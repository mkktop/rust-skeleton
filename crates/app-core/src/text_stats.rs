#[derive(Debug, PartialEq, Eq)]
pub struct TextStats {
    pub line_count: usize,
    pub char_count: usize,
}

/// Count Unicode scalar values, including line endings. A final newline
/// terminates the last line without creating an extra one.
pub fn analyze(text: &str) -> TextStats {
    TextStats {
        line_count: text.lines().count(),
        char_count: text.chars().count(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn counts_unicode_and_windows_line_endings() {
        let stats = analyze("你好\r\nRust");
        assert_eq!(stats.line_count, 2);
        assert_eq!(stats.char_count, 8);
        assert_eq!(analyze("🦀e\u{301}").char_count, 3);
    }

    #[test]
    fn counts_empty_lines_and_trailing_newlines_like_str_lines() {
        for (input, expected) in [("", 0), ("\n", 1), ("a\n", 1), ("a\n\nb", 3)] {
            assert_eq!(analyze(input).line_count, expected);
        }
    }
}
