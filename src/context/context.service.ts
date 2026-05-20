import { Injectable, ConflictException, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { CreateContextDto, UpdateContextDto } from './dto/context.dto';

const OWNER = 'local';

function now() {
  return new Date().toISOString();
}

function uuid() {
  return crypto.randomUUID();
}

@Injectable()
export class ContextService {
  constructor(private readonly db: DatabaseService) {}

  private get conn() {
    return this.db.connection;
  }

  findAll(includeArchived = true) {
    let sql = `SELECT * FROM context WHERE owner_id = ?`;
    if (!includeArchived) sql += ` AND archived_at IS NULL`;
    sql += ` ORDER BY sort_order ASC, created_at ASC`;
    return this.conn.prepare(sql).all(OWNER) as any[];
  }

  findActive() {
    return this.findAll(false);
  }

  findOne(id: string) {
    const row = this.conn.prepare(`SELECT * FROM context WHERE id = ? AND owner_id = ?`).get(id, OWNER) as any;
    if (!row) throw new NotFoundException(`Context ${id} not found`);
    return row;
  }

  create(dto: CreateContextDto) {
    const existing = this.conn.prepare(
      `SELECT id FROM context WHERE owner_id = ? AND label = ? AND archived_at IS NULL`
    ).get(OWNER, dto.label) as any;
    if (existing) throw new ConflictException(`Context "${dto.label}" already exists`);

    let order = dto.sort_order;
    if (order === undefined) {
      const max = (this.conn.prepare(
        `SELECT COALESCE(MAX(sort_order), -1) as m FROM context WHERE owner_id = ?`
      ).get(OWNER) as any).m;
      order = max + 1;
    }

    const id = uuid();
    const ts = now();
    this.conn.prepare(`
      INSERT INTO context (id, owner_id, label, sort_order, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, OWNER, dto.label, order, ts, ts);

    return this.findOne(id);
  }

  update(id: string, dto: UpdateContextDto) {
    const existing = this.findOne(id);
    const sets: string[] = [];
    const params: any[] = [];

    if (dto.label !== undefined && dto.label !== existing.label) {
      const dup = this.conn.prepare(
        `SELECT id FROM context WHERE owner_id = ? AND label = ? AND id != ? AND archived_at IS NULL`
      ).get(OWNER, dto.label, id) as any;
      if (dup) throw new ConflictException(`Context "${dto.label}" already exists`);
      sets.push(`label = ?`);
      params.push(dto.label);
    }

    if (dto.sort_order !== undefined) {
      sets.push(`sort_order = ?`);
      params.push(dto.sort_order);
    }

    if (dto.archived !== undefined) {
      sets.push(`archived_at = ?`);
      params.push(dto.archived ? now() : null);
    }

    if (sets.length === 0) return existing;
    sets.push(`updated_at = ?`);
    params.push(now());
    params.push(id);
    params.push(OWNER);

    this.conn.prepare(`UPDATE context SET ${sets.join(', ')} WHERE id = ? AND owner_id = ?`).run(...params);
    return this.findOne(id);
  }
}
