// Load environment variables with proper priority (system > .env)
import "./scripts/load-env.js";
import type { ExpoConfig } from "expo/config";

// Bundle ID format: space.manus.<project_name_dots>.<timestamp>
// e.g., "my-app" created at 2024-01-15 10:30:45 -> "space.manus.my.app.t20240115103045"
// Bundle ID can only contain letters, numbers, and dots
// Android requires each dot-separated segment to start with a letter
const rawBundleId = "space.manus.ur.creator.platform.t20260430224643";
const bundleId =
  rawBundleId
    .replace(/[-_]/g, ".") // Replace hyphens/underscores with dots
    .replace(/[^a-zA-Z0-9.]/g, "") // Remove invalid chars
    .replace(/\.+/g, ".") // Collapse consecutive dots
    .replace(/^\.+|\.+$/g, "") // Trim leading/trailing dots
    .toLowerCase()
    .split(".")
    .map((segment) => {
      // Android requires each segment to start with a letter
      // Prefix with 'x' if segment starts with a digit
      return /^[a-zA-Z]/.test(segment) ? segment : "x" + segment;
    })
    .join(".") || "space.manus.app";
// Extract timestamp from bundle ID and prefix with "manus" for deep link scheme
// e.g., "space.manus.my.app.t20240115103045" -> "manus20240115103045"
const timestamp = bundleId.split(".").pop()?.replace(/^t/, "") ?? "";
const schemeFromBundleId = `manus${timestamp}`;

const env = {
  // App branding - update these values directly (do not use env vars)
  appName: "UR",
  appSlug: "ur-creator-platform",
  // S3 URL of the app logo - set this to the URL returned by generate_image when creating custom logo
  // Leave empty to use the default icon from assets/images/icon.png
  logoUrl: "https://d2xsxph8kpxj0f.cloudfront.net/310519663606080544/gjRakAza8Qjc6WN8BcnCg4/ur-logo-hiS395soatKja2tjfXoRci.png",
  scheme: schemeFromBundleId,
  iosBundleId: bundleId,
  androidPackage: bundleId,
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
    },
  },
  android: {
    adaptiveIcon: {
      backgroundColor: "#E6F4FE",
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
    ],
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
        microphonePermission: "Allow $(PRODUCT_NAME) to access your microphone.",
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
