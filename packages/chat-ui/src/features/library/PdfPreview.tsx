import './pdf.css';

export default function PdfPreview({ url }: { url?: string }) {
  if (!url) return <p role="status">Preparing PDF…</p>;
  return (
    <div className="pdf-preview">
      <iframe className="pdf-frame" src={url} title="PDF preview" />
    </div>
  );
}
