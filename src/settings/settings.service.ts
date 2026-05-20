import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

const OWNER = 'local';

@Injectable()
export class SettingsService {
  constructor(private readonly db: DatabaseService) {}

  getAll() {
    const rows = this.db.connection.prepare(
      `SELECT key, value FROM settings WHERE owner_id = ?`
    ).all(OWNER) as any[];
    const result: Record<string, string> = {};
    for (const r of rows) result[r.key] = r.value;
    return result;
  }

  update(updates: Record<string, string>) {
    const stmt = this.db.connection.prepare(
      `INSERT INTO settings (key, owner_id, value) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    );
    const tx = this.db.connection.transaction((entries: [string, string][]) => {
      for (const [k, v] of entries) stmt.run(k, OWNER, String(v));
    });
    tx(Object.entries(updates));
    return this.getAll();
  }
}
