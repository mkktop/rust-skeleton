use super::CommandError;
use app_core::text_stats;
use serde::{Deserialize, Serialize};

const MAX_BYTES: usize = 1024 * 1024;

#[derive(Deserialize)]
pub struct TextInput {
    text: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TextReport {
    line_count: usize,
    char_count: usize,
}

#[tauri::command]
pub fn analyze_text(input: TextInput) -> Result<TextReport, CommandError> {
    if input.text.len() > MAX_BYTES {
        return Err(CommandError {
            code: "TEXT_TOO_LARGE",
            message: "文本超过 1 MiB，请缩短后重试。",
        });
    }
    let stats = text_stats::analyze(&input.text);
    Ok(TextReport {
        line_count: stats.line_count,
        char_count: stats.char_count,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{from_value, json, to_value};

    #[test]
    fn serializes_the_frontend_contract() {
        let input = from_value(json!({ "text": "你好" })).unwrap();
        let report = analyze_text(input).unwrap();
        assert_eq!(
            to_value(report).unwrap(),
            json!({"lineCount": 1, "charCount": 2})
        );
    }

    #[test]
    fn enforces_the_utf8_byte_limit() {
        let mut text = "a".repeat(MAX_BYTES);
        assert!(analyze_text(TextInput { text: text.clone() }).is_ok());
        text.push('好');
        let error = analyze_text(TextInput { text }).unwrap_err();
        assert_eq!(error.code, "TEXT_TOO_LARGE");
    }
}
