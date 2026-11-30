import { useCallback, useEffect, useState } from 'react';
import { workspace } from '../../shared/graphql/workspace';
import type { SkillDetails, SkillDraft, SkillTemplate } from './state';
import type { SkillDraftReview } from './SkillDraftCard';
export function useSkillWorkspace(onClose: () => void, initialReview?: SkillDraftReview) {
  const [page, setPage] = useState<'list' | 'edit' | 'new' | 'import'>(
    initialReview ? 'new' : 'list',
  );
  const [id, setId] = useState('');
  const [skill, setSkill] = useState<SkillDetails>();
  const [draft, setDraft] = useState<SkillDraft | undefined>(initialReview?.draft);
  const [warnings, setWarnings] = useState<string[]>(initialReview?.warnings ?? []);
  const [templates, setTemplates] = useState<SkillTemplate[]>([]);
  const [templatesError, setTemplatesError] = useState('');
  const [templatesLoading, setTemplatesLoading] = useState(true);
  const [templateVersion, setTemplateVersion] = useState(0);
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);
  const [dirty, setDirty] = useState(!!initialReview);
  const [discard, setDiscard] = useState<(() => void) | null>(null);
  useEffect(() => {
    const abort = new AbortController();
    setTemplatesLoading(true);
    setTemplatesError('');
    void workspace
      .skillTemplates(abort.signal)
      .then((values) => {
        if (!abort.signal.aborted) setTemplates(values);
      })
      .catch((e) => {
        if (!abort.signal.aborted) setTemplatesError(e.message);
      })
      .finally(() => {
        if (!abort.signal.aborted) setTemplatesLoading(false);
      });
    return () => abort.abort();
  }, [templateVersion]);
  useEffect(() => {
    if (page !== 'edit' || !id) return;
    const abort = new AbortController();
    setLoading(true);
    setError('');
    setSkill(undefined);
    void workspace
      .skill(id, abort.signal)
      .then((value) => {
        if (!abort.signal.aborted) {
          setSkill(value);
          setLoading(false);
          setDirty(false);
        }
      })
      .catch((e) => {
        if (!abort.signal.aborted) {
          setError(e.message);
          setLoading(false);
        }
      });
    return () => abort.abort();
  }, [id, version, page]);
  useEffect(() => {
    if (!dirty) return;
    const unload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', unload);
    return () => window.removeEventListener('beforeunload', unload);
  }, [dirty]);
  const close = useCallback(() => {
    if (working) return;
    if (dirty) {
      setDiscard(() => onClose);
      return;
    }
    onClose();
  }, [working, dirty, onClose]);
  const navigate = (fn: () => void) => {
    if (working) return;
    if (dirty) {
      setDiscard(() => fn);
      return;
    }
    fn();
  };
  const back = () => {
    setPage('list');
    setId('');
    setSkill(undefined);
    setDraft(undefined);
    setError('');
    setWarnings([]);
    setDirty(false);
  };
  const edit = (next: string) => {
    setId(next);
    setPage('edit');
    setWarnings([]);
  };
  return {
    page,
    setPage,
    id,
    setId,
    skill,
    setSkill,
    draft,
    setDraft,
    warnings,
    setWarnings,
    templates,
    templatesError,
    templatesLoading,
    setTemplateVersion,
    setVersion,
    loading,
    error,
    working,
    setWorking,
    dirty,
    setDirty,
    discard,
    setDiscard,
    close,
    navigate,
    back,
    edit,
  };
}
