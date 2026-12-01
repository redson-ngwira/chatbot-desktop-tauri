import { FileSpreadsheet, FileText, Image, Presentation, Upload, WandSparkles } from 'lucide-react';

const FILE_TYPES = [
  { id: 'images', label: 'Images', Icon: Image },
  { id: 'documents', label: 'Documents', Icon: FileText },
  { id: 'spreadsheets', label: 'Spreadsheets', Icon: FileSpreadsheet },
  { id: 'presentations', label: 'Presentations', Icon: Presentation },
  { id: 'pdfs', label: 'PDFs', Icon: FileText },
];

export default function FilterMenu({
  kind,
  origin,
  onKind,
  onOrigin,
}: {
  kind: string;
  origin: string;
  onKind: (kind: string) => void;
  onOrigin: (origin: string) => void;
}) {
  return (
    <div className="libnew-filter-menu">
      <span className="libnew-filter-label">File type</span>
      {FILE_TYPES.map(({ id, label, Icon }) => (
        <button key={id} onClick={() => onKind(kind === id ? 'all' : id)}>
          <Icon size={15} /> {label} {kind === id && <span>✓</span>}
        </button>
      ))}
      <span className="libnew-filter-label">Source</span>
      <button onClick={() => onOrigin(origin === 'uploaded' ? 'all' : 'uploaded')}>
        <Upload size={15} /> Uploaded {origin === 'uploaded' && <span>✓</span>}
      </button>
      <button onClick={() => onOrigin(origin === 'generated' ? 'all' : 'generated')}>
        <WandSparkles size={15} /> Generated {origin === 'generated' && <span>✓</span>}
      </button>
    </div>
  );
}
