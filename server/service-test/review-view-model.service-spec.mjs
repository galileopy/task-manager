// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// The decorated view model behind the Weekly review page: GET /api/v1/review/weekly
// returns the same three aging lists as the record route GET /api/v1/reviews/weekly,
// but with each row in the decorated shape Catalog.taskDecoder reads — so the page
// renders the shared catalog table (row actions included) instead of read-only cards.
// The two project lists come back as project rows, the shape ProjectTable decodes
// (the same one GET /api/v1/projects returns).

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './test-context.mjs';
import { assertDecoratedRow } from './decorated-row-assertion.mjs';

// The project-row contract ProjectTable's decoder requires.
function assertProjectRow(row) {
  for (const key of [
    'id',
    'name',
    'status',
    'outcome',
    'stuck',
    'nextAction',
    'reviewCadenceDays',
    'lastReviewedAt',
  ]) {
    assert.equal(key in row, true, `project row is missing "${key}"`);
  }
}

// Every threshold at 0 so a just-created task counts as aging — the ages
// themselves are the record route's business (age-thresholds.service-spec);
// what this pins is that the view model applies the SAME thresholds.
const AGE_EVERYTHING = {
  inboxAgeThresholdDays: 0,
  waitingAgeThresholdDays: 0,
  somedayAgeThresholdDays: 0,
};

describe('weekly review view model', () => {
  let ctx;
  before(async () => {
    ctx = await createTestContext();
  });
  beforeEach(() => ctx.reset());
  after(() => ctx.close());

  describe('GET /api/v1/review/weekly', () => {
    it('returns the three aging lists as decorated rows', async () => {
      await ctx.api.patchSettings(AGE_EVERYTHING);
      const inbox = await ctx.mcp.capture('unclarified thing');
      const waiting = await ctx.mcp.addTask({ description: 'blocked thing', tags: ['next'] });
      await ctx.api.patchTask(waiting.uuid, { status: 'waiting', waitingOn: 'someone' });
      const someday = await ctx.mcp.addTask({ description: 'parked thing', tags: ['someday'] });

      const report = (await ctx.api.reviewWeekly()).body;

      for (const [list, uuid] of [
        ['agingInbox', inbox.uuid],
        ['agingWaiting', waiting.uuid],
        ['agingSomeday', someday.uuid],
      ]) {
        const row = report[list].find((t) => t.uuid === uuid);
        assert.ok(row, `${list} is missing the seeded task`);
        assertDecoratedRow(row);
      }
    });

    it('honours the age thresholds like GET /api/v1/reviews/weekly does', async () => {
      await ctx.api.patchSettings({ inboxAgeThresholdDays: 7 });
      const { uuid } = await ctx.mcp.capture('captured just now');

      // Fresh capture, seven-day threshold: aging on neither surface.
      const view = (await ctx.api.reviewWeekly()).body;
      const record = (await ctx.api.reviewsWeekly()).body.report;
      assert.equal(view.agingInbox.some((t) => t.uuid === uuid), false);
      assert.equal(record.agingInbox.some((t) => t.id === uuid), false);
      // …and the count of unclarified items is reported either way.
      assert.equal(view.inboxCount, record.inboxCount);

      // Drop the threshold and both surfaces flag it.
      await ctx.api.patchSettings({ inboxAgeThresholdDays: 0 });
      const aged = (await ctx.api.reviewWeekly()).body;
      const agedRecord = (await ctx.api.reviewsWeekly()).body.report;
      assert.equal(aged.agingInbox.some((t) => t.uuid === uuid), true);
      assert.equal(agedRecord.agingInbox.some((t) => t.id === uuid), true);
    });

    it('keeps a sleeping tickler out of every aging list', async () => {
      await ctx.api.patchSettings(AGE_EVERYTHING);
      const { uuid } = await ctx.mcp.capture('deferred capture');
      await ctx.api.setTickler(uuid, '2099-01-01');

      const report = (await ctx.api.reviewWeekly()).body;
      assert.equal(report.agingInbox.some((t) => t.uuid === uuid), false);
      assert.equal(report.inboxCount, 0);
    });

    it('reports stuck and review-overdue projects as project rows', async () => {
      // Active with no next action → stuck. Never reviewed → also overdue.
      await ctx.api.createProject({ name: 'stuck-proj', outcome: 'nothing moving' });
      // A next action keeps this one off the stuck list; still never reviewed.
      await ctx.api.createProject({ name: 'moving-proj', outcome: 'has a next' });
      const next = await ctx.mcp.addTask({
        description: 'the next action',
        tags: ['next'],
        project: 'moving-proj',
      });

      const report = (await ctx.api.reviewWeekly()).body;

      const stuck = report.stuckProjects.find((p) => p.id === 'stuck-proj');
      assert.ok(stuck, 'stuck-proj is missing from stuckProjects');
      assertProjectRow(stuck);
      assert.equal(stuck.stuck, true);
      assert.equal(stuck.nextAction, null);
      assert.equal(report.stuckProjects.some((p) => p.id === 'moving-proj'), false);

      const moving = report.overdueProjects.find((p) => p.id === 'moving-proj');
      assert.ok(moving, 'moving-proj is missing from overdueProjects');
      assertProjectRow(moving);
      assert.equal(moving.nextAction.id, next.uuid);
      assert.equal(moving.nextAction.title, 'the next action');
    });

    it('drops a project from overdueProjects once it is marked reviewed', async () => {
      await ctx.api.createProject({ name: 'reviewed-proj' });
      assert.equal(
        (await ctx.api.reviewWeekly()).body.overdueProjects.some((p) => p.id === 'reviewed-proj'),
        true,
      );

      await ctx.api.patchProject('reviewed-proj', { markReviewedNow: true });

      assert.equal(
        (await ctx.api.reviewWeekly()).body.overdueProjects.some((p) => p.id === 'reviewed-proj'),
        false,
      );
    });
  });
});
