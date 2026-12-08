import { PublicLegalScreen } from "@/components/public-legal-screen";
import {
  PLATFORM_TERMS_SECTIONS,
  TERMS_EFFECTIVE_DATE,
} from "@/lib/platform-terms-of-use";
import { WHAT_WE_SELL_SECTIONS } from "@/lib/stripe-website-policies";

export default function PublicTermsScreen() {
  return (
    <PublicLegalScreen
      kicker="PUBLIC LEGAL"
      title="Terms of Use"
      lede="Nudity is not allowed. A bathing suit or lingerie that covers is allowed. Harm to a child will not be tolerated and will be reported to the authorities. No account is required to read these Terms of Use."
      effectiveDate={TERMS_EFFECTIVE_DATE}
      sections={[...WHAT_WE_SELL_SECTIONS, ...PLATFORM_TERMS_SECTIONS]}
    />
  );
}
