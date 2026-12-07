export const MAX_PHOTOS = 3;
export const MAX_PHOTO_BYTES = 4_000_000;
export const MAX_DESCRIPTION = 300;

export type Match = "consistent" | "uncertain" | "inconsistent";
export type Damage = "product_damage" | "packaging_only" | "not_visible" | "unclear";

export type WebMatch = {
  kind: "full" | "partial" | "visually_similar";
  imageUrl: string;
  sourceUrl: string;
  confidence: number;
  flagged: boolean;
};

export type ReverseImageSearch = {
  status: "complete" | "partial" | "unavailable";
  score: number | null;
  explanation: string;
  photos: { id: string; checked: boolean; matches: WebMatch[] }[];
};

export type Report = {
  summary: string;
  productMatch: Match;
  productMatchReason: string;
  productMatchScore: number;
  damage: Damage;
  damageReason: string;
  productDamageScore: number;
  claimSupportScore: number;
  reverseImageSearch: ReverseImageSearch;
  photos: PhotoReport[];
  suggestedPhotos: string[];
};

export type PhotoReport = {
  id: string;
  observation: string;
  matchingFeatures: string[];
  conflictingFeatures: string[];
  damageFindings: { target: "product" | "packaging"; location: string; observation: string }[];
  limitations: string[];
};

export const matches = ["consistent", "uncertain", "inconsistent"];
export const damageTypes = ["product_damage", "packaging_only", "not_visible", "unclear"];
export const damageTargets = ["product", "packaging"];
