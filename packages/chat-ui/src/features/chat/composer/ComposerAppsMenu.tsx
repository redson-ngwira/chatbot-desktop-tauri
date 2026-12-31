import * as Dropdown from '@radix-ui/react-dropdown-menu';
import { ArrowUpRight, BookOpen, Puzzle, SlidersHorizontal } from 'lucide-react';
import { usablePlugin } from '../../plugins/connectionStatus';
import PluginIcon from '../../plugins/PluginIcon';
import type { PluginsState } from '../../plugins/state';
import ComposerMenuSection from './ComposerMenuSection';
import ComposerSearchMenu from './ComposerSearchMenu';

export default function ComposerAppsMenu({
  state,
  canUse,
  workMode = false,
  automaticWorkApps = false,
  onAutomaticWorkApps,
  onManage,
  onBundledSkill,
}: {
  state: PluginsState;
  canUse: boolean;
  workMode?: boolean;
  automaticWorkApps?: boolean;
  onAutomaticWorkApps?: (enabled: boolean) => void;
  onManage: () => void;
  onBundledSkill: (id: string, slug: string, skill: string) => void;
}) {
  const available = state.installed.filter(usablePlugin);
  return (
    <ComposerSearchMenu
      label="Plugins"
      icon={<Puzzle size={16} />}
      footer={
        <Dropdown.Item className="workspace-menu-item" onSelect={onManage}>
          <Puzzle size={16} /> Manage plugins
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
                <ComposerMenuSection
                  key={id}
                  label={
                    <>
                      <PluginIcon manifest={manifest} />
                      <span className="composer-pick-name">
                        {manifest.name}
                        <small>
                          {manifest.skills.length}{' '}
                          {manifest.skills.length === 1 ? 'skill' : 'skills'}
                        </small>
                      </span>
                    </>
                  }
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
                </ComposerMenuSection>
              );
            })}
            {!matches.length && (
              <div className="workspace-menu-label" role="status">
                {state.loading
                  ? 'Loading plugins…'
                  : query
                    ? 'No matching plugins.'
                    : 'No connected plugins yet.'}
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
                Retry loading plugins
              </Dropdown.Item>
            )}
            {(!workMode || available.some((app) => app.automatic)) && (
              <>
                <Dropdown.Separator className="workspace-menu-separator" />
                <ComposerMenuSection
                  label={
                    <>
                      <SlidersHorizontal size={15} />
                      <span className="composer-pick-name">Tool access</span>
                    </>
                  }
                >
                  <Dropdown.CheckboxItem
                    className="workspace-menu-item"
                    checked={!state.paused && (!workMode || automaticWorkApps)}
                    disabled={!canUse}
                    onSelect={(event) => event.preventDefault()}
                    onCheckedChange={(checked) => {
                      if (workMode) {
                        if (checked === true) state.pause(false);
                        onAutomaticWorkApps?.(checked === true);
                      } else state.pause(!checked);
                    }}
                  >
                    <span className="composer-pick-name">
                      {workMode
                        ? 'Use automatic plugins for this task'
                        : 'Allow plugins for this response'}
                    </span>
                    <span className="composer-pick-switch" aria-hidden />
                  </Dropdown.CheckboxItem>
                </ComposerMenuSection>
              </>
            )}
          </>
        );
      }}
    </ComposerSearchMenu>
  );
}
