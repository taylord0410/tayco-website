export const ROOF_TYPES = [
  { id: "01", name: "Asphalt Shingle" },
  { id: "02", name: "Architectural Shingle" },
  { id: "03", name: "3-Tab Shingle" },
  { id: "04", name: "Metal" },
  { id: "05", name: "Standing Seam Metal" },
  { id: "06", name: "Cedar Shake" },
  { id: "07", name: "Slate" },
  { id: "08", name: "Clay Tile" },
  { id: "09", name: "Concrete Tile" },
  { id: "10", name: "Synthetic Shingle" },
  { id: "11", name: "TPO" },
  { id: "12", name: "EPDM" },
  { id: "13", name: "PVC" },
  { id: "14", name: "Modified Bitumen" },
] as const;

export const ROOF_SERIES = [1, 2, 3] as const;
export const ROOF_PHASES = [
  { id: "prep", label: "Preparation" },
  { id: "install", label: "Installation" },
  { id: "finish", label: "Finish" },
] as const;

export function roofImage(
  id: (typeof ROOF_TYPES)[number]["id"],
  series: (typeof ROOF_SERIES)[number],
  phase: (typeof ROOF_PHASES)[number]["id"],
  night: boolean,
) {
  return `/curated/roofing/${id}-${series}-${phase}${night ? "-night" : ""}.jpg`;
}
