import * as Dropdown from '@radix-ui/react-dropdown-menu';
import { ArrowUpRight, BookOpen, ChevronRight, Puzzle, SlidersHorizontal } from 'lucide-react';
import { usablePlugin } from '../../plugins/connectionStatus';
import PluginIcon from '../../plugins/PluginIcon';
import type { PluginsState } from '../../plugins/state';
import ComposerSearchMenu from './ComposerSearchMenu';

export default function ComposerAppsMenu({
  state,
  canUse,
  onManage,
  onBundledSkill,
}: {
  state: PluginsState;
  canUse: boolean;
  onManage: () => void;
  onBundledSkill: (id: string, slug: string, skill: string) => void;
}) {
  const available = state.installed.filter(usablePlugin);
  return (
    <ComposerSearchMenu
      label="Apps"
      icon={<Puzzle size={16} />}
      footer={
        <Dropdown.Item className="workspace-menu-item" onSelect={onManage}>
          <Puzzle size={16} /> Manage apps
          <ArrowUpRight size={14} className="composer-menu-check" aria-hidden />
        </Dropdown.Item>
      }
    >
      {(query) => {
        const matches = available.filter(({ manifest }) =>
          [manifest.name, manifest.description, ...manifest.skills.map((skill) => skill.name)].some(
            (value) => value.toLocaleLowerCase().includes(query),
          ),
        );
        return (
          <>
            {!canUse && (
              <div className="workspace-menu-label">Choose a model with app support.</div>
            )}
            {matches.map(({ id, manifest }) => {
              const selected = state.selected.includes(id);
              const disabled = !canUse || (!selected && state.selected.length >= 8);
              const choice = (
                <Dropdown.CheckboxItem
                  key={id}
                  className="workspace-menu-item"
                  checked={selected && !state.paused}
                  disabled={disabled}
                  onSelect={(event) => event.preventDefault()}
                  onCheckedChange={(checked) =>
                    state.select(
                      checked
                        ? [...state.selected, id]
                        : state.selected.filter((value) => value !== id),
                    )
                  }
                >
                  <PluginIcon manifest={manifest} />
                  <span className="composer-pick-name">{manifest.name}</span>
                  <span className="composer-pick-switch" aria-hidden />
                </Dropdown.CheckboxItem>
              );
              if (!manifest.skills.length) return choice;
              return (
                <Dropdown.Sub key={id}>
                  <Dropdown.SubTrigger className="workspace-menu-item">
                    <PluginIcon manifest={manifest} />
                    <span className="composer-pick-name">
                      {manifest.name}
                      <small>
                        {manifest.skills.length} {manifest.skills.length === 1 ? 'skill' : 'skills'}
                      </small>
                    </span>
                    <ChevronRight size={14} aria-hidden />
                  </Dropdown.SubTrigger>
                  <Dropdown.Portal>
                    <Dropdown.SubContent
                      className="workspace-menu composer-pick-menu"
                      sideOffset={6}
                      collisionPadding={12}
                    >
                      {choice}
                      <Dropdown.Separator className="workspace-menu-separator" />
                      {manifest.skills.map((skill) => (
                        <Dropdown.Item
                          key={skill.name}
                          className="workspace-menu-item"
                          disabled={disabled}
                          onSelect={() => onBundledSkill(id, manifest.slug, skill.name)}
                        >
                          <BookOpen size={15} />
                          <span className="composer-pick-name">{skill.name}</span>
                        </Dropdown.Item>
                      ))}
                    </Dropdown.SubContent>
                  </Dropdown.Portal>
                </Dropdown.Sub>
              );
            })}
            {!matches.length && (
              <div className="workspace-menu-label" role="status">
                {state.loading
                  ? 'Loading apps…'
                  : query
                    ? 'No matching apps.'
                    : 'No connected apps yet.'}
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
                Retry loading apps
              </Dropdown.Item>
            )}
            <Dropdown.Separator className="workspace-menu-separator" />
            <Dropdown.Sub>
              <Dropdown.SubTrigger className="workspace-menu-item">
                <SlidersHorizontal size={15} />
                <span className="composer-pick-name">Tool access</span>
                <ChevronRight size={14} aria-hidden />
              </Dropdown.SubTrigger>
              <Dropdown.Portal>
                <Dropdown.SubContent
                  className="workspace-menu composer-pick-menu"
                  sideOffset={6}
                  collisionPadding={12}
                >
                  <Dropdown.CheckboxItem
                    className="workspace-menu-item"
                    checked={!state.paused}
                    disabled={!canUse}
                    onSelect={(event) => event.preventDefault()}
                    onCheckedChange={(checked) => state.pause(!checked)}
                  >
                    <span className="composer-pick-name">Allow apps for this response</span>
                    <span className="composer-pick-switch" aria-hidden />
                  </Dropdown.CheckboxItem>
                </Dropdown.SubContent>
              </Dropdown.Portal>
            </Dropdown.Sub>
          </>
        );
      }}
    </ComposerSearchMenu>
  );
}
