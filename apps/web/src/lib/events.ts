// The vanilla views re-ran mountLayout() after any mutation that changed the
// inbox count, to refresh the nav badge. In React the Layout owns that count, so
// views fire this event after such mutations and the Layout refetches.
export const INBOX_CHANGED = 'inbox-changed';

export function notifyInboxChanged(): void {
  window.dispatchEvent(new Event(INBOX_CHANGED));
}
