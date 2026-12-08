# UR Platform — owner work notes

Written December 7, 2026. Names only. No secret values belong in this file, in chat, or in git.

Set keys later, in two places that stay in sync:

- Railway, on the website service that serves https://urplatform.llc
- The local `.env` file in this project (gitignored)

Do not put secret keys in any name that starts with `EXPO_PUBLIC_`, `NEXT_PUBLIC_`, or `VITE_`. Those are copied into the app that visitors download.

The live site is still commit `1d2a9cc`. Nothing from today’s work has been pushed.

---

## Already on this computer, not on the live site

- Welcome page restyle. Same join path: Sign up, Login, Offers, AIs, Examples, Community, Price, Download. Adults 18+. No ID photo. No selfie.
- Star & Number AI (`ai-astrology-001`). Western, Chinese, Japanese, and other astrology, plus numerology. A signed-in member can get one daily horoscope, one daily numerology reading, and one combined life-path reading. Charts are stored per person. Eight Learn lessons exist.
- Security review of the welcome redesign only. It found no tampering. The Star & Number work was added after that review.

## Asked for, not built yet

1. Make the public site a school as well as a creator site.
   - A Learn tab on the welcome page.
   - A subject home after sign-in.
   - Lesson progress saved in MySQL so a restart does not wipe it.
   - Practice steps for courses that only have lesson titles (Star & Number, Funding, Culinary, CNC, the trades).
   - A study record on Profile. Study progress, not a license.
2. Let the code builders write real programs into the member’s sandbox, and teach the lines.
   - TechBuilder: websites and apps, and other ordinary software the member asks for.
   - GameForge: video games.
   - ChainSmith: teaching blockchains. Not Bitcoin, not Ethereum, no real money.
   - Logo & Brand: original SVG logo code.
   - They must not edit urplatform.llc. They must not write malware, steal passwords, or break into systems.
   - The writing uses the same server AI key as chat (`CONTENTMATE_GEMINI_API_KEY`, or Vertex). There is no second “code key.”
3. After those two are in and you say they look right: push to GitHub `main`, which Railway deploys.
4. After the ideas are in: the key pass below. Do not start the key pass in the middle of the school and builder work.

## What already teaches, before the school front is added

Learn mode exists inside each specialist: beginner, intermediate, advanced, plus lesson, practice, certification prep, and on-the-job. Deep self-paced paths exist for TechBuilder, GameForge, ChainSmith, Math, Reading, blueprint, creative arts, and legal masters. Logo & Brand already has a creative self-paced path. Many other specialists only have a short shared topic list. Finished lessons sit in server memory and are forgotten on restart. Chat memory is already saved in MySQL.

---

## Keys for the code builders and every AI chat

These are the ones that let a specialist write and teach. One of the two setups is enough.

| Name | Needed for | If it is missing |
| --- | --- | --- |
| `CONTENTMATE_GEMINI_API_KEY` | All AI chat, Learn, and code writing. Preferred name. | AI replies stop. Builders cannot write new files. |
| `GEMINI_API_KEY` | Same job, older name. Used only if the preferred name is empty. | Same as above. |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Same job, another accepted name. | Same as above. |
| `GOOGLE_GEMINI_API_KEY` | Same job, another accepted name. | Same as above. |
| `GOOGLE_CLOUD_PROJECT` | Vertex AI instead of a Gemini key. | Needed only if you are not using a Gemini key. |
| `GOOGLE_CLOUD_LOCATION` | Vertex region. Default `us-central1`. | Not a secret. |
| `GOOGLE_APPLICATION_CREDENTIALS` | Path to the Google service-account file for Vertex. | Needed only for Vertex. |
| `GOOGLE_GEMINI_MODEL` | Which chat model. Default is already in `.env.example`. | Not a secret. |
| `GOOGLE_IMAGEN_MODEL` | Which image model. | Not a secret. |
| `GITHUB_TOKEN` | Optional. TechBuilder and GameForge can sync a sandbox project to GitHub. | Build still works. GitHub sync does not. |
| `OWNER_SITE_REPAIR_GITHUB_TOKEN` | Optional. Owner-only repair of this website. Not used by members. | Members are unaffected. |

Set `CONTENTMATE_GEMINI_API_KEY` on the Railway website service and in local `.env`. Leave the other Gemini names empty so there is one key to rotate.

---

## Keys the live site needs in order to run

