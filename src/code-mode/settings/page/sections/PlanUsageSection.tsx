import { CircleDashed } from 'lucide-react';
import { Button } from '../../../ui/index.ts';
import './planUsage.css';

/**
 * Plan & Usage (screenshot 00_14_42): included-usage meter beside the
 * premium upsell card. The premium card is preview furniture only —
 * its button is disabled rather than linking to a checkout that does
 * not exist in this build.
 */
export default function PlanUsageSection() {
  return (
    <div className="cm-usage-cards">
      <div className="cm-usage-card">
        <div className="cm-usage-card-head">
          <span>Included Usage</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <CircleDashed size={13} aria-hidden="true" style={{ color: 'var(--cm-faint)' }} />
            52%
          </span>
        </div>
        <div className="cm-usage-bar" role="progressbar" aria-valuenow={52} aria-valuemin={0} aria-valuemax={100} aria-label="Included usage 52%">
          <div className="cm-usage-bar-fill" style={{ width: '52%' }} />
        </div>
        <p className="cm-usage-card-sub">Resets Jan 7, 2027</p>
      </div>
      <div className="cm-usage-card">
        <div className="cm-usage-card-head">
          <span>Premium</span>
        </div>
        <p className="cm-usage-card-sub" style={{ marginBottom: 12 }}>
          More coding usage with a paid plan.
        </p>
        <Button
          variant="outline"
          size="sm"
          aria-disabled="true"
          title="Upgrades aren't available in this preview"
          onClick={(event) => event.preventDefault()}
        >
          Upgrade to Premium
        </Button>
      </div>
    </div>
  );
}
