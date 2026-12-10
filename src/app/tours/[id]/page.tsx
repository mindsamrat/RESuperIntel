import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TourExperience } from "@/components/tour/tour-experience";
import { TOUR_LIST, getTour } from "@/data/tours";

export function generateStaticParams() {
  return TOUR_LIST.map((t) => ({ id: t.id }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const tour = getTour(id);
  if (!tour) return { title: "Tour not found" };
  return {
    title: `${tour.projectName} — 3D Walkthrough`,
    description: `Walk through ${tour.projectName} (${tour.config}) in ${tour.locality}, ${tour.city} in immersive 3D.`,
  };
}

export default async function TourPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const tour = getTour(id);
  if (!tour) notFound();
  return <TourExperience tour={tour} />;
}
