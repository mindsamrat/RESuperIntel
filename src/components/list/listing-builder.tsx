"use client";

import * as React from "react";
import {
  Check,
  Upload,
  ImagePlus,
  X,
  ArrowRight,
  ArrowLeft,
  Building2,
  Camera,
  Box,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Button, ButtonLink } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const MAX_SIZE = 12 * 1024 * 1024; // 12 MB
const MAX_PER_ROOM = 8;
const ACCEPTED = ["image/jpeg", "image/png", "image/webp", "image/avif"];

const ROOMS = [
  { id: "living", name: "Living & Dining" },
  { id: "kitchen", name: "Kitchen" },
  { id: "master", name: "Master Bedroom" },
  { id: "bedroom", name: "Second Bedroom" },
  { id: "balcony", name: "Balcony" },
];

const CITIES = ["Mumbai", "Pune"];
const CONFIGS = ["1 BHK", "2 BHK", "3 BHK", "4 BHK"];
const STEPS = ["Property details", "Upload rooms", "Review & publish"];

interface Photo {
  id: string;
  url: string;
  name: string;
}
interface Details {
  name: string;
  builder: string;
  city: string;
  locality: string;
  config: string;
  price: string;
}

const inputCls =
  "h-11 w-full rounded-xl border border-white/10 bg-white/[0.03] px-4 text-sm text-white outline-none transition-colors placeholder:text-[var(--fg-dim)] focus:border-[var(--accent)]/60 focus:ring-2 focus:ring-[var(--accent)]/20";

