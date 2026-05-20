import { Injectable, NotFoundException, BadRequestException, ConflictException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';

const OWNER = 'local';

function now() {
  return new Date().toISOString();
}

function uuid() {
  return crypto.randomUUID();
}

@Injectable()
export class TaskService {
  constructor(private readonly db: DatabaseService) {}

  private get conn() {
    return this.db.connection;
  }

  private parseTask(row: any) {
    if (!row) return null;
    return {
      ...row,
      tags: row.tags ? JSON.parse(row.tags) : [],
    };
  }

  findAll(filters: { status?: string; context?: string; project_id?: string; due_before?: string; tag?: string | string[] }) {
    let sql = `SELECT * FROM task WHERE owner_id = ?`;
    const params: any[] = [OWNER];

    if (filters.status) {
      sql += ` AND status = ?`;
      params.push(filters.status);
    }
    if (filters.context) {
      sql += ` AND context = ?`;
      params.push(filters.context);
    }
    if (filters.project_id) {
      sql += ` AND project_id = ?`;
      params.push(filters.project_id);
    }
    if (filters.due_before) {
      sql += ` AND due_at IS NOT NULL AND due_at < ?`;
      params.push(filters.due_before);
    }
    sql += ` ORDER BY created_at DESC`;

    const rows = this.conn.prepare(sql).all(...params) as any[];
    let tasks = rows.map(r => this.parseTask(r));

    if (filters.tag) {
      const tags = Array.isArray(filters.tag) ? filters.tag : [filters.tag];
      tasks = tasks.filter(t => tags.every((tag: string) => t.tags.includes(tag)));
    }

    return tasks;
  }

  getInbox() {
    const count = (this.conn.prepare(
      `SELECT COUNT(*) as c FROM task WHERE owner_id = ? AND status = 'inbox' AND (defer_until IS NULL OR defer_until <= ?)`
    ).get(OWNER, now()) as any).c;

    const items = this.conn.prepare(
      `SELECT * FROM task WHERE owner_id = ? AND status = 'inbox' AND (defer_until IS NULL OR defer_until <= ?) ORDER BY created_at ASC`
    ).all(OWNER, now()) as any[];

    return { count, items: items.map(r => this.parseTask(r)) };
  }

  getReady(filters: { context?: string; max_energy?: string; max_minutes?: string }) {
    const n = now();
    let sql = `SELECT * FROM task WHERE owner_id = ? AND status = 'next' AND (defer_until IS NULL OR defer_until <= ?)`;
    const params: any[] = [OWNER, n];

    if (filters.context) {
      sql += ` AND (context = ? OR context IS NULL OR context = '')`;
      params.push(filters.context);
    }

    const energyOrder = { low: 1, medium: 2, high: 3 };
    if (filters.max_energy) {
      const maxLevel = energyOrder[filters.max_energy] || 3;
      sql += ` AND (energy IS NULL OR energy = '' OR energy IN (${Object.entries(energyOrder)
        .filter(([, v]) => v <= maxLevel)
        .map(() => '?')
        .join(',')}))`;
      Object.entries(energyOrder)
        .filter(([, v]) => v <= maxLevel)
        .forEach(([k]) => params.push(k));
    }

    if (filters.max_minutes) {
      const m = parseInt(filters.max_minutes, 10);
      if (!isNaN(m)) {
        sql += ` AND (time_estimate_minutes IS NULL OR time_estimate_minutes <= ?)`;
        params.push(m);
      }
    }

    sql += ` ORDER BY created_at ASC`;
    const rows = this.conn.prepare(sql).all(...params) as any[];
    return rows.map(r => this.parseTask(r));
  }

  getToday() {
    const n = now();
    const inboxCount = (this.conn.prepare(
      `SELECT COUNT(*) as c FROM task WHERE owner_id = ? AND status = 'inbox' AND (defer_until IS NULL OR defer_until <= ?)`
    ).get(OWNER, n) as any).c;

    const defaultContextRow = this.conn.prepare(`SELECT value FROM settings WHERE key = 'default_context' AND owner_id = ?`).get(OWNER) as any;
    const defaultContext = defaultContextRow?.value || '';

    let readySql = `SELECT * FROM task WHERE owner_id = ? AND status = 'next' AND (defer_until IS NULL OR defer_until <= ?)`;
    const readyParams: any[] = [OWNER, n];
    if (defaultContext) {
      readySql += ` AND (context = ? OR context IS NULL OR context = '')`;
      readyParams.push(defaultContext);
    }

    const ready = (this.conn.prepare(readySql).all(...readyParams) as any[]).map(r => this.parseTask(r));

    const overdue = (this.conn.prepare(
      `SELECT * FROM task WHERE owner_id = ? AND due_at IS NOT NULL AND due_at < ? AND status != 'done' AND status != 'dropped'`
    ).all(OWNER, n) as any[]).map(r => this.parseTask(r));

    return { inbox_count: inboxCount, ready, overdue, default_context: defaultContext };
  }

  findOne(id: string) {
    const row = this.conn.prepare(`SELECT * FROM task WHERE id = ? AND owner_id = ?`).get(id, OWNER) as any;
    if (!row) throw new NotFoundException(`Task ${id} not found`);
    return this.parseTask(row);
  }

  create(dto: CreateTaskDto) {
    if (!dto.title || !dto.title.trim()) {
      throw new BadRequestException('Title must not be empty');
    }
    const id = uuid();
    const ts = now();
    const tags = JSON.stringify(dto.tags || []);

    this.conn.prepare(`
      INSERT INTO task (id, owner_id, title, notes, status, project_id, context, energy, time_estimate_minutes, due_at, waiting_on, priority, tags, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'inbox', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, OWNER, dto.title.trim(), dto.notes || null, dto.project_id || null, dto.context || null,
      dto.energy || null, dto.time_estimate_minutes || null, dto.due_at || null,
      dto.waiting_on || null, dto.priority || null, tags, ts, ts);

    this.writeEvent({ task_id: id, type: 'created', payload: { title: dto.title } });
    return this.findOne(id);
  }

  update(id: string, dto: UpdateTaskDto) {
    const existing = this.findOne(id);

    if (dto.status === 'waiting' && !dto.waiting_on && !existing.waiting_on) {
      throw new BadRequestException('waiting_on is required when status is waiting');
    }

    if ((dto as any).recurrence !== undefined) {
      throw new BadRequestException('recurrence is reserved for v2');
    }

    const before: any = {};
    const after: any = {};
    const sets: string[] = [];
    const params: any[] = [];

    const fields = ['title', 'notes', 'status', 'project_id', 'context', 'energy',
      'time_estimate_minutes', 'due_at', 'defer_until', 'waiting_on', 'priority',
      'parent_task_id'];

    for (const f of fields) {
      if (dto[f] !== undefined) {
        before[f] = existing[f];
        after[f] = dto[f];
        sets.push(`${f} = ?`);
        params.push(dto[f] === '' ? null : dto[f]);
      }
    }

    if (dto.tags !== undefined) {
      before.tags = existing.tags;
      after.tags = dto.tags;
      sets.push(`tags = ?`);
      params.push(JSON.stringify(dto.tags));
    }

    if (sets.length === 0) return existing;

    sets.push(`updated_at = ?`);
    params.push(now());
    params.push(id);
    params.push(OWNER);

    this.conn.prepare(`UPDATE task SET ${sets.join(', ')} WHERE id = ? AND owner_id = ?`).run(...params);

    if (Object.keys(before).length > 0) {
      this.writeEvent({ task_id: id, type: 'task_edited', payload: { before, after } });
    }

    return this.findOne(id);
  }

  complete(id: string) {
    const task = this.findOne(id);
    const ts = now();
    this.conn.prepare(`UPDATE task SET status = 'done', done_at = ?, updated_at = ? WHERE id = ? AND owner_id = ?`).run(ts, ts, id, OWNER);
    this.writeEvent({ task_id: id, type: 'completed', payload: { previous_status: task.status } });
    return this.findOne(id);
  }

  drop(id: string) {
    const task = this.findOne(id);
    const ts = now();
    this.conn.prepare(`UPDATE task SET status = 'dropped', updated_at = ? WHERE id = ? AND owner_id = ?`).run(ts, id, OWNER);
    this.writeEvent({ task_id: id, type: 'dropped', payload: { previous_status: task.status } });
    return this.findOne(id);
  }

  clarify(id: string, dto: UpdateTaskDto & { status: string }) {
    const task = this.findOne(id);
    if (task.status !== 'inbox') {
      throw new BadRequestException('Only inbox tasks can be clarified');
    }
    if (dto.status === 'waiting' && !dto.waiting_on) {
      throw new BadRequestException('waiting_on is required when status is waiting');
    }
    if (dto.status === 'done') {
      return this.complete(id);
    }
    const result = this.update(id, dto);
    this.writeEvent({ task_id: id, type: 'clarified', payload: { status: dto.status } });
    return result;
  }

  private writeEvent(data: { task_id?: string; project_id?: string; type: string; payload: any }) {
    this.conn.prepare(`
      INSERT INTO event (id, owner_id, task_id, project_id, type, payload, at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(uuid(), OWNER, data.task_id || null, data.project_id || null, data.type, JSON.stringify(data.payload), now());
  }
}
