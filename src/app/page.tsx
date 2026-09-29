import { redirect } from "next/navigation";
import { getCurrentUser } from "@/modules/auth/session";
import { LandingHeader } from "@/components/landing/header";
import { Hero } from "@/components/landing/hero";
import { MetricsBar } from "@/components/landing/metrics-bar";
import { HowItWorks } from "@/components/landing/how-it-works";
import { FeaturesBento } from "@/components/landing/features-bento";
import { RoiSection } from "@/components/landing/roi-section";
import { Pricing } from "@/components/landing/pricing";
import { Faq } from "@/components/landing/faq";
import { FinalCta } from "@/components/landing/final-cta";
import { HairField } from "@/components/landing/hair-field";
import { HairSweep } from "@/components/landing/hair-sweep";
import { CursorFxLoader } from "@/components/landing/cursor-fx-loader";
import { LandingFooter } from "@/components/landing/footer";

export default async function Home() {
  if (await getCurrentUser()) redirect("/app");
  const salesWhatsapp = process.env.SALES_WHATSAPP_NUMBER;

  return (
    <main className="relative bg-paper">
      <LandingHeader />
      <Hero salesWhatsapp={salesWhatsapp} />
      <MetricsBar />
      <HowItWorks />
      <FeaturesBento />
      <RoiSection />
      <Pricing />
      <Faq />
      <FinalCta salesWhatsapp={salesWhatsapp} />
      <HairSweep />
      <LandingFooter salesWhatsapp={salesWhatsapp} />
      <HairField />
      <CursorFxLoader />
    </main>
  );
}
