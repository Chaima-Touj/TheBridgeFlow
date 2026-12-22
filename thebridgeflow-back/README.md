# WhatsApp Cloud API

The backend sends opted-in news announcements using Meta's official WhatsApp Cloud API. It never uses an unofficial WhatsApp client.

## Environment

Set `WA_PHONE_NUMBER_ID`, `WA_WABA_ID`, `WA_TOKEN`, `WA_VERIFY_TOKEN`, `WA_APP_SECRET`, and `WA_API_VERSION` in the backend deployment environment. Do not commit credentials. `WA_TOKEN` must be a permanent System User token. `WA_VERIFY_TOKEN` is a private value chosen for webhook verification. Keep `WA_SEND_ENABLED=false` until Meta approves the template and the live setup is verified; change it to `true` only when real sending is intended.

The approved French message template must be named `actualite_9antra` and contain two body text parameters (article title and absolute URL). Add the quick-reply opt-out button **« Arreter les messages »** in Meta; button replies and STOP/ARRET/ARRÊT text replies opt the sender out.

In the admin news list, staff can select specific recipients for an article. Only verified, active students with a valid Tunisian number and current WhatsApp consent can be selected; opted-out students and students who already have a message for that article are excluded. This uses the same Cloud API template and queue as automatic campaigns.

## Meta webhook

Set the callback URL to `https://9antra.tn/webhooks/whatsapp`, subscribe to the `messages` field, and enter the same `WA_VERIFY_TOKEN`. The frontend nginx proxies this endpoint to the backend without parsing the request body; the backend validates `X-Hub-Signature-256` with `WA_APP_SECRET`.

## Consent migration and local testing

Run `npm run migrate:whatsapp-consent` from this directory after configuring the backend database. It initializes missing consent fields as unchecked and removes the legacy manual-only preference; existing new-schema opt-ins are preserved if the migration is rerun. Students must explicitly consent again in their profile or during registration. Do not run this migration against production without the intended approval and backup.

Run `npm test` to validate phone normalization, template construction, webhook signature and processing, and the API request using an injected mock `fetch`. Tests do not make real Meta requests. The admin preview uses an estimate of USD 0.0225 per recipient; actual Meta pricing may vary.
