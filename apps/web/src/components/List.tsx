import type { ReactNode } from 'react';

// Collection rendering only (no async concern): show `empty` when there are no
// items, otherwise render each. Caller's children must supply a key. Pairs with
// <AsyncResource> for remote lists.
export default function List<T>({
  items,
  empty,
  children,
}: {
  items: T[];
  empty: ReactNode;
  children: (item: T) => ReactNode;
}) {
  if (items.length === 0) return <>{empty}</>;
  return <>{items.map(children)}</>;
}
