
import Database from 'better-sqlite3';
import { createConnection, PoolConnection } from 'mysql2/promise';
import fs from 'fs';
import path from 'path';

// Path to SQLite DB
const sqlitePath = path.resolve(__dirname, '../data/seer.db');

// MySQL Config - read from server.json or hardcoded since we updated server.json
// But actually easier to read server.json so it's always sync.
// We can use a require or JSON parse.
const configPath = path.resolve(__dirname, '../config/server.json');
const serverConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
const mysqlConfig = serverConfig.database;

if (typeof mysqlConfig.port === 'string') {
  mysqlConfig.port = parseInt(mysqlConfig.port, 10);
}

async function migrateData() {
  console.log(`[Migration] Starting data migration...`);
  console.log(`[Migration] SQLite Source: ${sqlitePath}`);
  console.log(`[Migration] MySQL Target: ${mysqlConfig.host}:${mysqlConfig.port}/${mysqlConfig.database}`);

  if (!fs.existsSync(sqlitePath)) {
    console.error(`[Migration] Error: SQLite database file not found at ${sqlitePath}`);
    process.exit(1);
  }

  // Connect to SQLite
  const sqlite = new Database(sqlitePath, { verbose: console.log });
  
  // Connect to MySQL
  const mysql = await createConnection({
    host: mysqlConfig.host,
    port: mysqlConfig.port,
    user: mysqlConfig.username,
    password: mysqlConfig.password,
    database: mysqlConfig.database,
    multipleStatements: true
  });

  try {
    // Disable FK checks
    await mysql.query('SET FOREIGN_KEY_CHECKS=0;');

    // Get all tables from SQLite
    const tables = sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name != 'migrations'").all() as { name: string }[];

    for (const table of tables) {
      const tableName = table.name;
      console.log(`[Migration] Migrating table: ${tableName}`);

      // Read columns to construct INSERT statement
      // We assume columns match by name.
      const rows = sqlite.prepare(`SELECT * FROM ${tableName}`).all();
      
      if (rows.length === 0) {
        console.log(`[Migration] Table ${tableName} is empty. Skipping.`);
        continue;
      }

      // Truncate MySQL table first to avoid duplicates since we just ran migrations
      // Be careful: truncate might fail if FK checks were on, but we disabled them.
      await mysql.query(`TRUNCATE TABLE ${tableName}`);
      
      // Batch insert
      const batchSize = 1000;
      for (let i = 0; i < rows.length; i += batchSize) {
        const batch = rows.slice(i, i + batchSize);
        if (batch.length === 0) continue;

        const row = batch[0] as object;
        const keys = Object.keys(row);
        // Construct query: INSERT INTO table (col1, col2) VALUES (?, ?), (?, ?)...
        
        const placeholders = `(${keys.map(() => '?').join(',')})`;
        const sql = `INSERT INTO ${tableName} (\`${keys.join('`,`')}\`) VALUES ${batch.map(() => placeholders).join(',')}`;
        
        const values = batch.flatMap(row => keys.map(k => {
           let val = (row as any)[k];
           // Handle type conversions if necessary
           // SQLite might return boolean as 0/1, MySQL expects 0/1 for TINYINT. usually fine.
           // JSON strings are strings in SQLite, MySQL might want them as strings too.
           return val;
        }));

        try {
            await mysql.execute(sql, values);
        } catch(e) {
            console.error(`[Migration] Error inserting batch into ${tableName}:`, e);
            // Fallback: try one by one to find the error or skip? 
            // Or just throw
            throw e;
        }
      }
      
      console.log(`[Migration] Table ${tableName} migrated: ${rows.length} rows.`);
    }

  } catch (err) {
    console.error('[Migration] Fatal Error:', err);
  } finally {
    // Re-enable FK checks
    await mysql.query('SET FOREIGN_KEY_CHECKS=1;');
    await mysql.end();
    sqlite.close();
  }
}

migrateData();
