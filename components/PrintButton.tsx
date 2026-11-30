"use client";

// Opens the browser's print dialog; "Save as PDF" there gives the PDF.
export default function PrintButton({ label = "Download PDF" }: { label?: string }) {
  return <button type="button" className="btn ghost prop-print" onClick={() => window.print()}>{label}</button>;
}
