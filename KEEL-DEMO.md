# Keel demo and store review

## Run the demo

Run `npm ci` and `npm run dev -- --host 127.0.0.1`. Open [the guest demo](http://127.0.0.1:3000/?demo=1). Use a fictional test name for the browser consent form. Enable AI Clinical Analysis to try the local coach. Product Analytics is optional.

The demo disconnects the Supabase client. It stores each character’s plan, intake, calendar, logged items, order summaries and subscription schedules in session storage for the current day. A new tab with an independent session starts clean. The cart clears on persona change or refresh. Demo characters share the browser's consent choices. The last 200 consented shopping events per character stay in the tab until reset or closed. No patient information, payment credentials or real addresses belong here.

## What to show

1. Alex’s sample day includes a meeting at lunch and an evening ride. Ask Keel about the calendar. Add a task and ask again. Removing the noon meeting removes the lunch reminder.
2. Review AM, Midday and PM packs. Each represents one test unit of the listed products at sample catalog prices. No supplier has confirmed formulation, co-packaging, servings, shelf life or retail price. Log one product to see 33% and the logged item on Profile.
3. Use Sarah to demonstrate missing facts. Choose Sleep Optimization to change the plan and next optional question. Select Off in Devices & reports. No device sample should appear in the next chat summary. David demonstrates a travel schedule.
4. With Product Analytics enabled, open or add a product. Review the interest explanation in Marketplace. Reset the signals in Privacy & Consent. Shopping signals affect sorting only. No external browsing history, bank records, ad pixels or model training are needed.
5. Orders appear in Profile after simulated payment. Reorder uses current prices and restores quantities as a one-time purchase. Review auto-delivery separately.

## Browser checks performed

| Workflow | Observed result |
| --- | --- |
| Three packs | $30 + $28 + $25 = $83 before shipping and tax. Fresh production preview showed $99.84 at checkout and in chat. |
| Two AM units with 15% auto-delivery discount, one Midday, one PM | $104 subtotal and $112.58 total before promo |
| LONGEVITY20 on that cart | $90.06 simulated total, invalid ZIP rejected, cart emptied after confirmation, four units restored by reorder |
| 390 × 844 Chrome emulation | One of three logged, $78.50 subtotal with AM discount, $94.97 after sample tax and shipping |
| Subscription | Paused, resumed, skipped Jan 18 to Feb 17, changed cadence to 45 days and cancelled |
| Shopper controls | One activity event erased, restricted products had no direct purchase button, quick checkout added one item |
| Calendar and chat | Added and deleted an event, checked agenda, DNA note and order answer |
| Identity | Switching to Sarah showed an empty cart and no Alex orders. Missing labs were reported as missing |

## Before taking real orders

1. Rotate the legacy guest password, revoke outstanding sessions, retire any shared identity and review access to its records. Removing source defaults leaves old copies in Git history. Verify account isolation and consent enforcement on the server.
2. Establish signed-off formulas, ingredient exclusions, claims, product IDs, supplier SKUs, pack sizes, real inventory, costs, prices, taxes and shipping. Validate evidence and remove unsupported catalog and organ-model claims before public use.
3. Price carts on the server and record an immutable order snapshot. Use a payment provider in sandbox first. Verify signed events, duplicate delivery, payment failure and refund handling. See [Stripe fulfillment guidance](https://docs.stripe.com/checkout/fulfillment).
4. Keep physical order submission disabled until payment and product mapping are verified. Test supplier acceptance, rejection, retries, tracking, cancellation and refunds in a sandbox. Validate recurring billing separately. No live supplier or billing test ran here.
5. Test signed-in Supabase persistence and row isolation, loyalty accounting, checkout failures and subscription changes with isolated test accounts. Add automated regression coverage. The initial repository has no npm test script. Android exploration requires an authorized device and a configured ARTEMIS provider.
6. Validate WHOOP and Oura authorization, consent withdrawal, timestamps, units and stale data. Confirm source documents before relying on labs or genetic results. Keep clinical review separate from sales. See [FDA guidance on direct-to-consumer tests](https://www.fda.gov/medical-devices/in-vitro-diagnostics/direct-consumer-tests) and [NIH information on performance supplements](https://ods.od.nih.gov/factsheets/ExerciseAndAthleticPerformance-Consumer/).
7. The separate local VoiceLayer service on port 8790 was unavailable for config and weather. Verify spoken input and playback on target devices. The guest text coach is rule-based. Live model responses, long-term memory and wearable imports were not verified. No model weights were changed.

## Portrait assets

Fictional demo characters use local copies of stock portraits from Unsplash. The people pictured have no relationship to the sample records or products. [Alex](https://images.unsplash.com/photo-1500648767791-00dcc994a43e) · [Sarah](https://images.unsplash.com/photo-1573496359142-b8d87734a5a2) · [David](https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d). Replace with approved brand assets before commercial release.