| Name | Needed for | If it is missing |
| --- | --- | --- |
| `DATABASE_URL` | MySQL for accounts, chat memory, loyalty. Must start with `mysql://`. | Saves do not stick. |
| `MYSQL_DATABASE_URL` | Use this if Railway injects a Postgres `DATABASE_URL`. | Same as above. |
| `SUPABASE_URL` | Login server. | Sign-in fails. |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only Supabase admin. | Owner tools and some account fixes fail. |
| `EXPO_PUBLIC_SUPABASE_URL` | Public project URL in the app. Not a secret. | The app cannot find login. |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Public anon key. Not the service role. | The app cannot start login. |
| `JWT_SECRET` | Older session cookies. Not used to verify Supabase tokens. | Some old sessions fail. |
| `PLATFORM_OWNER_SUPABASE_ID` | Marks you as the only owner. One of these two is required. | You are treated as a normal member. |
| `PLATFORM_OWNER_EMAIL` | Same job, by email. Already the public support address in the terms. | Same as above. |
| `APP_URL` | Public site URL, `https://urplatform.llc`. | Links and callbacks can point at the wrong host. |
| `CORS_ALLOWED_ORIGINS` | Browsers allowed to call the API. | The website can be blocked from its own API. |

---

## Live video (you believe these are not on Railway yet)

Mux is the video path for this site. All five go on the Railway website service only.

| Name | Needed for |
| --- | --- |
| `MUX_TOKEN_ID` | Upload and create streams. |
| `MUX_TOKEN_SECRET` | Secret half of that token. |
| `MUX_WEBHOOK_SECRET` | Mux can tell the site when a video is ready. Webhook URL is `https://urplatform.llc/api/mux/webhook`. |
| `MUX_SIGNING_KEY_ID` | Signed playback for paid or private video. |
| `MUX_SIGNING_PRIVATE_KEY` | Secret half of the signing key. |

Until those five are set, live video will not broadcast.

A separate file, `.env.media.example`, lists an older AWS media plan. The running site’s video engine is Mux. Set the AWS names only if you later turn that media path on:

`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, `AWS_S3_MEDIA_BUCKET`, `AWS_MEDIACONVERT_ENDPOINT`, `AWS_MEDIACONVERT_ROLE_ARN`, `AWS_MEDIACONVERT_QUEUE`, `CLOUDFLARE_CDN_DOMAIN`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ZONE_ID`.

---

## Payments

| Name | Needed for | If it is missing |
| --- | --- | --- |
| `STRIPE_SECRET_KEY` | Charges, subscriptions, creator Connect payouts. Server only. | Live checkout cannot charge. Local dev still simulates checkout. |
| `STRIPE_WEBHOOK_SECRET` | Stripe tells the site a payment finished. Must be the webhook signing secret. | Live checkout will not complete. |
| `STRIPE_PUBLISHABLE_KEY` | Public half. Safe in the browser. | Card form cannot open. |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | Same public half, older name. Prefer `STRIPE_PUBLISHABLE_KEY`. | Optional duplicate. |

Creator bank payouts use the same Stripe secret. No extra Stripe key.

`UPHOLD_CLIENT_ID` and `UPHOLD_REDIRECT_URI` are for a crypto payout link. The code does not read an Uphold client secret yet. Leave Uphold until Stripe is done.

---

## Calls, bots, and phone alerts

| Name | Needed for |
| --- | --- |
| `EXPO_PUBLIC_TURNSTILE_SITE_KEY` | Bot check widget. Public. |
| `TURNSTILE_SITE_KEY` | Same site key on the server if the public one is empty. |
| `TURNSTILE_SECRET_KEY` | Server check that the widget was really passed. |
| `CLOUDFLARE_TURN_KEY_ID` | Hosted TURN for video calls. Use this pair or the coturn pair, not both. |
| `CLOUDFLARE_TURN_API_TOKEN` | Secret for that TURN key. Also accepted as `CLOUDFLARE_TURN_KEY_API_TOKEN`. |
| `TURN_URLS` | Self-hosted coturn addresses, if you are not using Cloudflare TURN. |
| `TURN_AUTH_SECRET` | Shared secret for coturn. |
| `TURN_USERNAME` | Coturn username, only if you are not using `TURN_AUTH_SECRET`. |
| `TURN_PASSWORD` | Coturn password. Also accepted as `TURN_CREDENTIAL`. |
| `WEB_PUSH_VAPID_PUBLIC_KEY` | Browser call alerts. Public half. |
| `WEB_PUSH_VAPID_PRIVATE_KEY` | Secret half. Never send this to the app. |
| `ELEVENLABS_API_KEY` | Spoken voice for specialists. |
| `AZURE_TTS_KEY` | Backup spoken voice. |
| `AZURE_TTS_REGION` | Region for that Azure voice. Not a secret by itself. |

---

## Social posting, merch, and affiliate tags

Do not set `AYRSHARE_PROFILE_KEY` until an Ayrshare Business plan exists. The personal Ayrshare key is the one to set first.

