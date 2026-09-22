import Hero from "../components/hero/Hero";
import StatusStrip from "../components/sections/StatusStrip";
import Programs from "../components/sections/Programs";
import Roadmap from "../components/sections/Roadmap";
import Recruiting from "../components/sections/Recruiting";
import News from "../components/sections/News";
import Join from "../components/sections/Join";
import Faq from "../components/sections/Faq";
import FinalCta from "../components/sections/FinalCta";

export default function HomePage() {
  return (
    <main id="top">
      <Hero />
      <StatusStrip />
      <Programs />
      <Roadmap />
      <Recruiting />
      <News />
      <Join />
      <Faq />
      <FinalCta />
    </main>
  );
}
