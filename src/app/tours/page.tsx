import type { Metadata } from "next";
import Link from "next/link";
import { Box, MapPin, Ruler, Play, Camera, ArrowUpRight, Building2 } from "lucide-react";
import { SiteNav } from "@/components/SiteNav";
import { SiteFooter } from "@/components/SiteFooter";
import { ButtonLink } from "@/components/ui/button";
import { Reveal } from "@/components/Reveal";
import { TOUR_LIST } from "@/data/tours";

export const metadata: Metadata = {
  title: "3D Tours — Walk homes before you visit",
  description:
    "Browse immersive, real-time 3D walkthroughs of homes across Mumbai & Pune. Move room to room, look around, and get a realistic feel before you ever step out.",
};

export default function ToursPage() {
  return (
    <>
      <SiteNav />
      <main className="min-h-dvh pt-24">
        <section className="mx-auto max-w-7xl px-4 sm:px-6">
          {/* header */}
          <Reveal>
            <span className="inline-flex items-center gap-2 rounded-full border border-[var(--accent)]/25 bg-[var(--accent)]/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" /> Immersive 3D tours
            </span>
            <h1 className="mt-4 max-w-2xl text-4xl font-bold leading-[1.1] tracking-tight text-white sm:text-5xl">
              Walk the home <span className="text-gradient-brand">before you visit</span>
            </h1>
            <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-[var(--fg-muted)]">
              Real-time 3D walkthroughs you can explore at your own pace — move room to room, drag to
              look around, and jump between spaces with a tap. Each tour links straight to its
              verified MahaRERA project.
            </p>
          </Reveal>

          {/* grid */}
          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {TOUR_LIST.map((tour, i) => (
              <Reveal key={tour.id} delay={i * 60}>
                <div className="group flex h-full flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[var(--bg-card)]/70 transition-all duration-300 hover:-translate-y-1 hover:border-[var(--accent)]/30">
                  <Link href={`/tours/${tour.id}`} className="relative block aspect-[4/3] overflow-hidden bg-[#0b0b14]">
                    <div aria-hidden className="absolute inset-0 bg-blueprint opacity-30" />
                    <div className="absolute inset-0 p-4">
                      <div className="relative h-full w-full">
                        {tour.rooms.map((r) => {
                          const [minX, maxX, minZ, maxZ] = tour.bounds;
                          const left = ((r.center[0] - r.size[0] / 2 - minX) / (maxX - minX)) * 100;
                          const top = ((r.center[1] - r.size[1] / 2 - minZ) / (maxZ - minZ)) * 100;
                          const w = (r.size[0] / (maxX - minX)) * 100;
                          const h = (r.size[1] / (maxZ - minZ)) * 100;
                          return (
                            <span
                              key={r.id}
                              className="absolute rounded-[3px] border"
                              style={{
                                left: `${left}%`,
                                top: `${top}%`,
                                width: `${w}%`,
                                height: `${h}%`,
                                borderColor: "rgba(255,106,43,0.4)",
                                background: "rgba(255,106,43,0.08)",
                              }}
                            />
                          );
                        })}
                      </div>
                    </div>
                    <div className="absolute inset-0 grid place-items-center bg-black/10 opacity-0 transition-opacity group-hover:opacity-100">
                      <span className="grid h-14 w-14 place-items-center rounded-full border border-[var(--accent)]/50 bg-[var(--accent)]/20 text-[var(--accent)] backdrop-blur">
                        <Play className="h-6 w-6 translate-x-0.5 fill-current" />
                      </span>
                    </div>
                    <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full border border-[var(--accent)]/30 bg-black/50 px-2 py-1 text-[10px] font-semibold text-[var(--accent)] backdrop-blur">
                      <Box className="h-3 w-3" /> 3D
                    </span>
                  </Link>

                  <div className="flex flex-1 flex-col p-5">
                    <h3 className="text-lg font-bold tracking-tight text-white">{tour.projectName}</h3>
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-[var(--fg-muted)]">
                      <span className="flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5" /> {tour.locality}, {tour.city}</span>
                      <span className="flex items-center gap-1.5"><Ruler className="h-3.5 w-3.5" /> {tour.area} sq ft</span>
                    </div>
                    <p className="mt-1.5 flex items-center gap-1.5 text-[13px] text-[var(--fg-muted)]">
                      <Building2 className="h-3.5 w-3.5" /> {tour.builder}
                    </p>
                    <p className="mt-2 text-[13px] text-[var(--fg-dim)]">{tour.config}</p>
                    <div className="mt-5 flex gap-2 pt-1">
                      <ButtonLink href={`/tours/${tour.id}`} size="sm" className="flex-1">
                        <Box className="h-4 w-4" /> Launch tour
                      </ButtonLink>
                      <ButtonLink href={`/project/${tour.rera}`} size="sm" variant="secondary" aria-label="Project details">
                        <ArrowUpRight className="h-4 w-4" />
                      </ButtonLink>
                    </div>
                  </div>
                </div>
              </Reveal>
            ))}

            {/* list-your-own CTA */}
            <Reveal delay={TOUR_LIST.length * 60}>
              <div className="flex h-full flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 p-8 text-center">
                <span className="grid h-14 w-14 place-items-center rounded-2xl border border-[var(--accent-2)]/30 bg-[var(--accent-2)]/10 text-[var(--accent-2)]">
                  <Camera className="h-7 w-7" />
                </span>
                <h3 className="mt-4 text-lg font-bold text-white">List your property</h3>
                <p className="mt-2 text-[13px] text-[var(--fg-muted)]">
                  Upload your room photos and turn your home into a 3D walkthrough buyers can explore.
                </p>
                <ButtonLink href="/list" variant="secondary" size="sm" className="mt-5">
                  Get started
                </ButtonLink>
              </div>
            </Reveal>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
