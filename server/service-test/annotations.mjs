// Read-only observation helper shared by the specs that assert on annotations.
// Taskwarrior omits `annotations` entirely when a task has none, so every caller
// would otherwise repeat the same `|| []` guard.

export const descriptionsOf = (task) => (task.annotations || []).map((a) => a.description);
