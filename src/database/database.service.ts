import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
import { readFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import { drizzle, BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { schema } from './schema';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const Database = require('better-sqlite3');

@Injectable()
export class DatabaseService implements OnModuleInit {
  private readonly logger = new Logger(DatabaseService.name);
  private sqlite: any;
  private drizzleDb: BetterSQLite3Database<typeof schema>;

  onModuleInit() {
    const dbDir = join(process.cwd(), '.data');
    mkdirSync(dbDir, { recursive: true });
    const dbPath = process.env.DB_PATH || join(dbDir, 'db.sqlite');
    this.logger.log(`Using database at ${dbPath}`);
    this.sqlite = new Database(dbPath);
    this.sqlite.pragma('journal_mode = WAL');
    this.sqlite.pragma('foreign_keys = ON');
    this.applyMigrations();
    this.drizzleDb = drizzle(this.sqlite, { schema });
  }

  private applyMigrations() {
    const migrationPath = join(__dirname, '..', '..', 'drizzle', '0001_init.sql');
    const sql = readFileSync(migrationPath, 'utf-8');
    this.sqlite.exec(sql);
    this.logger.log('Migrations applied');
  }

  get orm(): BetterSQLite3Database<typeof schema> {
    return this.drizzleDb;
  }
}