export function ListingBuilder() {
  const [step, setStep] = React.useState(0);
  const [published, setPublished] = React.useState(false);
  const [details, setDetails] = React.useState<Details>({
    name: "",
    builder: "",
    city: "Mumbai",
    locality: "",
    config: "2 BHK",
    price: "",
  });
  const [photos, setPhotos] = React.useState<Record<string, Photo[]>>({});
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const idc = React.useRef(0);

  React.useEffect(() => {
    return () => {
      Object.values(photos)
        .flat()
        .forEach((p) => URL.revokeObjectURL(p.url));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const totalPhotos = Object.values(photos).reduce((s, arr) => s + arr.length, 0);

  const addFiles = (roomId: string, files: FileList | null) => {
    if (!files) return;
    const current = photos[roomId] ?? [];
    const next: Photo[] = [];
    let error = "";
    for (const file of Array.from(files)) {
      if (current.length + next.length >= MAX_PER_ROOM) {
        error = `Up to ${MAX_PER_ROOM} photos per room.`;
        break;
      }
      if (!ACCEPTED.includes(file.type)) {
        error = "Only JPG, PNG, WebP or AVIF images are allowed.";
        continue;
      }
      if (file.size > MAX_SIZE) {
        error = "Each image must be under 12 MB.";
        continue;
      }
      next.push({ id: `p${idc.current++}`, url: URL.createObjectURL(file), name: file.name });
    }
    setPhotos((prev) => ({ ...prev, [roomId]: [...current, ...next] }));
    setErrors((prev) => ({ ...prev, [roomId]: error }));
  };

  const removePhoto = (roomId: string, id: string) => {
    setPhotos((prev) => {
      const arr = prev[roomId] ?? [];
      const target = arr.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.url);
      return { ...prev, [roomId]: arr.filter((p) => p.id !== id) };
    });
  };

  const validateDetails = () => {
    const e: Record<string, string> = {};
    if (!details.name.trim()) e.name = "Required";
    if (!details.builder.trim()) e.builder = "Required";
    if (!details.locality.trim()) e.locality = "Required";
    setErrors((prev) => ({ ...prev, ...e, _details: Object.keys(e).length ? "Fill the required fields" : "" }));
    return Object.keys(e).length === 0;
  };

  const next = () => {
    if (step === 0 && !validateDetails()) return;
    setStep((s) => Math.min(2, s + 1));
  };
  const back = () => setStep((s) => Math.max(0, s - 1));

  if (published) {
    return (
      <div className="animate-fade-up mx-auto max-w-xl rounded-2xl border border-white/[0.08] bg-[var(--bg-card)]/70 p-8 text-center">
        <span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl border border-[var(--green)]/40 bg-[var(--green)]/15 text-[var(--green)]">
          <Check className="h-8 w-8" />
        </span>
        <h2 className="mt-6 text-2xl font-bold text-white">Your walkthrough is composing</h2>
        <p className="mt-2 text-sm text-[var(--fg-muted)]">
          We captured <b className="text-white">{totalPhotos}</b> photo{totalPhotos === 1 ? "" : "s"} for{" "}
          <b className="text-white">{details.name || "your home"}</b>. In this demo the uploads are
          processed locally and mapped to a sample 3D tour so you can see the buyer experience
          end-to-end.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <ButtonLink href="/tours/palava-codename-hills">
            <Box className="h-4 w-4" /> Preview the walkthrough
          </ButtonLink>
          <Button variant="secondary" onClick={() => { setPublished(false); setStep(0); }}>
            List another
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div>
      {/* Stepper */}
      <div className="flex items-center justify-center gap-2 sm:gap-4">
        {STEPS.map((label, i) => (
          <React.Fragment key={label}>
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  "grid h-8 w-8 place-items-center rounded-full border text-sm font-semibold transition-colors",
                  i < step
                    ? "border-[var(--green)]/50 bg-[var(--green)]/15 text-[var(--green)]"
                    : i === step
                    ? "border-[var(--accent)]/50 bg-[var(--accent)]/15 text-[var(--accent)]"
                    : "border-white/12 bg-white/5 text-[var(--fg-muted)]"
                )}
              >
                {i < step ? <Check className="h-4 w-4" /> : i + 1}
              </span>
              <span className={cn("hidden text-sm font-medium sm:block", i === step ? "text-white" : "text-[var(--fg-muted)]")}>
                {label}
              </span>
            </div>
            {i < STEPS.length - 1 && <span className="h-px w-6 bg-white/10 sm:w-10" />}
          </React.Fragment>
        ))}
      </div>

      <div key={step} className="animate-fade-up mt-10">
        {step === 0 && (
          <div className="mx-auto max-w-2xl rounded-2xl border border-white/[0.08] bg-[var(--bg-card)]/70 p-6 sm:p-8">
            <h2 className="flex items-center gap-2 text-lg font-bold text-white">
              <Building2 className="h-5 w-5 text-[var(--accent)]" /> Tell us about the property
            </h2>
            <div className="mt-6 grid gap-5 sm:grid-cols-2">
              <Field label="Project / home name" error={errors.name} className="sm:col-span-2">
                <input className={inputCls} value={details.name} onChange={(e) => setDetails({ ...details, name: e.target.value })} placeholder="e.g. Three Sixty West — 3 BHK" />
              </Field>
              <Field label="Builder / owner" error={errors.builder}>
                <input className={inputCls} value={details.builder} onChange={(e) => setDetails({ ...details, builder: e.target.value })} placeholder="e.g. Oberoi Realty" />
              </Field>
              <Field label="Locality" error={errors.locality}>
                <input className={inputCls} value={details.locality} onChange={(e) => setDetails({ ...details, locality: e.target.value })} placeholder="e.g. Worli" />
              </Field>
              <Field label="City">
                <Segmented options={CITIES} value={details.city} onChange={(v) => setDetails({ ...details, city: v })} />
              </Field>
              <Field label="Configuration">
                <Segmented options={CONFIGS} value={details.config} onChange={(v) => setDetails({ ...details, config: v })} />
              </Field>
              <Field label="Guide price (optional)" className="sm:col-span-2">
                <input className={inputCls} value={details.price} onChange={(e) => setDetails({ ...details, price: e.target.value })} placeholder="e.g. ₹4.2 Cr" />
              </Field>
            </div>
            {errors._details && <p className="mt-4 text-sm text-[#ff5252]">{errors._details}</p>}
          </div>
        )}

        {step === 1 && (
          <div className="mx-auto max-w-3xl">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-lg font-bold text-white">
                <Camera className="h-5 w-5 text-[var(--accent)]" /> Upload photos, room by room
              </h2>
              <span className="text-sm text-[var(--fg-muted)]">{totalPhotos} photos</span>
            </div>
            <div className="space-y-4">
              {ROOMS.map((room) => (
                <RoomUploader
                  key={room.id}
                  room={room}
                  photos={photos[room.id] ?? []}
                  error={errors[room.id]}
                  onAdd={(files) => addFiles(room.id, files)}
                  onRemove={(id) => removePhoto(room.id, id)}
                />
              ))}
            </div>
            <p className="mt-4 flex items-center gap-2 text-xs text-[var(--fg-muted)]">
              <ShieldCheck className="h-4 w-4 text-[var(--green)]" />
              Photos are validated and previewed in your browser — nothing leaves your device in this demo.
            </p>
          </div>
        )}

        {step === 2 && (
          <div className="mx-auto max-w-2xl rounded-2xl border border-white/[0.08] bg-[var(--bg-card)]/70 p-6 sm:p-8">
            <h2 className="flex items-center gap-2 text-lg font-bold text-white">
              <Sparkles className="h-5 w-5 text-[var(--accent)]" /> Review your listing
            </h2>
            <dl className="mt-6 divide-y divide-white/[0.06]">
              {[
                ["Name", details.name || "—"],
                ["Builder / owner", details.builder || "—"],
                ["Location", `${details.locality || "—"}, ${details.city}`],
                ["Configuration", details.config],
                ["Guide price", details.price || "—"],
                ["Photos uploaded", `${totalPhotos} across ${Object.values(photos).filter((a) => a.length).length} room(s)`],
              ].map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-3 py-3">
                  <dt className="text-sm text-[var(--fg-muted)]">{k}</dt>
                  <dd className="text-right text-sm font-medium text-white">{v}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-6 rounded-xl border border-[var(--accent)]/25 bg-[var(--accent)]/5 p-4 text-sm text-[var(--fg-muted)]">
              On publish, GharRadar stitches your rooms into a navigable 3D walkthrough and links it
              to your MahaRERA project page so buyers can tour and verify in one place.
            </div>
          </div>
        )}
      </div>

      {/* Nav */}
      <div className="mx-auto mt-8 flex max-w-3xl items-center justify-between">
        <Button variant="ghost" onClick={back} disabled={step === 0}>
          <ArrowLeft className="h-4 w-4" /> Back
        </Button>
        {step < 2 ? (
          <Button onClick={next}>
            Continue <ArrowRight className="h-4 w-4" />
          </Button>
        ) : (
          <Button onClick={() => setPublished(true)}>
            <Upload className="h-4 w-4" /> Publish listing
          </Button>
        )}
      </div>
    </div>
  );
}

function Field({
  label,
  error,
  className,
  children,
}: {
  label: string;
  error?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={cn("block", className)}>
      <span className="mb-1.5 flex items-center justify-between text-sm font-medium text-white">
        {label}
        {error && <span className="text-xs font-normal text-[#ff5252]">{error}</span>}
      </span>
      {children}
    </label>
  );
}

function Segmented({
  options,
  value,
  onChange,
}: {
  options: string[];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] p-1">
      {options.map((o) => (
        <button
          key={o}
          type="button"
          onClick={() => onChange(o)}
          className={cn(
            "rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
            value === o ? "bg-[var(--accent)]/15 text-[var(--accent)]" : "text-[var(--fg-muted)] hover:text-white"
          )}
        >
          {o}
        </button>
      ))}
    </div>
  );
}

function RoomUploader({
  room,
  photos,
  error,
  onAdd,
  onRemove,
}: {
  room: { id: string; name: string };
  photos: Photo[];
  error?: string;
  onAdd: (files: FileList | null) => void;
  onRemove: (id: string) => void;
}) {
  const [drag, setDrag] = React.useState(false);
  const inputId = `file-${room.id}`;

  return (
    <div className="rounded-2xl border border-white/[0.08] bg-[var(--bg-card)]/70 p-4">
      <div className="flex items-center justify-between">
        <h3 className="text-base font-semibold text-white">{room.name}</h3>
        <span className="text-xs text-[var(--fg-muted)]">{photos.length} photo{photos.length === 1 ? "" : "s"}</span>
      </div>

      <div className="mt-3 flex flex-wrap gap-3">
        {photos.map((p) => (
          <div key={p.id} className="group relative h-20 w-24 overflow-hidden rounded-lg border border-white/10">
            {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview, not a remote asset */}
            <img src={p.url} alt={p.name} className="h-full w-full object-cover" />
            <button
              onClick={() => onRemove(p.id)}
              className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-black/70 text-white opacity-0 transition-opacity group-hover:opacity-100"
              aria-label="Remove photo"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        ))}

        <label
          htmlFor={inputId}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            onAdd(e.dataTransfer.files);
          }}
          className={cn(
            "grid h-20 w-24 cursor-pointer place-items-center rounded-lg border border-dashed transition-colors",
            drag ? "border-[var(--accent)] bg-[var(--accent)]/10" : "border-white/15 hover:border-[var(--accent)]/40 hover:bg-white/5"
          )}
        >
          <ImagePlus className="h-5 w-5 text-[var(--fg-muted)]" />
          <input
            id={inputId}
            type="file"
            accept={ACCEPTED.join(",")}
            multiple
            className="hidden"
            onChange={(e) => {
              onAdd(e.target.files);
              e.target.value = "";
            }}
          />
        </label>
      </div>
      {error && <p className="mt-2 text-xs text-[#ff5252]">{error}</p>}
    </div>
  );
}
