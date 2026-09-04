// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// The Sidecar's typed ops against a throwaway SQLite DB. This is the store the
// /api/v1 layer sits on; the routes are thin over these methods, so pinning the
// ops here covers the persistence semantics that used to live in read()/mutate.

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Sidecar, ERR_CONTEXT_EXISTS, ERR_CONTEXT_NOT_FOUND } from '../gtd/sidecar.mjs';

describe('sidecar typed ops (SQLite)', () => {
  let dir;
  let sidecar;
  before(async () => { dir = await mkdtemp(join(tmpdir(), 'sidecar-store-')); });
  after(() => rm(dir, { recursive: true, force: true }));

  let n = 0;
  beforeEach(() => { sidecar = new Sidecar(join(dir, `run-${n++}`, 'gtd-sidecar.db')); });

  describe('events', () => {
    it('appends and returns newest-first, filtered by task and project', async () => {
      await sidecar.appendEvent({ taskId: 'a', type: 'created', payload: { title: 'x' }, at: undefined });
      await sidecar.appendEvent({ taskId: 'b', type: 'created' });
      await sidecar.appendEvent({ projectId: 'p', type: 'project_edited' });

      const all = await sidecar.getEvents();
      assert.equal(all.length, 3);
      // stored camelCase shape the frontend reads
      assert.deepEqual(Object.keys(all[0]).sort(), ['at', 'id', 'payload', 'projectId', 'taskId', 'type']);

      const forA = await sidecar.getEvents({ taskId: 'a' });
      assert.equal(forA.length, 1);
      assert.deepEqual(forA[0].payload, { title: 'x' });

      const forP = await sidecar.getEvents({ projectId: 'p' });
      assert.deepEqual(forP.map((e) => e.type), ['project_edited']);
    });

    it('orders by timestamp descending', async () => {
      await sidecar.appendEvent({ taskId: 'a', type: 'created' });
      await sidecar.appendEvent({ taskId: 'a', type: 'completed' });
      const events = await sidecar.getEvents({ taskId: 'a' });
      assert.ok(events[0].at >= events[1].at, 'newest first');
    });

    it('an append is one row, not a rewrite — the log grows without bound cheaply', async () => {
      for (let i = 0; i < 200; i++) await sidecar.appendEvent({ taskId: 't', type: 'status_changed', payload: { i } });
      const events = await sidecar.getEvents({ taskId: 't' });
      assert.equal(events.length, 200);
    });
  });

  describe('settings', () => {
    it('reads defaults, writes only known keys, and ignores unknown ones', async () => {
      assert.deepEqual(await sidecar.getSettings(), {
        defaultContext: null,
        inboxAgeThresholdDays: 7,
        waitingAgeThresholdDays: 14,
        somedayAgeThresholdDays: 30,
      });

      const updated = await sidecar.setSettings({ defaultContext: '@home', inboxAgeThresholdDays: 2, bogus: 'nope' });
      assert.equal(updated.defaultContext, '@home');
      assert.equal(updated.inboxAgeThresholdDays, 2);
      assert.equal(updated.waitingAgeThresholdDays, 14); // untouched default
      assert.equal('bogus' in updated, false);

      // survives a re-read
      assert.equal((await sidecar.getSettings()).defaultContext, '@home');
    });
  });

  describe('contexts', () => {
    it('creates with an incrementing sort order and rejects a duplicate label', async () => {
      const a = await sidecar.createContext({ label: '@home' });
      const b = await sidecar.createContext({ label: '@office' });
      assert.equal(b.sortOrder, a.sortOrder + 1);

      await assert.rejects(sidecar.createContext({ label: '@home' }), (err) => err.code === ERR_CONTEXT_EXISTS);
    });

    it('updates fields, archives, and lets an archived label be reused', async () => {
      const c = await sidecar.createContext({ label: '@home' });
      const archived = await sidecar.updateContext(c.id, { archived: true });
      assert.ok(archived.archivedAt, 'archivedAt set');

      // the label is free again once archived
      const reused = await sidecar.createContext({ label: '@home' });
      assert.notEqual(reused.id, c.id);

      const relabeled = await sidecar.updateContext(reused.id, { label: '@errands' });
      assert.equal(relabeled.label, '@errands');

      await assert.rejects(sidecar.updateContext('missing', { label: 'x' }), (err) => err.code === ERR_CONTEXT_NOT_FOUND);
    });
  });

  describe('projects', () => {
    it('creates once and logs project_created; a second create is a no-op', async () => {
      const created = await sidecar.createProject({ name: 'alpha', outcome: 'ship it' });
      assert.equal(created.status, 'active');
      assert.equal(created.reviewCadenceDays, 7);

      await sidecar.createProject({ name: 'alpha', outcome: 'ignored' });
      const map = await sidecar.getProjects();
      assert.deepEqual(Object.keys(map), ['alpha']);
      assert.equal(map.alpha.outcome, 'ship it', 'second create did not overwrite');

      const events = await sidecar.getEvents({ projectId: 'alpha' });
      assert.deepEqual(events.map((e) => e.type), ['project_created']);
    });

    it('updates metadata, marks reviewed, and renames the slug', async () => {
      await sidecar.createProject({ name: 'alpha' });
      const reviewed = await sidecar.updateProject('alpha', { status: 'on-hold', markReviewedNow: true });
      assert.equal(reviewed.status, 'on-hold');
      assert.ok(reviewed.lastReviewedAt, 'review timestamp set');

      const renamed = await sidecar.updateProject('alpha', { renamedTo: 'beta' });
      assert.equal(renamed.id, 'beta');
      const map = await sidecar.getProjects();
      assert.deepEqual(Object.keys(map), ['beta']);
      assert.equal(map.beta.status, 'on-hold', 'metadata carried across the rename');

      const events = await sidecar.getEvents({ projectId: 'beta' });
      assert.ok(events.some((e) => e.type === 'project_edited'));
    });
  });

  describe('clear', () => {
    it('wipes every table', async () => {
      await sidecar.appendEvent({ taskId: 'a', type: 'created' });
      await sidecar.createContext({ label: '@home' });
      await sidecar.createProject({ name: 'alpha' });
      await sidecar.setSettings({ defaultContext: '@home' });

      await sidecar.clear();

      assert.deepEqual(await sidecar.getEvents(), []);
      assert.deepEqual(await sidecar.getContexts(), []);
      assert.deepEqual(await sidecar.getProjects(), {});
      assert.equal((await sidecar.getSettings()).defaultContext, null);
    });
  });
});
