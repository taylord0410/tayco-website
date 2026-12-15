import type { TriptychFrame } from "@/components/LandingLivingShowcase";

export type PropertyCategorySlug =
  | "single-family"
  | "multifamily"
  | "townhomes"
  | "commercial";

export interface PropertyWalkthroughRoomsOverride {
  foyerLiving?: TriptychFrame;
  kitchenCore?: TriptychFrame;
  upperSuite?: TriptychFrame;
  patioTerrace?: TriptychFrame;
}

export interface PropertyListing {
  id: string;
  code: string;
  category: PropertyCategorySlug;
  title: string;
  subtitle: string;
  location: string;
  stateCode: "WI" | "IL" | "IA" | "IN" | "MN" | "MI" | "MO" | "TX";
  sqft: string;
  configuration: string;
  availability: "Available · Move-In Ready" | "Available · Turnkey Delivery" | "Available · Multiple Units";
  yearDelivered: string;
  csiScope: string;
  summary: string;
  highlights: [string, string, string];
  triptych: [TriptychFrame, TriptychFrame, TriptychFrame];
  walkthroughRooms?: PropertyWalkthroughRoomsOverride;
}

export interface PropertyCategoryMeta {
  slug: PropertyCategorySlug;
  order: string;
  label: string;
  shortLabel: string;
  eyebrow: string;
  headline: string;
  serifAccent: string;
  subtitle: string;
  description: string;
  heroImage: string;
  secondaryImages: [string, string];
  totalAvailableBadge: string;
  typicalSqftRange: string;
  typicalConfigLabel: string;
  csiDivisions: string;
  accentColor: string;
  ctaLabel: string;
}

export type MarketSpecialtyId =
  | "roofing"
  | "siding"
  | "framing"
  | "drywall"
  | "flooring"
  | "concrete"
  | "stone"
  | "carpentry"
  | "insulation"
  | "demolition"
  | "painting"
  | "windows-doors"
  | "general-construction";

export type MarketSpecialtyGroup = "envelope" | "structural" | "interiors";

export interface MarketSpecialtyService {
  id: string;
  code: string;
  market: PropertyCategorySlug;
  specialtyId: MarketSpecialtyId;
  specialtyGroup: MarketSpecialtyGroup;
  specialtyLabel: string;
  title: string;
  subtitle: string;
  csiDivision: string;
  summary: string;
  deliverables: [string, string, string];
  triptych: [TriptychFrame, TriptychFrame, TriptychFrame, ...TriptychFrame[]];
}

export const PROPERTY_CATEGORIES: readonly PropertyCategoryMeta[] = [
  {
    slug: "single-family",
    order: "01",
    label: "Single-Family Homes",
    shortLabel: "Single-Family",
    eyebrow: "MARKET 01 · DETACHED HOMES",
    headline: "Single-Family Homes",
    serifAccent: "Services & Projects.",
    subtitle:
      "All 13 Specialties — Roofing, Siding, Framing, Insulation, Drywall, Painting, Flooring, Windows & Doors, Concrete, Masonry, Carpentry, Demolition & General Construction.",
    description:
      "Thirteen specialties from roofing to general construction, plus a gallery of completed single-family residences.",
    heroImage: "/curated/hero/res-cedar-deck-home.jpg",
    secondaryImages: [
      "/curated/obra/single-family/sf-siding-seq1-prep.jpg",
      "/curated/obra/single-family/sf-siding-seq1-install.jpg",
    ],
    totalAvailableBadge: "13 Specialties · 6 Homes",
    typicalSqftRange: "2,650 – 4,400 Sq. Ft.",
    typicalConfigLabel: "13 Trades · Envelope · Structural · Interiors · Turnkey",
    csiDivisions: "CSI DIV 03 · 04 · 06 · 07 · 08 · 09",
    accentColor: "#B32B2B",
    ctaLabel: "Explore Single-Family Services & Projects",
  },
  {
    slug: "multifamily",
    order: "02",
    label: "Multifamily",
    shortLabel: "Multifamily",
    eyebrow: "MARKET 02 · RESIDENTIAL SUITES & BUILDINGS",
    headline: "Multifamily",
    serifAccent: "Services & Projects.",
    subtitle:
      "All 13 Specialties — Roofing, Siding, Framing, Insulation, Drywall, Painting, Flooring, Windows & Doors, Concrete, Masonry, Carpentry, Demolition & General Construction for Multifamily Developments.",
    description:
      "Multi-unit envelopes, acoustic corridors and turnkey unit interiors across thirteen specialties.",
    heroImage: "/curated/properties/duplex-01-brick-cedar-asymmetric.jpg",
    secondaryImages: [
      "/curated/obra/multifamily/mf-siding-seq1-prep.jpg",
      "/curated/obra/multifamily/mf-siding-seq1-install.jpg",
    ],
    totalAvailableBadge: "13 Specialties · 6 Projects",
    typicalSqftRange: "3,600 – 45,000+ Sq. Ft.",
    typicalConfigLabel: "13 Trades · Envelope · Structural · Interiors · Turnkey",
    csiDivisions: "CSI DIV 03 · 04 · 06 · 07 · 08 · 09",
    accentColor: "#B32B2B",
    ctaLabel: "Explore Multifamily Services & Projects",
  },
  {
    slug: "townhomes",
    order: "03",
    label: "Townhomes",
    shortLabel: "Townhomes",
    eyebrow: "MARKET 03 · ATTACHED BRICK & STONE RESIDENCES",
    headline: "Townhomes",
    serifAccent: "Services & Projects.",
    subtitle:
      "All 13 Specialties — Roofing, Siding, Framing, Insulation, Drywall, Painting, Flooring, Windows & Doors, Concrete, Masonry, Carpentry, Demolition & General Construction for Attached Townhomes.",
    description:
      "Fire-rated party walls, brick facades and white-oak stair packages built for townhome living.",
    heroImage: "/curated/properties/townhouse-02-corner-masonry-cedar-row.jpg",
    secondaryImages: [
      "/curated/obra/townhomes/tw-siding-seq1-prep.jpg",
      "/curated/obra/townhomes/tw-siding-seq1-install.jpg",
    ],
    totalAvailableBadge: "13 Specialties · 6 Row Developments",
    typicalSqftRange: "2,250 – 3,300 Sq. Ft. / Unit",
    typicalConfigLabel: "13 Trades · Envelope · Structural · Interiors · Turnkey",
    csiDivisions: "CSI DIV 03 · 04 · 06 · 07 · 08 · 09",
    accentColor: "#B32B2B",
    ctaLabel: "Explore Townhome Services & Projects",
  },
  {
    slug: "commercial",
    order: "04",
    label: "Commercial",
    shortLabel: "Commercial",
    eyebrow: "MARKET 04 · ARCHITECTURAL, OFFICE, RETAIL & INDUSTRIAL",
    headline: "Commercial",
    serifAccent: "Services & Projects.",
    subtitle:
      "All 13 Specialties — Commercial Roofing, Cladding, Steel Framing, Insulation, Drywall, Painting, Flooring, Storefront Windows & Doors, Concrete, Masonry, Millwork, Demolition & Turnkey Buildouts.",
    description:
      "Curtain wall, structural steel and polished interiors delivered for commercial properties.",
    heroImage: "/curated/properties/mkt-com-roofing-greenroof.jpg",
    secondaryImages: [
      "/curated/obra/commercial/com-roofing-seq1-prep.jpg",
      "/curated/obra/commercial/com-roofing-seq1-install.jpg",
    ],
    totalAvailableBadge: "13 Specialties · 6 Facilities",
    typicalSqftRange: "14,500 – 64,000 Sq. Ft.",
    typicalConfigLabel: "13 Trades · Envelope · Steel & Concrete · Storefront · Buildouts",
    csiDivisions: "CSI DIV 03 · 04 · 05 · 07 · 08 · 09 · 26",
    accentColor: "#B32B2B",
    ctaLabel: "Explore Commercial Services & Projects",
  },
] as const;

