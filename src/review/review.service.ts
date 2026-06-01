import { Injectable } from '@nestjs/common';
import { and, eq, lt, sql } from 'drizzle-orm';
import { DatabaseService } from '../database/database.service';
import { task, project, settings } from '../database/schema';

const OWNER = 'local';

function daysAgo(d: Date): number {
  return Math.floor((Date.now() - d.getTime()) / (1000 * 60 * 60 * 24));
}

@Injectable()
export class ReviewService {
  constructor(private readonly db: DatabaseService) {}

  private get orm() {
    return this.db.orm;
  }

  private getSetting(key: string, fallback: number): number {
    const row = this.orm.select({ value: settings.value }).from(settings)
      .where(and(eq(settings.key, key), eq(settings.owner_id, OWNER))).get();
    return row ? parseInt(row.value, 10) || fallback : fallback;
  }

  weekly() {
    const inboxAge = this.getSetting('aging_inbox_days', 7);
    const waitingAge = this.getSetting('aging_waiting_days', 14);
    const somedayAge = this.getSetting('aging_someday_days', 30);

    const inboxCount = this.orm.select({ c: sql<number>`count(*)` }).from(task)
      .where(and(eq(task.owner_id, OWNER), eq(task.status, 'inbox'))).get().c;

    const allActive = this.orm.select().from(project)
      .where(and(eq(project.owner_id, OWNER), eq(project.status, 'active'))).all();

    const stuckProjects = allActive.filter(p => {
      const c = this.orm.select({ c: sql<number>`count(*)` }).from(task)
        .where(and(eq(task.owner_id, OWNER), eq(task.project_id, p.id), eq(task.status, 'next'))).get().c;
      return c === 0;
    });

    const cutoffInbox = new Date(Date.now() - inboxAge * 86400000).toISOString();
    const cutoffWaiting = new Date(Date.now() - waitingAge * 86400000).toISOString();
    const cutoffSomeday = new Date(Date.now() - somedayAge * 86400000).toISOString();

    const agingInbox = this.agingTasks('inbox', cutoffInbox);
    const agingWaiting = this.agingTasks('waiting', cutoffWaiting);
    const agingSomeday = this.agingTasks('someday', cutoffSomeday);

    const projectsOverdue = allActive.filter(p => {
      if (!p.last_reviewed_at) return true;
      const age = daysAgo(new Date(p.last_reviewed_at));
      return age >= p.review_cadence_days;
    });

    return {
      inbox_count: inboxCount,
      stuck_projects: stuckProjects,
      aging_inbox: agingInbox,
      aging_waiting: agingWaiting,
      aging_someday: agingSomeday,
      projects_overdue: projectsOverdue,
      thresholds: {
        inbox_days: inboxAge,
        waiting_days: waitingAge,
        someday_days: somedayAge,
      },
    };
  }

  private agingTasks(status: string, cutoff: string) {
    return this.orm.select().from(task)
      .where(and(eq(task.owner_id, OWNER), eq(task.status, status), lt(task.created_at, cutoff))).all();
  }
}
