"use client";

export function PrintButton({ children = "Print or save as PDF" }: { children?: React.ReactNode }) {
  return (
    <button type="button" className="btn-primary" onClick={() => window.print()}>
      {children}
    </button>
  );
}
