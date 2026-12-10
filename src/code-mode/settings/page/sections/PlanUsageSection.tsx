import EmptySection from './EmptySection.tsx';

/**
 * Plan & Usage: there is no usage endpoint and no billing/upgrade
 * flow in this build (free-tier only), so neither a usage meter nor
 * a premium-upgrade card may render — both would be fixture numbers
 * and a checkout that does not exist. Honest placeholder.
 */
export default function PlanUsageSection() {
  return <EmptySection label="Plan & Usage" />;
}
