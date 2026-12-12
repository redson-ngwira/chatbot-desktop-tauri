import { browserSettingStorage, readSetting } from './storedSetting.ts';

export const AUTO_OPEN_DEV_PREVIEW = 'browser.autoOpenDevPreview';
export const DEFAULT_AGENT_MODEL_ID = 'agents.defaultModelId';

export function getDefaultAgentModel(): string {
  return readSetting(browserSettingStorage(), DEFAULT_AGENT_MODEL_ID, '');
}

export const COORDINATOR_EFFORT = 'models.effort';

export function getCoordinatorEffort(): string {
  return readSetting(browserSettingStorage(), COORDINATOR_EFFORT, '');
}
