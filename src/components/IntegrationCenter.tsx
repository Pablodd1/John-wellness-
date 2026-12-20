import type { UserProfile } from '../types';
import { planFor } from '../lib/plan';
import { useConsent } from '../lib/consent';

export function IntegrationCenter({ user, onChange }: {
  user: UserProfile;
  onChange: (fields: Partial<UserProfile>) => void;
}) {
  const { isGranted } = useConsent();
  const plan = planFor(user);
  return (
    <section aria-label="Data sources" className="grid md:grid-cols-2 gap-4 text-sm">
      <div className="rounded-xl border border-stone-200 p-5 space-y-3">
        <h3 className="font-bold">WHOOP &amp; Oura Ring</h3>
        <p>Live sync is unavailable. Provider authorization and data import are pending.</p>
        {user.demo ? <>
          <p>Select a source to preview the same fictional readings in your plan and chat.</p>
          <div className="flex gap-2 flex-wrap">
            {(['WHOOP', 'Oura Ring', 'Off'] as const).map(device =>
              <button key={device} aria-pressed={user.device === device}
                onClick={() => onChange({ device })}
                className="min-h-11 rounded-lg border px-4 aria-pressed:bg-black aria-pressed:text-white">{device}</button>)}
          </div>
          <p role="status">{plan.readings || 'Wearable preview off'}</p>
        </> : <p>Wearable consent is {isGranted('wearable_sync') ? 'on' : 'off'}.</p>}
      </div>
      <div className="rounded-xl border border-stone-200 p-5 space-y-3">
        <h3 className="font-bold">Blood panel</h3>
        <p>{plan.labSummary || 'No results. Add values in Intake if you choose.'}</p>
        <h3 className="font-bold">DNA report</h3>
        <p>{user.geneticsNote || 'No report provided'}</p>
        <p>Review genetic findings with a qualified professional before changing a regimen.</p>
      </div>
    </section>
  );
}
