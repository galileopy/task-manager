import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { and, eq, or, isNull, isNotNull, lt, lte, ne, asc, desc, inArray, sql } from 'drizzle-orm';
import { DatabaseService } from '../database/database.service';
import { task, event, settings } from '../database/schema';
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

  private get orm() {
    return this.db.orm;
  }

  findAll(filters: { status?: string; context?: string; project_id?: string; due_before?: string; tag?: string | string[] }) {
    const conds = [eq(task.owner_id, OWNER)];
    if (filters.status) conds.push(eq(task.status, filters.status));
    if (filters.context) conds.push(eq(task.context, filters.context));
    if (filters.project_id) conds.push(eq(task.project_id, filters.project_id));
    if (filters.due_before) conds.push(and(isNotNull(task.due_at), lt(task.due_at, filters.due_before)));

    let tasks = this.orm.select().from(task).where(and(...conds)).orderBy(desc(task.created_at)).all();

    if (filters.tag) {
      const tags = Array.isArray(filters.tag) ? filters.tag : [filters.tag];
      tasks = tasks.filter(t => tags.every(tag => (t.tags ?? []).includes(tag)));
    }

    return tasks;
  }

  getInbox() {
    const items = this.orm.select().from(task)
      .where(and(eq(task.owner_id, OWNER), eq(task.status, 'inbox'), this.available()))
      .orderBy(asc(task.created_at)).all();
    return { count: items.length, items };
  }

  getReady(filters: { context?: string; max_energy?: string; max_minutes?: string }) {
    const conds = [eq(task.owner_id, OWNER), eq(task.status, 'next'), this.available()];

    if (filters.context) {
      conds.push(or(eq(task.context, filters.context), isNull(task.context), eq(task.context, '')));
    }

    const energyOrder = { low: 1, medium: 2, high: 3 };
    if (filters.max_energy) {
      const maxLevel = energyOrder[filters.max_energy] || 3;
      const allowed = Object.entries(energyOrder).filter(([, v]) => v <= maxLevel).map(([k]) => k);
      conds.push(or(isNull(task.energy), eq(task.energy, ''), inArray(task.energy, allowed)));
    }

    if (filters.max_minutes) {
      const m = parseInt(filters.max_minutes, 10);
      if (!isNaN(m)) conds.push(or(isNull(task.time_estimate_minutes), lte(task.time_estimate_minutes, m)));
    }

    return this.orm.select().from(task).where(and(...conds)).orderBy(asc(task.created_at)).all();
  }

  getToday() {
    const inboxCount = this.count(and(eq(task.owner_id, OWNER), eq(task.status, 'inbox'), this.available()));

    const defaultContextRow = this.orm.select({ value: settings.value }).from(settings)
      .where(and(eq(settings.key, 'default_context'), eq(settings.owner_id, OWNER))).get();
    const defaultContext = defaultContextRow?.value || '';

    const readyConds = [eq(task.owner_id, OWNER), eq(task.status, 'next'), this.available()];
    if (defaultContext) {
      readyConds.push(or(eq(task.context, defaultContext), isNull(task.context), eq(task.context, '')));
    }
    const ready = this.orm.select().from(task).where(and(...readyConds)).all();

    const overdue = this.orm.select().from(task)
      .where(and(eq(task.owner_id, OWNER), isNotNull(task.due_at), lt(task.due_at, now()), ne(task.status, 'done'), ne(task.status, 'dropped')))
      .all();

    return { inbox_count: inboxCount, ready, overdue, default_context: defaultContext };
  }

  findOne(id: string) {
    const row = this.orm.select().from(task).where(and(eq(task.id, id), eq(task.owner_id, OWNER))).get();
    if (!row) throw new NotFoundException(`Task ${id} not found`);
    return row;
  }

  create(dto: CreateTaskDto) {
    if (!dto.title || !dto.title.trim()) {
      throw new BadRequestException('Title must not be empty');
    }
    const id = uuid();
    const ts = now();

    this.orm.insert(task).values({
      id,
      owner_id: OWNER,
      title: dto.title.trim(),
      notes: dto.notes || null,
      status: 'inbox',
      project_id: dto.project_id || null,
      context: dto.context || null,
      energy: dto.energy || null,
      time_estimate_minutes: dto.time_estimate_minutes || null,
      due_at: dto.due_at || null,
      waiting_on: dto.waiting_on || null,
      priority: dto.priority || null,
      tags: dto.tags || [],
      created_at: ts,
      updated_at: ts,
    }).run();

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
    const values: Partial<typeof task.$inferInsert> = {};

    const fields = ['title', 'notes', 'status', 'project_id', 'context', 'energy',
      'time_estimate_minutes', 'due_at', 'defer_until', 'waiting_on', 'priority',
      'parent_task_id'];

    for (const f of fields) {
      if (dto[f] !== undefined) {
        before[f] = existing[f];
        after[f] = dto[f];
        values[f] = dto[f] === '' ? null : dto[f];
      }
    }

    if (dto.tags !== undefined) {
      before.tags = existing.tags;
      after.tags = dto.tags;
      values.tags = dto.tags;
    }

    if (Object.keys(values).length === 0) return existing;

    values.updated_at = now();
    this.orm.update(task).set(values).where(and(eq(task.id, id), eq(task.owner_id, OWNER))).run();

    this.writeEvent({ task_id: id, type: 'task_edited', payload: { before, after } });

    return this.findOne(id);
  }

  complete(id: string) {
    const existing = this.findOne(id);
    const ts = now();
    this.orm.update(task).set({ status: 'done', done_at: ts, updated_at: ts })
      .where(and(eq(task.id, id), eq(task.owner_id, OWNER))).run();
    this.writeEvent({ task_id: id, type: 'completed', payload: { previous_status: existing.status } });
    return this.findOne(id);
  }

  drop(id: string) {
    const existing = this.findOne(id);
    const ts = now();
    this.orm.update(task).set({ status: 'dropped', updated_at: ts })
      .where(and(eq(task.id, id), eq(task.owner_id, OWNER))).run();
    this.writeEvent({ task_id: id, type: 'dropped', payload: { previous_status: existing.status } });
    return this.findOne(id);
  }

  clarify(id: string, dto: UpdateTaskDto & { status: string }) {
    const existing = this.findOne(id);
    if (existing.status !== 'inbox') {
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

  // Not deferred (or defer date already passed).
  private available() {
    return or(isNull(task.defer_until), lte(task.defer_until, now()));
  }

  private count(where: ReturnType<typeof and>) {
    return this.orm.select({ c: sql<number>`count(*)` }).from(task).where(where).get().c;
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
