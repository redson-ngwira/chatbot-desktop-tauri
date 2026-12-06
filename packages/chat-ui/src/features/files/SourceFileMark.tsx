import type { CSSProperties } from 'react';
import { sourceFileType } from './sourceFile';
import './source-file.css';

export default function SourceFileMark({ name }: { name: string }) {
  const kind = sourceFileType(name);
  if (!kind) return null;
  return (
    <span
      className="source-file-mark"
      style={{ '--source-file-color': kind.color } as CSSProperties}
      aria-hidden="true"
    >
      {kind.mark}
    </span>
  );
}
