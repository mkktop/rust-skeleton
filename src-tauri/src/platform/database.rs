use rusqlite::{Connection, Result, Transaction, TransactionBehavior};

// The index in this list is part of the on-disk format. Append migrations only.
const MIGRATIONS: &[&str] = &["CREATE TABLE IF NOT EXISTS scans (
        id INTEGER PRIMARY KEY, at TEXT DEFAULT CURRENT_TIMESTAMP,
        bytes INTEGER NOT NULL, lines INTEGER NOT NULL
    ); SELECT id, at, bytes, lines FROM scans LIMIT 0;"];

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
            1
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
