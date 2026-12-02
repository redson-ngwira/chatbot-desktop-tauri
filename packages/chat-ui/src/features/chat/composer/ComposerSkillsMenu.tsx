import * as Dropdown from '@radix-ui/react-dropdown-menu';
import { ArrowUpRight, BookOpen, Sparkles } from 'lucide-react';
import type { SkillUse } from '../../../shared/types';
import type { SkillsState } from '../../skills/state';
import ComposerSearchMenu from './ComposerSearchMenu';

export default function ComposerSkillsMenu({
  state,
  automaticSupported,
  onManage,
  onSelectSkill,
}: {
  state: SkillsState;
  automaticSupported: boolean;
  onManage: () => void;
  onSelectSkill: (skill: SkillUse) => boolean;
}) {
  const enabled = state.items.filter((item) => item.enabled);
  return (
    <ComposerSearchMenu
      label="Skills"
      icon={<BookOpen size={16} />}
      footer={
        <Dropdown.Item className="workspace-menu-item" onSelect={onManage}>
          <BookOpen size={16} /> Manage skills
          <ArrowUpRight size={14} className="composer-menu-check" aria-hidden />
        </Dropdown.Item>
      }
    >
      {(query) => {
        const matches = enabled.filter((skill) =>
          `${skill.name} ${skill.slug} ${skill.description}`.toLocaleLowerCase().includes(query),
        );
        return (
          <>
            {matches.map((skill) => {
              const selected = state.selected.some((item) => item.id === skill.id);
              return (
                <Dropdown.CheckboxItem
                  key={skill.id}
                  className="workspace-menu-item"
                  checked={selected}
                  disabled={!selected && state.selected.length >= 3}
                  onSelect={(event) => event.preventDefault()}
                  onCheckedChange={(checked) => {
                    if (checked)
                      onSelectSkill({
                        id: skill.id,
                        name: skill.name,
                        slug: skill.slug,
                        revision: skill.revision,
                      });
                    else state.select(state.selected.filter((item) => item.id !== skill.id));
                  }}
                >
                  <BookOpen size={15} aria-hidden />
                  <span className="composer-pick-name">{skill.name}</span>
                  <span className="composer-pick-switch" aria-hidden />
                </Dropdown.CheckboxItem>
              );
            })}
            {!matches.length && (
              <div className="workspace-menu-label" role="status">
                {state.loading
                  ? 'Loading skills…'
                  : query
                    ? 'No matching skills.'
                    : 'No enabled skills yet.'}
              </div>
            )}
            {state.error && (
              <Dropdown.Item
                className="workspace-menu-item"
                onSelect={(event) => {
                  event.preventDefault();
                  state.reload();
                }}
              >
                Retry loading skills
              </Dropdown.Item>
            )}
            {automaticSupported && enabled.some((skill) => skill.automatic) && (
              <>
                <Dropdown.Separator className="workspace-menu-separator" />
                <Dropdown.CheckboxItem
                  className="workspace-menu-item"
                  checked={!state.automaticPaused}
                  onSelect={(event) => event.preventDefault()}
                  onCheckedChange={(checked) => state.setAutomaticPaused(!checked)}
                >
                  <Sparkles size={15} />
                  <span className="composer-pick-name">Automatic skills</span>
                  <span className="composer-pick-switch" aria-hidden />
                </Dropdown.CheckboxItem>
              </>
            )}
          </>
        );
      }}
    </ComposerSearchMenu>
  );
}
