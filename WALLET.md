# Shared Context Tokens

Payments, plans, balances, holds and the ledger live in ConteXtube (contextube.ai, `/api/billing/*`, see its docs/billing.md). Studio owns account identity, email verification, each service's payment choice (Context Tokens or a personal key), encrypted provider settings and the managed AI calls. Studio signs every billing request with a key derived from CONTEXTUBE_PUBLISH_KEY (or CT_BILLING_SECRET if set on both sides), and sends only the Studio user id and whether the email is verified. Stripe keys are not used by Studio. Contextube opens the Studio wallet as a separate window. Both sides verify the sender origin and window. Studio asks before calling a provider. Only draft text and evidence return to Entry. Each call accepts a single page.

## Configuration

- Studio: CONTEXTUBE_URL (default https://contextube.ai) and CONTEXTUBE_PUBLISH_KEY, matching the `studio:` entry in ConteXtube's PUBLISH_KEYS. Set CT_OPENAI_KEY and CT_MODEL=gpt-5.4-mini to enable managed text; CT_IMAGE_MODEL enables managed images with the same key. Leave a model unset to disable that service.
- ConteXtube: CT_STRIPE_KEY, CT_WEBHOOK_SECRET and, for live payments in production, CT_LIVE_PAYMENTS=enabled. The Stripe webhook is https://contextube.ai/api/billing/webhook.
- Studio's old ct_wallet balance columns, ct_ledger and ct_holds are retired but kept. Only ct_wallet.prefs is still read.
- In ConteXtube, use CT_STRIPE_KEY with a test key and CT_WEBHOOK_SECRET outside production. Keep test data and production balances in separate databases. Configure the Stripe customer portal for cancellation at period end, without plan switching, discounts or prorations. Configure the webhook endpoint https://contextube.ai/api/billing/webhook for payment_intent.succeeded, invoice.paid, customer.subscription.deleted, charge.refunded and charge.dispute.created. Use the API version matching the installed SDK. Refunds and disputes pause spending for manual reconciliation. No payment is granted from a browser redirect.
- Production checkout requires VERCEL_ENV=production, a live key, the matching webhook secret and CT_LIVE_PAYMENTS=enabled. Keep live payments off during validation. Subscription tiers currently grant monthly CT only. Project quotas, team sharing and scheduled sync are separate work.
- Disable new purchases before disabling webhooks. Reconcile outstanding Stripe transactions before rotating secrets. Do not drop the ledger during rollback.

## Acceptance checks

Run npm ci, npm test and npx tsc --noEmit. Use a test customer and sandbox checkout to confirm duplicate event delivery, one top-up, one renewal, cancellation and refund review. Verify that providers are configured before selling credits. Compare personal and managed requests in chat, images and Entry. Confirm only managed calls deduct CT and declining an Entry suggestion preserves existing drafts. Check the selected provider and its charges before enabling live traffic.
