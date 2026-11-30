import { useState } from 'react';
export type SkillResource = { path: string; content: string };
const encoder = new TextEncoder();
export default function SkillResources({
  values,
  disabled,
  onChange,
  onWorking,
}: {
  values: SkillResource[];
  disabled: boolean;
  onWorking: (value: boolean) => void;
  onChange: (values: SkillResource[]) => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const bytes = values.reduce((total, file) => total + encoder.encode(file.content).length, 0);
  async function add(files: FileList | null) {
    if (!files || disabled || pending) return;
    setPending(true);
    onWorking(true);
    try {
      if (files.length + values.length > 16) throw new Error('Keep up to 16 reference files.');
      const next = [...values];
      for (const file of Array.from(files)) {
        if (file.size > 32000) throw new Error(`${file.name} exceeds 32 KB.`);
        if (!/\.(md|txt|csv|tsv|json|ya?ml|xml|html|css|sql|tex)$/i.test(file.name))
          throw new Error(
            'Choose a supported text reference or template. Scripts and binary files are not supported.',
          );
        next.push({ path: `references/${file.name}`, content: await file.text() });
      }
      if (next.reduce((total, file) => total + encoder.encode(file.content).length, 0) > 128000)
        throw new Error('Keep all references under 128 KB.');
      if (new Set(next.map((file) => file.path.toLowerCase())).size !== next.length)
        throw new Error('A reference with this name already exists. Rename it before adding it.');
      onChange(next);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
      onWorking(false);
    }
  }
  return (
    <section className="skill-resources" aria-label="Skill reference files">
      <div className="skill-resource-heading">
        <h3>References and templates</h3>
        <span>
          {values.length} / 16 · {(bytes / 1024).toFixed(1)} KB
        </span>
      </div>
      <p className="field-help">
        The assistant reads these text files only when needed. They stay private to your account.
        Scripts are not executed.
      </p>
      {values.map((file, index) => (
        <details key={index} className="skill-resource-item">
          <summary>
            {file.path || 'Untitled reference'}{' '}
            <span>{encoder.encode(file.content).length.toLocaleString()} bytes</span>
          </summary>
          <label>
            Relative path
            <input
              value={file.path}
              maxLength={200}
              disabled={disabled}
              placeholder="references/example.md"
              onChange={(e) =>
                onChange(values.map((v, i) => (i === index ? { ...v, path: e.target.value } : v)))
              }
            />
          </label>
          <label>
            Content
            <textarea
              rows={8}
              value={file.content}
              disabled={disabled}
              maxLength={32000}
              onChange={(e) =>
                onChange(
                  values.map((v, i) => (i === index ? { ...v, content: e.target.value } : v)),
                )
              }
            />
          </label>
          <button
            type="button"
            className="danger-button"
            disabled={disabled}
            onClick={() => onChange(values.filter((_, i) => i !== index))}
          >
            Remove reference
          </button>
        </details>
      ))}
      <div className="skill-actions">
        <label className="skill-add-file">
          Add text files
          <input
            type="file"
            multiple
            accept=".md,.txt,.csv,.tsv,.json,.yaml,.yml,.xml,.html,.css,.sql,.tex"
            disabled={disabled || values.length >= 16}
            onChange={(e) => {
              void add(e.target.files);
              e.target.value = '';
            }}
          />
        </label>
        <button
          type="button"
          disabled={disabled || values.length >= 16}
          onClick={() =>
            onChange([...values, { path: `references/note-${values.length + 1}.md`, content: '' }])
          }
        >
          Write a reference
        </button>
      </div>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
    </section>
  );
}
