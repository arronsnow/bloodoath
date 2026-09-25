import Hero from "../components/hero/Hero";
import StatusStrip from "../components/sections/StatusStrip";
import BluePosts from "../components/sections/BluePosts";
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
      {/* Above the guild's own pitch on purpose: until Forever ships, what
          Blizzard has just said is the most perishable thing on the page, and
          the rest of it does not change week to week. Renders nothing at all
          when the feed is empty, so the hero still meets the strip. */}
      <BluePosts />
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
