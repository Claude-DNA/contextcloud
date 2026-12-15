# Shared Context Tokens

Studio owns account identity, encrypted provider settings, the ledger and payment processing. Contextube opens the Studio wallet as a separate window. Both sides verify the sender origin and window. Studio asks before calling a provider. Only draft text and evidence return to Entry. Each call accepts a single page. Use the production Contextube origin for this handoff. A sign-in provider that severs the opener may require reopening the window once signed in.

## Configuration

- Use a dedicated preview database with the existing Studio authentication configuration. The existing migration runner applies version 11. No backfill is needed. Users with verified email get 1,000 welcome CT once and 500 monthly CT at first access. Unverified accounts retain personal-key access.
- Set CT_OPENAI_KEY and CT_MODEL=gpt-5.4-mini on the Studio server to enable managed text. CT_IMAGE_MODEL enables managed image generation with the same key. Leave either model unset to disable that service. Use only trusted provider base URLs. Existing provider keys and settings remain the default. Wallet preferences opt into managed use for each service, including authorized Studio API requests. Managed chat buffers output to settle actual usage. Managed calls reserve up to 350 CT for text or 250 CT for an image. Failed provider calls release the reservation. Abandoned holds expire after 30 minutes on the next wallet transaction.
- Use CT_STRIPE_KEY with a test key and CT_WEBHOOK_SECRET outside production. Keep test data and production balances in separate databases. Configure the Stripe customer portal for cancellation at period end, without plan switching, discounts or prorations. Configure the webhook endpoint /api/wallet/webhook for payment_intent.succeeded, invoice.paid, customer.subscription.deleted, charge.refunded and charge.dispute.created. Use the API version matching the installed SDK. Refunds and disputes pause spending for manual reconciliation. No payment is granted from a browser redirect.
- Production checkout requires VERCEL_ENV=production, a live key, the matching webhook secret and CT_LIVE_PAYMENTS=enabled. Keep live payments off during validation. Subscription tiers currently grant monthly CT only. Project quotas, team sharing and scheduled sync are separate work.
- Disable new purchases before disabling webhooks. Reconcile outstanding Stripe transactions before rotating secrets. Do not drop the ledger during rollback.

## Acceptance checks

Run npm ci, npm test and npx tsc --noEmit. Use a test customer and sandbox checkout to confirm duplicate event delivery, one top-up, one renewal, cancellation and refund review. Verify that providers are configured before selling credits. Compare personal and managed requests in chat, images and Entry. Confirm only managed calls deduct CT and declining an Entry suggestion preserves existing drafts. Check the selected provider and its charges before enabling live traffic.
