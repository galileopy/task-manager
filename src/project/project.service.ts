import { Injectable, NotFoundException } from '@nestjs/common';
import { and, eq, asc, desc, sql } from 'drizzle-orm';
import { DatabaseService } from '../database/database.service';
import { project, task, event } from '../database/schema';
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

  private get orm() {
    return this.db.orm;
  }

  findAll() {
    const projects = this.orm.select().from(project)
      .where(eq(project.owner_id, OWNER)).orderBy(desc(project.created_at)).all();

    return projects.map(p => {
      const nextCount = this.orm.select({ c: sql<number>`count(*)` }).from(task)
        .where(and(eq(task.owner_id, OWNER), eq(task.project_id, p.id), eq(task.status, 'next'))).get().c;

      const nextAction = this.orm.select().from(task)
        .where(and(eq(task.owner_id, OWNER), eq(task.project_id, p.id), eq(task.status, 'next')))
        .orderBy(asc(task.created_at)).limit(1).get();

      return {
        ...p,
        next_action: nextAction ? { id: nextAction.id, title: nextAction.title } : null,
        stuck: p.status === 'active' && nextCount === 0,
      };
    });
  }

  findOne(id: string) {
    const row = this.orm.select().from(project).where(and(eq(project.id, id), eq(project.owner_id, OWNER))).get();
    if (!row) throw new NotFoundException(`Project ${id} not found`);

    const tasks = this.orm.select().from(task)
      .where(and(eq(task.owner_id, OWNER), eq(task.project_id, id))).orderBy(desc(task.created_at)).all();

    const nextCount = tasks.filter(t => t.status === 'next').length;

    return {
      ...row,
      tasks,
      stuck: row.status === 'active' && nextCount === 0,
    };
  }

  create(dto: CreateProjectDto) {
    const id = uuid();
    const ts = now();
    this.orm.insert(project).values({
      id,
      owner_id: OWNER,
      name: dto.name,
      outcome: dto.outcome || null,
      status: 'active',
      review_cadence_days: dto.review_cadence_days || 7,
      created_at: ts,
      updated_at: ts,
    }).run();

    this.writeEvent({ project_id: id, type: 'created', payload: { name: dto.name } });
    return this.findOne(id);
  }

  update(id: string, dto: UpdateProjectDto) {
    const existing = this.findOne(id);
    const before: any = {};
    const after: any = {};
    const values: Partial<typeof project.$inferInsert> = {};

    for (const f of ['name', 'outcome', 'status', 'review_cadence_days', 'last_reviewed_at']) {
      if (dto[f] !== undefined) {
        before[f] = existing[f];
        after[f] = dto[f];
        values[f] = dto[f] === '' ? null : dto[f];
      }
    }

    if (Object.keys(values).length === 0) return existing;

    values.updated_at = now();
    this.orm.update(project).set(values).where(and(eq(project.id, id), eq(project.owner_id, OWNER))).run();

    const eventType = dto.status && dto.status !== existing.status ? 'project_status_changed' : 'project_edited';
    this.writeEvent({ project_id: id, type: eventType, payload: { before, after } });

    return this.findOne(id);
  }

  private writeEvent(data: { task_id?: string; project_id?: string; type: string; payload: any }) {
    this.orm.insert(event).values({
      id: uuid(),
      owner_id: OWNER,
      task_id: data.task_id || null,
      project_id: data.project_id || null,
      type: data.type,
      payload: data.payload,
      at: now(),
    }).run();
  }
}
