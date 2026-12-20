import { Check, FileText, SlidersHorizontal, RotateCw } from 'lucide-react';
import WorkPicker from './Picker';
import type { ProjectSourcesState } from './useProjectSources';

export default function Sources({
  state,
  disabled,
}: {
  state: ProjectSourcesState;
  disabled: boolean;
}) {
  const {
    projectId,
    project,
    selection,
    change,
    missing,
    moved,
    lostInstructions,
    failed,
    reload,
  } = state;
  if (!projectId && !moved) return null;
  const review = moved || !!missing.length || lostInstructions;
  const files = project?.files ?? [];
  const ids = selection?.fileIds ?? [];
  const count = ids.length + Number(!!selection?.includeInstructions);
  const label = review
    ? 'Review sources'
    : failed
      ? 'Retry sources'
      : !project
        ? 'Loading sources…'
        : count === 0
          ? 'No sources'
          : count === 1
            ? '1 source'
            : count + ' sources';
  return (
    <WorkPicker
      label={label}
      icon={<SlidersHorizontal size={15} aria-hidden />}
      disabled={disabled}
      placeholder={files.length > 5 && !moved ? 'Find a project file' : undefined}
    >
      {(query, close) => {
        const matches = files.filter((file) =>
          file.name.toLowerCase().includes(query.trim().toLowerCase()),
        );
        return (
          <div className="work-sources">
            <div className="work-source-heading">
              <strong>{project?.name || 'Project sources'}</strong>
              {projectId && (
                <button
                  type="button"
                  aria-label="Refresh project sources"
                  title="Refresh project sources"
                  onClick={reload}
                >
                  <RotateCw size={14} />
                </button>
              )}
            </div>
            {moved ? (
              <>
                <p role="alert">
                  This task came from a different project. Its original sources cannot be used here.
                </p>
                <button
                  type="button"
                  className="work-picker-footer"
                  onClick={() => {
                    change(
                      projectId
                        ? { projectId, fileIds: [], includeInstructions: false }
                        : undefined,
                    );
                    close();
                  }}
                >
                  Continue without project sources
                </button>
              </>
            ) : failed ? (
              <>
                <p role="alert">Couldn’t load project sources.</p>
                <button type="button" className="work-picker-footer" onClick={reload}>
                  Try again
                </button>
              </>
            ) : !project || !selection ? (
              <p role="status">Loading project sources…</p>
            ) : (
              <>
                {review && (
                  <>
                    <p role="alert">Some selected sources are no longer available.</p>
                    <button
                      type="button"
                      className="work-picker-footer"
                      onClick={() =>
                        change({
                          ...selection,
                          fileIds: ids.filter((id) => !missing.includes(id)),
                          includeInstructions: selection.includeInstructions && !lostInstructions,
                        })
                      }
                    >
                      Remove unavailable sources
                    </button>
                  </>
                )}
                <div className="work-picker-list">
                  {project.instructions.trim() && !query && (
                    <button
                      type="button"
                      aria-pressed={selection.includeInstructions}
                      title={project.instructions}
                      onClick={() =>
                        change({
                          ...selection,
                          includeInstructions: !selection.includeInstructions,
                        })
                      }
                    >
                      <SlidersHorizontal size={15} />
                      <span>Project instructions</span>
                      {selection.includeInstructions && <Check size={15} />}
                    </button>
                  )}
                  {matches.map((file) => {
                    const selected = ids.includes(file.id);
                    return (
                      <button
                        key={file.id}
                        type="button"
                        title={file.name}
                        aria-pressed={selected}
                        onClick={() =>
                          change({
                            ...selection,
                            fileIds: selected
                              ? ids.filter((id) => id !== file.id)
                              : [...ids, file.id],
                          })
                        }
                      >
                        <FileText size={15} />
                        <span>{file.name}</span>
                        {selected && <Check size={15} />}
                      </button>
                    );
                  })}
                  {!matches.length && (
                    <p>{query ? 'No matching files.' : 'No files linked to this project.'}</p>
                  )}
                </div>
                <div className="work-source-actions">
                  {files.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        change({
                          ...selection,
                          fileIds: files.every((file) => ids.includes(file.id))
                            ? []
                            : files.map((file) => file.id),
                        })
                      }
                    >
                      {files.every((file) => ids.includes(file.id)) ? 'Clear files' : 'All files'}
                    </button>
                  )}
                  <button type="button" onClick={close}>
                    Done
                  </button>
                </div>
                <p>For this task only. Chat history and direct attachments stay included.</p>
              </>
            )}
          </div>
        );
      }}
    </WorkPicker>
  );
}