export const PROPERTY_LISTINGS: readonly PropertyListing[] = [
  // ── 01 / SINGLE-FAMILY HOMES (6 PROPERTIES) ──
  {
    id: "sfh-101",
    code: "SFH-101",
    category: "single-family",
    title: "The White Oak Modern Farmhouse",
    subtitle: "Detached Residence · Board-and-Batten & Standing-Seam Metal Roof",
    location: "Madison, WI",
    stateCode: "WI",
    sqft: "3,480 Sq. Ft.",
    configuration: "4 Beds · 3.5 Baths · 2-Car Garage",
    availability: "Available · Move-In Ready",
    yearDelivered: "2026 Turnkey",
    csiScope: "CSI DIV 06 · 07 · 09",
    summary:
      "Two-story detached modern farmhouse featuring vertical fiber-cement board-and-batten siding, black standing-seam metal roof accents, a navy-cabinet chef's kitchen with a marble waterfall island and a coffered-ceiling great room with stone hearth.",
    highlights: [
      "Standing-seam metal & architectural shingle roof system",
      "Custom navy cabinetry kitchen with marble waterfall island & white-oak floors",
      "Coffered living room ceiling with built-in cabinetry & stone fireplace",
    ],
    triptych: [
      {
        src: "/curated/hero/res-farmhouse-metal.jpg",
        label: "Board-and-Batten Farmhouse & Standing-Seam Roof",
      },
      {
        src: "/curated/properties/interior-singlefamily-greatroom-stone.jpg",
        label: "Step Inside: Stone Hearth Great Room & Porch View",
      },
      {
        src: "/curated/hero/res-navy-kitchen.jpg",
        label: "Navy Shaker Chef's Kitchen & Marble Waterfall Island",
      },
    ],
  },
  {
    id: "sfh-102",
    code: "SFH-102",
    category: "single-family",
    title: "The Cedar Ridge Executive Residence",
    subtitle: "Custom Home · Natural Cedar Siding & Finished Lower-Level Suite",
    location: "Naperville, IL",
    stateCode: "IL",
    sqft: "4,120 Sq. Ft.",
    configuration: "5 Beds · 4 Baths · Finished Basement",
    availability: "Available · Move-In Ready",
    yearDelivered: "2026 Turnkey",
    csiScope: "CSI DIV 06 · 07 · 08 · 09",
    summary:
      "Executive Residence crafted with warm natural cedar and charcoal lap siding, expansive wrap-around timber decking, a white shaker chef's kitchen and a fully finished lower-level media and entertainment suite.",
    highlights: [
      "Natural cedar & charcoal architectural siding with wrap deck",
      "Custom white shaker kitchen with oversized quartz island",
      "Finished lower-level media lounge with custom built-in millwork",
    ],
    triptych: [
      {
        src: "/curated/hero/res-cedar-deck-home.jpg",
        label: "Natural Cedar & Charcoal Custom Home",
      },
      {
        src: "/curated/pairs/div03_02_despues.jpg",
        label: "Custom White Shaker Kitchen & Waterfall Island",
      },
      {
        src: "/curated/capabilities/res-basement-media.jpg",
        label: "Finished Lower-Level Media & Entertainment Suite",
      },
    ],
  },
  {
    id: "sfh-103",
    code: "SFH-103",
    category: "single-family",
    title: "The Highland Gable Estate",
    subtitle: "Detached Estate · Architectural Gable Roof & Custom Millwork",
    location: "Austin, TX",
    stateCode: "TX",
    sqft: "3,890 Sq. Ft.",
    configuration: "4 Beds · 4 Baths · Study & Covered Patio",
    availability: "Available · Turnkey Delivery",
    yearDelivered: "2026 Turnkey",
    csiScope: "CSI DIV 04 · 06 · 07 · 09",
    summary:
      "Stately Detached residence with high-pitch architectural shingle gables, masonry chimney detailing, custom living-room bookcases and solid white-oak stair carpentry.",
    highlights: [
      "High-pitch storm-rated architectural shingle roof & copper flashing",
      "Floor-to-ceiling custom built-in bookcases & stone fireplace mantel",
      "Hand-finished white-oak stair treads, risers & balustrade",
    ],
    triptych: [
      {
        src: "/curated/hero/res-estate-roofing.jpg",
        label: "Architectural Gable Roof, Stone & Masonry Chimney",
      },
      {
        src: "/curated/pairs/div01_03_despues.jpg",
        label: "Built-In Bookcases, Fireplace Mantel & Oak Beams",
      },
      {
        src: "/curated/residential/div01_05_despues.jpg",
        label: "Custom White-Oak Staircase & Balustrade",
      },
    ],
  },
  {
    id: "sfh-104",
    code: "SFH-104",
    category: "single-family",
    title: "The Timberline Outdoor-Living House",
    subtitle: "Residence · Multi-Tier Timber Deck & Open-Concept Interior",
    location: "Minneapolis, MN",
    stateCode: "MN",
    sqft: "3,240 Sq. Ft.",
    configuration: "4 Beds · 3 Baths · Multi-Tier Deck",
    availability: "Available · Move-In Ready",
    yearDelivered: "2026 Turnkey",
    csiScope: "CSI DIV 03 · 06 · 07 · 09",
    summary:
      "Designed for indoor-outdoor living, this Detached house combines a two-story multi-tier structural timber deck and broom-finished concrete patio with an open-concept hardwood kitchen and dining floor plan.",
    highlights: [
      "Engineered multi-tier timber deck with integrated stair lighting",
      "Open-concept kitchen, hardwood flooring & recessed LED grid",
      "Broom-finished concrete patio, walkways & landscaped perimeter",
    ],
    triptych: [
      {
        src: "/curated/hero/res-multitier-deck.jpg",
        label: "Two-Story Residence & Multi-Tier Timber Deck",
      },
      {
        src: "/curated/residential/div01_08_despues.jpg",
        label: "Open-Concept Kitchen, Hardwood Floors & Recessed Lighting",
      },
      {
        src: "/curated/residential/div01_07_despues.jpg",
        label: "Private Rear Concrete Patio & Landscaped Yard",
      },
    ],
  },
  {
    id: "sfh-105",
    code: "SFH-105",
    category: "single-family",
    title: "The Heritage Board-and-Batten House",
    subtitle: "Residence · Crisp White Envelope & Inset Cabinetry",
    location: "Ann Arbor, MI",
    stateCode: "MI",
    sqft: "2,960 Sq. Ft.",
    configuration: "4 Beds · 2.5 Baths · Covered Front Porch",
    availability: "Available · Turnkey Delivery",
    yearDelivered: "2026 Turnkey",
    csiScope: "CSI DIV 06 · 07 · 08 · 09",
    summary:
      "Classic Residence completely finished with crisp white board-and-batten siding, black-frame low-E windows, custom inset kitchen cabinetry and a new dimensional shingle roof.",
    highlights: [
      "Full exterior fiber-cement board-and-batten siding & trim package",
      "Bespoke inset kitchen cabinetry with stone countertops",
      "Complete ice-and-water shield & dimensional shingle roof system",
    ],
    triptych: [
      {
        src: "/curated/pairs/div02_02_despues.jpg",
        label: "Crisp White Board-and-Batten Residence",
      },
      {
        src: "/curated/magazine/revista_ca_cab_1.jpg",
        label: "Custom Inset Cabinetry & Stone Countertops",
      },
      {
        src: "/curated/residential/r3.jpg",
        label: "Architectural Dimensional Shingle Roof System",
      },
    ],
  },
  {
    id: "sfh-106",
    code: "SFH-106",
    category: "single-family",
    title: "The Lakefront Craftsman Residence",
    subtitle: "Residence · Fiber-Cement Lap Siding & Wide-Plank Oak",
    location: "Milwaukee, WI",
    stateCode: "WI",
    sqft: "3,610 Sq. Ft.",
    configuration: "4 Beds · 3.5 Baths · Sunroom & mudroom",
    availability: "Available · Move-In Ready",
    yearDelivered: "2026 Turnkey",
    csiScope: "CSI DIV 06 · 07 · 08 · 09",
    summary:
      "Turnkey Residence featuring weather-resistant fiber-cement lap siding, black architectural casement windows and wide-plank white-oak flooring across the main living and sunroom levels.",
    highlights: [
      "Insulated fiber-cement lap siding & custom craftsman exterior trim",
      "Energy-efficient black-frame architectural window package",
      "Wide-plank hardwood flooring & level-5 smooth drywall interiors",
    ],
    triptych: [
      {
        src: "/curated/residential/s1.jpg",
        label: "Fiber-Cement Lap Siding & Custom Trim Envelope",
      },
      {
        src: "/curated/residential/div01_04_despues.jpg",
        label: "Black-Frame Architectural Window & Trim Package",
      },
      {
        src: "/curated/pairs/div03_04_despues.jpg",
        label: "Refinished Wide-Plank Hardwood & Sunroom Suite",
      },
    ],
  },

  // ── 02 / DUPLEXES (6 PROPERTIES) ──
  {
    id: "dpx-201",
    code: "DPX-201",
    category: "multifamily",
    title: "The Harborview Brick & Cedar Stepped Two-Unit Residence",
    subtitle: "Asymmetric Two-Wing Residence · 2-Story Brick Colonial + 1.5-Story Cedar Wing",
    location: "Milwaukee, WI",
    stateCode: "WI",
    sqft: "3,640 Sq. Ft. Total",
    configuration: "2 Units · 3 Beds / 2.5 Baths Each",
    availability: "Available · Move-In Ready",
    yearDelivered: "2026 Turnkey",
    csiScope: "CSI DIV 04 · 06 · 07 · 09 · 26",
    summary:
      "Turnkey stepped-volume Two-Unit Residence designed with a two-story red-brick primary wing and classical portico on the left, paired with a recessed 1.5-story natural cedar dormer residence and private driveway garage on the right.",
    highlights: [
      "Asymmetric two-wing massing: 2-story brick colonial + 1.5-story cedar wing",
      "Sound-isolated STC-60 party wall & independent 200A electrical panels",
      "Custom white shaker & quartz island kitchens in both residences",
    ],
    triptych: [
      {
        src: "/curated/properties/duplex-01-brick-cedar-asymmetric.jpg",
        label: "Curbside 2-Story Brick & 1.5-Story Cedar Two-Unit Residence",
      },
      {
        src: "/curated/properties/interior-duplex-brick-living.jpg",
        label: "Step Inside: Great Room & Brick Porch Sightline",
      },
      {
        src: "/curated/properties/interior-duplex-brick-kitchen.jpg",
        label: "Chef's Kitchen, Waterfall Island & Brick Window View",
      },
    ],
  },
  {
    id: "dpx-202",
    code: "DPX-202",
    category: "multifamily",
    title: "The Oakwood Limestone & Stucco Offset Two-Unit Residence",
    subtitle: "Contemporary Offset-Volume Two-Unit Residence · Forward Limestone Cube + Recessed Garage Wing",
    location: "Madison, WI",
    stateCode: "WI",
    sqft: "3,880 Sq. Ft. Total",
    configuration: "2 Units · 3 Beds / 2.5 Baths Each",
    availability: "Available · Move-In Ready",
    yearDelivered: "2026 Turnkey",
    csiScope: "CSI DIV 04 · 06 · 07 · 08 · 09",
    summary:
      "Contemporary asymmetric Two-Unit Residence pairing a forward-projecting two-story quarry limestone residence with a cantilevered steel entry awning on the left, and a set-back stucco-and-cedar residence with an integrated garage on the right.",
    highlights: [
      "Forward quarry limestone volume + recessed stucco & cedar garage wing",
      "Owner's unit rift-oak kitchen with a stone waterfall island",
      "Porcelain tile bathrooms, frameless glass showers & dual laundry",
    ],
    triptych: [
      {
        src: "/curated/properties/duplex-02-limestone-stucco-asymmetric.jpg",
        label: "Curbside Offset Limestone & Stucco-Cedar Two-Unit Residence",
      },
      {
        src: "/curated/properties/interior-limestone-modern-living.jpg",
        label: "Step Inside: Limestone Pier Living & Kitchen",
      },
      {
        src: "/curated/properties/interior-limestone-modern-kitchen.jpg",
        label: "Rift-Oak & Slate Chef's Kitchen Looking at Limestone Courtyard",
      },
    ],
  },
  {
    id: "dpx-203",
    code: "DPX-203",
    category: "multifamily",
    title: "The Meridian L-Plan Brick & Siding Two-Unit Residence",
    subtitle: "L-Shaped Dual Residence · Projecting Brick Gable + Stepped Side-Porch Wing",
    location: "Indianapolis, IN",
    stateCode: "IN",
    sqft: "3,380 Sq. Ft. Total",
    configuration: "2 Units · 3 Beds / 2 Baths Each",
    availability: "Available · Turnkey Delivery",
    yearDelivered: "2026 Turnkey",
    csiScope: "CSI DIV 04 · 06 · 07 · 09",
    summary:
      "Authentic L-shaped neighborhood Two-Unit Residence featuring a two-story red-brick front gable with a corner covered stoop for Unit A, and a 14-foot stepped-back fiber-cement wing with its own covered porch and attached garage for Unit B.",
    highlights: [
      "Asymmetric L-plan layout with separate street and driveway entries",
      "Dual electric meters, independent HVAC & custom inset kitchen cabinetry",
      "Private concrete driveway apron, attached garage & corner stoop",
    ],
    triptych: [
      {
        src: "/curated/properties/duplex-03-columbus-lplan-brick.jpg",
        label: "Curbside L-Shaped Red Brick Gable & Siding Two-Unit Residence",
      },
      {
        src: "/curated/properties/interior-custom-foyer-oak-staircase.jpg",
        label: "Step Inside: Entry Foyer, Oak Stair & Kitchen View",
      },
      {
        src: "/curated/magazine/revista_ca_cab_1.jpg",
        label: "Dual-Unit Custom Kitchen Cabinetry & Stone Counters",
      },
    ],
  },
  {
    id: "dpx-204",
    code: "DPX-204",
    category: "multifamily",
    title: "The Evanston Corner Masonry Two-Story Brick Residence",
    subtitle: "Classic Corner Two-Unit Residence · Angled Window Bay & Limestone Entry Arch",
    location: "Chicago / Evanston, IL",
    stateCode: "IL",
    sqft: "3,960 Sq. Ft. Total",
    configuration: "2 Units · 3 Beds / 2 Baths Each",
    availability: "Available · Move-In Ready",
    yearDelivered: "2026 Turnkey",
    csiScope: "CSI DIV 04 · 06 · 07 · 08 · 09",
    summary:
      "Fully renovated corner-lot Chicago brick Two-Story Brick Residence featuring an asymmetric three-window masonry bay on the left, a carved limestone arched entrance on the right, full-floor apartments and a detached brick alley garage.",
    highlights: [
      "Corner brick Two-Story Brick Residence with off-center carved limestone entry arch",
      "Sunlit open-concept kitchen and dining rooms on both floors",
      "Detached masonry alley garage & private rear timber decks",
    ],
    triptych: [
      {
        src: "/curated/properties/duplex-04-evanston-corner-twoflat.jpg",
        label: "Corner Brick Two-Unit Residence & Limestone Entry Arch",
      },
      {
        src: "/curated/residential/div01_08_despues.jpg",
        label: "Bright Open-Concept Dining & Kitchen Suite",
      },
      {
        src: "/curated/pairs/div01_02_despues.jpg",
        label: "Private Divided Rear Timber Decks & Outdoor Living",
      },
    ],
  },
  {
    id: "dpx-205",
    code: "DPX-205",
    category: "multifamily",
    title: "The Summit Buff-Brick & Dormer Two-Unit Residence",
    subtitle: "Asymmetric Two-Unit Residence · Hip-Roof Buff Brick + Sage Dormer Wing",
    location: "Minneapolis, MN",
    stateCode: "MN",
    sqft: "3,720 Sq. Ft. Total",
    configuration: "2 Units · 3–4 Beds / 2.5 Baths Each",
    availability: "Available · Move-In Ready",
    yearDelivered: "2026 Turnkey",
    csiScope: "CSI DIV 04 · 06 · 07 · 09",
    summary:
      "Upper-Midwest asymmetric Two-Unit Residence combining a two-story buff-brick front residence with an off-center porch and a stepped-back dark-sage dormer wing with its own side driveway and covered mudroom entry.",
    highlights: [
      "2-story buff-brick front unit + stepped-back sage siding dormer unit",
      "Coffered ceilings, custom built-ins & stone hearth in primary unit",
      "Independent utility metering, 30-year architectural roof & side drive",
    ],
    triptych: [
      {
        src: "/curated/properties/duplex-05-minneapolis-buffbrick-dormer.jpg",
        label: "Buff-Brick Hip-Roof & Stepped Sage Dormer Two-Unit Residence",
      },
      {
        src: "/curated/hero/res-coffered-hearth.jpg",
        label: "Primary Unit Coffered Living Room & Fireplace",
      },
      {
        src: "/curated/residential/r1.jpg",
        label: "30-Year Architectural Shingle Roof & Ridge Vent",
      },
    ],
  },
  {
    id: "dpx-206",
    code: "DPX-206",
    category: "multifamily",
    title: "The Oak Lawn Limestone & Cedar Infill Two-Unit Residence",
    subtitle: "Modern Asymmetric Infill Two-Unit Residence · Texas Limestone Cube + Shed-Roof Carport Wing",
    location: "Dallas / Austin, TX",
    stateCode: "TX",
    sqft: "3,760 Sq. Ft. Total",
    configuration: "2 Units · 3 Beds / 2.5 Baths Each",
    availability: "Available · Turnkey Delivery",
    yearDelivered: "2026 Turnkey",
    csiScope: "CSI DIV 04 · 06 · 07 · 09",
    summary:
      "Modern Texas infill Two-Unit Residence designed with two distinct asymmetric volumes: a two-story flat-roof native limestone residence on the left and a recessed shed-roof charcoal stucco and cedar residence over a tucked carport on the right.",
    highlights: [
      "Asymmetric dual-volume design: limestone cube + shed-roof cedar wing",
      "Custom built-in bookcases & trim carpentry in both units",
      "Engineered hardwood over acoustic sound-deadening underlayment",
    ],
    triptych: [
      {
        src: "/curated/properties/duplex-06-austin-limestone-infill.jpg",
        label: "Curbside Texas Limestone & Cedar Infill Two-Unit Residence",
      },
      {
        src: "/curated/properties/interior-limestone-modern-living.jpg",
        label: "Step Inside: Limestone Pier Living & Kitchen",
      },
      {
        src: "/curated/properties/interior-primary-suite-oak-bedroom.jpg",
        label: "Upper Level: Primary Suite & En-Suite Spa Bath",
      },
    ],
  },

  // ── 03 / TOWNHOUSES (6 PROPERTIES) ──
  {
    id: "twn-301",
    code: "TWN-301",
    category: "townhomes",
    title: "The Lincoln Park Brick & Bay Residences",
    subtitle: "Stepped Masonry Parapets, Projecting Bays & Private Side Alley",
    location: "Chicago, IL",
    stateCode: "IL",
    sqft: "2,840 Sq. Ft. / Unit",
    configuration: "3 Stories · 3 Beds · 3.5 Baths",
    availability: "Available · Multiple Units",
    yearDelivered: "2026 Turnkey",
    csiScope: "CSI DIV 04 · 06 · 07 · 08 · 09",
    summary:
      "Three-unit masonry community built in alternating red clay and buff limestone brick with stepped parapet rooflines, asymmetric projecting bay windows, raised stone stoops and three-level white-oak staircases.",
    highlights: [
      "Alternating red-brick & buff-masonry facades with projecting bays",
      "Parlor-level navy & quartz island kitchen with dining terrace",
      "Solid white-oak staircase connecting all three residential levels",
    ],
    triptych: [
      {
        src: "/curated/properties/townhouse-01-brick-limestone-row.jpg",
        label: "Curbside Stepped Red & Buff Brick Facades & Limestone Stoops",
      },
      {
        src: "/curated/properties/interior-townhouse-living-bay.jpg",
        label: "Step Inside: Parlor Living Room & 3-Window Street Bay",
      },
      {
        src: "/curated/properties/interior-townhouse-rooftop-terrace.jpg",
        label: "Top Level: Cedar Pergola Rooftop Terrace & Outdoor Kitchen",
      },
    ],
  },
  {
    id: "twn-302",
    code: "TWN-302",
    category: "townhomes",
    title: "The West Loop Corner Limestone & Cedar Residences",
    subtitle: "Corner 3-Unit Elevation · Charcoal Brick, Limestone & Corner Balconies",
    location: "Naperville / Chicago, IL",
    stateCode: "IL",
    sqft: "2,940 Sq. Ft. / Unit",
    configuration: "3 Stories · 4 Beds · 3.5 Baths",
    availability: "Available · Move-In Ready",
    yearDelivered: "2026 Turnkey",
    csiScope: "CSI DIV 04 · 06 · 07 · 09",
    summary:
      "Corner-lot three-story community featuring asymmetric stepped volumes in dark manganese brick, cut limestone and warm cedar panels, with cantilevered corner glass balconies and waterfall quartz kitchens.",
    highlights: [
      "Asymmetric corner massing in charcoal brick, cut stone & cedar",
      "Main-level rift-oak kitchen with stone waterfall island",
      "Turnkey interior finishes, wide-plank oak & recessed lighting",
    ],
    triptych: [
      {
        src: "/curated/properties/townhouse-02-corner-masonry-cedar-row.jpg",
        label: "Corner Charcoal Brick, Cut Limestone & Cedar Rain-Screen Bays",
      },
      {
        src: "/curated/properties/interior-limestone-modern-living.jpg",
        label: "Step Inside: Limestone Living & Waterfall Kitchen",
      },
      {
        src: "/curated/pairs/div03_02_despues.jpg",
        label: "Main-Level Waterfall Quartz Kitchen & Custom Millwork",
      },
    ],
  },
  {
    id: "twn-303",
    code: "TWN-303",
    category: "townhomes",
    title: "The Gold Coast Mansard & Brownstone Residences",
    subtitle: "Renovated Brick & Brownstone Facades · Slate Mansard Roofs & Side Walk",
    location: "Milwaukee, WI",
    stateCode: "WI",
    sqft: "2,760 Sq. Ft. / Unit",
    configuration: "3 Stories · 3 Beds · 3 Baths",
    availability: "Available · Turnkey Delivery",
    yearDelivered: "2026 Turnkey",
    csiScope: "CSI DIV 04 · 06 · 07 · 09 · 22",
    summary:
      "Classic three-story brick and brownstone residences restored with slate mansard dormers, asymmetric parlor-level polygonal bay windows, off-center stone entry stoops and designer interior kitchens and baths.",
    highlights: [
      "Asymmetric brownstone bays, brick facades & slate mansard dormers",
      "Designer island kitchen with custom cabinetry & stone counters",
      "Top-floor primary bathroom with dual vanity & walk-in shower",
    ],
    triptych: [
      {
        src: "/curated/properties/townhouse-03-brownstone-mansard-row.jpg",
        label: "Curbside Brick & Brownstone Facades with Mansard Dormers",
      },
      {
        src: "/curated/properties/interior-townhouse-parlor-kitchen.jpg",
        label: "Step Inside: Parlor Bay Window & Quartz Island",
      },
      {
        src: "/curated/residential/div04_05_despues.jpg",
        label: "Primary Suite Bathroom, Dual Vanity & Walk-In Shower",
      },
    ],
  },
  {
    id: "twn-304",
    code: "TWN-304",
    category: "townhomes",
    title: "The North Avenue End-Unit Brick Residences",
    subtitle: "Corner End-Unit Masonry Block · Exposed Chimney Breast & Stepped Parapets",
    location: "Minneapolis, MN",
    stateCode: "MN",
    sqft: "2,810 Sq. Ft. / Unit",
    configuration: "3 Stories · 3 Beds · 3.5 Baths",
    availability: "Available · Move-In Ready",
    yearDelivered: "2026 Turnkey",
    csiScope: "CSI DIV 04 · 06 · 07 · 09",
    summary:
      "Corner end-unit masonry residences featuring an exposed brick side chimney breast, staggered side-elevation window openings, raised limestone stoops with wrought-iron railings and coffered parlor living rooms.",
    highlights: [
      "Corner end-unit brick facade with exposed side chimney stack",
      "Parlor-level great room with coffered ceiling & stone hearth",
      "Engineered framing with 2-hour masonry fire separation",
    ],
    triptych: [
      {
        src: "/curated/properties/townhouse-04-chicago-endunit-brick.jpg",
        label: "Corner End-Unit Brick Masonry & Side Chimney Elevation",
      },
      {
        src: "/curated/hero/res-coffered-hearth.jpg",
        label: "Parlor-Level Living Room, Hearth & Built-In Shelving",
      },
      {
        src: "/curated/commercial/cx_f2.jpg",
        label: "Fire-Rated Party-Wall & Structural Framing",
      },
    ],
  },
  {
    id: "twn-305",
    code: "TWN-305",
    category: "townhomes",
    title: "The Highland Stepped-Grade Brick Residences",
    subtitle: "Sloping-Street Masonry Elevations · Stepped Roofline & Off-Center Stoops",
    location: "St. Louis, MO",
    stateCode: "MO",
    sqft: "2,520 Sq. Ft. / Unit",
    configuration: "2.5 Stories · 3 Beds · 2.5 Baths",
    availability: "Available · Turnkey Delivery",
    yearDelivered: "2026 Turnkey",
    csiScope: "CSI DIV 04 · 06 · 07 · 08 · 09",
    summary:
      "Stepped brick residences following a natural sloping street grade, with asymmetric two-bay facades, alternating red-brick and charcoal-slate masonry and sunlit open-concept interiors.",
    highlights: [
      "Stepped-grade rooflines following natural street topography",
      "Open-concept hardwood great room and island kitchen",
      "Three-phase continuous roof deck, underlayment & slate-shingle system",
    ],
    triptych: [
      {
        src: "/curated/properties/townhouse-05-stepped-grade-rowhouses.jpg",
        label: "Stepped-Grade Brick & Slate Facades on Sloping Street",
      },
      {
        src: "/curated/residential/div01_08_despues.jpg",
        label: "Sunlit Parlor Kitchen & Hardwood Great Room",
      },
      {
        src: "/curated/properties/mkt-mf-roofing.jpg",
        label: "Continuous Roof Deck, Parapet Flashing & Architectural Shingles",
      },
    ],
  },
  {
    id: "twn-306",
    code: "TWN-306",
    category: "townhomes",
    title: "The Cedar & Stone Three-Story Residences",
    subtitle: "Natural Stone Base, Cedar Gables & Private Ground-Level Garages",
    location: "Grand Rapids, MI",
    stateCode: "MI",
    sqft: "2,680 Sq. Ft. / Unit",
    configuration: "3 Stories · 3 Beds · 3.5 Baths · Garage",
    availability: "Available · Multiple Units",
    yearDelivered: "2026 Turnkey",
    csiScope: "CSI DIV 04 · 06 · 07 · 09",
    summary:
      "Three-story residential community featuring natural stone ground-level masonry, alternating slate-blue board-and-batten and warm cedar gables, private driveways with garages and custom interior millwork.",
    highlights: [
      "3-story stone base, slate board-and-batten & cedar gable elevations",
      "Custom interior casing, solid-core doors & finish carpentry",
      "Top-floor primary bedroom suite with refinished oak floors",
    ],
    triptych: [
      {
        src: "/curated/capabilities/mf-townhomes-row.jpg",
        label: "Three-Story Stone, Cedar & Board-and-Batten Street Elevation",
      },
      {
        src: "/curated/magazine/revista_ca_finish_1.jpg",
        label: "Custom Millwork, Trim Carpentry & Interior Doors",
      },
      {
        src: "/curated/pairs/div03_04_despues.jpg",
        label: "Top-Floor Primary Bedroom Suite & Hardwood Flooring",
      },
    ],
  },

  // ── 04 / COMMERCIAL PROPERTIES (6 PROPERTIES) ──
  {
    id: "com-401",
    code: "COM-401",
    category: "commercial",
    title: "The Limestone Atrium Corporate Center",
    subtitle: "Class-A Architectural Office Property · 3-Story Limestone & Curtain-Wall HQ",
    location: "Oak Brook / Chicago, IL",
    stateCode: "IL",
    sqft: "42,500 Sq. Ft.",
    configuration: "3 Stories · Class-A Corporate HQ & Suites",
    availability: "Available · Move-In Ready",
    yearDelivered: "2026 Turnkey",
    csiScope: "CSI DIV 04 · 05 · 08 · 09",
    summary:
      "Three-story Class-A Architectural office building featuring an architectural limestone and glass curtain-wall facade, a double-height atrium reception lobby and turnkey executive boardroom and tenant suites.",
    highlights: [
      "Limestone masonry piers & insulated low-E glass curtain wall",
      "Double-height limestone atrium lobby with custom reception desk",
      "Acoustic wood-slat executive conference suites & LED lighting",
    ],
    triptych: [
      {
        src: "/curated/hero/com-hq-sunset.jpg",
        label: "Three-Story Limestone & Curtain-Wall Corporate HQ",
      },
      {
        src: "/curated/hero/com-lobby-limestone.jpg",
        label: "Double-Height Limestone Atrium & Reception Millwork",
      },
      {
        src: "/curated/capabilities/com-boardroom.jpg",
        label: "Executive Acoustic Wood-Slat Conference Suite",
      },
    ],
  },
  {
    id: "com-402",
    code: "COM-402",
    category: "commercial",
    title: "The Ironworks Mixed-Use Architectural Building",
    subtitle: "Architectural Office & Retail Property · Structural Brick, Steel & Walnut Fit-Out",
    location: "Milwaukee, WI",
    stateCode: "WI",
    sqft: "36,800 Sq. Ft.",
    configuration: "4 Stories · Street Retail + 3 Office Floors",
    availability: "Available · Turnkey Delivery",
    yearDelivered: "2026 Turnkey",
    csiScope: "CSI DIV 04 · 05 · 06 · 08 · 09",
    summary:
      "Four-story brick and structural steel Architectural property combining street-level storefront retail with three upper floors of turnkey walnut-and-glass executive office suites and client lounges.",
    highlights: [
      "Structural steel frame, masonry facade & thermally broken glazing",
      "Custom walnut reception millwork & acoustic glass office partitions",
      "Turnkey executive tenant lounge, library & hospitality bar",
    ],
    triptych: [
      {
        src: "/curated/hero/com-dusk-steel.jpg",
        label: "Architectural Brick, Steel & Glass Architectural Building",
      },
      {
        src: "/curated/hero/com-reception-walnut.jpg",
        label: "Walnut & Glass Executive Reception & Tenant Suite",
      },
      {
        src: "/curated/capabilities/com-walnut-lounge.jpg",
        label: "Custom Walnut Architectural Tenant Lounge",
      },
    ],
  },
  {
    id: "com-403",
    code: "COM-403",
    category: "commercial",
    title: "The Stonebridge Retail & Promenade Plaza",
    subtitle: "Multi-Tenant Architectural Plaza · Stone Masonry Envelope & Turnkey Retail Suites",
    location: "Plano / Dallas, TX",
    stateCode: "TX",
    sqft: "28,400 Sq. Ft.",
    configuration: "6 Architectural Suites · Retail & Hospitality",
    availability: "Available · Multiple Units",
    yearDelivered: "2026 Turnkey",
    csiScope: "CSI DIV 04 · 06 · 08 · 09 · 26",
    summary:
      "High-visibility Architectural retail and dining plaza constructed with natural stone veneer piers, charcoal steel canopies, boutique LED retail fit-outs and turnkey restaurant/hospitality suites.",
    highlights: [
      "Stone masonry facade, storefront glazing & pedestrian plaza walkways",
      "Boutique retail suite with custom display millwork & LED clouds",
      "Turnkey restaurant & hospitality build-out with acoustic ceiling",
    ],
    triptych: [
      {
        src: "/curated/hero/com-plaza-stone.jpg",
        label: "Stone Masonry & Charcoal Storefront Architectural Plaza",
      },
      {
        src: "/curated/capabilities/com-retail-led.jpg",
        label: "Flagship Retail Millwork & Suspended LED Clouds",
      },
      {
        src: "/curated/commercial/com_01_1.jpg",
        label: "Turnkey Restaurant & Hospitality Dining Build-Out",
      },
    ],
  },
  {
    id: "com-404",
    code: "COM-404",
    category: "commercial",
    title: "The Northstar Curtain-Wall Office Pavilion",
    subtitle: "Architectural Medical & Professional Building · 2-Story Glass & Metal Envelope",
    location: "Minneapolis, MN",
    stateCode: "MN",
    sqft: "31,200 Sq. Ft.",
    configuration: "2 Stories · Professional & Medical Suites",
    availability: "Available · Move-In Ready",
    yearDelivered: "2026 Turnkey",
    csiScope: "CSI DIV 05 · 07 · 08 · 09 · 22",
    summary:
      "Two-story Architectural office and medical pavilion featuring a curtain-wall and architectural metal panel exterior, open-plan glass-partition offices and hygienic clinical corridor build-outs.",
    highlights: [
      "Two-story aluminum curtain-wall & insulated metal panel facade",
      "Glass-partition executive offices & open-plan collaborative workstations",
      "Healthcare-ready clinical corridors with hygienic sheet-vinyl flooring",
    ],
    triptych: [
      {
        src: "/curated/commercial/cx_o3.jpg",
        label: "Two-Story Curtain-Wall & Architectural Metal Panel Pavilion",
      },
      {
        src: "/curated/commercial/com-open-plan-office-fitout.jpg",
        label: "Open-Plan Glass-Partition Office & Tenant Fit-Out",
      },
      {
        src: "/curated/commercial/com-clinical-corridor.jpg",
        label: "Clinical & Medical Professional Corridor Suite",
      },
    ],
  },
  {
    id: "com-405",
    code: "COM-405",
    category: "commercial",
    title: "The Commerce Park High-Bay Flex & Logistics Hub",
    subtitle: "Industrial & Architectural Facility · 32' Clear Structural Steel & Mezzanine Office",
    location: "Indianapolis, IN",
    stateCode: "IN",
    sqft: "64,000 Sq. Ft.",
    configuration: "High-Bay Warehouse + 8,500 Sq. Ft. Mezzanine Office",
    availability: "Available · Move-In Ready",
    yearDelivered: "2026 Turnkey",
    csiScope: "CSI DIV 03 · 05 · 07 · 09 · 26",
    summary:
      "Heavy-duty Architectural and industrial flex property featuring a 32-foot clear structural steel warehouse bay, two-story interior mezzanine offices, an insulated white TPO roof system and diamond-polished concrete slabs.",
    highlights: [
      "High-bay structural steel framing with integrated mezzanine office",
      "Energy-star white TPO membrane roof & high-efficiency rooftop HVAC",
      "Heavy-load diamond-polished reinforced concrete floor slab",
    ],
    triptych: [
      {
        src: "/curated/commercial/com-flex-logistics-facade.jpg",
        label: "High-Bay Architectural Flex Facility & Mezzanine Office",
      },
      {
        src: "/curated/commercial/cx_x3.jpg",
        label: "32-Foot Clear Structural Steel Frame & Mezzanine Deck",
      },
      {
        src: "/curated/commercial/com-flex-logistics-slab-interior.jpg",
        label: "Heavy-Duty Diamond-Polished Reinforced Concrete Slab",
      },
    ],
  },
  {
    id: "com-406",
    code: "COM-406",
    category: "commercial",
    title: "The Gateway Masonry Architectural Center",
    subtitle: "Architectural Retail & Office Property · Stone Veneer Facade & Porcelain Atrium",
    location: "St. Louis, MO",
    stateCode: "MO",
    sqft: "22,600 Sq. Ft.",
    configuration: "2 Stories · Divisible Architectural Suites",
    availability: "Available · Turnkey Delivery",
    yearDelivered: "2026 Turnkey",
    csiScope: "CSI DIV 04 · 07 · 08 · 09",
    summary:
      "Turnkey two-story Architectural building featuring natural stone veneer and brick masonry elevations, a covered steel entry canopy, insulated storefront glazing and large-format porcelain common lobbies.",
    highlights: [
      "Architectural stone veneer & Architectural storefront glass envelope",
      "Covered structural steel canopy & illuminated fascia signage zone",
      "Large-format porcelain tile lobby, elevator core & tenant corridors",
    ],
    triptych: [
      {
        src: "/curated/properties/mkt-com-stone-masonry.jpg",
        label: "Architectural Stone Veneer & Insulated Storefront Glazing",
      },
      {
        src: "/curated/commercial/com-tenant-space-stone-storefront.jpg",
        label: "Stone-Storefront Tenant Space, Porcelain Floor & Pendant Lighting",
      },
      {
        src: "/curated/commercial/cx_i2.jpg",
        label: "Large-Format Porcelain Lobby & Common Corridor",
      },
    ],
  },
] as const;

