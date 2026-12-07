import { useState } from "react";
import {
  ScrollView,
  View,
  Text,
  StyleSheet,
  Platform,
  Pressable,
} from "react-native";
import { Link, Redirect } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "@/lib/auth-context";
import { AFTER_ID_PASS_HREF, JOIN_ACCOUNT_HREF } from "@/lib/after-sign-in";
import { FinishAccountAfterIdPass } from "@/components/finish-account-after-id-pass";
import { useTypewriter } from "@/hooks/use-typewriter";
import { useStableWindowWidth } from "@/hooks/use-stable-window-width";
import { LANDING_THEME as T } from "@/lib/landing-theme";
import { LANDING_PLATFORM_UNITY_LINE } from "@/lib/landing-platform-copy";
import { LandingWhatWeOffer } from "@/components/landing/landing-what-we-offer";
import { LandingWebglBackdrop } from "@/components/landing/landing-webgl-backdrop";
import { LandingBentoGrid } from "@/components/landing/landing-bento-grid";
import { LandingDemoChat } from "@/components/landing/landing-demo-chat";
import { LandingTownHallCarousel } from "@/components/landing/landing-town-hall-carousel";
import { LandingSocialProof } from "@/components/landing/landing-social-proof";
import { LandingCheckoutCta } from "@/components/landing/landing-checkout-cta";
import { LandingDeviceDownloadLinks } from "@/components/landing/landing-app-download-link";
import { LandingPromoBanner } from "@/components/landing/landing-promo-banner";
import { LandingAiCategoryHub } from "@/components/landing/landing-ai-category-hub";
import { LANDING_DEMO_CREATOR_IDS } from "@/lib/landing-demo-policy";
import { LANDING_SPECIALIST_COUNT_LABEL } from "@/lib/landing-checkout-pricing";
import { PLATFORM_DISCLOSURE_SHORT } from "@/lib/platform-disclosure-copy";
import { PUBLIC_LEGAL_NAV } from "@/lib/public-legal-routes";
import { HomepageSignIn } from "@/components/homepage-sign-in";
import { DATA_NOT_SOLD } from "@/lib/signup-step-copy";
import { schoolSubjects } from "@/lib/school-catalog";
import { PLATFORM_FEE_PERCENT } from "@/lib/launch-promotion-config";
import {
  TERMS_BILLING_ENTITY,
  TERMS_HOME_STATE,
  TERMS_SUPPORT_EMAIL,
} from "@/lib/platform-terms-of-use";

const HEADLINE = "Join UR. One website, one app, one login.";

const DEFAULT_DEMO_CREATOR = LANDING_DEMO_CREATOR_IDS[0];

const LANDING_PAGE_TABS = [
  { id: "signup", label: "Sign up" },
  { id: "login", label: "Login" },
  { id: "offers", label: "Offers" },
  { id: "ais", label: "AIs" },
  { id: "learn", label: "Learn" },
  { id: "examples", label: "Examples" },
  { id: "community", label: "Community" },
  { id: "price", label: "Price" },
  { id: "download", label: "Download" },
] as const;

type LandingPageTabId = (typeof LANDING_PAGE_TABS)[number]["id"];

const BENEFITS = [
  {
    title: "One login for every specialist",
    body: "One website and one app. Login once. Talk, create, and learn with every specialist on the same account.",
  },
  {
    title: "Join without an ID photo",
    body: "Adults 18 and older check one box. No ID photo and no selfie. A lie about age is on the person, not UR Platform.",
  },
  {
    title: "Creators keep most of what they earn",
    body: `The platform fee is ${PLATFORM_FEE_PERCENT}%. You keep ${100 - PLATFORM_FEE_PERCENT}% of creator sales, and you keep 100% of tips.`,
  },
] as const;

