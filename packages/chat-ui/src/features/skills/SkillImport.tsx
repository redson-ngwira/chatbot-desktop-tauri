import { useEffect, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { workspace } from '../../shared/graphql/workspace';
import type { SkillDraft } from './state';
export default function SkillImport({
  onDraft,
  onWorking,
}: {
  onDraft: (draft: SkillDraft, warnings: string[]) => void;
  onWorking: (v: boolean) => void;
}) {
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const active = useRef(true);
  const pending = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      controller.current?.abort();
    };
  }, []);
  async function read(file?: File) {
    if (!file || pending.current) return;
    if (file.size > 256 * 1024 || !file.size) {
      setError('Choose a nonempty file under 256 KB.');
      return;
    }
    pending.current = true;
    setLoading(true);
    onWorking(true);
    setError('');
    const abort = new AbortController();
    controller.current = abort;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (abort.signal.aborted) return;
      let binary = '';
      for (let start = 0; start < bytes.length; start += 8192)
        binary += String.fromCharCode(...bytes.subarray(start, start + 8192));
      const preview = await workspace.previewSkillImport(file.name, btoa(binary), abort.signal);
      if (active.current)
        onDraft({ ...preview.draft, resources: preview.resources ?? [] }, preview.warnings);
    } catch (e) {
      if (active.current && !abort.signal.aborted) setError((e as Error).message);
    } finally {
      pending.current = false;
      onWorking(false);
      if (active.current) setLoading(false);
    }
  }
  return (
    <section className="skill-import">
      <label
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void read(e.dataTransfer.files[0]);
        }}
      >
        <Upload size={28} />
        <strong>Import a skill</strong>
        <span>Drop a .md, .skill or .zip file here, or choose a file.</span>
        <input
          type="file"
          accept=".md,.skill,.zip"
          disabled={loading}
          onChange={(e) => {
            void read(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </label>
      <p className="field-help">
        Up to 256 KB. ZIP packages need one SKILL.md. Review the imported instructions before
        saving. Supported text references and templates are included. Scripts and binary files are
        skipped.
      </p>
      {loading && <p role="status">Reading skill…</p>}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
