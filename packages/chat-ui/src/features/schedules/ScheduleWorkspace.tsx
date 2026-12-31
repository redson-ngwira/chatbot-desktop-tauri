'use client';

import { CalendarClock, PanelLeftOpen, Plus, Search, X } from 'lucide-react';
import { workspace } from '../../shared/graphql/workspace';
import './schedules.css';
import { useEffect, useState } from 'react';
import { postWork, workAPI, type Run, type Session } from './api';
import ScheduleDialog from './ScheduleDialog';
import ScheduleWebhook from './ScheduleWebhook';
import ScheduleEditor, { type ScheduleDraft } from './ScheduleEditor';
import ScheduleHistory from './ScheduleHistory';
import { dateInZone, scheduleCadence, schedulePath, type Schedule } from './schedule';

export default function ScheduleWorkspace({
  projectId,
  conversationId,
  model,
  session,
  onOpenChat,
  onSidebar,
  onLogin,
}: {
  projectId: string;
  conversationId: string;
  model: string;
  session: Session;
  onOpenChat: (id: string, run?: string) => void;
  onSidebar: () => void;
  onLogin: () => void;
}) {
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [selected, setSelected] = useState('');
  const [creating, setCreating] = useState(!!conversationId);
  const [template, setTemplate] = useState('');
  const [editOpen, setEditOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All');
  const [loaded, setLoaded] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const editing = schedules.find(({ id }) => id === selected);
  const [saving, setSaving] = useState(false);
  const [editorKey, setEditorKey] = useState(0);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState<Run>();
  const [retry, setRetry] = useState(0);
  const [sourceRequest, setSourceRequest] = useState('');
  const [sourceProject, setSourceProject] = useState('');
  const [sourceError, setSourceError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    async function load() {
      try {
        const list = session.user ? await workAPI<Schedule[]>('work/schedules', options) : [];
        if (session.user && conversationId) {
          try {
            const chat = await workspace.conversation(conversationId, controller.signal);
            if (controller.signal.aborted) return;
            let lastTask = '';
            for (const entry of chat.messages) {
              if (entry.role === 'user') lastTask = entry.content;
            }
            setSourceRequest(lastTask.slice(0, 16000));
            setSourceProject(chat.conversation.projectId ?? '');
            setSourceError('');
          } catch (err) {
            if (!controller.signal.aborted) setSourceError(message(err));
          }
        }
        if (controller.signal.aborted) return;
        setLoaded(true);
        setSchedules(list);
        setLoadError('');
      } catch (err) {
        if (!controller.signal.aborted) setLoadError(message(err));
      }
    }
    void load();
    return () => controller.abort();
  }, [conversationId, retry, session.user?.id]);

  function put(path: string, body: ScheduleDraft) {
    return workAPI<Schedule>(path, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  function show(schedule: Schedule) {
    setSchedules((previous) => [schedule, ...previous.filter(({ id }) => id !== schedule.id)]);
  }

  async function save(draft: ScheduleDraft) {
    setSaving(true);
    setError('');
    try {
      const result = editing
        ? await put(schedulePath(editing.id), draft)
        : await postWork<Schedule>('work/schedules', {
            ...draft,
            projectId: conversationId ? sourceProject : projectId,
          });
      show(result);
      setCreating(false);
      setEditOpen(false);
      setSelected(result.id);
      setEditorKey((value) => value + 1);
    } catch (err) {
      setError(message(err));
    } finally {
      setSaving(false);
    }
  }

  async function act(schedule: Schedule, action: 'pause' | 'run' | 'delete') {
    setBusy(schedule.id);
    setError('');
    setNotice(undefined);
    const path = schedulePath(schedule.id);
    try {
      if (action === 'pause') {
        show(
          await workAPI<Schedule>(path, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ paused: !schedule.paused, revision: schedule.revision }),
          }),
        );
      } else if (action === 'run') {
        const run = await postWork<Run>(`${path}/run`);
        setNotice(run);
        setSchedules(await workAPI<Schedule[]>('work/schedules'));
      } else {
        await workAPI(path, { method: 'DELETE' });
        setSchedules((previous) => previous.filter(({ id }) => id !== schedule.id));
        if (selected === schedule.id) setSelected('');
      }
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy('');
    }
  }

  const status = (schedule: Schedule) =>
    schedule.paused
      ? 'Paused'
      : schedule.nextAt || schedule.cadence === 'event'
        ? 'Active'
        : 'Completed';
  const priority = (schedule: Schedule) => status(schedule) === 'Active' ? 0 : schedule.paused ? 1 : 2;
  const visible = schedules.filter(
    (schedule) =>
      (filter === 'All' || status(schedule) === filter) &&
      [schedule.title, schedule.content, schedule.zone, scheduleCadence(schedule), schedule.model]
        .join(' ').toLowerCase().includes(query.trim().toLowerCase()),
  ).sort((a, b) => priority(a) - priority(b) ||
    (a.nextAt || Infinity) - (b.nextAt || Infinity) || b.lastAt - a.lastAt);
  const panelOpen = !!editing;
  const editorOpen = creating || (editOpen && !!editing);

  function addTask(prompt = '') {
    setSelected('');
    setEditOpen(false);
    setCreating(true);
    setTemplate(prompt);
    setEditorKey((value) => value + 1);
    setError('');
    setNotice(undefined);
  }

  function closeEditor() {
    setCreating(false);
    setEditOpen(false);
    setError('');
  }

  return (
    <main className="work-page">
      <header className="scheduled-toolbar">
        <button
          type="button"
          className="icon-button sidebar-open-button"
          aria-label="Open sidebar"
          onClick={onSidebar}
        >
          <PanelLeftOpen size={19} />
        </button>
      </header>
      <div className={`scheduled-layout ${panelOpen ? 'scheduled-with-editor' : ''}`}>
        <section aria-labelledby="scheduled-title">
          <div className="scheduled-heading">
            <h1 id="scheduled-title">Schedules</h1>
            {session?.user && (
              <button
                type="button"
                className="work-primary scheduled-add"
                disabled={saving || !!busy || !loaded}
                onClick={() => addTask()}
              >
                <Plus size={16} aria-hidden /> Add task
              </button>
            )}
          </div>
          {loadError ? (
            <p role="alert">
              {loadError}{' '}
              <button type="button" onClick={() => setRetry((value) => value + 1)}>
                Try again
              </button>
            </p>
          ) : !session.user ? (
            <button className="primary-button" onClick={onLogin}>
              Sign in
            </button>
          ) : !loaded ? (
            <p role="status">Loading schedules…</p>
          ) : (
            <>
              <label className="scheduled-search">
                <Search size={16} aria-hidden />
                <input
                  aria-label="Search scheduled tasks"
                  placeholder="Search scheduled tasks"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </label>
              <div className="scheduled-filters" role="group" aria-label="Filter schedules">
                {['All', 'Active', 'Paused', 'Completed'].map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={filter === value}
                    onClick={() => setFilter(value)}
                  >
                    {value} <small>{value === 'All' ? schedules.length : schedules.filter(item => status(item) === value).length}</small>
                  </button>
                ))}
              </div>
              {visible.length ? (
                <ul className="scheduled-list">
                  <li className="scheduled-list-head" aria-hidden="true">
                    <span>Task</span>
                    <span>Next run</span>
                  </li>
                  {visible.map((schedule) => (
                    <li key={schedule.id}>
                      <button
                        type="button"
                        aria-pressed={editing?.id === schedule.id}
                        disabled={saving || !!busy}
                        onClick={() => {
                          setCreating(false);
                          setEditOpen(false);
                          setSelected(schedule.id);
                          setDeleteConfirm(false);
                          setError('');
                          setNotice(undefined);
                        }}
                      >
                        <CalendarClock size={17} aria-hidden />
                        <span>
                          <strong>{schedule.title}</strong>
                          <small>{scheduleCadence(schedule)}{schedule.cadence !== 'event' && ' · ' + schedule.zone}</small>
                        </span>
                        <span className="scheduled-next">
                          {schedule.nextAt && !schedule.paused
                            ? dateInZone(schedule.nextAt, schedule.zone)
                            : status(schedule)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : schedules.length ? (
                <div className="schedule-no-results">No matching tasks.{' '}
                  <button className="text-link" onClick={() => { setQuery(''); setFilter('All'); }}>Clear filters</button>
                </div>
              ) : (
                <section className="scheduled-empty">
                  <CalendarClock size={22} aria-hidden />
                  <h2>Schedule a task</h2>
                  <div className="scheduled-templates">
                    {templates.map(({ title, prompt }) => (
                      <button key={title} type="button" onClick={() => addTask(prompt)}>
                        {title}
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </section>
        {editing && session?.user && (
          <section className="scheduled-editor" aria-labelledby="schedule-details-title">
            <div className="scheduled-heading">
              <h2 id="schedule-details-title">{editing.title}</h2>
              <button type="button" onClick={() => setSelected('')} disabled={saving || !!busy}>
                <X size={16} aria-hidden /> <span className="sr-only">Close task</span>
              </button>
            </div>
            <p className="work-muted">
              {scheduleCadence(editing)} ·{' '}
              {editing.nextAt ? dateInZone(editing.nextAt, editing.zone) : status(editing)}
            </p>
            {editing.endAt ? (
              <p className="work-muted">Ends {dateInZone(editing.endAt, editing.zone)}</p>
            ) : null}
            <p className="scheduled-instructions">{editing.content}</p>
            {error && !editorOpen && (
              <p className="work-error" role="alert">
                {error}
              </p>
            )}
            {notice && (
              <p role="status">
                <button
                  className="work-text-action"
                  onClick={() => onOpenChat(notice.conversationId, notice.id)}
                >
                  Open queued run
                </button>
              </p>
            )}
            <div className="scheduled-management">
              <div className="work-run-actions">
                <button
                  type="button"
                  disabled={saving || !!busy}
                  onClick={() => {
                    setError('');
                    setEditOpen(true);
                  }}
                >
                  Edit
                </button>
                <button
                  type="button"
                  disabled={
                    !!busy ||
                    saving ||
                    editing.paused ||
                    (editing.cadence !== 'event' && !editing.nextAt)
                  }
                  onClick={() => void act(editing, 'run')}
                >
                  Run now
                </button>
                {(editing.nextAt > 0 || editing.cadence === 'event') && (
                  <button
                    type="button"
                    disabled={!!busy || saving}
                    onClick={() => void act(editing, 'pause')}
                  >
                    {editing.paused ? 'Resume' : 'Pause'}
                  </button>
                )}
                <button
                  type="button"
                  disabled={!!busy || saving}
                  onClick={() => setDeleteConfirm(true)}
                >
                  Delete
                </button>
              </div>
              {deleteConfirm && (
                <div className="schedule-remove">
                  <p>Delete this schedule? Its conversations will remain.</p>
                  <button className="secondary-button" onClick={() => setDeleteConfirm(false)}>
                    Keep task
                  </button>
                  <button
                    className="danger-button"
                    disabled={!!busy}
                    onClick={() => void act(editing, 'delete')}
                  >
                    Delete task
                  </button>
                </div>
              )}
              {editing.cadence === 'event' && editing.triggerToken && (
                <ScheduleWebhook
                  key={editing.triggerToken}
                  token={editing.triggerToken}
                  origin={editing.websiteOrigin}
                />
              )}
              <ScheduleHistory key={editing.id} scheduleId={editing.id} onOpenChat={onOpenChat} />
            </div>
          </section>
        )}
      </div>
      {editorOpen && session?.user && (
        <ScheduleDialog
          title={creating ? 'Schedule a task' : 'Edit scheduled task'}
          busy={saving || !!busy}
          close={closeEditor}
        >
          <ScheduleEditor
            key={creating ? editorKey : editing?.id}
            session={session}
            defaultModel={model}
            schedule={creating ? undefined : editing}
            sourceRequest={creating && editorKey === 0 ? sourceRequest : ''}
            template={creating ? template : ''}
            saving={saving || !!busy}
            onCancel={closeEditor}
            onSave={(draft) => void save(draft)}
          />
          {(error || (creating && sourceError)) && (
            <p className="work-error" role="alert">
              {error || sourceError}
            </p>
          )}
        </ScheduleDialog>
      )}
    </main>
  );
}

const templates = [
  {
    title: 'Weekly planning',
    prompt: 'Help me plan the upcoming week with a short checklist of priorities.',
  },
  {
    title: 'Language practice',
    prompt: 'Give me a short language practice exercise with answers at the end.',
  },
  {
    title: 'Meal ideas',
    prompt: 'Suggest three simple meals for the week and a combined grocery list.',
  },
  { title: 'Daily reflection', prompt: 'Ask me three short questions to reflect on my day.' },
];

const message = (error: unknown) =>
  error instanceof Error ? error.message : 'Could not update the schedule.';
