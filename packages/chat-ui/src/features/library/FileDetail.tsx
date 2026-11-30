import { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { useLibraryDetail } from './useLibraryDetail';
import FileProperties from './FileProperties';
import LibraryPreview from './LibraryPreview';
import type { Attachment } from '../../shared/types';
import type { LibrarySource } from './types';
export default function FileDetail({
  id,
  page = false,
  userId,
  busy,
  onBack,
  onSource,
  onProject,
  onAttach,
  onWorking,
  onDirty,
  onNavigate,
}: {
  id: string;
  page?: boolean;
  userId: string;
  busy: boolean;
  onBack: () => void;
  onSource?: (v: LibrarySource) => void;
  onProject?: (id: string) => void;
  onAttach?: (v: Attachment) => void;
  onWorking: (v: boolean) => void;
  onDirty: (v: boolean) => void;
  onNavigate: (fn: () => void) => void;
}) {
  const state = useLibraryDetail(id);
  const [working, setWorking] = useState(false);
  const { data } = state;
  const Title = page ? 'h1' : 'h3';
  const back = () => onNavigate(onBack);
  return (
    <section className="library-file-detail">
      <button autoFocus className="library-back" disabled={working} onClick={back}>
        <ArrowLeft size={17} />
        Back to library
      </button>
      {state.loading && <p role="status">Opening file…</p>}
      {state.error && (
        <p className="form-error" role="alert">
          {state.error}{' '}
          <button
            disabled={working}
            onClick={() =>
              onNavigate(() => {
                onDirty(false);
                state.reload();
              })
            }
          >
            Reload file
          </button>
        </p>
      )}
      {data && (
        <>
          <Title>{data.file.name}</Title>
          <div className="library-detail-columns">
            <div>
              <LibraryPreview key={id} file={data.file} fullPage={page} />
              <section className="library-sources">
                <h4>Conversations</h4>
                {data.sources.length ? (
                  data.sources.map((source) => (
                    <button
                      key={`${source.messageId}:${source.versionId}`}
                      disabled={busy || working || !onSource}
                      onClick={() => onNavigate(() => onSource?.(source))}
                    >
                      <strong>{source.title}</strong>
                      <small>
                        {source.versionId
                          ? 'Saved response version'
                          : source.role === 'assistant'
                            ? 'Generated response'
                            : 'Message attachment'}
                        {source.archived ? ' · Archived' : ''}
                      </small>
                    </button>
                  ))
                ) : (
                  <p className="field-help">No saved conversation references.</p>
                )}
                {data.hasMoreSources && (
                  <button disabled={state.loadingMore} onClick={() => void state.loadMore()}>
                    {state.loadingMore ? 'Loading…' : 'Load more references'}
                  </button>
                )}
                {state.error && !state.loading && data.sources.length > 0 && (
                  <button onClick={() => void state.loadMore()}>Retry loading references</button>
                )}
              </section>
              <section className="library-sources">
                <h4>Projects</h4>
                {data.projects.length ? (
                  data.projects.map((project) => (
                    <button
                      key={project.id}
                      disabled={!onProject || working}
                      onClick={() => onNavigate(() => onProject?.(project.id))}
                    >
                      {project.name}
                    </button>
                  ))
                ) : (
                  <p className="field-help">No project reference links.</p>
                )}
              </section>
            </div>
            <FileProperties
              key={`${data.file.id}:${data.file.revision}`}
              file={data.file}
              userId={userId}
              busy={busy}
              onUpdated={(file) =>
                state.setData((previous) => (previous ? { ...previous, file } : previous))
              }
              onDeleted={() => {
                onDirty(false);
                onBack();
              }}
              onWorking={(value) => {
                setWorking(value);
                onWorking(value);
              }}
              onReload={() =>
                onNavigate(() => {
                  onDirty(false);
                  state.reload();
                })
              }
              onDirty={onDirty}
              onAttach={
                onAttach
                  ? () =>
                      onNavigate(() =>
                        onAttach({
                          id: data.file.id,
                          name: data.file.name,
                          mime: data.file.mime,
                          size: data.file.size,
                        }),
                      )
                  : undefined
              }
            />
          </div>
        </>
      )}
    </section>
  );
}
