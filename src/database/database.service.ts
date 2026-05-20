import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
import { readFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const Database = require('better-sqlite3');

@Injectable()
export class DatabaseService implements OnModuleInit {
  private readonly logger = new Logger(DatabaseService.name);
  private db: any;

  onModuleInit() {
    const dbDir = join(homedir(), '.local', 'share', 'task-ui');
    mkdirSync(dbDir, { recursive: true });
    const dbPath = process.env.DB_PATH || join(dbDir, 'db.sqlite');
    this.logger.log(`Using database at ${dbPath}`);
    this.db = new Database(dbPath);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    this.applyMigrations();
  }

  private applyMigrations() {
    const migrationPath = join(__dirname, '..', '..', 'drizzle', '0001_init.sql');
    const sql = readFileSync(migrationPath, 'utf-8');
    this.db.exec(sql);
    this.logger.log('Migrations applied');
  }

  get connection(): any {
    return this.db;
  }
}
