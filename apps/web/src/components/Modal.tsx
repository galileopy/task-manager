import { useEffect, type ReactNode } from 'react';

// The .modal-overlay/.modal block the vanilla views appended to <body>. Closes on
// overlay click, the Esc button, or the Escape key. Children fill the body; footer
// fills the actions bar.
export default function Modal({
  title,
  onClose,
  footer,
  children,
}: {
  title: string;
  onClose: () => void;
  footer: ReactNode;
  children: ReactNode;
}) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <header>
          <h2>{title}</h2>
          <button className="btn ghost sm" onClick={onClose}>
            Esc
          </button>
        </header>
        <div className="body">{children}</div>
        <div className="actions">{footer}</div>
      </div>
    </div>
  );
}
