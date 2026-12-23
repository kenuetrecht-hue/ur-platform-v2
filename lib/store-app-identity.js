/**
 * Store listing identity for the iPhone and Android apps.
 * Expo reads app.config.ts with Node require, which loads this JavaScript file.
 * Deep links keep the existing scheme so current login and handoff links still open.
 */

const STORE_APP_NAME = "UR Platform";
const STORE_APP_SLUG = "ur-creator-platform";
const STORE_BUNDLE_ID = "llc.urplatform.app";
const STORE_DEEP_LINK_SCHEME = "manus20260430224643";
const STORE_PRIVACY_POLICY_URL = "https://urplatform.llc/privacy";
const STORE_TERMS_URL = "https://urplatform.llc/terms";
const STORE_SUPPORT_EMAIL = "ken.uetrecht.ur@gmail.com";
const STORE_SUPPORT_URL = "https://urplatform.llc";

/** Fees already written in this repo for the owner go-live list. */
const APPLE_DEVELOPER_FEE = "$99 per year";
const GOOGLE_PLAY_DEVELOPER_FEE = "$25 one time";

const STORE_CONTACTS_PERMISSION =
  "UR Platform asks for contacts only when you tap Find people from phone contacts. Only email addresses are used to match people who already have a UR account. You choose who to invite. They must accept.";

const STORE_MICROPHONE_PERMISSION =
  "UR Platform uses the microphone for voice and video calls you start.";

module.exports = {
  STORE_APP_NAME,
  STORE_APP_SLUG,
  STORE_BUNDLE_ID,
  STORE_DEEP_LINK_SCHEME,
  STORE_PRIVACY_POLICY_URL,
  STORE_TERMS_URL,
  STORE_SUPPORT_EMAIL,
  STORE_SUPPORT_URL,
  APPLE_DEVELOPER_FEE,
  GOOGLE_PLAY_DEVELOPER_FEE,
  STORE_CONTACTS_PERMISSION,
  STORE_MICROPHONE_PERMISSION,
};
