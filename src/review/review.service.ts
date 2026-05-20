import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

const OWNER = 'local';

function now() {
  return new Date();
}

function daysAgo(d: Date): number {
  return Math.floor((Date.now() - d.getTime()) / (1000 * 60 * 60 * 24));
}

@Injectable()
export class ReviewService {
  constructor(private readonly db: DatabaseService) {}

  private get conn() {
    return this.db.connection;
  }

  private getSetting(key: string, fallback: number): number {
    const row = this.conn.prepare(`SELECT value FROM settings WHERE key = ? AND owner_id = ?`).get(key, OWNER) as any;
    return row ? parseInt(row.value, 10) || fallback : fallback;
  }

  weekly() {
    const inboxAge = this.getSetting('aging_inbox_days', 7);
    const waitingAge = this.getSetting('aging_waiting_days', 14);
    const somedayAge = this.getSetting('aging_someday_days', 30);

    const inboxCount = (this.conn.prepare(
      `SELECT COUNT(*) as c FROM task WHERE owner_id = ? AND status = 'inbox'`
    ).get(OWNER) as any).c;

    const allActive = this.conn.prepare(
      `SELECT * FROM project WHERE owner_id = ? AND status = 'active'`
    ).all(OWNER) as any[];

    const stuckProjects = allActive.filter(p => {
      const c = (this.conn.prepare(
        `SELECT COUNT(*) as c FROM task WHERE owner_id = ? AND project_id = ? AND status = 'next'`
      ).get(OWNER, p.id) as any).c;
      return c === 0;
    });

    const cutoffInbox = new Date(Date.now() - inboxAge * 86400000).toISOString();
    const cutoffWaiting = new Date(Date.now() - waitingAge * 86400000).toISOString();
    const cutoffSomeday = new Date(Date.now() - somedayAge * 86400000).toISOString();

    const agingInbox = this.conn.prepare(
      `SELECT * FROM task WHERE owner_id = ? AND status = 'inbox' AND created_at < ?`
    ).all(OWNER, cutoffInbox) as any[];

    const agingWaiting = this.conn.prepare(
      `SELECT * FROM task WHERE owner_id = ? AND status = 'waiting' AND created_at < ?`
    ).all(OWNER, cutoffWaiting) as any[];

    const agingSomeday = this.conn.prepare(
      `SELECT * FROM task WHERE owner_id = ? AND status = 'someday' AND created_at < ?`
    ).all(OWNER, cutoffSomeday) as any[];

    const projectsOverdue = allActive.filter(p => {
      if (!p.last_reviewed_at) return true;
      const age = daysAgo(new Date(p.last_reviewed_at));
      return age >= p.review_cadence_days;
    });

    const parse = (t: any) => ({ ...t, tags: t.tags ? JSON.parse(t.tags) : [] });

    return {
      inbox_count: inboxCount,
      stuck_projects: stuckProjects,
      aging_inbox: agingInbox.map(parse),
      aging_waiting: agingWaiting.map(parse),
      aging_someday: agingSomeday.map(parse),
      projects_overdue: projectsOverdue,
      thresholds: {
        inbox_days: inboxAge,
        waiting_days: waitingAge,
        someday_days: somedayAge,
      },
    };
  }
}