export const MARKET_SPECIALTIES_BY_CATEGORY: Readonly<
  Record<PropertyCategorySlug, readonly MarketSpecialtyService[]>
> = {
  "single-family": [
    {
      id: "sfh-spec-roofing",
      code: "SFH-ROOF",
      market: "single-family",
      specialtyId: "roofing",
      specialtyGroup: "envelope",
      specialtyLabel: "Roofing",
      title: "Roofing",
      subtitle: "Standing-Seam Metal, Architectural Shingles & Copper Ridge Detailing",
      csiDivision: "CSI DIV 07 · THERMAL & MOISTURE",
      summary:
        "High-pitch architectural shingle and standing-seam metal roofing engineered for custom residential homes, complete with ice-and-water shield membranes, ridge ventilation and custom copper chimney flashing.",
      deliverables: [
        "Standing-seam metal & Class-4 impact-rated architectural shingles",
        "Ice-and-water eave membranes & balanced ridge ventilation",
        "Seamless aluminum gutters, downspouts & copper chimney flashing",
      ],
      triptych: [
        {
          src: "/curated/hero/res-estate-roofing.jpg",
          label: "High-Pitch Architectural Shingle Roof & Copper Flashing",
        },
        {
          src: "/curated/pairs/div02_02_despues.jpg",
          label: "Multi-Gable Residential Roof & Ridge Ventilation",
        },
        {
          src: "/curated/hero/res-farmhouse-metal.jpg",
          label: "Standing-Seam Metal Roof Accents & Board-and-Batten Gables",
        },
      ],
    },
    {
      id: "sfh-spec-siding",
      code: "SFH-SIDE",
      market: "single-family",
      specialtyId: "siding",
      specialtyGroup: "envelope",
      specialtyLabel: "Siding",
      title: "Siding",
      subtitle: "James Hardie Fiber-Cement, Board-and-Batten & Natural Cedar Cladding",
      csiDivision: "CSI DIV 07 · 08 · EXTERIOR CLADDING",
      summary:
        "Complete residential exterior envelope installations including fiber-cement lap and board-and-batten siding, clear-grade Western Red Cedar accents, housewrap moisture barriers and Low-E window integration.",
      deliverables: [
        "Fiber-cement lap, board-and-batten & natural cedar siding",
        "Vented soffits, PVC trim boards & weather-resistant barriers",
        "Energy-efficient casement windows & insulated entry door systems",
      ],
      triptych: [
        {
          src: "/curated/residential/s1.jpg",
          label: "Craftsman Fiber-Cement Lap Siding & Custom Trim",
        },
        {
          src: "/curated/capabilities/reo-siding-wrap.jpg",
          label: "Weather-Resistant Housewrap & Horizontal Lap Siding Installation",
        },
        {
          src: "/curated/hero/res-cedar-deck-home.jpg",
          label: "Natural Cedar & Charcoal Architectural Cladding",
        },
      ],
    },
    {
      id: "sfh-spec-framing",
      code: "SFH-FRAM",
      market: "single-family",
      specialtyId: "framing",
      specialtyGroup: "structural",
      specialtyLabel: "Framing",
      title: "Framing",
      subtitle: "Dimensional Lumber, Engineered LVL/Glulam Beams & Vaulted Roof Trusses",
      csiDivision: "CSI DIV 06 · WOOD FRAMING",
      summary:
        "Precision residential wood framing for custom homes—including open-span engineered LVL and glulam ridge beams, vaulted great-room roof trusses, ZIP System structural sheathing and architectural window openings.",
      deliverables: [
        "2x6 exterior stud walls & engineered LVL/glulam beam spans",
        "Vaulted scissor & gable roof truss packages with hurricane clips",
        "Taped structural wall & roof sheathing for airtight envelopes",
      ],
      triptych: [
        {
          src: "/curated/properties/mkt-sfh-framing.jpg",
          label: "Custom Timber Framing, Trusses & Glulam Beams",
        },
        {
          src: "/curated/residential/sf-i-joist-osb-subfloor.jpg",
          label: "Engineered Wood I-Joist Floor System & OSB Subfloor Framing",
        },
        {
          src: "/curated/capabilities/fire-wood-framing.jpg",
          label: "Dimensional 2x6 Interior & Exterior Stud Wall Framing",
        },
      ],
    },
    {
      id: "sfh-spec-drywall",
      code: "SFH-DRYW",
      market: "single-family",
      specialtyId: "drywall",
      specialtyGroup: "interiors",
      specialtyLabel: "Drywall",
      title: "Drywall",
      subtitle: "Level-5 Smooth Gypsum Finishes, Vaulted Planes & Recessed Lighting Coves",
      csiDivision: "CSI DIV 09 · GYPSUM BOARD",
      summary:
        "Flawless Level-5 smooth drywall hanging, taping and finishing tailored for custom homes—featuring crisp vaulted ceiling intersections, architectural tray and coffered ceilings, and moisture-resistant bath substrates.",
      deliverables: [
        "Level-5 skim-coated drywall across sun-drenched great rooms",
        "Architectural coffered & tray ceilings with LED cove reveals",
        "Acoustic bedroom insulation & mold-resistant bathroom board",
      ],
      triptych: [
        {
          src: "/curated/properties/sf-drywall-seq1-finish.jpg",
          label: "Level-5 Smooth Gypsum Walls, Recessed Ceiling Lighting & Trim",
        },
        {
          src: "/curated/properties/mkt-sfh-drywall-flooring.jpg",
          label: "Level-5 Smooth Drywall, Recessed Cove Ceiling & Oak Floors",
        },
        {
          src: "/curated/hero/res-coffered-hearth.jpg",
          label: "Coffered Drywall Ceiling & Custom Millwork Integration",
        },
      ],
    },
    {
      id: "sfh-spec-flooring",
      code: "SFH-FLOR",
      market: "single-family",
      specialtyId: "flooring",
      specialtyGroup: "interiors",
      specialtyLabel: "Flooring",
      title: "Flooring",
      subtitle: "Wide-Plank White Oak, Custom Stair Treads & Heated Porcelain Spa Tile",
      csiDivision: "CSI DIV 09 · RESIDENTIAL FLOORING",
      summary:
        "Turnkey residential flooring installations including wide-plank European white oak hardwood, matching solid-oak stair treads and risers, sound-control underlayments and radiant-heated large-format bathroom porcelain.",
      deliverables: [
        "Wide-plank engineered & solid white oak hardwood flooring",
        "Custom flush floor vents, stair nosings & solid oak treads",
        "Heated large-format porcelain & natural marble bathroom tile",
      ],
      triptych: [
        {
          src: "/curated/properties/interior-custom-foyer-oak-staircase.jpg",
          label: "Wide-Plank White Oak Foyer Flooring & Solid Oak Stair Treads",
        },
        {
          src: "/curated/properties/interior-primary-suite-oak-bedroom.jpg",
          label: "Primary Suite Hardwood Flooring & Acoustic Underlayment",
        },
        {
          src: "/curated/capabilities/mit-hardwood-underlay.jpg",
          label: "Engineered White Oak Plank Flooring & Vapor-Barrier Underlayment",
        },
      ],
    },
    {
      id: "sfh-spec-concrete",
      code: "SFH-CONC",
      market: "single-family",
      specialtyId: "concrete",
      specialtyGroup: "structural",
      specialtyLabel: "Concrete",
      title: "Concrete",
      subtitle: "Architectural Saw-Cut Driveways, Exposed-Aggregate Patios & Poured Walls",
      csiDivision: "CSI DIV 03 · RESIDENTIAL CONCRETE",
      summary:
        "Reinforced residential concrete construction from poured foundation walls and basement slabs to architectural saw-cut driveways, cantilevered entry steps and multi-tier outdoor living patios.",
      deliverables: [
        "Poured concrete foundation walls, footings & vapor-sealed slabs",
        "Architectural saw-cut driveways with brick-soldier borders",
        "Broom-finished & exposed-aggregate backyard entertaining patios",
      ],
      triptych: [
        {
          src: "/curated/properties/mkt-sfh-concrete.jpg",
          label: "Architectural Saw-Cut Concrete Driveway & Entry Walkway",
        },
        {
          src: "/curated/residential/sf-walkout-concrete-patio.jpg",
          label: "Lower-Level Walkout Concrete Patio & Integrated Fire Bowl",
        },
        {
          src: "/curated/residential/sf-concrete-apron-curb-sidewalk.jpg",
          label: "Broom-Finished Residential Concrete Curb, Apron & Sidewalk",
        },
      ],
    },
    {
      id: "sfh-spec-stone",
      code: "SFH-STON",
      market: "single-family",
      specialtyId: "stone",
      specialtyGroup: "structural",
      specialtyLabel: "Masonry",
      title: "Masonry",
      subtitle: "Full-Height Ledgestone Fireplaces, Limestone Watertables & Brick Chimneys",
      csiDivision: "CSI DIV 04 · RESIDENTIAL MASONRY",
      summary:
        "Artisanal residential stone and masonry craftsmanship featuring floor-to-ceiling dry-stack stone fireplace hearths, carved limestone mantels, exterior stone wainscoting and masonry chimneys.",
      deliverables: [
        "Floor-to-ceiling natural stone hearths & custom limestone mantels",
        "Exterior stone veneer wainscoting, columns & entry arches",
        "Full-bed brick masonry chimneys & outdoor fireplace structures",
      ],
      triptych: [
        {
          src: "/curated/properties/interior-singlefamily-greatroom-stone.jpg",
          label: "Floor-to-Ceiling Natural Stone Hearth in Residential Great Room",
        },
        {
          src: "/curated/properties/mkt-sfh-stone-exterior.jpg",
          label: "Residential Cut Limestone Watertable, Stone Arch & Chimney Masonry",
        },
        {
          src: "/curated/properties/interior-limestone-modern-living.jpg",
          label: "Honed Limestone Feature Pier in an Open-Plan Living Room",
        },
      ],
    },
    {
      id: "sfh-spec-carpentry",
      code: "SFH-CARP",
      market: "single-family",
      specialtyId: "carpentry",
      specialtyGroup: "interiors",
      specialtyLabel: "Carpentry",
      title: "Carpentry",
      subtitle: "Waterfall Quartz Islands, Shaker Cabinetry & Spa Bathroom Remodels",
      csiDivision: "CSI DIV 06 · 09 · FINISH CARPENTRY",
      summary:
        "Turnkey interior finish carpentry, custom chef's kitchens and primary spa bathrooms for custom homes—including waterfall quartz islands, custom built-in mudroom lockers and solid-core interior doors.",
      deliverables: [
        "Custom shaker & inset kitchen cabinetry with waterfall quartz islands",
        "Frameless glass walk-in showers, freestanding tubs & double vanities",
        "Built-in bookcases, fireplace mantels, crown molding & wainscot trim",
      ],
      triptych: [
        {
          src: "/curated/pairs/div03_02_despues.jpg",
          label: "Custom Walnut Cabinetry & Built-In Millwork",
        },
        {
          src: "/curated/properties/interior-primary-spa-bath-walkin.jpg",
          label: "Primary Suite Spa Bathroom, Freestanding Tub & Glass Shower",
        },
        {
          src: "/curated/hero/res-navy-kitchen.jpg",
          label: "Custom Navy Shaker Kitchen, Marble Waterfall Island & Brass Hood",
        },
      ],
    },
    {
      id: "sfh-spec-insulation",
      code: "SFH-INSU",
      market: "single-family",
      specialtyId: "insulation",
      specialtyGroup: "envelope",
      specialtyLabel: "Insulation",
      title: "Insulation",
      subtitle: "Mineral Wool Batt Assemblies, Air Sealing & Vapor Control",
      csiDivision: "CSI DIV 07 · THERMAL & AIR BARRIERS",
      summary:
        "High-density mineral wool cavity insulation, perimeter acoustic caulking and continuous vapor retarder membranes installed ahead of drywall.",
      deliverables: [
        "Mineral wool batt installation fitted tight around wiring and blocking",
        "Perimeter air sealing at top plates, sills and rough window bucks",
        "Continuous reinforced vapor control membrane across exterior framing",
      ],
      triptych: [
        {
          src: "/curated/obra/single-family/sf-insulation-seq1-prep.jpg",
          label: "Exterior Stud Bays Prepped & Air Sealed Ahead of Insulation",
        },
        {
          src: "/curated/obra/single-family/sf-insulation-seq1-install.jpg",
          label: "High-Density Mineral Wool Cavity Fill & Foam Perimeter Sealing",
        },
        {
          src: "/curated/properties/sf-insulation-seq1-finish.jpg",
          label: "Continuous Insulated Exterior Envelope & Vapor Retarder Complete",
        },
      ],
    },
    {
      id: "sfh-spec-demolition",
      code: "SFH-DEMO",
      market: "single-family",
      specialtyId: "demolition",
      specialtyGroup: "structural",
      specialtyLabel: "Demolition",
      title: "Demolition",
      subtitle: "Selective Interior Gutting, Containment & Clean Structural Shell",
      csiDivision: "CSI DIV 02 · SELECTIVE DEMOLITION",
      summary:
        "Protected selective gutting and debris removal that preserves load-bearing structure while preparing clean framing for rough mechanicals.",
      deliverables: [
        "Floor protection, dust containment barriers & utility isolation prep",
        "Selective non-bearing partition, drywall & finish stripping",
        "Clean swept structural stud shell & subfloor ready for trades",
      ],
      triptych: [
        {
          src: "/curated/obra/single-family/sf-demolition-seq1-prep.jpg",
          label: "Protected Subfloor & Containment Setup Prior to Selective Gut",
        },
        {
          src: "/curated/obra/single-family/sf-demolition-seq1-install.jpg",
          label: "Selective Partition & Cabinetry Stripping Inside Kitchen Shell",
        },
        {
          src: "/curated/properties/sf-demolition-seq1-finish.jpg",
          label: "Clean Swept Structural Stud Frame Ready for Rough Trades",
        },
      ],
    },
    {
      id: "sfh-spec-painting",
      code: "SFH-PAIN",
      market: "single-family",
      specialtyId: "painting",
      specialtyGroup: "interiors",
      specialtyLabel: "Painting",
      title: "Painting",
      subtitle: "Fine-Finish Interior Wall Coatings, Primer Prep & Crisp Trim Enamel",
      csiDivision: "CSI DIV 09 · ARCHITECTURAL COATINGS",
      summary:
        "Disciplined interior prep, uniform primer coats, smooth matte wall finishes and factory-smooth satin enamel trim work.",
      deliverables: [
        "Floor masking, drywall sanding & high-build stain-blocking primer coats",
        "Multi-coat matte architectural wall color & cut-in transitions",
        "Satin enamel baseboards, casings, doors & final quality inspection",
      ],
      triptych: [
        {
          src: "/curated/obra/single-family/sf-painting-seq1-prep.jpg",
          label: "Masked Flooring, Crisp Tape Lines & Primed Living Room Walls",
        },
        {
          src: "/curated/obra/single-family/sf-painting-seq1-install.jpg",
          label: "Olive Architectural Wall Finish Cut Over Primed Surfaces",
        },
        {
          src: "/curated/properties/sf-painting-seq1-finish.jpg",
          label: "Finished Matte Olive Walls & Crisp White Baseboard Trim",
        },
      ],
    },
    {
      id: "sfh-spec-windows-doors",
      code: "SFH-WIND",
      market: "single-family",
      specialtyId: "windows-doors",
      specialtyGroup: "envelope",
      specialtyLabel: "Windows & Doors",
      title: "Windows & Doors",
      subtitle: "Casement Glazing Systems, Sill Flashing & Architectural Entry Doors",
      csiDivision: "CSI DIV 08 · OPENINGS & GLAZING",
      summary:
        "Weathertight sill pan waterproofing, thermally broken casement windows and custom solid-oak entry door assemblies.",
      deliverables: [
        "Sill pan membranes, self-adhered flashing tape & rough opening prep",
        "Plumb installation of black clad casement windows & entry frame",
        "Sealed limestone trim, oak entry door & architectural glazing",
      ],
      triptych: [
        {
          src: "/curated/obra/single-family/sf-windows-doors-seq1-prep.jpg",
          label: "Sill Pan Membranes & Flashed Window & Entry Rough Openings",
        },
        {
          src: "/curated/obra/single-family/sf-windows-doors-seq1-install.jpg",
          label: "Black Casement Window Package & Oak Entry Frame Alignment",
        },
        {
          src: "/curated/properties/sf-windows-doors-seq1-finish.jpg",
          label: "Finished Casement Glazing & Custom White Oak Front Entry",
        },
      ],
    },
    {
      id: "sfh-spec-general-construction",
      code: "SFH-GENL",
      market: "single-family",
      specialtyId: "general-construction",
      specialtyGroup: "structural",
      specialtyLabel: "General Construction",
      title: "General Construction",
      subtitle: "Open-Concept Additions, Structural Beams & Turnkey Interior Delivery",
      csiDivision: "CSI DIV 01–09 · GENERAL CONTRACTING",
      summary:
        "End-to-end structural additions and full interior builds connecting engineered beams, glazing, drywall, cabinetry and oak flooring.",
      deliverables: [
        "Engineered structural beam spans, rough plumbing & framing integration",
        "Drywall enclosure, black patio glazing & initial kitchen cabinet setting",
        "Turnkey white oak millwork, island & continuous hardwood finishes",
      ],
      triptych: [
        {
          src: "/curated/obra/single-family/sf-general-construction-seq1-prep.jpg",
          label: "Open Structural Beam Span, Framing & Kitchen Rough Plumbing",
        },
        {
          src: "/curated/obra/single-family/sf-general-construction-seq1-install.jpg",
          label: "Taped Drywall, Black Patio Glazing & Base Cabinet Boxes Set",
        },
        {
          src: "/curated/properties/sf-general-construction-seq1-finish.jpg",
          label: "Turnkey White Oak Clad Beam, Island & Hardwood Interior",
        },
      ],
    },
  ],
  multifamily: [
    {
      id: "mf-spec-roofing",
      code: "MF-ROOF",
      market: "multifamily",
      specialtyId: "roofing",
      specialtyGroup: "envelope",
      specialtyLabel: "Roofing",
      title: "Roofing",
      subtitle: "Multi-Ridge Architectural Shingles, Standing-Seam Metal & Flat-Deck TPO",
      csiDivision: "CSI DIV 07 · ROOFING",
      summary:
        "High-durability roofing systems engineered for apartment buildings, duplexes and residential complexes—combining architectural shingle gable roofs, standing-seam metal dormers, architectural-grade gutters and flat-deck TPO membranes.",
      deliverables: [
        "Multi-ridge architectural shingle & standing-seam metal roof assemblies",
        "TPO flat-roof membranes with tapered insulation & scupper drainage",
        "20-year weather-warranted flashing, snow guards & oversized gutters",
      ],
      triptych: [
        {
          src: "/curated/properties/mkt-mf-roofing.jpg",
          label: "Architectural Shingle & Standing-Seam Metal Roof",
        },
        {
          src: "/curated/properties/duplex-05-minneapolis-buffbrick-dormer.jpg",
          label: "Multi-Suite Dormer Roofline & Weatherproof Flashing System",
        },
        {
          src: "/curated/capabilities/mf-tpo-capex.jpg",
          label: "Low-Slope White TPO Membrane & Parapet Roof System",
        },
      ],
    },
    {
      id: "mf-spec-siding",
      code: "MF-SIDE",
      market: "multifamily",
      specialtyId: "siding",
      specialtyGroup: "envelope",
      specialtyLabel: "Siding",
      title: "Siding",
      subtitle: "Fiber-Cement Panels, Cedar Rain-Screen Accents & Multi-Suite Glazing",
      csiDivision: "CSI DIV 07 · 08 · CLADDING",
      summary:
        "Low-maintenance, fire-resistant exterior cladding combining James Hardie fiber-cement panels, warm cedar rain-screen accents, continuous air/vapor barriers and acoustic Multi-Suite window packages.",
      deliverables: [
        "Non-combustible fiber-cement lap, panel & vertical siding systems",
        "Continuous Architectural Tyvek/fluid-applied air & moisture barriers",
        "STC sound-rated Multi-Suite casement windows & balcony sliders",
      ],
      triptych: [
        {
          src: "/curated/properties/duplex-01-brick-cedar-asymmetric.jpg",
          label: "Cedar Rain-Screen, Brick & Fiber-Cement Envelope",
        },
        {
          src: "/curated/properties/duplex-03-columbus-lplan-brick.jpg",
          label: "L-Plan Multi-Suite Brick & Architectural Siding Facade",
        },
        {
          src: "/curated/capabilities/mf-apartments-4story.jpg",
          label: "Apartment Fiber-Cement Panel, Brick & Balcony Cladding",
        },
      ],
    },
    {
      id: "mf-spec-framing",
      code: "MF-FRAM",
      market: "multifamily",
      specialtyId: "framing",
      specialtyGroup: "structural",
      specialtyLabel: "Framing",
      title: "Framing",
      subtitle: "Timber Framing, Open-Web Floor Trusses & Acoustic Separation",
      csiDivision: "CSI DIV 06 · FRAMING",
      summary:
        "Fast-cycle wood framing for duplexes and residential buildings—utilizing engineered open-web floor trusses for MEP routing, double-stud acoustic demising walls and pre-engineered roof truss packages.",
      deliverables: [
        "Type-V timber framing & concrete podium tie-downs",
        "Open-web floor trusses for rapid plumbing, HVAC & electrical runs",
        "Double-stud acoustic demising walls & UL fire-rated shaft framing",
      ],
      triptych: [
        {
          src: "/curated/properties/mkt-mf-framing.jpg",
          label: "Timber Framing & Open-Web Floor Trusses",
        },
        {
          src: "/curated/commercial/cx_f2.jpg",
          label: "Wood-Frame Apartment Superstructure & OSB Sheathing",
        },
        {
          src: "/curated/properties/mkt-mf-framing-trusses.jpg",
          label: "Open-Web Floor Trusses & Double-Stud Party-Wall Framing",
        },
      ],
    },
    {
      id: "mf-spec-drywall",
      code: "MF-DRYW",
      market: "multifamily",
      specialtyId: "drywall",
      specialtyGroup: "interiors",
      specialtyLabel: "Drywall",
      title: "Drywall",
      subtitle: "UL 2-Hour Party Assemblies, STC-60 Resilient Channels & Corridor Finishes",
      csiDivision: "CSI DIV 09 · GYPSUM",
      summary:
        "Code-compliant drywall installations featuring UL-listed 1-hour and 2-hour Type-X fire assemblies, resilient sound channels between units, abuse-resistant corridor board and Level-4/5 residential unit finishes.",
      deliverables: [
        "UL fire-rated Type-X gypsum assemblies & fire-caulked penetrations",
        "STC-60 acoustic resilient channels & mineral wool sound attenuation",
        "High-impact common corridor drywall & recessed LED ceiling coves",
      ],
      triptych: [
        {
          src: "/curated/properties/mkt-mf-drywall.jpg",
          label: "Corridor Drywall, Acoustic Ceiling & Unit Entry",
        },
        {
          src: "/curated/capabilities/mit-taped-drywall.jpg",
          label: "UL Fire-Rated Type-X Gypsum Hanging, Taping & Joint Finishing",
        },
        {
          src: "/curated/capabilities/res-basement-media.jpg",
          label: "Multi-Suite Amenity Lounge Acoustic Drywall & Recessed LED Soffits",
        },
      ],
    },
    {
      id: "mf-spec-flooring",
      code: "MF-FLOR",
      market: "multifamily",
      specialtyId: "flooring",
      specialtyGroup: "interiors",
      specialtyLabel: "Flooring",
      title: "Flooring",
      subtitle: "IIC-Rated Acoustic Underlayment, Waterproof Plank & Polished Concrete",
      csiDivision: "CSI DIV 09 · FLOORING",
      summary:
        "High-traffic flooring engineered for tenant longevity and acoustic quietness—combining IIC-65 sound-mat underlayments, Architectural-wear-layer white-oak LVT and hardwood in units, and polished concrete in lobbies.",
      deliverables: [
        "Waterproof white-oak LVT & engineered hardwood with IIC sound mats",
        "Gyp-Crete floor leveling & acoustic impact insulation between stories",
        "Polished concrete & large-format porcelain tile in lobbies & lounges",
      ],
      triptych: [
        {
          src: "/curated/properties/mkt-mf-flooring-concrete.jpg",
          label: "Polished Concrete & Wide-Plank White Oak Flooring",
        },
        {
          src: "/curated/properties/interior-duplex-brick-living.jpg",
          label: "Acoustic-Mat White Oak Plank Flooring",
        },
        {
          src: "/curated/properties/interior-limestone-modern-kitchen.jpg",
          label: "Waterproof Wide-Plank Oak Flooring Across Multi-Suite Kitchen & Dining",
        },
      ],
    },
    {
      id: "mf-spec-concrete",
      code: "MF-CONC",
      market: "multifamily",
      specialtyId: "concrete",
      specialtyGroup: "structural",
      specialtyLabel: "Concrete",
      title: "Concrete",
      subtitle: "Post-Tensioned Slabs, Grade Parking Aprons & Amenity Courtyard Pavers",
      csiDivision: "CSI DIV 03 · CONCRETE",
      summary:
        "Turnkey structural and architectural concrete for developments—including reinforced foundation slabs, garage parking aprons, ADA-compliant entry walks and landscaped courtyard patios with fire features.",
      deliverables: [
        "Reinforced slab-on-grade, podium decks & grade-beam foundations",
        "Architectural concrete courtyard patios, planters & seating walls",
        "Multi-car garage aprons, permeable walks & ADA ramp flatwork",
      ],
      triptych: [
        {
          src: "/curated/properties/interior-duplex-rear-patio-courtyard.jpg",
          label: "Concrete Courtyard Patio, Privacy Divider & Fire Bowl",
        },
        {
          src: "/curated/properties/mkt-mf-concrete-podium.jpg",
          label: "Post-Tensioned Concrete Podium Deck, Columns & Parking Apron",
        },
        {
          src: "/curated/properties/duplex-06-austin-limestone-infill.jpg",
          label: "Multi-Suite Architectural Concrete Entry Walks & Carport Slab",
        },
      ],
    },
    {
      id: "mf-spec-stone",
      code: "MF-STON",
      market: "multifamily",
      specialtyId: "stone",
      specialtyGroup: "structural",
      specialtyLabel: "Masonry",
      title: "Masonry",
      subtitle: "Cut Limestone Veneer, Full-Bed Brick Elevations & Courtyard Masonry",
      csiDivision: "CSI DIV 04 · MASONRY",
      summary:
        "Enduring brick and natural stone masonry for facades—featuring cut Texas and Indiana limestone veneer, full-bed clay brick elevations, cast-stone window sills and masonry courtyard walls.",
      deliverables: [
        "Full-bed clay brick & cut architectural limestone facade masonry",
        "Cast-stone window sills, lintels, watertables & entry piers",
        "Masonry privacy walls, outdoor kitchen surrounds & fire pits",
      ],
      triptych: [
        {
          src: "/curated/properties/duplex-02-limestone-stucco-asymmetric.jpg",
          label: "Cut Limestone Masonry & Warm Stucco Facade",
        },
        {
          src: "/curated/properties/duplex-04-evanston-corner-twoflat.jpg",
          label: "Two-Tone Architectural Brick & Limestone Watertable",
        },
        {
          src: "/curated/properties/mkt-mf-stone-courtyard.jpg",
          label: "Courtyard Limestone Planter Walls & Outdoor Masonry Kitchen",
        },
      ],
    },
    {
      id: "mf-spec-carpentry",
      code: "MF-CARP",
      market: "multifamily",
      specialtyId: "carpentry",
      specialtyGroup: "interiors",
      specialtyLabel: "Carpentry",
      title: "Carpentry",
      subtitle: "Repeatable Quartz Kitchen Packages, Custom Millwork & Leasing Lounges",
      csiDivision: "CSI DIV 06 · 09 · INTERIORS",
      summary:
        "Scalable, high-finish interior carpentry and kitchen/bath buildouts for units and common lounges—delivering quartz waterfall islands, European-hinge cabinetry and solid-core unit entry doors on schedule.",
      deliverables: [
        "Multi-Suite quartz countertop & custom shaker/flat-panel kitchen packages",
        "Turnkey unit bathrooms with tiled walk-in showers & double vanities",
        "Common lobby millwork, package room cabinetry & solid-core doors",
      ],
      triptych: [
        {
          src: "/curated/properties/interior-duplex-brick-kitchen.jpg",
          label: "Chef's Kitchen with Quartz Waterfall Island",
        },
        {
          src: "/curated/properties/mkt-mf-carpentry-lounge.jpg",
          label: "Resident Co-Working Lounge & Custom White Oak Millwork",
        },
        {
          src: "/curated/properties/mkt-mf-stone-entry.jpg",
          label: "Leasing Lobby Monumental Entry & Custom Millwork Canopy",
        },
      ],
    },
    {
      id: "mf-spec-insulation",
      code: "MF-INSU",
      market: "multifamily",
      specialtyId: "insulation",
      specialtyGroup: "envelope",
      specialtyLabel: "Insulation",
      title: "Insulation",
      subtitle: "Acoustic Mineral Wool & Resilient Channel Wall Assemblies",
      csiDivision: "CSI DIV 07 · ACOUSTIC & THERMAL",
      summary:
        "Sound-attenuating rockwool insulation and decoupled steel resilient channels engineered for quiet separation across corridors and suites.",
      deliverables: [
        "Galvanized metal stud framing & fire sprinkler head clearance layout",
        "Acoustic mineral wool batts installed with horizontal resilient channels",
        "Full-wall acoustic assembly ready for gypsum board encapsulation",
      ],
      triptych: [
        {
          src: "/curated/obra/multifamily/mf-insulation-seq1-prep.jpg",
          label: "Galvanized Metal Corridor Stud Bay Framing Prepared for Insulation",
        },
        {
          src: "/curated/obra/multifamily/mf-insulation-seq1-install.jpg",
          label: "Acoustic Rockwool Batts & Horizontal Resilient Channels Fitted",
        },
        {
          src: "/curated/properties/mf-insulation-seq1-finish.jpg",
          label: "Completed Acoustic Mineral Wool & Resilient Channel Assembly",
        },
      ],
    },
    {
      id: "mf-spec-demolition",
      code: "MF-DEMO",
      market: "multifamily",
      specialtyId: "demolition",
      specialtyGroup: "structural",
      specialtyLabel: "Demolition",
      title: "Demolition",
      subtitle: "Controlled Interior Gutting & Slab Preparation Across Buildings",
      csiDivision: "CSI DIV 02 · SELECTIVE DEMOLITION",
      summary:
        "Organized gutting of corridors and apartment interiors with heavy floor protection, preserving masonry structure for updated mechanical layouts.",
      deliverables: [
        "Corridor protection panels, taped seams & isolated electrical zones",
        "Selective removal of aging gypsum partitions, trim & soffits",
        "Swept open masonry & concrete floor shell ready for new framing",
      ],
      triptych: [
        {
          src: "/curated/obra/multifamily/mf-demolition-seq1-prep.jpg",
          label: "Masked Lobby Flooring & Containment Before Interior Partition Gut",
        },
        {
          src: "/curated/obra/multifamily/mf-demolition-seq1-install.jpg",
          label: "Selective Wall & Closet Partition Stripping to Structural Block",
        },
        {
          src: "/curated/properties/mf-demolition-seq1-finish.jpg",
          label: "Cleared Open Concrete Slab & Exposed Masonry Ready for Buildout",
        },
      ],
    },
    {
      id: "mf-spec-painting",
      code: "MF-PAIN",
      market: "multifamily",
      specialtyId: "painting",
      specialtyGroup: "interiors",
      specialtyLabel: "Painting",
      title: "Painting",
      subtitle: "Corridor Two-Tone Coatings, Scuff-Resistant Enamels & Doors",
      csiDivision: "CSI DIV 09 · INTERIOR COATINGS",
      summary:
        "High-durability corridor coating systems pairing neutral architectural field paint, dark accent wainscoting and satin-enameled entry doors.",
      deliverables: [
        "Clean runner masking, primer sealing & level corridor wall preparation",
        "High-traffic lower wainscot tone & clean trim linework in progress",
        "Uniform two-tone hallway finish with dark architectural entry doors",
      ],
      triptych: [
        {
          src: "/curated/obra/multifamily/mf-painting-seq1-prep.jpg",
          label: "Masked Hallway Flooring & Primed Level Gypsum Wall Surfaces",
        },
        {
          src: "/curated/obra/multifamily/mf-painting-seq1-install.jpg",
          label: "Two-Tone Scuff-Resistant Hallway Wall Coating in Progress",
        },
        {
          src: "/curated/properties/mf-painting-seq1-finish.jpg",
          label: "Finished Corridor Palette & Dark Enamel Suite Entry Doors",
        },
      ],
    },
    {
      id: "mf-spec-windows-doors",
      code: "MF-WIND",
      market: "multifamily",
      specialtyId: "windows-doors",
      specialtyGroup: "envelope",
      specialtyLabel: "Windows & Doors",
      title: "Windows & Doors",
      subtitle: "Fluid-Applied Rough Opening Flashing & Clad Balcony Glazing",
      csiDivision: "CSI DIV 08 · EXTERIOR OPENINGS",
      summary:
        "Weather-sealed masonry and balcony openings fitted with dark thermally broken sliding doors and coordinated casement window ribbons.",
      deliverables: [
        "Terracotta fluid-applied air barrier & waterproof sill flashing in bays",
        "Aluminum-clad sliding balcony doors & perimeter window unit setting",
        "Completed weatherproof black-framed facade glazing & balcony doors",
      ],
      triptych: [
        {
          src: "/curated/obra/multifamily/mf-windows-doors-seq1-prep.jpg",
          label: "Fluid-Applied Membrane & Flashed Balcony & Window Masonry Bays",
        },
        {
          src: "/curated/obra/multifamily/mf-windows-doors-seq1-install.jpg",
          label: "Thermally Broken Balcony Sliders & Clad Window Units Installed",
        },
        {
          src: "/curated/properties/mf-windows-doors-seq1-finish.jpg",
          label: "Completed Dark Aluminum Balcony Glazing & Masonry Openings",
        },
      ],
    },
    {
      id: "mf-spec-general-construction",
      code: "MF-GENL",
      market: "multifamily",
      specialtyId: "general-construction",
      specialtyGroup: "structural",
      specialtyLabel: "General Construction",
      title: "General Construction",
      subtitle: "Lobby Repositioning, Common Corridors & Full Building Turnkey",
      csiDivision: "CSI DIV 01–09 · GENERAL CONTRACTING",
      summary:
        "Full common-area and lobby transformations uniting raw concrete, metal furring, acoustic walnut slats, lighting and large-format porcelain.",
      deliverables: [
        "Structural concrete & block shell protection ahead of interior framing",
        "Galvanized furring, dropped drywall soffits & feature wall backing",
        "Turnkey walnut slat accent wall, porcelain slab tile & bronze sconces",
      ],
      triptych: [
        {
          src: "/curated/obra/multifamily/mf-general-construction-seq1-prep.jpg",
          label: "Exposed Block Lobby, Concrete Pier & Protected Corridor Deck",
        },
        {
          src: "/curated/obra/multifamily/mf-general-construction-seq1-install.jpg",
          label: "Metal Furring, Dropped Drywall Soffits & Accent Backing Built",
        },
        {
          src: "/curated/properties/mf-general-construction-seq1-finish.jpg",
          label: "Turnkey Porcelain Lobby, Walnut Slat Wall & Bronze Sconces",
        },
      ],
    },
  ],
  townhomes: [
    {
      id: "twn-spec-roofing",
      code: "TWN-ROOF",
      market: "townhomes",
      specialtyId: "roofing",
      specialtyGroup: "envelope",
      specialtyLabel: "Roofing",
      title: "Roofing",
      subtitle: "Standing-Seam Metal Mansards, Party-Wall Parapet Flashing & Roof Decks",
      csiDivision: "CSI DIV 07 · ROOFING",
      summary:
        "Specialized roofing systems for urban masonry and cedar elevations—integrating slate-profile and standing-seam metal mansard roofs, fire-rated parapet wall cap flashing and waterproofed rooftop terrace membranes.",
      deliverables: [
        "Standing-seam metal, architectural shingle & mansard roof systems",
        "Continuous sheet-metal parapet coping & party-wall fire flashing",
        "Waterproofed rooftop deck membranes ready for porcelain pedestal pavers",
      ],
      triptych: [
        {
          src: "/curated/properties/tw-roofing-seq1-finish.jpg",
          label: "Completed Slate Mansard Roof, Copper Dormer Flashing & Parapet Cap",
        },
        {
          src: "/curated/properties/mkt-twn-roofing-siding.jpg",
          label: "Standing-Seam Metal Roof, Gables & Parapet Flashing",
        },
        {
          src: "/curated/properties/townhouse-03-brownstone-mansard-row.jpg",
          label: "Mansard Standing-Seam Roof, Slate Shingles & Dormer Windows",
        },
      ],
    },
    {
      id: "twn-spec-siding",
      code: "TWN-SIDE",
      market: "townhomes",
      specialtyId: "siding",
      specialtyGroup: "envelope",
      specialtyLabel: "Siding",
      title: "Siding",
      subtitle: "Cedar Rain-Screen Bays, Fiber-Cement Trim & Steel-Grille Glazing",
      csiDivision: "CSI DIV 07 · 08 · ENVELOPE",
      summary:
        "Architectural facade envelopes combining vertical cedar rain-screen bays, dark bronze aluminum-clad bay windows, fiber-cement trim and insulated recessed entry alcoves.",
      deliverables: [
        "Vertical cedar rain-screen & fiber-cement bay cladding",
        "Two- and three-story projected bay window framing & flashing",
        "Recessed entry doors, transom glazing & custom soffits",
      ],
      triptych: [
        {
          src: "/curated/capabilities/mf-townhomes-row.jpg",
          label: "Warm Brick, Cedar Rain-Screen Siding & Projected Bay Windows",
        },
        {
          src: "/curated/properties/townhouse-02-corner-masonry-cedar-row.jpg",
          label: "Corner Cedar Rain-Screen & Steel-Mullion Glazing",
        },
        {
          src: "/curated/properties/townhouse-04-chicago-endunit-brick.jpg",
          label: "End-Unit Brick Envelope, Limestone Trim & Stepped Parapet",
        },
      ],
    },
    {
      id: "twn-spec-framing",
      code: "TWN-FRAM",
      market: "townhomes",
      specialtyId: "framing",
      specialtyGroup: "structural",
      specialtyLabel: "Framing",
      title: "Framing",
      subtitle: "3-Story Wood Framing, 2-Hour Shaft Walls & Rooftop Penthouse Bulkheads",
      csiDivision: "CSI DIV 06 · FRAMING",
      summary:
        "Precision three- and four-story wood framing on urban lots—featuring continuous fire-rated party-wall separation, cantilevered bay-window framing, open stairwell rough openings and rooftop terrace bulkheads.",
      deliverables: [
        "3- and 4-story structural wood framing & engineered floor joists",
        "UL 2-hour area-separation party walls between adjacent units",
        "Stairwell openings & rooftop terrace bulkhead framing",
      ],
      triptych: [
        {
          src: "/curated/properties/mkt-twn-framing-row.jpg",
          label: "Three-Story Structural Wood Framing & Party-Wall Separation",
        },
        {
          src: "/curated/properties/mkt-twn-framing-partywall.jpg",
          label: "Double-Stud Acoustic Party Wall & Open-Web Floor Trusses",
        },
        {
          src: "/curated/properties/mkt-twn-framing-rooftop.jpg",
          label: "Top-Floor Penthouse Bulkhead & Rooftop Terrace Framing",
        },
      ],
    },
    {
      id: "twn-spec-drywall",
      code: "TWN-DRYW",
      market: "townhomes",
      specialtyId: "drywall",
      specialtyGroup: "interiors",
      specialtyLabel: "Drywall",
      title: "Drywall",
      subtitle: "STC-62 Acoustic Party Walls, 3-Story Stair Shafts & Level-5 Parlor Ceilings",
      csiDivision: "CSI DIV 09 · GYPSUM",
      summary:
        "High-performance drywall systems delivering whisper-quiet STC-62 acoustic isolation along shared party walls, seamless three-story stairwell shafts and architectural LED ceiling coves.",
      deliverables: [
        "Double-layer Type-X acoustic party-wall drywall with green-glue damping",
        "Seamless 3-story stairwell drywall hanging, taping & skim coating",
        "Parlor-level coffered ceilings & recessed linear lighting channels",
      ],
      triptych: [
        {
          src: "/curated/properties/interior-townhouse-living-bay.jpg",
          label: "Parlor Living Room with Level-5 Ceiling & Acoustic Party Wall",
        },
        {
          src: "/curated/properties/mkt-twn-framing-drywall.jpg",
          label: "Multi-Level Stairwell Drywall & Recessed Cove Lighting",
        },
        {
          src: "/curated/properties/mkt-twn-drywall-gallery.jpg",
          label: "Three-Story Stairwell Shaft Drywall & Linear LED Reveal",
        },
      ],
    },
    {
      id: "twn-spec-flooring",
      code: "TWN-FLOR",
      market: "townhomes",
      specialtyId: "flooring",
      specialtyGroup: "interiors",
      specialtyLabel: "Flooring",
      title: "Flooring",
      subtitle: "Wide-Plank White Oak, Mitered Waterfall Stair Treads & Herringbone Foyers",
      csiDivision: "CSI DIV 09 · FLOORING",
      summary:
        "Continuous hardwood and stone flooring across all three levels—featuring wide-plank European white oak on parlor and bedroom floors, custom solid-oak stair treads across multi-flight stairs and marble entry foyers.",
      deliverables: [
        "Continuous wide-plank white oak flooring across parlor & bedroom levels",
        "Custom-milled solid white-oak stair treads, risers & landing nosings",
        "Herringbone marble entry foyers & heated primary bath porcelain tile",
      ],
      triptych: [
        {
          src: "/curated/properties/mkt-twn-flooring-herringbone.jpg",
          label: "Parlor European White Oak Herringbone Parquet Flooring",
        },
        {
          src: "/curated/properties/mkt-twn-flooring-stairtreads.jpg",
          label: "Custom Mitered White Oak Waterfall Stair Treads & Glass Balustrade",
        },
        {
          src: "/curated/properties/mkt-twn-stone-hearth.jpg",
          label: "Parlor Wide-Plank Oak Flooring & Honed Limestone Hearth",
        },
      ],
    },
    {
      id: "twn-spec-concrete",
      code: "TWN-CONC",
      market: "townhomes",
      specialtyId: "concrete",
      specialtyGroup: "structural",
      specialtyLabel: "Concrete",
      title: "Concrete",
      subtitle: "Architectural Entry Stoops, Rear Alley Drive Aprons & Rooftop Pedestal Pavers",
      csiDivision: "CSI DIV 03 · CONCRETE",
      summary:
        "Urban concrete construction including stepped-grade foundation walls, architectural precast and poured entry stoops, rear-load tuck-under garage slabs and porcelain rooftop terrace paver systems.",
      deliverables: [
        "Architectural concrete & limestone-tread front entry stoops",
        "Stepped-grade foundation walls & rear tuck-under garage slabs",
        "Large-format porcelain pedestal pavers on rooftop terraces",
      ],
      triptych: [
        {
          src: "/curated/properties/interior-townhouse-rooftop-terrace.jpg",
          label: "Rooftop Terrace Porcelain Pedestal Pavers & Pergola Kitchen",
        },
        {
          src: "/curated/properties/mkt-twn-concrete-stone.jpg",
          label: "Concrete Entry Stoops, Planter Walls & Sidewalk Apron",
        },
        {
          src: "/curated/properties/mkt-twn-concrete-drive.jpg",
          label: "Rear-Alley Saw-Cut Concrete Drive Apron & Tuck-Under Garages",
        },
      ],
    },
    {
      id: "twn-spec-stone",
      code: "TWN-STON",
      market: "townhomes",
      specialtyId: "stone",
      specialtyGroup: "structural",
      specialtyLabel: "Masonry",
      title: "Masonry",
      subtitle: "Hand-Laid Face Brick, Cut Limestone Watertables & Carved Window Lintels",
      csiDivision: "CSI DIV 04 · MASONRY",
      summary:
        "Timeless urban masonry combining hand-laid red, charcoal and buff face brick with cut limestone bases, carved stone window lintels and sills, and parlor-level marble or stone fireplaces.",
      deliverables: [
        "Face brick & rusticated brownstone street facades",
        "Cut limestone watertable bases, stoop cheek walls & window lintels",
        "Interior stone & bookmatched slab fireplace surrounds",
      ],
      triptych: [
        {
          src: "/curated/properties/mkt-twn-stone-brownstone.jpg",
          label: "Rusticated Brownstone & Cut Limestone Stoop Masonry",
        },
        {
          src: "/curated/properties/townhouse-01-brick-limestone-row.jpg",
          label: "Three-Story Brick & Limestone Street Elevation",
        },
        {
          src: "/curated/properties/mkt-twn-stone-gardenwall.jpg",
          label: "Courtyard Bluestone Patio, Brick Piers & Limestone Water Wall",
        },
      ],
    },
    {
      id: "twn-spec-carpentry",
      code: "TWN-CARP",
      market: "townhomes",
      specialtyId: "carpentry",
      specialtyGroup: "interiors",
      specialtyLabel: "Carpentry",
      title: "Carpentry",
      subtitle: "Walnut & Quartz Galley Islands, Built-In Hearth Cabinetry & Rooftop Pergolas",
      csiDivision: "CSI DIV 06 · 09 · CARPENTRY",
      summary:
        "Bespoke finish carpentry designed for vertical multi-level living—including parlor-level chef's kitchens with waterfall quartz islands, custom living-room fireplace shelving, steel-and-oak stair balustrades and cedar rooftop pergolas.",
      deliverables: [
        "Parlor-level custom walnut & shaker kitchens with waterfall islands",
        "Floor-to-ceiling fireplace millwork, wet bars & dining banquettes",
        "Primary suite spa bathrooms & cedar rooftop terrace pergolas",
      ],
      triptych: [
        {
          src: "/curated/properties/interior-townhouse-parlor-kitchen.jpg",
          label: "Parlor Kitchen with White Cabinetry, Marble Island & Bay Window",
        },
        {
          src: "/curated/properties/mkt-twn-carpentry-library.jpg",
          label: "Parlor Study with Custom White Oak Bookcases & Coffered Ceiling",
        },
        {
          src: "/curated/properties/mkt-twn-carpentry-pergola.jpg",
          label: "Rooftop Cedar Louvered Pergola & Outdoor Kitchen Millwork",
        },
      ],
    },
    {
      id: "twn-spec-insulation",
      code: "TWN-INSU",
      market: "townhomes",
      specialtyId: "insulation",
      specialtyGroup: "envelope",
      specialtyLabel: "Insulation",
      title: "Insulation",
      subtitle: "Rafter Spray Foam, Masonry Party-Wall Seals & Attic Envelopes",
      csiDivision: "CSI DIV 07 · THERMAL INSULATION",
      summary:
        "Continuous unvented roof deck spray-foam and attic insulation bridging deep rafters, skylight wells and historic brick party walls.",
      deliverables: [
        "Clean wood roof rafters, skylight curb prep & party-wall masonry joints",
        "Full-depth closed-cell spray foam installation between deep roof rafters",
        "Seamless airtight thermal slope along skylight bays & brick chimney wall",
      ],
      triptych: [
        {
          src: "/curated/obra/townhomes/tw-insulation-seq1-prep.jpg",
          label: "Open Timber Rafters, Skylight Curb & Exposed Party-Wall Brick",
        },
        {
          src: "/curated/obra/townhomes/tw-insulation-seq1-install.jpg",
          label: "Dense Closed-Cell Spray Foam Applied Between Roof Rafter Bays",
        },
        {
          src: "/curated/properties/tw-insulation-seq1-finish.jpg",
          label: "Complete Airtight Attic Thermal Slope & Masonry Junction Seal",
        },
      ],
    },
    {
      id: "twn-spec-demolition",
      code: "TWN-DEMO",
      market: "townhomes",
      specialtyId: "demolition",
      specialtyGroup: "structural",
      specialtyLabel: "Demolition",
      title: "Demolition",
      subtitle: "Careful Interior Strip-Out Preserving Historic Brick & Timber Joists",
      csiDivision: "CSI DIV 02 · SELECTIVE DEMOLITION",
      summary:
        "Precision stripping of aged plaster and partitions while safeguarding historic brick masonry party walls and heavy floor joists.",
      deliverables: [
        "Plank subfloor protection & marked interior selective strip zones",
        "Removal of deteriorated plaster & drywall away from solid brick",
        "Cleaned exposed masonry wall & heavy timber floor framing preserved",
      ],
      triptych: [
        {
          src: "/curated/obra/townhomes/tw-demolition-seq1-prep.jpg",
          label: "Pre-Gut Protection Along Plaster Walls & Plank Subflooring",
        },
        {
          src: "/curated/obra/townhomes/tw-demolition-seq1-install.jpg",
          label: "Selective Lath & Plaster Strip Revealing Masonry Party Wall",
        },
        {
          src: "/curated/properties/tw-demolition-seq1-finish.jpg",
          label: "Cleaned Exposed Brick Wall & Timber Joists Ready for Rebuild",
        },
      ],
    },
    {
      id: "twn-spec-painting",
      code: "TWN-PAIN",
      market: "townhomes",
      specialtyId: "painting",
      specialtyGroup: "interiors",
      specialtyLabel: "Painting",
      title: "Painting",
      subtitle: "Vertical Stairwell Coatings, Wainscoting Enamel & Gallery Walls",
      csiDivision: "CSI DIV 09 · ARCHITECTURAL PAINTING",
      summary:
        "Three-floor stairwell coating progression uniting protective tread masking, crisp wainscoting lines and rich slate architectural walls.",
      deliverables: [
        "Hardwood stair tread masking, plaster repairs & stain-blocking primer",
        "Slate architectural gallery finish over upper stair & wainscoting trim",
        "Razor-sharp white railing & trim enamel paired with matte gallery tones",
      ],
      triptych: [
        {
          src: "/curated/obra/townhomes/tw-painting-seq1-prep.jpg",
          label: "Protected Oak Stair Treads & Primed Vertical Gallery Stairwell",
        },
        {
          src: "/curated/obra/townhomes/tw-painting-seq1-install.jpg",
          label: "Slate Blue Wall Coating Cut Cleanly Against White Wainscoting",
        },
        {
          src: "/curated/properties/tw-painting-seq1-finish.jpg",
          label: "Finished Stairwell Gallery Paint, Crisp Trim & Exposed Oak Steps",
        },
      ],
    },
    {
      id: "twn-spec-windows-doors",
      code: "TWN-WIND",
      market: "townhomes",
      specialtyId: "windows-doors",
      specialtyGroup: "envelope",
      specialtyLabel: "Windows & Doors",
      title: "Windows & Doors",
      subtitle: "Brick Bay Window Packages, Transom Assemblies & Paneled Entries",
      csiDivision: "CSI DIV 08 · WINDOWS & ENTRIES",
      summary:
        "Custom black clad bay windows, arched stone transom openings and forest-green paneled entry doors fitted into masonry facades.",
      deliverables: [
        "Flashed masonry lintels, stepped brick piers & flashed stoop entry bays",
        "Black clad bay window frames & solid entry door transom fitting",
        "Completed multi-pane bay glazing, transom glass & painted entry door",
      ],
      triptych: [
        {
          src: "/curated/obra/townhomes/tw-windows-doors-seq1-prep.jpg",
          label: "Flashed Masonry Bay Window & Arched Transom Entry Openings",
        },
        {
          src: "/curated/obra/townhomes/tw-windows-doors-seq1-install.jpg",
          label: "Black Clad Bay Windows & Paneled Entry Door Fitted in Masonry",
        },
        {
          src: "/curated/properties/tw-windows-doors-seq1-finish.jpg",
          label: "Completed Masonry Bay Glazing, Transom & Forest Green Entry Door",
        },
      ],
    },
    {
      id: "twn-spec-general-construction",
      code: "TWN-GENL",
      market: "townhomes",
      specialtyId: "general-construction",
      specialtyGroup: "structural",
      specialtyLabel: "General Construction",
      title: "General Construction",
      subtitle: "Full Masonry Gut-Rehab, Custom Staircases & Structural Joinery",
      csiDivision: "CSI DIV 01–09 · GENERAL CONTRACTING",
      summary:
        "Complete vertical home rebuilding from exposed party-wall brick and stairwell headers to custom white oak staircases and plaster finishes.",
      deliverables: [
        "Historic brick wall preservation, timber headers & framed stairwell void",
        "Drywall enclosure, stringer carriage framing & rough window alignment",
        "Turnkey restored brick, white oak staircase, steel balusters & floors",
      ],
      triptych: [
        {
          src: "/curated/obra/townhomes/tw-general-construction-seq1-prep.jpg",
          label: "Exposed Brick Party Wall, Timber Joists & Framed Stairwell Opening",
        },
        {
          src: "/curated/obra/townhomes/tw-general-construction-seq1-install.jpg",
          label: "Taped Drywall, Restored Window Framing & Rough Stair Stringers",
        },
        {
          src: "/curated/properties/tw-general-construction-seq1-finish.jpg",
          label: "Turnkey Restored Masonry, Custom Oak Stair & Black Balusters",
        },
      ],
    },
  ],
  commercial: [
    {
      id: "com-spec-roofing",
      code: "COM-ROOF",
      market: "commercial",
      specialtyId: "roofing",
      specialtyGroup: "envelope",
      specialtyLabel: "Roofing",
      title: "Roofing",
      subtitle: "60–80 Mil White TPO Membranes, Tapered Polyiso Insulation & Metal Roofs",
      csiDivision: "CSI DIV 07 · Architectural ROOFING",
      summary:
        "FM-Global and UL-rated roofing installations for office headquarters, medical plazas, retail centers and industrial warehouses—featuring heat-welded TPO membranes, tapered insulation, RTU curbs and architectural standing-seam metal.",
      deliverables: [
        "60–80 mil Energy-Star white TPO & EPDM Architectural membrane roofs",
        "Tapered polyiso roof insulation, RTU curbs & internal roof drains",
        "Heavy-gauge architectural standing-seam metal roofs & parapet copings",
      ],
      triptych: [
        {
          src: "/curated/properties/mkt-com-roofing-tpo.jpg",
          label: "Architectural White TPO Membrane Roof, Parapet Coping & RTU Curbs",
        },
        {
          src: "/curated/properties/mkt-com-roofing-greenroof.jpg",
          label: "Architectural Standing-Seam Metal Canopy, Parapet Roof & Terrace Deck",
        },
        {
          src: "/curated/commercial/com-epdm-parapet-roof.jpg",
          label: "Architectural Office EPDM Membrane Roof & Parapet Coping",
        },
      ],
    },
    {
      id: "com-spec-siding",
      code: "COM-SIDE",
      market: "commercial",
      specialtyId: "siding",
      specialtyGroup: "envelope",
      specialtyLabel: "Siding",
      title: "Siding",
      subtitle: "Insulated ACM Metal Panels, Thermally Broken Storefront Glass & Rain-Screens",
      csiDivision: "CSI DIV 07 · 08 · Architectural ENVELOPE",
      summary:
        "High-performance building envelopes combining architectural aluminum composite metal panels, insulated metal siding, thermally broken curtain-wall glazing and continuous fluid-applied weather barriers.",
      deliverables: [
        "Architectural ACM metal panels, insulated metal siding & louvers",
        "Thermally broken aluminum curtain-wall & Architectural storefront glazing",
        "Fluid-applied air/vapor barriers & structural steel entry canopies",
      ],
      triptych: [
        {
          src: "/curated/properties/com-siding-seq1-finish.jpg",
          label: "Oblique Architectural Metal Panel & Storefront Glazing Envelope",
        },
        {
          src: "/curated/commercial/cx_o3.jpg",
          label: "Architectural Curtain-Wall Glazing & Architectural Metal Panel Cladding",
        },
        {
          src: "/curated/hero/com-dusk-steel.jpg",
          label: "Steel-and-Glass Architectural Envelope & Cantilevered Entry Canopy",
        },
      ],
    },
    {
      id: "com-spec-framing",
      code: "COM-FRAM",
      market: "commercial",
      specialtyId: "framing",
      specialtyGroup: "structural",
      specialtyLabel: "Framing",
      title: "Framing",
      subtitle: "Clear-Span Steel Columns, Bar Joists, Mezzanine Decks & Cold-Formed Studs",
      csiDivision: "CSI DIV 05 · 09 · Architectural FRAMING",
      summary:
        "Turnkey structural steel erection and cold-formed metal stud framing—delivering high-bay warehouse clear spans, composite steel mezzanine decks, exterior curtain-wall backup framing and interior tenant demising walls.",
      deliverables: [
        "Structural steel columns, wide-flange beams & open-web bar joists",
        "Exterior heavy-gauge cold-formed metal stud backup & parapet framing",
        "Interior 20- and 18-gauge metal stud framing & acoustic soffit grids",
      ],
      triptych: [
        {
          src: "/curated/properties/com-framing-seq1-finish.jpg",
          label: "Two-Story Structural Steel & Cold-Formed Metal Stud Shell",
        },
        {
          src: "/curated/commercial/cx_x3.jpg",
          label: "High-Bay Architectural Structural Steel Frame & Mezzanine Deck",
        },
        {
          src: "/curated/capabilities/fire-steel-ibeam.jpg",
          label: "Architectural Wide-Flange Steel I-Beams, Bar Joists & Metal Decking",
        },
      ],
    },
    {
      id: "com-spec-drywall",
      code: "COM-DRYW",
      market: "commercial",
      specialtyId: "drywall",
      specialtyGroup: "interiors",
      specialtyLabel: "Drywall",
      title: "Drywall",
      subtitle: "UL Fire-Rated Partitions, Linear Wood Baffles & Suspended ACT Grids",
      csiDivision: "CSI DIV 09 · Architectural GYPSUM & CEILINGS",
      summary:
        "Large-scale drywall and ceiling systems for corporate offices, medical clinics and retail suites—featuring UL fire-rated deck-to-deck partitions, elevator shaft walls, suspended acoustical tile grids and architectural wood baffles.",
      deliverables: [
        "Deck-to-deck UL fire-rated & STC acoustic Architectural drywall partitions",
        "Suspended acoustical ceiling tile (ACT) grids & linear wood baffles",
        "Architectural drywall light coves, bulkheads & glass-front framing",
      ],
      triptych: [
        {
          src: "/curated/properties/mkt-com-drywall-ceilings.jpg",
          label: "Architectural Drywall Partitions, Linear Wood Baffles & Recessed LEDs",
        },
        {
          src: "/curated/commercial/cx_i2.jpg",
          label: "Architectural Corridor UL Fire-Rated Drywall & Suspended ACT Grid",
        },
        {
          src: "/curated/capabilities/com-retail-led.jpg",
          label: "Architectural Showroom Drywall Bulkheads, Acoustic Clouds & Linear LEDs",
        },
      ],
    },
    {
      id: "com-spec-flooring",
      code: "COM-FLOR",
      market: "commercial",
      specialtyId: "flooring",
      specialtyGroup: "interiors",
      specialtyLabel: "Flooring",
      title: "Flooring",
      subtitle: "Large-Format Lobby Stone, Architectural Carpet Tile & Diamond-Polished Concrete",
      csiDivision: "CSI DIV 09 · Architectural FLOORING",
      summary:
        "Heavy-duty flooring installations engineered for high foot traffic and industrial loads—from honed limestone and terrazzo corporate lobbies to heavy-wear LVT, modular carpet tile and diamond-polished concrete slabs.",
      deliverables: [
        "Large-format porcelain, terrazzo & honed limestone lobby flooring",
        "Architectural-grade LVT, modular carpet tile & static-dissipative vinyl",
        "Diamond-polished & epoxy-coated industrial warehouse concrete slabs",
      ],
      triptych: [
        {
          src: "/curated/hero/com-lobby-limestone.jpg",
          label: "Architectural Honed Limestone & Terrazzo Corporate Atrium Flooring",
        },
        {
          src: "/curated/commercial/com-polished-concrete-corridor.jpg",
          label: "Diamond-Polished Architectural Concrete & Epoxy Corridor Flooring",
        },
        {
          src: "/curated/hero/com-reception-walnut.jpg",
          label: "Architectural Herringbone White Oak & Stone Reception Flooring",
        },
      ],
    },
    {
      id: "com-spec-concrete",
      code: "COM-CONC",
      market: "commercial",
      specialtyId: "concrete",
      specialtyGroup: "structural",
      specialtyLabel: "Concrete",
      title: "Concrete",
      subtitle: "High-Load Warehouse Slabs, Grade Beams, Loading Docks & Architectural Plazas",
      csiDivision: "CSI DIV 03 · Architectural CONCRETE",
      summary:
        "Engineered concrete construction—including laser-screeded high-load warehouse slabs, deep pier and grade-beam foundations, loading dock pits, site retaining walls and architectural entry plazas.",
      deliverables: [
        "Laser-screeded reinforced industrial floor slabs",
        "Deep foundation piers, grade beams, elevator pits & loading docks",
        "Architectural concrete entry plazas, bollards, curbs & ADA ramps",
      ],
      triptych: [
        {
          src: "/curated/properties/mkt-com-concrete-stone.jpg",
          label: "Architectural Concrete Entry Plaza & Retaining Planters",
        },
        {
          src: "/curated/properties/mkt-com-concrete-tiltup.jpg",
          label: "Architectural Tilt-Up Concrete Panels & Saw-Cut Architectural Plaza Slab",
        },
        {
          src: "/curated/commercial/com-parking-apron-ada-v2.jpg",
          label: "Architectural Reinforced Concrete Parking Apron, Curbs & ADA Walks",
        },
      ],
    },
    {
      id: "com-spec-stone",
      code: "COM-STON",
      market: "commercial",
      specialtyId: "stone",
      specialtyGroup: "structural",
      specialtyLabel: "Masonry",
      title: "Masonry",
      subtitle: "Cut Limestone Facades, Structural CMU Cores & Bookmatched Lobby Feature Walls",
      csiDivision: "CSI DIV 04 · Architectural MASONRY",
      summary:
        "Architectural-scale masonry and stone packages—including structural CMU elevator and stair cores, exterior cut limestone and brick veneer facades, and interior bookmatched stone reception and atrium walls.",
      deliverables: [
        "Exterior cut limestone, architectural stone veneer & Architectural brick",
        "Reinforced structural CMU block elevator shafts, stairwells & firewalls",
        "Interior honed limestone atrium walls & reception stone monuments",
      ],
      triptych: [
        {
          src: "/curated/hero/com-plaza-stone.jpg",
          label: "Architectural Stone Veneer & Masonry Entry Elevation",
        },
        {
          src: "/curated/properties/mkt-com-stone-masonry.jpg",
          label: "Architectural Split-Face CMU Block, Brick Veneer & Cut Limestone Base",
        },
        {
          src: "/curated/properties/mkt-com-stone-colonnade.jpg",
          label: "Monumental Architectural Indiana Limestone Colonnade & Granite Plinths",
        },
      ],
    },
    {
      id: "com-spec-carpentry",
      code: "COM-CARP",
      market: "commercial",
      specialtyId: "carpentry",
      specialtyGroup: "interiors",
      specialtyLabel: "Carpentry",
      title: "Carpentry",
      subtitle: "Executive Boardrooms, Acoustic Glass Fronts, Reception Desks & Hospitality Suites",
      csiDivision: "CSI DIV 06 · 08 · 09 · TENANT BUILDOUTS",
      summary:
        "Turnkey tenant improvements and architectural millwork—delivering glass-walled conference rooms, custom stone-and-walnut reception desks, breakroom cabinetry and indoor-outdoor hospitality terraces.",
      deliverables: [
        "Turnkey corporate, medical & retail tenant improvement buildouts",
        "Acoustic glass office fronts, conference suites & custom reception desks",
        "Architectural walnut wall paneling, breakrooms & rooftop amenity lounges",
      ],
      triptych: [
        {
          src: "/curated/properties/interior-commercial-boardroom-atrium.jpg",
          label: "Executive Boardroom Buildout with Acoustic Glass & Walnut Millwork",
        },
        {
          src: "/curated/properties/interior-commercial-executive-lounge-terrace.jpg",
          label: "Architectural Hospitality Lounge, Custom Bar & Rooftop Terrace Suite",
        },
        {
          src: "/curated/capabilities/com-boardroom.jpg",
          label: "Turnkey Corporate Conference Suite & Custom Architectural Millwork",
        },
      ],
    },
    {
      id: "com-spec-insulation",
      code: "COM-INSU",
      market: "commercial",
      specialtyId: "insulation",
      specialtyGroup: "envelope",
      specialtyLabel: "Insulation",
      title: "Insulation",
      subtitle: "Staggered Polyiso Roof Boards, Parapet Flashings & Vapor Barriers",
      csiDivision: "CSI DIV 07 · ROOFING & THERMAL",
      summary:
        "Double-layer staggered polyisocyanurate rigid roof insulation mechanically fastened cleanly around parapet walls and mechanical curbs.",
      deliverables: [
        "Fluted galvanized steel roof deck inspection & vapor control staging",
        "Staggered double-layer polyiso boards preventing continuous thermal seams",
        "Mechanically fastened plates & taped seams prepped for single-ply roof",
      ],
      triptych: [
        {
          src: "/curated/obra/commercial/com-insulation-seq1-prep.jpg",
          label: "Cleaned Corrugated Metal Deck, Parapets & Rooftop Curb Framing",
        },
        {
          src: "/curated/obra/commercial/com-insulation-seq1-install.jpg",
          label: "Staggered Double-Layer Rigid Polyiso Insulation Course Layout",
        },
        {
          src: "/curated/properties/com-insulation-seq1-finish.jpg",
          label: "Fastened Continuous Thermal Deck Around Curbs Pre-Membrane",
        },
      ],
    },
    {
      id: "com-spec-demolition",
      code: "COM-DEMO",
      market: "commercial",
      specialtyId: "demolition",
      specialtyGroup: "structural",
      specialtyLabel: "Demolition",
      title: "Demolition",
      subtitle: "Interior Strip-Out to White Box & Clean Structural Concrete Floor",
      csiDivision: "CSI DIV 02 · SITE & INTERIOR DEMO",
      summary:
        "Phased selective demolition removing legacy partitions, ceiling grids and floor finishes down to clean concrete slab and steel deck.",
      deliverables: [
        "Tenant perimeter glass protection & utility make-safe isolation prep",
        "Selective ceiling grid, acoustic tile & demising partition removal",
        "Swept open concrete slab & exposed structural steel deck ready for TI",
      ],
      triptych: [
        {
          src: "/curated/obra/commercial/com-demolition-seq1-prep.jpg",
          label: "Protected Perimeter Glazing & Utility Make-Safe Prior to Suite Gut",
        },
        {
          src: "/curated/obra/commercial/com-demolition-seq1-install.jpg",
          label: "Selective Acoustic Grid & Partition Demolition Underway in Suite",
        },
        {
          src: "/curated/properties/com-demolition-seq1-finish.jpg",
          label: "Clean Swept Concrete Slab & Exposed Steel Deck White Box Shell",
        },
      ],
    },
    {
      id: "com-spec-painting",
      code: "COM-PAIN",
      market: "commercial",
      specialtyId: "painting",
      specialtyGroup: "interiors",
      specialtyLabel: "Painting",
      title: "Painting",
      subtitle: "Exposed Steel Deck Coatings, High-Traffic Walls & Accent Suites",
      csiDivision: "CSI DIV 09 · ARCHITECTURAL COATINGS",
      summary:
        "Clean masking of perimeter glass mullions, matte charcoal overhead deck spraying and crisp architectural wall color packages.",
      deliverables: [
        "Glass curtain wall masking, concrete slab coverage & primer coat",
        "Satin charcoal ceiling deck coating & warm accent wall coverage",
        "Crisp bright office perimeter walls paired with dark overhead steel",
      ],
      triptych: [
        {
          src: "/curated/obra/commercial/com-painting-seq1-prep.jpg",
          label: "Protected Concrete Floor, Masked Mullions & Primed Suite Walls",
        },
        {
          src: "/curated/obra/commercial/com-painting-seq1-install.jpg",
          label: "Charcoal Overhead Steel Deck & Accent Wall Application Underway",
        },
        {
          src: "/curated/properties/com-painting-seq1-finish.jpg",
          label: "Completed Charcoal Overhead Deck & Architectural Office Coatings",
        },
      ],
    },
    {
      id: "com-spec-windows-doors",
      code: "COM-WIND",
      market: "commercial",
      specialtyId: "windows-doors",
      specialtyGroup: "envelope",
      specialtyLabel: "Windows & Doors",
      title: "Windows & Doors",
      subtitle: "Aluminum Storefront Framing, Double Glass Entries & Canopies",
      csiDivision: "CSI DIV 08 · STOREFRONT & ENTRANCES",
      summary:
        "Street-level thermally broken aluminum storefront systems, insulated glass transoms, steel canopies and heavy-duty double entry doors.",
      deliverables: [
        "Brick & masonry opening waterproofing, sill flashing & structural anchors",
        "Thermally broken black aluminum mullions & overhead canopy bracket mount",
        "Glazed double entry storefront doors with integrated canopy lighting",
      ],
      triptych: [
        {
          src: "/curated/obra/commercial/com-windows-doors-seq1-prep.jpg",
          label: "Waterproofed Masonry Storefront Opening, Flashing & Steel Anchors",
        },
        {
          src: "/curated/obra/commercial/com-windows-doors-seq1-install.jpg",
          label: "Black Aluminum Storefront Mullions, Glazing & Canopy Brackets Set",
        },
        {
          src: "/curated/properties/com-windows-doors-seq1-finish.jpg",
          label: "Completed Double Glass Storefront Doors & Illuminated Canopy",
        },
      ],
    },
    {
      id: "com-spec-general-construction",
      code: "COM-GENL",
      market: "commercial",
      specialtyId: "general-construction",
      specialtyGroup: "structural",
      specialtyLabel: "General Construction",
      title: "General Construction",
      subtitle: "Core and Shell Buildout, Acoustic Ceiling Clouds & Glass Suites",
      csiDivision: "CSI DIV 01–09 · GENERAL CONTRACTING",
      summary:
        "Full-floor transformations turning raw structural steel cores into polished Class A workplaces with glass office fronts and acoustic clouds.",
      deliverables: [
        "Core structural steel columns, exposed metal deck & bare slab prep",
        "Metal stud framing, overhead cable trays, ductwork & cloud ceiling grid",
        "Polished concrete floor, glazed conference suites & walnut core veneer",
      ],
      triptych: [
        {
          src: "/curated/obra/commercial/com-general-construction-seq1-prep.jpg",
          label: "Core Steel Columns, Corrugated Metal Deck & Raw Concrete Floor",
        },
        {
          src: "/curated/obra/commercial/com-general-construction-seq1-install.jpg",
          label: "Glass Front Partitions, Overhead Ductwork & Cloud Ceiling Grid",
        },
        {
          src: "/curated/properties/com-general-construction-seq1-finish.jpg",
          label: "Polished Concrete Floor, Acoustic Clouds & Walnut Core Buildout",
        },
      ],
    },
  ],
} as const;

