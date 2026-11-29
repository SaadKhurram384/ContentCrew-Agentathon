import HomeHero from "@/components/HomeHero";

export const metadata = { title: "Content Crew: a week of on-brand posts, written by a crew" };

// The first screen. The logo, the name and "Start creating"; the intro cards slide up from there (components/IntroSlides.js).
export default function Home() {
  return <HomeHero />;
}
