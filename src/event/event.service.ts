import { Injectable } from '@nestjs/common';
import { and, eq, desc } from 'drizzle-orm';
import { DatabaseService } from '../database/database.service';
import { event } from '../database/schema';

const OWNER = 'local';

@Injectable()
export class EventService {
  constructor(private readonly db: DatabaseService) {}

  findAll(filters: { task_id?: string; project_id?: string }) {
    const conds = [eq(event.owner_id, OWNER)];
    if (filters.task_id) conds.push(eq(event.task_id, filters.task_id));
    if (filters.project_id) conds.push(eq(event.project_id, filters.project_id));
    return this.db.orm.select().from(event).where(and(...conds)).orderBy(desc(event.at)).all();
  }
}
