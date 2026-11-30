import type { LucideIcon } from 'lucide-react';
import type { SkillUse } from '../../../../shared/types';
export interface CommandEntry {
  id: string;
  name: string;
  label: string;
  description: string;
  group: string;
  icon: LucideIcon;
  keywords?: string;
  selected?: boolean;
  children?: CommandEntry[];
  keepFocus?: boolean;
  prefix?: string;
  choose?: () => boolean | void;
}
export interface CommandContext {
  plugins?: {
    id: string;
    slug: string;
    name: string;
    description: string;
    skills: { name: string; description: string }[];
  }[];
  onSelectPlugin?: (id: string) => boolean;
  onPlugins?: () => void;
  skills: (SkillUse & { description: string; enabled: boolean })[];
  selectedSkills: SkillUse[];
  skillsLoading: boolean;
  skillsError: string;
  onSelectSkill: (skill: SkillUse) => boolean;
  models: { id: string; label: string; configured: boolean; vision?: boolean }[];
  model: string;
  onModel: (model: string) => void;
  onProjects: () => void;
  projects?: { id: string; name: string }[];
  projectId?: string;
  onProject?: (id: string) => void;
  onSettings: () => void;
  canGenerateFiles: boolean;
}
