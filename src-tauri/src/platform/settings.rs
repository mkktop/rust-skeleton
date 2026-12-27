use serde::{Deserialize, Serialize};
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Theme {
    #[default]
    System,
    Light,
    Dark,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub enum Locale {
    #[default]
    #[serde(rename = "zh-CN")]
    Chinese,
    #[serde(rename = "en")]
    English,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Preferences {
    pub theme: Theme,
    #[serde(default)]
    pub locale: Locale,
    pub collapsed: bool,
    #[serde(default)]
    pub check_on_startup: bool,
    #[serde(default)]
    pub shortcut: bool,
    #[serde(default)]
    pub notify_on_finish: bool,
}

#[cfg(feature = "settings")]
mod persistence;
#[cfg(feature = "settings")]
pub use persistence::{ReadResult, read, save};
