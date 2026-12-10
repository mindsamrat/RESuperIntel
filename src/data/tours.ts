/**
 * 3D walkthrough definitions. Each tour lays out an apartment as rooms on a
 * single floor in metric coordinates (X right / Z forward, camera eye ~1.6m).
 * The WebGL scene builds walls, floor and furniture from these rooms; viewpoints
 * are teleport hotspots. Tours are linked to real MahaRERA projects by `rera`.
 */

export type RoomKind =
  | "living"
  | "kitchen"
  | "master"
  | "bedroom"
  | "bath"
  | "balcony"
  | "dining";

export interface TourRoom {
  id: string;
  name: string;
  kind: RoomKind;
  center: [number, number];
  size: [number, number];
  view: { pos: [number, number]; yaw: number };
  blurb: string;
}

export interface TourPalette {
  wall: string;
  floor: string;
  accent: string;
  fabric: string;
}

export interface Tour {
  id: string;
  rera: string;
  title: string;
  config: string;
  area: number;
  city: string;
  locality: string;
  projectName: string;
  builder: string;
  palette: TourPalette;
  bounds: [number, number, number, number];
  rooms: TourRoom[];
  description: string;
}

/* A sea-view luxury layout (used for premium 3 BHK homes) */
function skylineRooms(): TourRoom[] {
  return [
    {
      id: "living",
      name: "Living & Dining",
      kind: "living",
      center: [-3, 1.5],
      size: [6.5, 6.5],
      view: { pos: [-3, -0.4], yaw: Math.PI },
      blurb: "Open living-dining volume wrapped in floor-to-ceiling glazing that opens to the deck.",
    },
    {
      id: "kitchen",
      name: "Modular Kitchen",
      kind: "kitchen",
      center: [-5.2, -3],
      size: [2.4, 3.6],
      view: { pos: [-4, -3], yaw: -Math.PI / 2 },
      blurb: "L-shaped modular kitchen with a breakfast counter and utility balcony.",
    },
    {
      id: "master",
      name: "Master Bedroom",
      kind: "master",
      center: [3.3, -2.6],
      size: [5.4, 4.4],
      view: { pos: [3.3, -0.6], yaw: 0 },
      blurb: "En-suite master with a walk-in wardrobe and its own view deck.",
    },
    {
      id: "bedroom",
      name: "Second Bedroom",
      kind: "bedroom",
      center: [3.6, 2.8],
      size: [4.8, 3.6],
      view: { pos: [3.6, 1], yaw: 0 },
      blurb: "Bright secondary bedroom, ideal as a study or child's room.",
    },
    {
      id: "balcony",
      name: "View Deck",
      kind: "balcony",
      center: [-3, 4.4],
      size: [6.5, 1.2],
      view: { pos: [-3, 4.2], yaw: 0 },
      blurb: "A wide deck framing the skyline — the signature of the home.",
    },
  ];
}

/* A compact urban layout (used for 1–2 BHK homes) */
function urbanRooms(): TourRoom[] {
  return [
    {
      id: "living",
      name: "Living Room",
      kind: "living",
      center: [-2.4, 0.8],
      size: [4.8, 5.2],
      view: { pos: [-2.4, -1], yaw: Math.PI },
      blurb: "Efficient open living with a dining nook and a French-window balcony.",
    },
    {
      id: "kitchen",
      name: "Kitchen",
      kind: "kitchen",
      center: [-4, -2.6],
      size: [1.8, 2.4],
      view: { pos: [-2.9, -2.6], yaw: -Math.PI / 2 },
      blurb: "Compact modular kitchen with a service balcony.",
    },
    {
      id: "master",
      name: "Master Bedroom",
      kind: "master",
      center: [2.6, -1.8],
      size: [4, 3.6],
      view: { pos: [2.6, -0.2], yaw: 0 },
      blurb: "Master bedroom with fitted wardrobes and an attached bath.",
    },
    {
      id: "bedroom",
      name: "Bedroom 2",
      kind: "bedroom",
      center: [2.8, 2.2],
      size: [3.6, 3],
      view: { pos: [2.8, 0.8], yaw: 0 },
      blurb: "A flexible second bedroom or home office.",
    },
    {
      id: "balcony",
      name: "Balcony",
      kind: "balcony",
      center: [-2.4, 3.6],
      size: [4.8, 1],
      view: { pos: [-2.4, 3.4], yaw: 0 },
      blurb: "A city-view balcony off the living room.",
    },
  ];
}

export const TOURS: Record<string, Tour> = {
  "threesixty-worli": {
    id: "threesixty-worli",
    rera: "P51900012115",
    title: "Sky Residence — 3 BHK sea-view",
    config: "3 BHK · 1,540 sq ft carpet",
    area: 1540,
    city: "Mumbai",
    locality: "Worli",
    projectName: "Three Sixty West — Tower B",
    builder: "Oberoi Realty",
    palette: { wall: "#efe9e2", floor: "#b0875a", accent: "#ff6a2b", fabric: "#394152" },
    bounds: [-6.5, 6.5, -5, 5],
    rooms: skylineRooms(),
    description:
      "A large-format sea-view residence with an open living-dining volume and two en-suite bedrooms.",
  },
  "palava-codename-hills": {
    id: "palava-codename-hills",
    rera: "P51700020125",
    title: "Smart Home — 2 BHK",
    config: "2 BHK · 720 sq ft carpet",
    area: 720,
    city: "Mumbai",
    locality: "Dombivli",
    projectName: "Lodha Palava — Codename Hills",
    builder: "Macrotech Developers (Lodha)",
    palette: { wall: "#eef0f4", floor: "#9a9a9f", accent: "#ff2d6f", fabric: "#3a3550" },
    bounds: [-5, 5, -4, 4],
    rooms: urbanRooms(),
    description: "A smart, well-lit 2 BHK designed for young urban households in an integrated township.",
  },
  "godrej-woodland-pune": {
    id: "godrej-woodland-pune",
    rera: "P52100051876",
    title: "Garden Home — 2 BHK",
    config: "2 BHK · 820 sq ft carpet",
    area: 820,
    city: "Pune",
    locality: "Mamurdi",
    projectName: "Godrej Woodland",
    builder: "Godrej Properties",
    palette: { wall: "#eef2ec", floor: "#c69b6d", accent: "#00b25a", fabric: "#2f4b3a" },
    bounds: [-5.2, 5.2, -4.2, 4.2],
    rooms: urbanRooms(),
    description: "A comfortable family 2 BHK inside a forest-themed, amenity-rich Pune township.",
  },
  "godrej-reserve-kandivali": {
    id: "godrej-reserve-kandivali",
    rera: "P51800046612",
    title: "Signature Home — 3 BHK",
    config: "3 BHK · 1,180 sq ft carpet",
    area: 1180,
    city: "Mumbai",
    locality: "Kandivali East",
    projectName: "Godrej Reserve",
    builder: "Godrej Properties",
    palette: { wall: "#f0ebe4", floor: "#a9875f", accent: "#ffb300", fabric: "#394152" },
    bounds: [-6.5, 6.5, -5, 5],
    rooms: skylineRooms(),
    description: "A signature 3 BHK overlooking the Reserve's protected green belt.",
  },
};

export const TOUR_LIST = Object.values(TOURS);

export function getTour(id: string): Tour | undefined {
  return TOURS[id];
}

export function tourByRera(rera: string): Tour | undefined {
  return TOUR_LIST.find((t) => t.rera === rera);
}
