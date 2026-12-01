import type { LibraryFile } from './types';

export type FileKind =
  | 'word'
  | 'pdf'
  | 'spreadsheet'
  | 'presentation'
  | 'archive'
  | 'audio'
  | 'image'
  | 'text';

export function fileKind(file: Pick<LibraryFile, 'name' | 'mime'>): FileKind {
  const name = file.name.toLowerCase();
  if (file.mime === 'application/pdf' || name.endsWith('.pdf')) return 'pdf';
  if (file.mime.includes('word') || name.endsWith('.docx') || name.endsWith('.doc')) return 'word';
  if (file.mime.includes('spreadsheet') || name.endsWith('.xlsx') || name.endsWith('.xls') || name.endsWith('.csv')) return 'spreadsheet';
  if (file.mime.includes('presentation') || name.endsWith('.pptx') || name.endsWith('.ppt')) return 'presentation';
  if (name.endsWith('.zip') || name.endsWith('.rar') || name.endsWith('.7z') || file.mime === 'application/zip') return 'archive';
  if (file.mime.startsWith('audio/') || /\.(mp3|wav|m4a|ogg|flac|aac)$/.test(name)) return 'audio';
  if (file.mime.startsWith('image/')) return 'image';
  return 'text';
}

const COLORS: Record<FileKind, string> = {
  word: '#2563eb',
  pdf: '#f04438',
  spreadsheet: '#22a06b',
  presentation: '#e8830c',
  archive: '#1c1c1c',
  audio: '#b78a3c',
  image: '#6b7280',
  text: '#6b7280',
};

function Label({ kind }: { kind: FileKind }) {
  if (kind === 'pdf')
    return <text x="20" y="44" textAnchor="middle" fill={COLORS.pdf} fontSize="11" fontWeight="800">PDF</text>;
  if (kind === 'word')
    return <text x="20" y="47" textAnchor="middle" fill="#fff" fontSize="15" fontWeight="800">W</text>;
  if (kind === 'spreadsheet')
    return <text x="20" y="47" textAnchor="middle" fill="#fff" fontSize="15" fontWeight="800">X</text>;
  if (kind === 'presentation')
    return <text x="20" y="47" textAnchor="middle" fill="#fff" fontSize="15" fontWeight="800">P</text>;
  return null;
}

export default function FileTypeIcon({
  file,
  size = 52,
}: {
  file: Pick<LibraryFile, 'name' | 'mime'>;
  size?: number;
}) {
  const kind = fileKind(file);
  const color = COLORS[kind];
  if (kind === 'audio') {
    return (
      <svg width={size} height={size} viewBox="0 0 48 48" role="img" aria-label="Audio file">
        <rect width="48" height="48" rx="8" fill="#f5e6c8" />
        {[16, 24, 32].map((y) => (
          <line key={y} x1="6" y1={y} x2="42" y2={y} stroke="#c9a869" strokeWidth="1" />
        ))}
        <text x="24" y="30" textAnchor="middle" fill="#7a5a20" fontSize="27">𝄞</text>
      </svg>
    );
  }
  if (kind === 'image') {
    return (
      <svg width={size} height={size} viewBox="0 0 48 48" role="img" aria-label="Image file">
        <rect x="6" y="9" width="36" height="30" rx="4" fill="#fff" stroke={color} strokeWidth="2.4" />
        <circle cx="17" cy="20" r="3.2" fill={color} />
        <path d="M9 35l10-11 7 8 5-5 8 8" fill="none" stroke={color} strokeWidth="2.4" strokeLinejoin="round" />
      </svg>
    );
  }
  if (kind === 'archive') {
    return (
      <svg width={size} height={size} viewBox="0 0 48 48" role="img" aria-label="Archive file">
        <rect x="6" y="10" width="36" height="30" rx="4" fill="none" stroke={color} strokeWidth="2.4" />
        <path d="M6 19h36M19 19v21M29 19v21" stroke={color} strokeWidth="2.4" />
        <rect x="21" y="24" width="6" height="4" rx="1" fill={color} />
      </svg>
    );
  }
  const badge =
    kind === 'word' || kind === 'spreadsheet' || kind === 'presentation' ? (
      <rect x="9" y="26" width="22" height="20" rx="3" fill={color} />
    ) : null;
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" role="img" aria-label={`${kind} file`}>
      <path
        d="M10 4h18l11 11v29H10z"
        fill="#fff"
        stroke={color}
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      <path d="M28 4v11h11" fill="none" stroke={color} strokeWidth="2.6" strokeLinejoin="round" />
      {badge}
      <Label kind={kind} />
      {kind === 'text' && (
        <g stroke={color} strokeWidth="2" strokeLinecap="round">
          <line x1="15" y1="27" x2="33" y2="27" />
          <line x1="15" y1="33" x2="33" y2="33" />
          <line x1="15" y1="39" x2="27" y2="39" />
        </g>
      )}
    </svg>
  );
}
