import Link from "next/link";
import { ArrowRight, Box, Play, MapPin, Camera } from "lucide-react";
import { Reveal } from "@/components/Reveal";
import { TOUR_LIST } from "@/data/tours";

export function ToursShowcase() {
  const tours = TOUR_LIST.slice(0, 3);

  return (
    <section className="relative mx-auto max-w-7xl px-4 py-20 sm:px-6 sm:py-24">
      <Reveal className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-xl">
          <span className="text-[12px] font-semibold uppercase tracking-wider text-[var(--accent)]">
            Immersive 3D tours
          </span>
          <h2 className="mt-3 text-3xl font-bold text-white sm:text-4xl">
            Walk the home before you visit
          </h2>
          <p className="mt-3 text-[15px] leading-relaxed text-[var(--fg-muted)]">
            Photos flatten a home — a walkthrough sells it. Move room to room in real-time 3D, then
            verify the project on MahaRERA without leaving the page.
          </p>
        </div>
        <Link
          href="/tours"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--fg-muted)] transition-colors hover:text-white"
        >
          All tours <ArrowRight size={15} />
        </Link>
      </Reveal>

      <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {tours.map((tour, i) => (
          <Reveal key={tour.id} delay={i * 60}>
            <Link
              href={`/tours/${tour.id}`}
              className="group block overflow-hidden rounded-2xl border border-white/[0.08] bg-[var(--bg-card)]/70 transition-all duration-300 hover:-translate-y-1 hover:border-[var(--accent)]/30"
            >
              <div className="relative aspect-[16/10] overflow-hidden bg-[#0b0b14]">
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
                <div className="absolute inset-0 grid place-items-center opacity-0 transition-opacity group-hover:opacity-100">
                  <span className="grid h-13 w-13 place-items-center rounded-full border border-[var(--accent)]/50 bg-[var(--accent)]/20 p-3 text-[var(--accent)] backdrop-blur">
                    <Play className="h-5 w-5 translate-x-0.5 fill-current" />
                  </span>
                </div>
                <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full border border-[var(--accent)]/30 bg-black/50 px-2 py-1 text-[10px] font-semibold text-[var(--accent)] backdrop-blur">
                  <Box className="h-3 w-3" /> 3D tour
                </span>
              </div>
              <div className="p-4">
                <p className="font-semibold text-white">{tour.projectName}</p>
                <p className="mt-1 flex items-center gap-1.5 text-[13px] text-[var(--fg-muted)]">
                  <MapPin className="h-3.5 w-3.5" /> {tour.locality}, {tour.city} · {tour.config}
                </p>
              </div>
            </Link>
          </Reveal>
        ))}
      </div>

      <Reveal delay={120} className="mt-6">
        <Link
          href="/list"
          className="group flex items-center justify-between gap-4 rounded-2xl border border-dashed border-white/15 p-5 transition-colors hover:border-[var(--accent-2)]/40"
        >
          <div className="flex items-center gap-4">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-[var(--accent-2)]/30 bg-[var(--accent-2)]/10 text-[var(--accent-2)]">
              <Camera className="h-5 w-5" />
            </span>
            <div>
              <p className="font-semibold text-white">Selling a home? List it in 3D.</p>
              <p className="text-[13px] text-[var(--fg-muted)]">
                Upload your room photos and let buyers walk through.
              </p>
            </div>
          </div>
          <ArrowRight className="h-5 w-5 text-[var(--fg-muted)] transition-transform group-hover:translate-x-1" />
        </Link>
      </Reveal>
    </section>
  );
}
