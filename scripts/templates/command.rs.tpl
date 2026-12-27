#[tauri::command]
pub fn summarize_{{slug}}(text: String) -> usize {
    app_core::page_{{slug}}::summarize(&text)
}
