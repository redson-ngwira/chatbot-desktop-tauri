import { workspace } from '../../shared/graphql/workspace';
import { isNativeClient, saveClientFile } from '../../shared/lib/client';
export async function exportSkillPackage(id: string, revision: number) {
  const result = await workspace.skillPackage(id, revision);
  const binary = atob(result.data);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  const blob = new Blob([bytes], { type: 'application/zip' });
  if (isNativeClient()) {
    await saveClientFile(result.filename, blob);
    return;
  }
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = result.filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
