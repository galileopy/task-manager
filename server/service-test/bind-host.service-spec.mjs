// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Galileo Sanchez
// Where the server listens — loopback, deliberately.
//
// There is no auth on this service and there is not meant to be: it is a
// single-user local app, and a login screen in front of your own task list is
// ceremony. That reasoning is only sound while "local" is literally true, and it
// was not. `app.listen(PORT)` with no host binds every interface, so the running
// service answered on the machine's LAN address — verified 2026-08-06, an
// unauthenticated GET /api/v1/dashboard from 192.168.x.x returned 200, and the
// write routes were equally reachable (the POST+JSON CSRF cover stops a hostile
// *browser page*, not a direct client). Anyone on the same office or cafe
// network could read and modify the whole store.
//
// So loopback is the access control, and it has to be chosen rather than
// defaulted into. HOST stays overridable for someone who deliberately wants to
// reach their own app from a phone on the same network — an explicit opt-in,
// not the out-of-the-box posture.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { resolveBindHost, LOOPBACK } from '../server.mjs';

describe('the server binds loopback unless told otherwise', () => {
  it('defaults to loopback when nothing is configured', () => {
    assert.equal(resolveBindHost({}), LOOPBACK);
  });

  it('defaults to loopback rather than every interface', () => {
    // The bug this pins: no host argument means 0.0.0.0 / ::, i.e. the LAN.
    assert.notEqual(resolveBindHost({}), '0.0.0.0');
    assert.notEqual(resolveBindHost({}), '::');
  });

  it('honours an explicit HOST, so exposing it stays possible on purpose', () => {
    assert.equal(resolveBindHost({ HOST: '0.0.0.0' }), '0.0.0.0');
    assert.equal(resolveBindHost({ HOST: '192.168.1.10' }), '192.168.1.10');
  });

  it('ignores an empty or whitespace HOST instead of binding everything', () => {
    // `HOST=` in a service unit or a stray export must not silently widen the
    // bind — an unset-looking value means unset.
    assert.equal(resolveBindHost({ HOST: '' }), LOOPBACK);
    assert.equal(resolveBindHost({ HOST: '   ' }), LOOPBACK);
  });
});
