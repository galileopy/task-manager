import { Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { DatabaseService } from '../database/database.service';
import { settings } from '../database/schema';

const OWNER = 'local';

@Injectable()
export class SettingsService {
  constructor(private readonly db: DatabaseService) {}

  private get orm() {
    return this.db.orm;
  }

  getAll() {
    const rows = this.orm.select({ key: settings.key, value: settings.value }).from(settings)
      .where(eq(settings.owner_id, OWNER)).all();
    const result: Record<string, string> = {};
    for (const r of rows) result[r.key] = r.value;
    return result;
  }

  update(updates: Record<string, string>) {
    this.orm.transaction((tx) => {
      for (const [key, value] of Object.entries(updates)) {
        tx.insert(settings).values({ key, owner_id: OWNER, value: String(value) })
          .onConflictDoUpdate({ target: settings.key, set: { value: String(value) } })
          .run();
      }
    });
    return this.getAll();
  }
}
