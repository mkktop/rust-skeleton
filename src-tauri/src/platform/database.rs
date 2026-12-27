use rusqlite::{Connection, Result, Transaction, TransactionBehavior};

// The index in this list is part of the on-disk format. Append migrations only.
const MIGRATIONS: &[&str] = &[
    "CREATE TABLE IF NOT EXISTS scans (
        id INTEGER PRIMARY KEY, at TEXT DEFAULT CURRENT_TIMESTAMP,
        bytes INTEGER NOT NULL, lines INTEGER NOT NULL
    ); SELECT id, at, bytes, lines FROM scans LIMIT 0;",
    "CREATE TABLE records (key TEXT PRIMARY KEY, value TEXT NOT NULL);",
];

pub fn initialize(db: &Connection) -> Result<()> {
    migrate(db, MIGRATIONS)
}

fn migrate(db: &Connection, migrations: &[&str]) -> Result<()> {
    let version =
        |db: &Connection| db.pragma_query_value(None, "user_version", |row| row.get::<_, i64>(0));
    let target = migrations.len() as i64;
    if version(db)? == target {
        return Ok(());
    }
    // Re-read after taking the writer lock: another worker may have upgraded it.
    let tx = Transaction::new_unchecked(db, TransactionBehavior::Immediate)?;
    let current = version(&tx)?;
    if !(0..=target).contains(&current) {
        return Err(rusqlite::Error::InvalidQuery);
    }
    for sql in &migrations[current as usize..] {
        tx.execute_batch(sql)?;
    }
    tx.pragma_update(None, "user_version", target)?;
    tx.commit()
}

// Values are bound parameters. The WebView never receives a raw SQL interface.
pub fn records(
    db: &Connection,
    action: &str,
    key: &str,
    value: &str,
) -> Result<Vec<(String, String)>> {
    if key.len() > 128 || value.len() > 4096 || (action != "list" && key.is_empty()) {
        return Err(rusqlite::Error::InvalidQuery);
    }
    match action {
        "save" => {
            db.execute("INSERT INTO records(key,value) VALUES(?1,?2) ON CONFLICT(key) DO UPDATE SET value=excluded.value",[key,value])?;
        }
        "delete" => {
            db.execute("DELETE FROM records WHERE key=?1", [key])?;
        }
        "list" => (),
        _ => return Err(rusqlite::Error::InvalidQuery),
    }
    let mut query = db.prepare("SELECT key,value FROM records ORDER BY key LIMIT 100")?;
    query
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn upgrades_unversioned_history_without_losing_rows() {
        let db = Connection::open_in_memory().unwrap();
        db.execute_batch(MIGRATIONS[0]).unwrap();
        db.execute("INSERT INTO scans(bytes, lines) VALUES (22, 3)", [])
            .unwrap();
        initialize(&db).unwrap();
        initialize(&db).unwrap();
        assert_eq!(
            db.query_row("SELECT lines FROM scans", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            3
        );
        assert_eq!(
            db.query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            MIGRATIONS.len() as i64
        );
    }

    #[test]
    fn record_lifecycle() {
        let db = Connection::open_in_memory().unwrap();
        initialize(&db).unwrap();
        super::records(&db, "save", "draft", "one").unwrap();
        assert_eq!(
            super::records(&db, "save", "draft", "two").unwrap(),
            vec![("draft".into(), "two".into())]
        );
        assert!(
            super::records(&db, "delete", "draft", "")
                .unwrap()
                .is_empty()
        );
    }

    #[test]
    fn failed_migrations_roll_back_and_future_versions_stay_untouched() {
        let db = Connection::open_in_memory().unwrap();
        assert!(migrate(&db, &["CREATE TABLE scratch (id INTEGER)", "invalid SQL"]).is_err());
        assert!(db.prepare("SELECT * FROM scratch").is_err());
        db.pragma_update(None, "user_version", 99).unwrap();
        assert!(initialize(&db).is_err());
        assert_eq!(
            db.query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            99
        );
    }
}
