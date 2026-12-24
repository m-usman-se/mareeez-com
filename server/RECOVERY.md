# Mareeez recovery runbook

Use the Super Admin console to check the timestamp and download a verified .mrz file. The file contains all clinics and account password hashes. Keep copies in private storage outside Atlas. Keep BACKUP_KEY in a separate password manager before changing hosting or keys. Never share either in a ticket or chat. Losing the key makes existing backups unusable.

The API checks at boot and every 30 minutes while awake. It stores one encrypted snapshot per Pakistan calendar day, retaining the last three successful days in the same database. An inactive Render instance cannot run a job. This is short-term recovery from record deletion. It does not cover cluster loss without a separate download. Changes after the latest snapshot are not included.

The archive covers registered Mongoose collections, including binary attachments and counters, and secondary indexes. It excludes old files on local disk, provider configuration, environment variables and the recovery collections themselves. It requires MongoDB snapshot reads on a replica set. A source larger than 64 MiB uncompressed or 32 MiB compressed stops new snapshots. Watch database quota and the last verified date. Retention may temporarily require space for four copies. Migrate to separate backup storage before approaching these limits.

## Recovery drill

From server/ with dependencies installed, inject secrets through the process environment. Do not paste connection strings into command history. The CLI uses BACKUP_KEY (64 hex characters). Set MONGODB_URI only for exports. Set RESTORE_URI to a separate isolated MongoDB database named mareeez_restore_<unique_suffix> only for restore. Use a restricted user with write access only to this fresh database.

```sh
node scripts/recovery.js export ./latest.mrz
node scripts/recovery.js verify ./latest.mrz
node scripts/recovery.js restore ./latest.mrz
```

For a retained day add YYYY-MM-DD after the export filename, or use a console download and skip export. The export file must not exist. Verify authenticates and decodes without database access. Restore checks the authenticated archive before any writes, refuses a populated database, restores indexes and compares collection counts. A failed restore can leave partial data in the isolated target. Retry with a fresh target. Never run seed or reset-db during recovery.

Before any cutover review clinic totals, recent appointments, receipts, scanned prescriptions, indexes and access controls. Account and permission changes after the backup must be reconciled. Keep the existing live database intact. Freeze writes, use a fresh JWT_SECRET, and only switch after explicit approval. A restore does not change the live connection automatically.

## Checks

Use LOCAL_REPLICA_TEST=1 node --test test/recovery.test.js with a disposable local replica set on 127.0.0.1 port 27124. Tests create unique test databases. No production URI is required. Never run integration tests with real email credentials.
