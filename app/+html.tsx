import { ScrollViewStyleReset } from "expo-router/html";
import type { PropsWithChildren } from "react";
import { passwordRecoveryBootstrapScript } from "@/lib/password-recovery-url";

export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover, interactive-widget=resizes-content"
        />
        <title>UR | One website, one app, one login</title>
        <meta
          name="description"
          content="UR is one website and one app for adults 18+. Login once. Every specialist is here. Install it from your browser. No app store needed."
        />
        <meta property="og:title" content="UR | One website, one app, one login" />
        <meta
          property="og:description"
          content="One website and one app for adults 18+. Login once. Every specialist is here. Installs from your browser."
        />
        <meta property="og:type" content="website" />
        <meta property="og:url" content="https://urplatform.llc/" />
        <meta name="theme-color" content="#07080d" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="UR" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <link rel="manifest" href="/manifest.webmanifest" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <ScrollViewStyleReset />
        <script dangerouslySetInnerHTML={{ __html: passwordRecoveryBootstrapScript() }} />
      </head>
      <body style={{ backgroundColor: "#07080d", margin: 0 }}>{children}</body>
    </html>
  );
}
