import AgentUsage from '../../../../../packages/chat-ui/src/features/settings/components/AgentUsage';
import { GroupCard } from '../controls.tsx';

export default function PlanUsageSection() {
  return <GroupCard label="Plan & Usage"><AgentUsage /></GroupCard>;
}
