pub fn summarize(text: &str) -> usize {
    text.chars().count()
}

#[cfg(test)]
mod tests {
    #[test]
    fn counts_unicode() {
        assert_eq!(super::summarize("示例"), 2);
    }
}
