import type { ReactNode } from 'react';
import Loading from './Loading';

// Async readiness only: while `data` is null the resource is still loading, so
// show <Loading/>; once it resolves, hand the non-null value to the children.
// Composes with <List> for collections, or stands alone for a single resource.
export default function AsyncResource<T>({
  data,
  children,
}: {
  data: T | null;
  children: (data: T) => ReactNode;
}) {
  if (data === null) return <Loading />;
  return <>{children(data)}</>;
}
