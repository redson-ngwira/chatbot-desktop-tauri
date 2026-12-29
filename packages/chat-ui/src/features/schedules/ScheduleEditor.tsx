'use client';

import { useState, type FormEvent } from 'react';
import { availableModels, postWork, type Session } from './api';
import { cadenceLabels, epochFromInput, inputDate, type Cadence, type Schedule } from './schedule';

export type ScheduleDraft = Pick<
  Schedule,
  | 'title'
  | 'content'
  | 'model'
  | 'mode'
  | 'cadence'
  | 'zone'
  | 'firstAt'
  | 'paused'
  | 'revision'
  | 'triggerCondition'
  | 'weekdaysOnly'
  | 'endAt'
  | 'webSearch'
>;

export default function ScheduleEditor({
  session,
  defaultModel,
  schedule,
  sourceRequest,
  template,
  saving,
  onCancel,
  onSave,
}: {
  session: Session;
  defaultModel: string;
  schedule?: Schedule;
  sourceRequest?: string;
  template?: string;
  saving: boolean;
  onCancel: () => void;
  onSave: (draft: ScheduleDraft) => void;
}) {
  const models = availableModels(session);
  const [zone, setZone] = useState(
    schedule?.zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC',
  );
  const zones = [...new Set([zone, 'UTC', ...Intl.supportedValuesOf('timeZone')])];
  const [timeError, setTimeError] = useState('');
  const [title, setTitle] = useState(schedule?.title ?? '');
  const [content, setContent] = useState(schedule?.content ?? (sourceRequest || template || ''));
  const [model, setModel] = useState(
    schedule?.model ?? (models.includes(defaultModel) ? defaultModel : (models[0] ?? '')),
  );
  const [mode, setMode] = useState(schedule?.mode || 'chat');
  const [webSearch, setWebSearch] = useState(!!schedule?.webSearch);
  const [endDate, setEndDate] = useState(
    schedule?.endAt ? inputDate(schedule.endAt, zone).slice(0, 10) : '',
  );
  const [eventTrigger, setEventTrigger] = useState(schedule?.cadence === 'event');
  const [repeat, setRepeat] = useState<Cadence | 'weekdays'>(
    schedule?.weekdaysOnly
      ? 'weekdays'
      : schedule?.cadence && schedule.cadence !== 'event'
        ? schedule.cadence
        : 'once',
  );
  const cadence = eventTrigger ? 'event' : repeat === 'weekdays' ? 'daily' : repeat;
  const recurring = cadence === 'daily' || cadence === 'weekly';
  const [date, setDate] = useState(
    schedule
      ? inputDate(schedule.firstAt, zone)
      : inputDate((Math.floor(Date.now() / 3600000) + 1) * 3600, zone),
  );
  const [condition, setCondition] = useState(schedule?.triggerCondition ?? '');
  const [description, setDescription] = useState(sourceRequest ?? '');
  const [drafting, setDrafting] = useState(false);
  const [draftHint, setDraftHint] = useState('');

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const unchangedTime =
      !!schedule && zone === schedule.zone && date === inputDate(schedule.firstAt, zone);
    const firstAt =
      cadence === 'event' ? 0 : unchangedTime ? schedule.firstAt : epochFromInput(date, zone);
    if (!content.trim() || !model || drafting) return;
    if (cadence !== 'event' && firstAt === undefined) {
      setTimeError('Choose a local time that exists in this time zone.');
      return;
    }
    const endAt = recurring && endDate ? epochFromInput(`${endDate}T23:59`, zone) : 0;
    if (recurring && endDate && (!endAt || endAt < (firstAt ?? 0))) {
      setTimeError('Choose an end date on or after the first run.');
      return;
    }
    setTimeError('');
    onSave({
      title: title.trim(),
      content: content.trim(),
      model,
      mode,
      cadence,
      zone,
      firstAt: firstAt ?? 0,
      paused: schedule?.paused ?? false,
      revision: schedule?.revision ?? 0,
      triggerCondition: eventTrigger ? condition.trim() : '',
      weekdaysOnly: !eventTrigger && repeat === 'weekdays',
      endAt,
      webSearch: mode !== 'image' && webSearch,
    });
  }

  async function draft() {
    if (!description.trim() || !model || drafting || saving) return;
    setDrafting(true);
    setDraftHint('');
    try {
      const next = await postWork<{
        content: string;
        cadence: Cadence;
        localTime?: string;
        weekdaysOnly?: boolean;
        mode?: string;
        clarification?: string;
      }>('work/schedules/draft', { request: description.trim(), model, zone });
      setContent(next.content);
      setEventTrigger(false);
      setRepeat(next.weekdaysOnly ? 'weekdays' : next.cadence === 'event' ? 'once' : next.cadence);
      setMode(next.mode || 'chat');
      setDate(next.localTime ?? '');
      setDraftHint(next.clarification || 'Review the task, start time, and repeat settings below.');
    } catch (err) {
      setDraftHint(err instanceof Error ? err.message : 'Could not draft the schedule.');
    } finally {
      setDrafting(false);
    }
  }

  return (
    <form className="work-form" onSubmit={submit}>
      <label className="work-field">
        <span>Instructions</span>
        <textarea
          required
          rows={4}
          maxLength={32000}
          placeholder="What should Redchats do?"
          value={content}
          onChange={(event) => setContent(event.target.value)}
        />
      </label>
      {!schedule && (
        <details className="scheduled-advanced schedule-natural-language">
          <summary>Draft from a request</summary>
          <label className="work-field">
            <span>Describe the schedule</span>
            <textarea
              rows={3}
              maxLength={16000}
              disabled={drafting || saving}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Every Friday at 9 AM, prepare a short weekly industry briefing."
            />
          </label>
          <button
            type="button"
            className="work-text-action"
            disabled={drafting || saving || !description.trim() || !model}
            onClick={() => void draft()}
          >
            {drafting ? 'Drafting…' : 'Draft schedule'}
          </button>
          {draftHint && (
            <p className="work-muted" role="status">
              {draftHint}
            </p>
          )}
        </details>
      )}
      <label className="work-field">
        <span>Trigger</span>
        <select
          value={eventTrigger ? 'event' : 'time'}
          onChange={(event) => setEventTrigger(event.target.value === 'event')}
        >
          <option value="time">Date and time</option>
          <option value="event">Webhook URL</option>
        </select>
      </label>
      {!eventTrigger && (
        <div className="schedule-timing">
          <label className="work-field">
            <span>First run ({zone})</span>
            <input
              required
              type="datetime-local"
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </label>
          <label className="work-field">
            <span>Repeat</span>
            <select
              value={repeat}
              onChange={(event) => setRepeat(event.target.value as Cadence | 'weekdays')}
            >
              {Object.entries(cadenceLabels)
                .filter(([value]) => value !== 'event')
                .map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              <option value="weekdays">Weekdays</option>
            </select>
          </label>
          {recurring && (
            <label className="work-field">
              <span>End date (optional)</span>
              <input
                type="date"
                value={endDate}
                onChange={(event) => setEndDate(event.target.value)}
              />
            </label>
          )}
        </div>
      )}
      <details className="scheduled-advanced">
        <summary>Advanced</summary>
        <label className="work-field">
          <span>Task title (optional)</span>
          <input value={title} maxLength={100} onChange={(event) => setTitle(event.target.value)} />
        </label>

        {!eventTrigger && (
          <label className="work-field">
            <span>Time zone</span>
            <select
              value={zone}
              onChange={(event) => {
                setZone(event.target.value);
                setTimeError('');
              }}
            >
              {zones.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="work-field">
          <span>Model</span>
          <select value={model} onChange={(event) => setModel(event.target.value)}>
            {[...new Set([...models, model])].filter(Boolean).map((id) => (
              <option key={id} value={id}>
                {session.modelCatalog?.find((item) => item.id === id)?.label || id}
              </option>
            ))}
          </select>
        </label>
        {(session.capabilities?.imageGeneration || mode === 'image') && (
          <label className="work-field">
            <input
              type="checkbox"
              checked={mode === 'image'}
              onChange={(event) => setMode(event.target.checked ? 'image' : 'chat')}
            />
            Generate an image each run
          </label>
        )}
        {mode === 'image' && (
          <p>Each run uses your image provider quota. Only the task description is sent.</p>
        )}
        {mode !== 'image' && <label className="schedule-web-search">
          <input
            type="checkbox"
            checked={webSearch}
            onChange={(event) => setWebSearch(event.target.checked)}
          />
          Search the web during runs
        </label>}
      </details>
      {timeError && (
        <p role="alert" className="work-error">
          {timeError}
        </p>
      )}
      {cadence === 'event' && (
        <label className="work-field">
          <span>Condition (optional text that must appear in the event)</span>
          <input
            maxLength={200}
            value={condition}
            onChange={(event) => setCondition(event.target.value)}
            placeholder={'\"type\":\"mail\"'}
          />
          <span className="work-muted">
            A webhook URL is created when you save. Only matching payloads start a run.
          </span>
        </label>
      )}
      <div className="work-run-actions">
        <button
          className="work-primary"
          disabled={saving || drafting || !model || !content.trim()}
          type="submit"
        >
          {saving ? 'Saving…' : schedule ? 'Save changes' : 'Create schedule'}
        </button>
        {(schedule || !sourceRequest) && (
          <button className="work-text-action" type="button" onClick={onCancel} disabled={saving}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