const INSTALL_STEPS = {
  ios: [
    { title: "Open in Safari", body: "Visit urplatform.llc in Safari on your iPhone." },
    { title: "Tap Share", body: "Tap the Share button, the square with the arrow pointing up." },
    { title: "Add to Home Screen", body: "Scroll down, tap Add to Home Screen, then tap Add." },
  ],
  android: [
    { title: "Open in Chrome", body: "Visit urplatform.llc in Chrome on your Android phone." },
    { title: "Tap Install", body: "Tap the Install prompt, or the menu and then Install app." },
    { title: "Open UR", body: "Find UR on your home screen and open it. Same login as the website." },
  ],
} as const;

const FAQ = [
  {
    q: "Why isn't UR only in an app store?",
    a: "UR is the same product on the website and on your phone. You can install it from this page. It runs in the browser's security sandbox. iPhone uses Add to Home Screen. Android can install from Chrome.",
  },
  {
    q: "Is it safe?",
    a: "The site is served over HTTPS. UR Platform LLC does not sell your information. Joining stores your name, email, a hashed password, and that you accepted the Terms. It does not keep a reusable copy of an ID photo.",
  },
  {
    q: "What does it cost?",
    a: "Installing and creating an account are free. AI text passes and Talk Time are paid digital products in US dollars. Open the Price tab for the current list. Prepaid digital packages are final.",
  },
  {
    q: "How do I remove it?",
    a: "Press and hold the UR icon on your home screen and choose Remove or Uninstall, the same as any other app. Your account stays until you delete it from Profile after you log in.",
  },
  {
    q: "Does it work on a computer too?",
    a: "Yes. Open urplatform.llc in your browser. Login once. The same account opens the website and the installed app.",
  },
] as const;

const PHONE_ROWS = [
  { label: "AIs", detail: `${LANDING_SPECIALIST_COUNT_LABEL} specialists`, color: T.brandPurple },
  { label: "Creators", detail: `You keep ${100 - PLATFORM_FEE_PERCENT}%`, color: T.electric },
  { label: "Community", detail: "Adults 18+ only", color: T.success },
] as const;

