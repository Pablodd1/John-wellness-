# Keel release handoff

Base revision 6db1646. Deployments follow pushes to main. Use the public /?demo=1 link for fictional data only. Keep live payments and supplier forwarding disabled.

## Demo rehearsal

1. Start a fresh browser session. Enter demo as Alex. Expect sample WHOOP sleep 6.2 h, HRV 45 ms, resting heart rate 52 and an easy 45-minute ride. Regular member entry retains the policy acknowledgment.
2. Open Ask Keel. Use Test voice at 1.2× and 1.0×. Ask what is in the midday pack. The starter is creatine. Log it under My Regimen. The top packs reflect current inventory. The lower section drafts new sample pouches.
3. Add the drafts and picks. Alex should have three sample pouches and one separate product, $103 subtotal, free shipping, $8.50 estimated tax and $111.50 simulated total. Use the prefilled fictional address. Verify the receipt, empty cart, updated checkboxes and order history. Reorder and verify four lines. Reload to reset the fictional session.
4. A physical-device tester still needs to exercise mic permission granted and denied, a real spoken command, stop, retry, and audio routing on the presentation laptop, Android Chrome and iPhone Safari. Do not claim voice recognition based on an MP3 or a text command.

## Engineering changes

- src/lib/packGen.ts keeps every pack at five ingredients, as the owner set it: the picks the profile earned come first, then general picks for the same time of day, each labelled "a general pick". Nothing is borrowed from another time, and an allergy removes its ingredient while a same-time general pick takes its place (the sprint fixture yields 5/5/5, also with fish, caffeine and milk sensitivities on file). No automatic omega-3 or CoQ10 extra when that ingredient is already included.
- src/lib/plan.ts applies text-based fish/seafood, stimulant/caffeine and milk/whey exclusions across the draft and shopping paths. These limited rules cannot certify a formulation. Catalog ingredient metadata, cross-contact checks, clinician review and server-side validation remain necessary before real sales.
- src/lib/keel.ts, cart and order history check current availability on reorders. Demo purchases replace the corresponding fictional starter. Member inventory is preserved. Two existing test expectations changed for slot counts and extra products.
- FirstRunConsent shows a session welcome only for explicit unsigned fictional demo entry. No signature or consent is generated. Optional data use stays under Privacy & Consent.
- scripts/jev-audit.mjs expects 401 on anonymous coach, briefing, connect and supplier GET requests. Status, reachability and latency determine alerts. TypeSafe triages failing routes only, using named questions and the provider default. An expected HTTP guard proves neither authenticated operation nor fulfillment.

## Release gates

Run npm ci, npm test, npm run lint, npm run build and node scripts/jev-audit.mjs. Confirm GitHub Actions after production promotion, then repeat the walkthrough on the alias. For rollback revert the release commits in reverse order on a fresh branch and redeploy the reviewed revision. No database migration was shipped by this change.

Before real-member rollout verify deployed migrations 0012 through 0014 and test two isolated accounts, consent withdrawal, data export, actual deletion handling, password recovery and persisted regimen replacement. Validate WHOOP authorization, refresh, readings and disconnect with an authorized account. Oura remains file import. Check alert delivery to the operations owner. Add regression coverage for fish exclusions on extras and reorders, member allergy changes with a populated cart, and quantity and time-slot consistency after repurchase.

Before paid orders require verified formulation and stock, authoritative server pricing, sandbox payment and refund reconciliation, supplier acceptance, fulfillment status and cancellation. The demo has no real charge, shipment or recurring billing.