export function normalizeMarketCategorySlug(
  slug: string
): PropertyCategorySlug | undefined {
  const clean = slug.trim().toLowerCase();
  if (clean === "single-family" || clean === "single-family-homes") {
    return "single-family";
  }
  // "duplexes" and "townhouses" are the pre-November slugs; old links keep resolving.
  if (clean === "multifamily" || clean === "duplexes" || clean === "multi-family") {
    return "multifamily";
  }
  if (clean === "townhomes" || clean === "townhouses") {
    return "townhomes";
  }
  if (clean === "commercial") {
    return "commercial";
  }
  return undefined;
}

export function getPropertyCategoryBySlug(
  slug: string
): PropertyCategoryMeta | undefined {
  const normalized = normalizeMarketCategorySlug(slug);
  if (!normalized) return undefined;
  return PROPERTY_CATEGORIES.find((cat) => cat.slug === normalized);
}

export function getPropertiesByCategory(
  slug: PropertyCategorySlug | string
): PropertyListing[] {
  const normalized = normalizeMarketCategorySlug(slug);
  if (!normalized) return [];
  return PROPERTY_LISTINGS.filter((item) => item.category === normalized);
}

export function getMarketSpecialtiesByCategory(
  slug: PropertyCategorySlug | string
): MarketSpecialtyService[] {
  const normalized = normalizeMarketCategorySlug(slug);
  if (!normalized) return [];
  return [...MARKET_SPECIALTIES_BY_CATEGORY[normalized]];
}
