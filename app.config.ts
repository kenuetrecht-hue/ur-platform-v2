// Load environment variables with proper priority (system > .env)
import "./scripts/load-env.js";
import type { ExpoConfig } from "expo/config";
import {
  STORE_APP_NAME,
  STORE_APP_SLUG,
  STORE_BUNDLE_ID,
  STORE_CONTACTS_PERMISSION,
  STORE_DEEP_LINK_SCHEME,
  STORE_MICROPHONE_PERMISSION,
  STORE_PRIVACY_POLICY_URL,
  STORE_SUPPORT_EMAIL,
  STORE_SUPPORT_URL,
  STORE_TERMS_URL,
} from "./lib/store-app-identity";

const env = {
  appName: STORE_APP_NAME,
  appSlug: STORE_APP_SLUG,
  logoUrl: "https://d2xsxph8kpxj0f.cloudfront.net/310519663606080544/gjRakAza8Qjc6WN8BcnCg4/ur-logo-hiS395soatKja2tjfXoRci.png",
  scheme: STORE_DEEP_LINK_SCHEME,
  iosBundleId: STORE_BUNDLE_ID,
  androidPackage: STORE_BUNDLE_ID,
};

const config: ExpoConfig = {
  name: env.appName,
  slug: env.appSlug,
  version: "1.0.0",
  orientation: "portrait",
  icon: "./assets/images/icon.png",
  scheme: env.scheme,
  userInterfaceStyle: "automatic",
  newArchEnabled: true,
  extra: {
    privacyPolicyUrl: STORE_PRIVACY_POLICY_URL,
    termsUrl: STORE_TERMS_URL,
    supportEmail: STORE_SUPPORT_EMAIL,
    supportUrl: STORE_SUPPORT_URL,
  },
  ios: {
    supportsTablet: true,
    usesAppleSignIn: false,
    bundleIdentifier: env.iosBundleId,
    associatedDomains: ["applinks:urplatform.llc", "applinks:www.urplatform.llc"],
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      NSCameraUsageDescription:
        "UR takes a photo of your ID and a selfie to confirm you are 18 or older.",
      NSPhotoLibraryUsageDescription:
        "UR can use a photo of your ID from this phone if the camera is not available.",
      NSMicrophoneUsageDescription: STORE_MICROPHONE_PERMISSION,
      NSContactsUsageDescription: STORE_CONTACTS_PERMISSION,
    },
  },
  android: {
    adaptiveIcon: {
      backgroundColor: "#2B51D5",
      foregroundImage: "./assets/images/android-icon-foreground.png",
      backgroundImage: "./assets/images/android-icon-background.png",
      monochromeImage: "./assets/images/android-icon-monochrome.png",
    },
    edgeToEdgeEnabled: false,
    predictiveBackGestureEnabled: false,
    package: env.androidPackage,
    permissions: [
      "POST_NOTIFICATIONS",
      "VIBRATE",
      "USE_FULL_SCREEN_INTENT",
      "WAKE_LOCK",
      "FOREGROUND_SERVICE",
      "FOREGROUND_SERVICE_PHONE_CALL",
      "RECORD_AUDIO",
      "MODIFY_AUDIO_SETTINGS",
      "CAMERA",
      "READ_MEDIA_IMAGES",
      "READ_CONTACTS",
    ],
    blockedPermissions: ["android.permission.WRITE_CONTACTS"],
    intentFilters: [
      {
        action: "VIEW",
        autoVerify: true,
        data: [
          {
            scheme: env.scheme,
            host: "*",
          },
        ],
        category: ["BROWSABLE", "DEFAULT"],
      },
      {
        action: "VIEW",
        autoVerify: true,
        data: [
          { scheme: "https", host: "urplatform.llc", pathPrefix: "/login" },
          { scheme: "https", host: "urplatform.llc", pathPrefix: "/signup" },
          { scheme: "https", host: "urplatform.llc", pathPrefix: "/call" },
          { scheme: "https", host: "www.urplatform.llc", pathPrefix: "/login" },
          { scheme: "https", host: "www.urplatform.llc", pathPrefix: "/signup" },
          { scheme: "https", host: "www.urplatform.llc", pathPrefix: "/call" },
        ],
        category: ["BROWSABLE", "DEFAULT"],
      },
    ],
  },
  web: {
    bundler: "metro",
    // SPA mode — avoids SSR/hydration breaking clicks (Pressable, forms) in dev browser.
    output: "single",
    favicon: "./assets/images/favicon.png",
    name: "UR Platform",
    shortName: "UR",
    description: "Install UR from this website — no App Store or Google Play required.",
    themeColor: "#07080d",
    backgroundColor: "#07080d",
  },
  plugins: [
    "expo-router",
    [
      "expo-camera",
      {
        cameraPermission:
          "UR uses the live camera so you can line up your ID and selfie in the yellow box.",
      },
    ],
    [
      "expo-image-picker",
      {
        cameraPermission:
          "Allow UR to take pictures of your ID and a selfie for the 18+ check.",
        photosPermission:
          "Allow UR to use a photo of your ID from this phone for the 18+ check.",
      },
    ],
    [
      "expo-notifications",
      {
        sounds: [],
        mode: "production",
      },
    ],
    "./plugins/with-incoming-call.js",
    [
      "expo-audio",
      {
        microphonePermission: STORE_MICROPHONE_PERMISSION,
      },
    ],
    [
      "expo-video",
      {
        supportsBackgroundPlayback: true,
        supportsPictureInPicture: true,
      },
    ],
    [
      "expo-splash-screen",
      {
        image: "./assets/images/splash-icon.png",
        imageWidth: 200,
        resizeMode: "contain",
        backgroundColor: "#ffffff",
        dark: {
          backgroundColor: "#000000",
        },
      },
    ],
    [
      "expo-build-properties",
      {
        android: {
          buildArchs: ["armeabi-v7a", "arm64-v8a"],
          minSdkVersion: 24,
          usesCleartextTraffic: false,
        },
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
};

export default config;
