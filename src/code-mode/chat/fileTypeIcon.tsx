// Small file-type glyph by extension (shared by the Files Changed
// card and activity-line file chips).
import { CodeXml, FileCode2, FileText, Hash, Settings } from 'lucide-react';

export function fileTypeIcon(path: string) {
  if (/\.(ya?ml|toml)$/i.test(path)) return { Icon: FileCode2, cls: 'cm-fc-icon cm-fc-icon--yaml' };
  if (/\.example$|^\.env/i.test(path)) return { Icon: Settings, cls: 'cm-fc-icon cm-fc-icon--env' };
  if (/\.html?$/i.test(path)) return { Icon: CodeXml, cls: 'cm-fc-icon cm-fc-icon--html' };
  if (/\.css$/i.test(path)) return { Icon: Hash, cls: 'cm-fc-icon cm-fc-icon--css' };
  if (/\.m?js$/i.test(path)) return { Icon: FileCode2, cls: 'cm-fc-icon cm-fc-icon--js' };
  if (/\.tsx$|\.jsx$/i.test(path)) return { Icon: CodeXml, cls: 'cm-fc-icon cm-fc-icon--tsx' };
  if (/\.md$/i.test(path)) return { Icon: FileText, cls: 'cm-fc-icon cm-fc-icon--md' };
  if (/\.py$/i.test(path)) return { Icon: FileCode2, cls: 'cm-fc-icon cm-fc-icon--py' };
  return { Icon: FileText, cls: 'cm-fc-icon' };
}

export function FileTypeIcon({ path, size = 12 }: { path: string; size?: number }) {
  const { Icon, cls } = fileTypeIcon(path);
  return <Icon size={size} className={cls} aria-hidden />;
}
