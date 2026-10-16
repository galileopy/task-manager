// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Reads a recurring series straight off the store. No transport lists a
// template, so a spec asserting on one reads it here, gc-off so the read
// generates nothing.

export class RecurringSeriesReader {
  constructor(seed) {
    this.seed = seed;
  }

  loadTemplates() {
    return this.#export('status:recurring');
  }

  async loadInstances(templateUuid) {
    return (await this.#export('status:pending')).filter((t) => t.parent === templateUuid);
  }

  async #export(status) {
    const out = await this.seed(['rc.gc=off', 'rc.json.array=on', status, 'export']);
    return JSON.parse(out || '[]');
  }
}
