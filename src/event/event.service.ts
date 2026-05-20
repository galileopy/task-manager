import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

const OWNER = 'local';

@Injectable()
export class EventService {
  constructor(private readonly db: DatabaseService) {}

  findAll(filters: { task_id?: string; project_id?: string }) {
    let sql = `SELECT * FROM event WHERE owner_id = ?`;
    const params: any[] = [OWNER];
    if (filters.task_id) {
      sql += ` AND task_id = ?`;
      params.push(filters.task_id);
    }
    if (filters.project_id) {
      sql += ` AND project_id = ?`;
      params.push(filters.project_id);
    }
    sql += ` ORDER BY at DESC`;
    const rows = this.db.connection.prepare(sql).all(...params) as any[];
    return rows.map(r => ({
      ...r,
      payload: r.payload ? JSON.parse(r.payload) : {},
    }));
  }
}
