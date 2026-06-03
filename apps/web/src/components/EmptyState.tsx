import type { ReactNode } from 'react';

// The .empty-state block the vanilla views rendered inline. Heading + optional hint.
export default function EmptyState({
  heading,
  children,
}: {
  heading: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <h3>{heading}</h3>
      {children && <p>{children}</p>}
    </div>
  );
}
