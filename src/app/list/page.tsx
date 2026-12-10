import type { Metadata } from "next";
import { SiteNav } from "@/components/SiteNav";
import { SiteFooter } from "@/components/SiteFooter";
import { ListingBuilder } from "@/components/list/listing-builder";

export const metadata: Metadata = {
  title: "List your property — Create a 3D tour",
  description:
    "Upload your room photos and turn your home into an immersive 3D walkthrough buyers can explore, linked to your MahaRERA project page.",
};

export default function ListPage() {
  return (
    <>
      <SiteNav />
      <main className="min-h-dvh pt-24">
        <section className="mx-auto max-w-4xl px-4 pb-24 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-[var(--accent-2)]/25 bg-[var(--accent-2)]/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-2)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-2)]" /> For sellers &amp; developers
            </span>
            <h1 className="mt-4 text-4xl font-bold leading-[1.1] tracking-tight text-white sm:text-5xl">
              Turn your home into a <span className="text-gradient-brand">3D walkthrough</span>
            </h1>
            <p className="mt-4 text-[15px] leading-relaxed text-[var(--fg-muted)]">
              Three quick steps: add the details, upload your rooms, and publish. Buyers get to walk
              through before they ever visit.
            </p>
          </div>

          <div className="mt-12">
            <ListingBuilder />
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
