import { Injectable, ConflictException, NotFoundException } from '@nestjs/common';
import { and, eq, ne, isNull, asc, sql } from 'drizzle-orm';
import { DatabaseService } from '../database/database.service';
import { context } from '../database/schema';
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

  private get orm() {
    return this.db.orm;
  }

  findAll(includeArchived = true) {
    const conds = [eq(context.owner_id, OWNER)];
    if (!includeArchived) conds.push(isNull(context.archived_at));
    return this.orm.select().from(context).where(and(...conds))
      .orderBy(asc(context.sort_order), asc(context.created_at)).all();
  }

  findActive() {
    return this.findAll(false);
  }

  findOne(id: string) {
    const row = this.orm.select().from(context).where(and(eq(context.id, id), eq(context.owner_id, OWNER))).get();
    if (!row) throw new NotFoundException(`Context ${id} not found`);
    return row;
  }

  create(dto: CreateContextDto) {
    const existing = this.orm.select({ id: context.id }).from(context)
      .where(and(eq(context.owner_id, OWNER), eq(context.label, dto.label), isNull(context.archived_at))).get();
    if (existing) throw new ConflictException(`Context "${dto.label}" already exists`);

    let order = dto.sort_order;
    if (order === undefined) {
      const max = this.orm.select({ m: sql<number>`coalesce(max(${context.sort_order}), -1)` }).from(context)
        .where(eq(context.owner_id, OWNER)).get().m;
      order = max + 1;
    }

    const id = uuid();
    const ts = now();
    this.orm.insert(context).values({
      id,
      owner_id: OWNER,
      label: dto.label,
      sort_order: order,
      created_at: ts,
      updated_at: ts,
    }).run();

    return this.findOne(id);
  }

  update(id: string, dto: UpdateContextDto) {
    const existing = this.findOne(id);
    const values: Partial<typeof context.$inferInsert> = {};

    if (dto.label !== undefined && dto.label !== existing.label) {
      const dup = this.orm.select({ id: context.id }).from(context)
        .where(and(eq(context.owner_id, OWNER), eq(context.label, dto.label), ne(context.id, id), isNull(context.archived_at))).get();
      if (dup) throw new ConflictException(`Context "${dto.label}" already exists`);
      values.label = dto.label;
    }

    if (dto.sort_order !== undefined) values.sort_order = dto.sort_order;
    if (dto.archived !== undefined) values.archived_at = dto.archived ? now() : null;

    if (Object.keys(values).length === 0) return existing;

    values.updated_at = now();
    this.orm.update(context).set(values).where(and(eq(context.id, id), eq(context.owner_id, OWNER))).run();
    return this.findOne(id);
  }
}