export function TechnoFuturistExperience() {
  const width = useStableWindowWidth();
  const { isAuthenticated, isLoading } = useAuth();
  const { display, done } = useTypewriter(HEADLINE, 32, 500);
  const isWide = width >= 900;
  const contentMaxWidth = Math.min(width, 1120);
  const [demoCreatorId, setDemoCreatorId] = useState<string>(DEFAULT_DEMO_CREATOR);
  const [pageTab, setPageTab] = useState<LandingPageTabId>("signup");
  const [installOs, setInstallOs] = useState<"ios" | "android">(() =>
    Platform.OS === "web" && typeof navigator !== "undefined" && /android/i.test(navigator.userAgent)
      ? "android"
      : "ios",
  );
  const [openFaq, setOpenFaq] = useState(0);

  if (!isLoading && isAuthenticated) {
    return <Redirect href={AFTER_ID_PASS_HREF} />;
  }

  const installSteps = INSTALL_STEPS[installOs];

  return (
    <View style={styles.root}>
      <LandingWebglBackdrop />
      {Platform.OS === "web" ? (
        <View
          style={[styles.scanlines, { pointerEvents: "none" }]}
          className="techno-scanlines-overlay"
        />
      ) : null}

      <SafeAreaView style={styles.safe} edges={["top", "left", "right", "bottom"]}>
        <View style={styles.nav}>
          <View style={[styles.navInner, { maxWidth: contentMaxWidth }]}>
            <Pressable onPress={() => setPageTab("signup")} accessibilityRole="button">
              <View style={styles.logoRow}>
                <View style={styles.logoMark}>
                  <Text style={styles.logoMarkText}>UR</Text>
                </View>
                <Text style={styles.logo}>UR</Text>
              </View>
            </Pressable>
            {isWide ? (
              <View style={styles.navLinks}>
                <Pressable onPress={() => setPageTab("offers")} accessibilityRole="tab">
                  <Text style={styles.navLink}>Offers</Text>
                </Pressable>
                <Pressable onPress={() => setPageTab("ais")} accessibilityRole="tab">
                  <Text style={styles.navLink}>AIs</Text>
                </Pressable>
                <Pressable onPress={() => setPageTab("learn")} accessibilityRole="tab">
                  <Text style={styles.navLink}>Learn</Text>
                </Pressable>
                <Pressable onPress={() => setPageTab("price")} accessibilityRole="tab">
                  <Text style={styles.navLink}>Price</Text>
                </Pressable>
                <Pressable onPress={() => setPageTab("download")} accessibilityRole="tab">
                  <Text style={styles.navLink}>Download</Text>
                </Pressable>
              </View>
            ) : null}
            <View style={styles.topLinks}>
              <Link href={JOIN_ACCOUNT_HREF} asChild>
                <Pressable style={styles.signUpBtn} accessibilityRole="link">
                  <Text style={styles.signUpBtnText}>Sign up</Text>
                </Pressable>
              </Link>
              <Pressable
                onPress={() => setPageTab("login")}
                style={pageTab === "login" ? styles.signUpBtn : styles.signInBtn}
                accessibilityRole="tab"
                accessibilityState={{ selected: pageTab === "login" }}
              >
                <Text style={pageTab === "login" ? styles.signUpBtnText : styles.signInBtnText}>Login</Text>
              </Pressable>
            </View>
          </View>
        </View>

        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={Platform.OS === "web"}
          keyboardShouldPersistTaps="handled"
        >
          <View style={[styles.page, { maxWidth: contentMaxWidth }]}>
            <View style={[styles.hero, isWide ? styles.heroWide : null]}>
              <View style={styles.heroCopy}>
                <Text style={styles.kicker}>18+ ONLY · NO ID PHOTO · NO SELFIE</Text>
                <Text style={styles.headline}>
                  {display}
                  {!done ? <Text style={styles.cursor}>|</Text> : null}
                </Text>
                <Text style={styles.lede}>
                  {LANDING_PLATFORM_UNITY_LINE} For adults 18 and older. Install it from this page. No app store account required.
                </Text>
                <View style={styles.ctaRow}>
                  <Pressable
                    onPress={() => setPageTab("signup")}
                    style={styles.heroCta}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: pageTab === "signup" }}
                  >
                    <Text style={styles.heroCtaText}>Sign up</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setPageTab("offers")}
                    style={styles.heroSignIn}
                    accessibilityRole="tab"
                  >
                    <Text style={styles.heroSignInText}>See how it works</Text>
                  </Pressable>
                </View>
                <Text style={styles.micro}>
                  Free to install. Paid AI time is listed on the Price tab. Remove the icon anytime like any other app.
                </Text>
              </View>

              <View style={styles.phoneCol}>
                <View style={styles.phone} accessibilityLabel="UR app preview">
                  <View style={styles.notch} />
                  <View style={styles.screen}>
                    <View style={styles.sHead}>
                      <Text style={styles.sHeadText}>UR</Text>
                      <Text style={styles.sHeadText}>One login</Text>
                    </View>
                    <View style={styles.sBig}>
                      <Text style={styles.sBigSmall}>Every specialist is here</Text>
                      <Text style={styles.sBigValue}>{LANDING_SPECIALIST_COUNT_LABEL} AIs</Text>
                    </View>
                    {PHONE_ROWS.map((row) => (
                      <View key={row.label} style={styles.sRow}>
                        <View style={[styles.sIc, { backgroundColor: row.color }]} />
                        <View style={styles.sCopy}>
                          <Text style={styles.sLabel}>{row.label}</Text>
                          <Text style={styles.sDetail}>{row.detail}</Text>
                        </View>
                      </View>
                    ))}
                    <View style={styles.sTab}>
                      <View style={[styles.sTabDot, styles.sTabDotOn]} />
                      <View style={styles.sTabDot} />
                      <View style={styles.sTabDot} />
                      <View style={styles.sTabDot} />
                    </View>
                  </View>
                </View>
                <Text style={styles.phoneCap}>Same account on the website and the app.</Text>
              </View>
            </View>

            <View style={styles.strip}>
              <View style={styles.stat}>
                <Text style={styles.statValue}>1 login</Text>
                <Text style={styles.statLabel}>website and app</Text>
              </View>
              <View style={styles.stat}>
                <Text style={styles.statValue}>18+</Text>
                <Text style={styles.statLabel}>adults only</Text>
              </View>
              <View style={styles.stat}>
                <Text style={styles.statValue}>{100 - PLATFORM_FEE_PERCENT} / {PLATFORM_FEE_PERCENT}</Text>
                <Text style={styles.statLabel}>you keep / platform fee</Text>
              </View>
              <View style={styles.stat}>
                <Text style={styles.statValue}>0</Text>
                <Text style={styles.statLabel}>ID photos to join</Text>
              </View>
            </View>

            <Text style={styles.eyebrow}>What UR does</Text>
            <Text style={styles.secTitle}>One place for the specialists, the creators, and the community.</Text>
            <View style={[styles.benefitGrid, isWide ? styles.benefitGridWide : null]}>
              {BENEFITS.map((item) => (
                <View key={item.title} style={styles.benefitCard}>
                  <Text style={styles.benefitTitle}>{item.title}</Text>
                  <Text style={styles.benefitBody}>{item.body}</Text>
                </View>
              ))}
            </View>

            <View style={styles.tabRow} accessibilityRole="tablist">
              {LANDING_PAGE_TABS.map((tab) => {
                const active = pageTab === tab.id;
                return (
                  <Pressable
                    key={tab.id}
                    onPress={() => setPageTab(tab.id)}
                    style={[styles.tab, active ? styles.tabActive : null]}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    testID={`landing-page-tab-${tab.id}`}
                  >
                    <Text style={[styles.tabLabel, active ? styles.tabLabelActive : null]}>{tab.label}</Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.panel} testID={`landing-page-panel-${pageTab}`}>
              {pageTab === "signup" ? (
                <>
                  <FinishAccountAfterIdPass autoFocusEmail={false} />
                  <Text style={styles.tabHint}>Already have an account? Open the Login tab.</Text>
                  <LandingPromoBanner />
                </>
              ) : null}
              {pageTab === "login" ? (
                <>
                  <HomepageSignIn />
                  <Text style={styles.tabHint}>New here? Open the Sign up tab.</Text>
                </>
              ) : null}

              {pageTab === "offers" ? <LandingWhatWeOffer /> : null}

              {pageTab === "ais" ? (
                <>
                  <LandingAiCategoryHub
                    selectedCreatorId={demoCreatorId}
                    onSelectCreator={setDemoCreatorId}
                  />
                  <LandingDemoChat creatorId={demoCreatorId} onCreatorIdChange={setDemoCreatorId} />
                </>
              ) : null}

              {pageTab === "learn" ? (
                <View style={styles.downloadPanel}>
                  <Text style={styles.downloadTitle}>Learn a subject</Text>
                  <Text style={styles.downloadLede}>
                    UR is a school as well as a creator site. Adults 18 and older. Lessons are education, not a license.
                  </Text>
                  {schoolSubjects().slice(0, 6).map((subject) => (
                    <View key={subject.id} style={{ gap: 4, marginBottom: 10 }}>
                      <Text style={styles.downloadTitle}>
                        {subject.emoji} {subject.label}
                      </Text>
                      <Text style={styles.tabHint}>
                        {subject.teachers.slice(0, 4).map((teacher) => teacher.name).join(" · ")}
                      </Text>
                    </View>
                  ))}
                  <Pressable onPress={() => setPageTab("signup")} style={styles.heroCta} accessibilityRole="tab">
                    <Text style={styles.heroCtaText}>Sign up to start a lesson</Text>
                  </Pressable>
                </View>
              ) : null}

              {pageTab === "examples" ? <LandingBentoGrid isWide={isWide} /> : null}

              {pageTab === "community" ? (
                <>
                  <LandingTownHallCarousel />
                  <LandingSocialProof />
                </>
              ) : null}

              {pageTab === "price" ? <LandingCheckoutCta /> : null}

              {pageTab === "download" ? (
                <View style={styles.downloadPanel}>
                  <Text style={styles.downloadTitle}>Get the app</Text>
                  <Text style={styles.downloadLede}>
                    Pick your phone or computer. Each button is on its own line.
                  </Text>
                  <LandingDeviceDownloadLinks variant="hero" />
                </View>
              ) : null}
            </View>

            <View style={styles.install}>
              <Text style={styles.eyebrow}>Install in 3 taps</Text>
              <Text style={styles.secTitle}>No app store. No waiting.</Text>
              <Text style={styles.lede}>
                UR installs from this page and opens with the same login as the website.
              </Text>
              <View style={styles.osTabs}>
                <Pressable
                  onPress={() => setInstallOs("ios")}
                  style={installOs === "ios" ? styles.osTabOn : styles.osTab}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: installOs === "ios" }}
                >
                  <Text style={installOs === "ios" ? styles.osTabOnText : styles.osTabText}>iPhone</Text>
                </Pressable>
                <Pressable
                  onPress={() => setInstallOs("android")}
                  style={installOs === "android" ? styles.osTabOn : styles.osTab}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: installOs === "android" }}
                >
                  <Text style={installOs === "android" ? styles.osTabOnText : styles.osTabText}>Android</Text>
                </Pressable>
              </View>
              <View style={[styles.benefitGrid, isWide ? styles.benefitGridWide : null]}>
                {installSteps.map((step, index) => (
                  <View key={step.title} style={styles.benefitCard}>
                    <Text style={styles.stepNum}>{index + 1}</Text>
                    <Text style={styles.benefitTitle}>{step.title}</Text>
                    <Text style={styles.benefitBody}>{step.body}</Text>
                  </View>
                ))}
              </View>
              <Pressable onPress={() => setPageTab("download")} style={styles.heroCta} accessibilityRole="tab">
                <Text style={styles.heroCtaText}>Download</Text>
              </Pressable>
            </View>

            <View style={[styles.trust, isWide ? styles.trustWide : null]}>
              <View style={styles.trustCopy}>
                <Text style={styles.eyebrow}>Who is behind UR</Text>
                <Text style={styles.secTitle}>A real company you can reach.</Text>
                <Text style={styles.lede}>
                  {TERMS_BILLING_ENTITY} is an Indiana company. Installing from this website does not mean installing blind.
                </Text>
                <Text style={styles.check}>Built and run by {TERMS_BILLING_ENTITY}, based in {TERMS_HOME_STATE}.</Text>
                <Text style={styles.check}>{DATA_NOT_SOLD}</Text>
                <Text style={styles.check}>Delete your account from Profile after you log in.</Text>
                <Text style={styles.check}>Questions go to {TERMS_SUPPORT_EMAIL}. A person replies on business days.</Text>
              </View>
              <View style={styles.founder}>
                <View style={styles.logoMark}>
                  <Text style={styles.logoMarkText}>UR</Text>
                </View>
                <Text style={styles.benefitTitle}>{TERMS_BILLING_ENTITY}</Text>
                <Text style={styles.sDetail}>Hamilton, {TERMS_HOME_STATE}</Text>
                <Text style={styles.benefitBody}>
                  One website and one app for adults 18 and older. Login once. Every specialist is here. Freedom of speech, as long as you are not harassing others, committing fraud, or blatantly lying about other people.
                </Text>
                <Link href="/contact" asChild>
                  <Pressable accessibilityRole="link">
                    <Text style={styles.link}>Contact</Text>
                  </Pressable>
                </Link>
              </View>
            </View>

            <Text style={styles.eyebrow}>Questions</Text>
            <Text style={styles.secTitle}>Before you install</Text>
            <View style={styles.faq}>
              {FAQ.map((item, index) => {
                const open = openFaq === index;
                return (
                  <Pressable
                    key={item.q}
                    onPress={() => setOpenFaq(open ? -1 : index)}
                    style={styles.faqItem}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: open }}
                  >
                    <Text style={styles.faqQ}>{item.q}</Text>
                    {open ? <Text style={styles.faqA}>{item.a}</Text> : null}
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.finalBox}>
              <Text style={styles.secTitle}>Join UR. One website, one app, one login.</Text>
              <Text style={styles.lede}>Free to install. On your home screen from this page.</Text>
              <Pressable onPress={() => setPageTab("signup")} style={styles.heroCta} accessibilityRole="tab">
                <Text style={styles.heroCtaText}>Sign up</Text>
              </Pressable>
            </View>

            <View style={styles.footer}>
              <Pressable onPress={() => setPageTab("login")} accessibilityRole="tab">
                <Text style={styles.link}>Login</Text>
              </Pressable>
              <View style={styles.legalRow}>
                {PUBLIC_LEGAL_NAV.map((item) => (
                  <Link key={item.href} href={item.href} asChild>
                    <Pressable accessibilityRole="link">
                      <Text style={styles.link}>{item.label}</Text>
                    </Pressable>
                  </Link>
                ))}
              </View>
              <Text style={styles.disclosure}>{PLATFORM_DISCLOSURE_SHORT}</Text>
              <Text style={styles.disclosure}>© 2026 {TERMS_BILLING_ENTITY}</Text>
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: T.bg },
  scanlines: { ...StyleSheet.absoluteFillObject, opacity: 0.35, zIndex: 0 },
  safe: { flex: 1, zIndex: 2 },
  nav: {
    borderBottomWidth: 1,
    borderBottomColor: T.border,
    backgroundColor: "rgba(7, 8, 13, 0.92)",
    zIndex: 3,
  },
  navInner: {
    width: "100%",
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  logoRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  logoMark: {
    width: 32,
    height: 32,
    borderRadius: 9,
    backgroundColor: T.brandPurple,
    alignItems: "center",
    justifyContent: "center",
  },
  logoMarkText: { color: T.text, fontWeight: "800", fontSize: 12 },
  logo: { color: T.text, fontWeight: "800", fontSize: 22 },
  navLinks: { flexDirection: "row", gap: 22, alignItems: "center" },
  navLink: { color: T.muted, fontWeight: "700", fontSize: 15 },
  scrollView: { flex: 1 },
  scroll: { flexGrow: 1, paddingBottom: 48 },
  page: {
    width: "100%",
    alignSelf: "center",
    paddingHorizontal: 20,
    paddingTop: 28,
  },
  hero: { width: "100%", gap: 28, marginBottom: 28 },
  heroWide: { flexDirection: "row", alignItems: "center" },
  heroCopy: { flex: 1, minWidth: 280, gap: 8 },
  phoneCol: { width: 280, alignSelf: "center" },
  phone: {
    width: 280,
    height: 520,
    borderRadius: 36,
    backgroundColor: T.bg,
    borderWidth: 8,
    borderColor: "#1b1f2c",
    overflow: "hidden",
  },
  notch: {
    position: "absolute",
    top: 8,
    alignSelf: "center",
    width: 88,
    height: 18,
    borderRadius: 12,
    backgroundColor: "#000",
    zIndex: 2,
  },
  screen: { flex: 1, paddingTop: 36, paddingHorizontal: 14, paddingBottom: 12, gap: 10 },
  sHead: { flexDirection: "row", justifyContent: "space-between" },
  sHeadText: { color: T.muted, fontSize: 12, fontWeight: "700" },
  sBig: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: T.borderBrand,
    backgroundColor: "rgba(124, 58, 237, 0.28)",
    padding: 14,
  },
  sBigSmall: { color: T.muted, fontSize: 12, fontWeight: "700" },
  sBigValue: { color: T.text, fontSize: 26, fontWeight: "800", marginTop: 4 },
  sRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: T.bgElevated,
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 14,
    padding: 10,
  },
  sIc: { width: 34, height: 34, borderRadius: 10 },
  sCopy: { flex: 1, gap: 2 },
  sLabel: { color: T.text, fontWeight: "800", fontSize: 14 },
  sDetail: { color: T.muted, fontSize: 12 },
  sTab: {
    marginTop: "auto",
    flexDirection: "row",
    justifyContent: "space-around",
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: T.border,
  },
  sTabDot: { width: 22, height: 22, borderRadius: 7, backgroundColor: "#232838" },
  sTabDotOn: { backgroundColor: T.brandPurple },
  phoneCap: { color: T.muted, fontSize: 13, textAlign: "center", marginTop: 12 },
  topLinks: { flexDirection: "row", flexWrap: "wrap", gap: 12, alignItems: "center" },
  link: { color: T.electric, fontWeight: "700", fontSize: 14 },
  signInBtn: {
    borderWidth: 1,
    borderColor: T.electric,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 8,
    ...(Platform.OS === "web" ? ({ cursor: "pointer" } as object) : null),
  },
  signInBtnText: { color: T.electric, fontWeight: "800", fontSize: 13 },
  signUpBtn: {
    backgroundColor: T.brandPurple,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 8,
    ...(Platform.OS === "web" ? ({ cursor: "pointer" } as object) : null),
  },
  signUpBtnText: { color: T.text, fontWeight: "800", fontSize: 13 },
  kicker: {
    color: T.electric,
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 1.4,
    marginBottom: 8,
  },
  headline: {
    color: T.text,
    fontSize: 40,
    fontWeight: "800",
    lineHeight: 46,
    letterSpacing: -0.6,
    marginBottom: 12,
  },
  cursor: { color: T.electric, fontWeight: "300" },
  lede: {
    color: T.muted,
    fontSize: 16,
    lineHeight: 24,
    marginBottom: 16,
    maxWidth: 640,
  },
  ctaRow: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginBottom: 12 },
  micro: { color: T.muted, fontSize: 13, lineHeight: 18, maxWidth: 520 },
  strip: {
    width: "100%",
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 16,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: T.border,
    backgroundColor: T.bgElevated,
    paddingVertical: 22,
    paddingHorizontal: 8,
    marginBottom: 36,
  },
  stat: { minWidth: 140, gap: 4 },
  statValue: { color: T.text, fontSize: 26, fontWeight: "800" },
  statLabel: { color: T.muted, fontSize: 14 },
  eyebrow: {
    color: T.electric,
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 1.6,
    textTransform: "uppercase",
    marginBottom: 8,
  },
  secTitle: {
    color: T.text,
    fontSize: 32,
    fontWeight: "800",
    lineHeight: 38,
    marginBottom: 12,
    maxWidth: 720,
  },
  benefitGrid: { width: "100%", gap: 16, marginBottom: 28 },
  benefitGridWide: { flexDirection: "row" },
  benefitCard: {
    flex: 1,
    minWidth: 220,
    backgroundColor: T.bgElevated,
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 20,
    padding: 22,
    gap: 8,
  },
  benefitTitle: { color: T.text, fontSize: 18, fontWeight: "800" },
  benefitBody: { color: T.muted, fontSize: 15, lineHeight: 22 },
  tabRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    width: "100%",
    marginBottom: 18,
  },
  tab: {
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: T.bgElevated,
    ...(Platform.OS === "web" ? ({ cursor: "pointer" } as object) : null),
  },
  tabActive: {
    borderColor: T.brandPurple,
    backgroundColor: T.brandPurple,
  },
  tabLabel: { color: T.muted, fontWeight: "800", fontSize: 14 },
  tabLabelActive: { color: T.text },
  panel: {
    width: "100%",
    gap: 16,
    marginBottom: 36,
    backgroundColor: T.bgElevated,
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 20,
    padding: 18,
  },
  downloadPanel: { width: "100%", gap: 12 },
  downloadTitle: { color: T.text, fontSize: 22, fontWeight: "900" },
  downloadLede: { color: T.muted, fontSize: 15, lineHeight: 22, marginBottom: 4 },
  tabHint: { color: T.muted, fontSize: 14, lineHeight: 20 },
  heroSignIn: {
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 12,
    paddingHorizontal: 20,
    paddingVertical: 12,
    ...(Platform.OS === "web" ? ({ cursor: "pointer" } as object) : null),
  },
  heroSignInText: { color: T.text, fontWeight: "800", fontSize: 15 },
  heroCta: {
    backgroundColor: T.brandPurple,
    borderRadius: 12,
    paddingHorizontal: 20,
    paddingVertical: 12,
    alignSelf: "flex-start",
    ...(Platform.OS === "web" ? ({ cursor: "pointer" } as object) : null),
  },
  heroCtaText: { color: T.text, fontWeight: "800", fontSize: 15 },
  install: { width: "100%", marginBottom: 20 },
  osTabs: {
    flexDirection: "row",
    alignSelf: "flex-start",
    backgroundColor: T.bgElevated,
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 12,
    padding: 4,
    marginBottom: 16,
    gap: 4,
  },
  osTab: {
    borderRadius: 9,
    paddingHorizontal: 18,
    paddingVertical: 10,
    ...(Platform.OS === "web" ? ({ cursor: "pointer" } as object) : null),
  },
  osTabOn: {
    borderRadius: 9,
    paddingHorizontal: 18,
    paddingVertical: 10,
    backgroundColor: T.brandPurple,
    ...(Platform.OS === "web" ? ({ cursor: "pointer" } as object) : null),
  },
  osTabText: { color: T.muted, fontWeight: "700" },
  osTabOnText: { color: T.text, fontWeight: "800" },
  stepNum: { color: T.bg, backgroundColor: T.electric, fontWeight: "800", width: 28, height: 28, borderRadius: 14, textAlign: "center", lineHeight: 28, overflow: "hidden" },
  trust: { width: "100%", gap: 20, marginBottom: 36 },
  trustWide: { flexDirection: "row" },
  trustCopy: { flex: 1, minWidth: 260, gap: 8 },
  check: { color: T.text, fontSize: 15, lineHeight: 22 },
  founder: {
    flex: 1,
    minWidth: 260,
    backgroundColor: T.bgElevated,
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 20,
    padding: 22,
    gap: 10,
  },
  faq: { width: "100%", maxWidth: 760, marginBottom: 36 },
  faqItem: {
    borderBottomWidth: 1,
    borderBottomColor: T.border,
    paddingVertical: 16,
    gap: 8,
    ...(Platform.OS === "web" ? ({ cursor: "pointer" } as object) : null),
  },
  faqQ: { color: T.text, fontWeight: "800", fontSize: 17 },
  faqA: { color: T.muted, fontSize: 15, lineHeight: 22 },
  finalBox: {
    width: "100%",
    borderRadius: 28,
    borderWidth: 1,
    borderColor: T.borderBrand,
    backgroundColor: T.bgElevated,
    padding: 28,
    marginBottom: 28,
    gap: 8,
  },
  footer: { alignItems: "center", paddingTop: 8, gap: 16, width: "100%" },
  legalRow: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 16 },
  disclosure: {
    color: T.muted,
    fontSize: 11,
    lineHeight: 16,
    textAlign: "center",
    maxWidth: 520,
  },
});