| Name | Needed for |
| --- | --- |
| `AYRSHARE_API_KEY` | Post to social networks. |
| `AYRSHARE_PROFILE_KEY` | Business-plan profiles. Leave empty for now. |
| `BUFFER_ACCESS_TOKEN` | Buffer posting. |
| `BUFFER_ORGANIZATION_ID` | Buffer organization, if the token has more than one. |
| `BUFFER_FACEBOOK_PROFILE_ID` | Which Buffer channel is Facebook. |
| `BUFFER_INSTAGRAM_PROFILE_ID` | Instagram. |
| `BUFFER_TWITTER_PROFILE_ID` | X / Twitter. |
| `BUFFER_LINKEDIN_PROFILE_ID` | LinkedIn. |
| `BUFFER_TIKTOK_PROFILE_ID` | TikTok. |
| `BUFFER_YOUTUBE_PROFILE_ID` | YouTube. |
| `SOCIAL_ROUTE_FACEBOOK` | If both Ayrshare and Buffer are set: `ayrshare` or `buffer`. One per network. |
| `SOCIAL_ROUTE_INSTAGRAM` | Same choice. |
| `SOCIAL_ROUTE_TWITTER` | Same choice. |
| `SOCIAL_ROUTE_LINKEDIN` | Same choice. |
| `SOCIAL_ROUTE_TIKTOK` | Same choice. |
| `SOCIAL_ROUTE_YOUTUBE` | Same choice. |
| `PRINTFUL_API_KEY` | Printful merch. |
| `PRINTFUL_STORE_ID` | Which Printful store. |
| `PRINTIFY_API_TOKEN` | Printify merch. |
| `PRINTIFY_SHOP_ID` | Which Printify shop. |
| `CJ_DROPSHIPPING_API_KEY` | CJ Dropshipping. |
| `AMAZON_ASSOCIATE_TAG` | Amazon affiliate links. |
| `WALMART_TRACKING_ID` | Walmart affiliate links. |

---

## Optional or not a member feature

| Name | Needed for |
| --- | --- |
| `ZILLOW_API_KEY` | Real-estate listing lookups. The site runs without it. |
| `BUILT_IN_FORGE_API_KEY` | Old Manus Forge helper. Chat does not use it. |
| `BUILT_IN_FORGE_API_URL` | Old Forge address. |
| `OWNER_AUDIT_BACKUP_DIR` | Folder for your audit archive. Not a key. |
| `OWNER_OPEN_ID` | Old Manus owner id. |
| `VITE_APP_ID` | Old OAuth app id. |
| `OAUTH_SERVER_URL` | Old OAuth server. |
| `EXPO_PUBLIC_OAUTH_PORTAL_URL` | Old OAuth. Public. |
| `EXPO_PUBLIC_OAUTH_SERVER_URL` | Old OAuth. Public. |
| `EXPO_PUBLIC_APP_ID` | Old OAuth. Public. |
| `DEV_SKIP_AGE_KYC` | Local only. Ignored on Railway. |
| `EXPO_PUBLIC_LAUNCH_DATE` | Contest clock. Not a secret. |
| `EXPO_PUBLIC_API_BASE_URL` | Where the app calls the API. Not a secret. |
| `EXPO_PUBLIC_APP_URL` | Public site URL in the app. Not a secret. |
| `EXPO_PUBLIC_ANDROID_APK_URL` | Optional Android installer file. Not a secret. |
| `FORGE_SESSION_TTL_MINUTES` | How long a build workspace lives. Not a secret. |

---

## When the key pass starts

1. Railway website service and local `.env`, same names, new values. Do not paste values into chat.
2. First: database, Supabase, owner email or owner id, JWT secret, and `CONTENTMATE_GEMINI_API_KEY`.
3. Then the five Mux names, or live video stays off.
4. Then Stripe secret, publishable key, and webhook secret.
5. Then Turnstile, call TURN, web-push, and ElevenLabs if voice and calls should work.
6. Then merch, affiliate tags, and social posting. Leave `AYRSHARE_PROFILE_KEY` empty.
7. Restart the local API after `.env` changes. Redeploy Railway after Railway variable changes. A computer `.env` is not copied to the live server.

---

## Market check — December 7, 2026

The ten abilities from this check are now in the local code. They are not on the live site until a push.

- Search runs for how-to and stale facts, and a research request pulls several sources.
- Profile shows memories to delete, reminders, and a study record.
- Learn is a welcome tab and a /learn page.
- Lesson progress is written to MySQL when the database is up.
- Builders save the files the specialist writes, and Logo & Brand has a Build sandbox.
- 3D Designer, Musician, and the jobsite trades can request a diagram.
- CSV spreadsheets can be attached.
- Voice chat can keep listening after the specialist speaks.

Leave out for now: a member's email or Drive, and letting an AI operate their computer.

When a safety report is queued for the authorities, set SAFETY_SEAL_KEY, NCMEC_ESP_REPORT_URL, and NCMEC_ESP_API_KEY on the website service later. Names only. The owner list never includes the content label, and nothing in the product opens the sealed file.

Compared with OpenAI’s ChatGPT capabilities page, Claude and Gemini product docs, and course platforms Circle, Podia, FreshLearn, and Skool. A project is the sandbox folder named for that build (My website, My app, My game, My chain, My logo, My software). Practice questions are the quiz. The study line on Profile is not a license.
