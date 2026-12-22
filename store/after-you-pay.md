# After Apple and Google store fees are paid

The store apps are prepared in this repo. They are not submitted. Store sign-in stays off.

Fees already written in this repo:

- Apple Developer: $99 per year
- Google Play: $25 one time

Do not paste keys, certificates, or account passwords into chat or git.

## Apple

1. Pay the Apple Developer Program fee ($99 per year) as UR Platform LLC if Apple allows the company enrollment, or as the owner if Apple requires a person.
2. Finish Apple's identity check.
3. Open App Store Connect and create the app **UR Platform** with bundle id `llc.urplatform.app`.
4. Use the listing copy in `store/apple-listing.md`.
5. Privacy policy URL: https://urplatform.llc/privacy
6. Support URL: https://urplatform.llc
7. Age rating: 18+.
8. Sign in to Expo with a free Expo account, then run `eas init` if the project is not linked yet. Do not invent an EAS project id before that.
9. Let EAS create the Apple certificates after the paid account exists. Do not invent certificates.
10. Build with `eas build --platform ios --profile production`.
11. Submit only after Kenneth says to submit. Then App Store Connect review.

## Google

1. Pay the Google Play Console fee ($25 one time).
2. Finish Google's identity check.
3. Create the app **UR Platform** with package `llc.urplatform.app`.
4. Use the listing copy in `store/google-listing.md`.
5. Privacy policy URL: https://urplatform.llc/privacy
6. Complete the content rating questionnaire. This is an 18+ app.
7. Complete the Data safety form. Contacts are read only after the person taps Find people from phone contacts. Only emails are used to match UR members. The person chooses who to invite. The other person must accept.
8. Create a Play service account later for `eas submit`. Save that file locally. Do not commit it.
9. Build with `eas build --platform android --profile production`.
10. Start on the internal testing track. Submit to production only after Kenneth says to submit.

## Still off until the paid accounts exist

- `STORE_SIGN_IN_ENABLED` stays `false`.
- Google, Apple, and Samsung sign-in buttons stay hidden.
- Do not submit to the Apple or Google stores from this preparation.
