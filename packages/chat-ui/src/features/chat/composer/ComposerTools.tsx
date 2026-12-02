import type { ReactNode } from 'react';
import * as Dropdown from '@radix-ui/react-dropdown-menu';
import { Bookmark, Check, Folder, Globe, Image, Library, Plus, Upload } from 'lucide-react';

export default function ComposerTools({
  disabled,
  canAttach,
  onAttach,
  onLibrary,
  appsMenu,
  skillsMenu,
  onImage,
  onSearch,
  searching,
  memoryLocked,
  disableMemory,
  onMemory,
  onHistory,
  searchHistory,
  projects,
  projectId,
  onProject,
  onNewProject,
}: {
  disabled: boolean;
  canAttach: boolean;
  onAttach: () => void;
  onLibrary?: () => void;
  appsMenu?: ReactNode;
  skillsMenu?: ReactNode;
  onImage?: () => void;
  onSearch?: () => void;
  searching: boolean;
  memoryLocked: boolean;
  disableMemory: boolean;
  onMemory: (disabled: boolean) => void;
  onHistory?: (search: boolean) => void;
  searchHistory: boolean;
  projects?: { id: string; name: string }[];
  projectId?: string;
  onProject?: (id: string) => void;
  onNewProject?: () => void;
}) {
  return (
    <Dropdown.Root>
      <Dropdown.Trigger asChild>
        <button
          type="button"
          className="icon-button tools-trigger"
          aria-label="Add files and tools"
          title="Add files and tools"
          disabled={disabled}
        >
          <Plus size={19} aria-hidden />
        </button>
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content
          className="workspace-menu composer-tools-menu"
          align="start"
          sideOffset={7}
          collisionPadding={12}
        >
          <Dropdown.Item className="workspace-menu-item" disabled={!canAttach} onSelect={onAttach}>
            <Upload size={16} /> Upload files
          </Dropdown.Item>
          {projects && onProject && (
            <Dropdown.Sub>
              <Dropdown.SubTrigger className="workspace-menu-item">
                <Folder size={16} /> Add to project
              </Dropdown.SubTrigger>
              <Dropdown.Portal>
                <Dropdown.SubContent
                  className="workspace-menu composer-tools-menu"
                  sideOffset={6}
                  collisionPadding={12}
                >
                  <Dropdown.Item className="workspace-menu-item" onSelect={() => onProject('')}>
                    No project {!projectId && <Check size={14} className="composer-menu-check" />}
                  </Dropdown.Item>
                  {projects.map((project) => (
                    <Dropdown.Item
                      key={project.id}
                      className="workspace-menu-item"
                      onSelect={() => onProject(project.id)}
                    >
                      {project.name}
                      {projectId === project.id && (
                        <Check size={14} className="composer-menu-check" />
                      )}
                    </Dropdown.Item>
                  ))}
                  {onNewProject && (
                    <Dropdown.Item className="workspace-menu-item" onSelect={onNewProject}>
                      New project
                    </Dropdown.Item>
                  )}
                </Dropdown.SubContent>
              </Dropdown.Portal>
            </Dropdown.Sub>
          )}
          {onLibrary && (
            <Dropdown.Item
              className="workspace-menu-item"
              disabled={!canAttach}
              onSelect={onLibrary}
            >
              <Library size={16} /> Add from Library
            </Dropdown.Item>
          )}
          {onImage && (
            <Dropdown.Item className="workspace-menu-item" onSelect={onImage}>
              <Image size={16} /> Create image
            </Dropdown.Item>
          )}
          {(appsMenu || skillsMenu) && (
            <>
              <Dropdown.Separator className="workspace-menu-separator" />
              {appsMenu}
              {skillsMenu}
            </>
          )}
          {onSearch && (
            <Dropdown.CheckboxItem
              className="workspace-menu-item"
              checked={searching}
              onCheckedChange={onSearch}
            >
              <Globe size={16} /> Web search
              <Dropdown.ItemIndicator className="composer-menu-check">
                <Check size={14} />
              </Dropdown.ItemIndicator>
            </Dropdown.CheckboxItem>
          )}
          {onHistory && !memoryLocked && (
            <>
              <Dropdown.Separator className="workspace-menu-separator" />
              <Dropdown.Sub>
                <Dropdown.SubTrigger className="workspace-menu-item">
                  <Bookmark size={16} /> Memory
                </Dropdown.SubTrigger>
                <Dropdown.Portal>
                  <Dropdown.SubContent
                    className="workspace-menu composer-tools-menu"
                    sideOffset={6}
                    collisionPadding={12}
                  >
                    <Dropdown.CheckboxItem
                      className="workspace-menu-item"
                      checked={!disableMemory}
                      onCheckedChange={(enabled) => onMemory(!enabled)}
                    >
                      Use memory{' '}
                      <Dropdown.ItemIndicator className="composer-menu-check">
                        <Check size={14} />
                      </Dropdown.ItemIndicator>
                    </Dropdown.CheckboxItem>
                    <Dropdown.CheckboxItem
                      className="workspace-menu-item"
                      disabled={disableMemory}
                      checked={searchHistory && !disableMemory}
                      onCheckedChange={onHistory}
                    >
                      Reference past chats{' '}
                      <Dropdown.ItemIndicator className="composer-menu-check">
                        <Check size={14} />
                      </Dropdown.ItemIndicator>
                    </Dropdown.CheckboxItem>
                  </Dropdown.SubContent>
                </Dropdown.Portal>
              </Dropdown.Sub>
            </>
          )}
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}
