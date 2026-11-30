import * as Menu from '@radix-ui/react-dropdown-menu';
import { ArrowRight, Check, Search } from 'lucide-react';
import { useRef, useState, type ReactElement } from 'react';
import { readModelPreferences } from '../../shared/lib/modelPreferences';
import type { ModelInfo } from '../../shared/types';
import './styles/quick-models.css';

export default function QuickModelMenu({
  trigger,
  models,
  current,
  userID,
  onSelect,
  onBrowse,
}: {
  trigger: ReactElement;
  models: ModelInfo[];
  current: string;
  userID?: string;
  onSelect: (id: string) => void;
  onBrowse: () => void;
}) {
  const browse = useRef(false);
  const [preferences, setPreferences] = useState<ReturnType<typeof readModelPreferences>>();
  const available = models.filter((model) => model.configured);
  const byID = new Map(available.map((model) => [model.id, model]));
  const choices = [
    ...new Set([current, ...(preferences?.favorites ?? []), ...(preferences?.recent ?? [])]),
  ]
    .map((id) => byID.get(id))
    .filter((entry): entry is ModelInfo => !!entry)
    .slice(0, 5);
  if (!choices.length) choices.push(...available.slice(0, 3));

  return (
    <Menu.Root
      modal={false}
      onOpenChange={(open) => {
        if (open) setPreferences(readModelPreferences(userID));
      }}
    >
      <Menu.Trigger asChild>{trigger}</Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          aria-label="Switch model"
          align="start"
          sideOffset={8}
          collisionPadding={10}
          className="quick-model-menu"
          onCloseAutoFocus={(event) => {
            if (browse.current) event.preventDefault();
            browse.current = false;
          }}
        >
          {!!choices.length && (
            <>
              <Menu.RadioGroup value={current} onValueChange={onSelect}>
                {choices.map((choice) => (
                  <Menu.RadioItem className="quick-model-choice" value={choice.id} key={choice.id}>
                    <span className="quick-model-choice-label">
                      <strong>{choice.label}</strong>
                      {(choice.providerLabel || choice.provider) && (
                        <small>{choice.providerLabel || choice.provider}</small>
                      )}
                    </span>
                    <Menu.ItemIndicator>
                      <Check size={16} />
                    </Menu.ItemIndicator>
                  </Menu.RadioItem>
                ))}
              </Menu.RadioGroup>
              <Menu.Separator className="quick-model-separator" />
            </>
          )}
          <Menu.Item
            className="quick-model-browse"
            onSelect={() => {
              browse.current = true;
              onBrowse();
            }}
          >
            <Search size={16} aria-hidden="true" />
            <span>Browse models</span>
            <ArrowRight size={16} aria-hidden="true" />
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
