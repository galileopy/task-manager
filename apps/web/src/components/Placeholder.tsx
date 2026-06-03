export default function Placeholder({ name }: { name: string }) {
  return (
    <div>
      <div className="eyebrow">{name}</div>
      <h1>{name}</h1>
      <p className="muted">This view is ported in Phase 4.</p>
    </div>
  );
}
