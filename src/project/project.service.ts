import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { CreateProjectDto, UpdateProjectDto } from './dto/project.dto';

const OWNER = 'local';

function now() {
  return new Date().toISOString();
}

function uuid() {
  return crypto.randomUUID();
}

@Injectable()
export class ProjectService {
  constructor(private readonly db: DatabaseService) {}

  private get conn() {
    return this.db.connection;
  }

  findAll() {
    const projects = this.conn.prepare(
      `SELECT * FROM project WHERE owner_id = ? ORDER BY created_at DESC`
    ).all(OWNER) as any[];

    return projects.map(p => {
      const nextCount = (this.conn.prepare(
        `SELECT COUNT(*) as c FROM task WHERE owner_id = ? AND project_id = ? AND status = 'next'`
      ).get(OWNER, p.id) as any).c;

      const nextAction = this.conn.prepare(
        `SELECT * FROM task WHERE owner_id = ? AND project_id = ? AND status = 'next' ORDER BY created_at ASC LIMIT 1`
      ).get(OWNER, p.id) as any;

      return {
        ...p,
        next_action: nextAction ? { id: nextAction.id, title: nextAction.title } : null,
        stuck: p.status === 'active' && nextCount === 0,
      };
    });
  }

  findOne(id: string) {
    const row = this.conn.prepare(`SELECT * FROM project WHERE id = ? AND owner_id = ?`).get(id, OWNER) as any;
    if (!row) throw new NotFoundException(`Project ${id} not found`);

    const tasks = this.conn.prepare(
      `SELECT * FROM task WHERE owner_id = ? AND project_id = ? ORDER BY created_at DESC`
    ).all(OWNER, id) as any[];

    const nextCount = tasks.filter(t => t.status === 'next').length;

    return {
      ...row,
      tasks: tasks.map(t => ({ ...t, tags: t.tags ? JSON.parse(t.tags) : [] })),
      stuck: row.status === 'active' && nextCount === 0,
    };
  }

  create(dto: CreateProjectDto) {
    const id = uuid();
    const ts = now();
    this.conn.prepare(`
      INSERT INTO project (id, owner_id, name, outcome, status, review_cadence_days, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'active', ?, ?, ?)
    `).run(id, OWNER, dto.name, dto.outcome || null, dto.review_cadence_days || 7, ts, ts);

    this.writeEvent({ project_id: id, type: 'created', payload: { name: dto.name } });
    return this.findOne(id);
  }

  update(id: string, dto: UpdateProjectDto) {
    const existing = this.findOne(id);
    const sets: string[] = [];
    const params: any[] = [];
    const before: any = {};
    const after: any = {};

    for (const f of ['name', 'outcome', 'status', 'review_cadence_days', 'last_reviewed_at']) {
      if (dto[f] !== undefined) {
        before[f] = existing[f];
        after[f] = dto[f];
        sets.push(`${f} = ?`);
        params.push(dto[f] === '' ? null : dto[f]);
      }
    }

    if (sets.length === 0) return existing;
    sets.push(`updated_at = ?`);
    params.push(now());
    params.push(id);
    params.push(OWNER);

    this.conn.prepare(`UPDATE project SET ${sets.join(', ')} WHERE id = ? AND owner_id = ?`).run(...params);

    const eventType = dto.status && dto.status !== existing.status ? 'project_status_changed' : 'project_edited';
    this.writeEvent({ project_id: id, type: eventType, payload: { before, after } });

    return this.findOne(id);
  }

  private writeEvent(data: { task_id?: string; project_id?: string; type: string; payload: any }) {
    this.conn.prepare(`
      INSERT INTO event (id, owner_id, task_id, project_id, type, payload, at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(uuid(), OWNER, data.task_id || null, data.project_id || null, data.type, JSON.stringify(data.payload), now());
  }
}
