import { useState } from 'react';
import { workspace } from '../../shared/graphql/workspace';
import { skillChanged, type SkillDetails } from './state';
export default function SkillDelete({
  skill,
  userId,
  disabled,
  onWorking,
  onDeleted,
}: {
  skill: SkillDetails;
  userId: string;
  disabled: boolean;
  onWorking: (v: boolean) => void;
  onDeleted: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  return (
    <section className="skill-delete">
      <h3>Delete skill</h3>
      <p>
        Existing responses keep the skill name and revision they used. This removes the skill from
        future selections.
      </p>
      {confirm ? (
        <div className="skill-actions">
          <button
            className="danger-button"
            disabled={saving || disabled}
            onClick={() => {
              setSaving(true);
              onWorking(true);
              setError('');
              void workspace
                .deleteSkill(skill.id, skill.revision)
                .then(() => {
                  skillChanged({ userId, id: skill.id, removed: true });
                  onDeleted();
                })
                .catch((e) => setError(e.message))
                .finally(() => {
                  setSaving(false);
                  onWorking(false);
                });
            }}
          >
            Delete “{skill.name}”
          </button>
          <button disabled={saving} onClick={() => setConfirm(false)}>
            Cancel
          </button>
        </div>
      ) : (
        <button className="secondary-button" disabled={disabled} onClick={() => setConfirm(true)}>
          Delete skill…
        </button>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
