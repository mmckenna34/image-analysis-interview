import type { ReverseImageSearch, WebMatch } from "./contract.ts";

type SearchPhoto = { id: string; content: string };
type VisionImage = { url?: string; score?: number };
type VisionPage = VisionImage & { fullMatchingImages?: VisionImage[]; partialMatchingImages?: VisionImage[] };
type WebDetection = {
  fullMatchingImages?: VisionImage[];
  partialMatchingImages?: VisionImage[];
  visuallySimilarImages?: VisionImage[];
  pagesWithMatchingImages?: VisionPage[];
};
type Annotation = { webDetection?: WebDetection; error?: { code?: number } };

const relevantSource = /stock|pinterest|facebook|instagram|ebay|mercari/i;

function webUrl(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

function imageMatches(detection: WebDetection): WebMatch[] {
  if (typeof detection !== "object" || Array.isArray(detection)) throw new Error("Invalid Google Vision web detection");
  const groups = [
    { kind: "full", images: detection.fullMatchingImages, fallback: 95 },
    { kind: "partial", images: detection.partialMatchingImages, fallback: 85 },
    { kind: "visually_similar", images: detection.visuallySimilarImages, fallback: 60 },
  ] as const;
  const pages = detection.pagesWithMatchingImages ?? [];

  return groups.flatMap(({ kind, images = [], fallback }) => images.flatMap((match) => {
    const imageUrl = webUrl(match?.url);
    if (!imageUrl) return [];
    const page = pages.find((candidate) => [
      ...(candidate?.fullMatchingImages ?? []), ...(candidate?.partialMatchingImages ?? []),
    ].some((image) => webUrl(image?.url) === imageUrl));
    const sourceUrl = webUrl(page?.url) ?? imageUrl;
    const score = typeof match.score === "number" && Number.isFinite(match.score)
      ? match.score * (match.score <= 1 ? 100 : 1)
      : fallback;
    const confidence = Math.min(100, Math.max(0, score));
    const flagged = kind === "full" || (kind === "partial" && confidence >= 80 && relevantSource.test(`${sourceUrl} ${imageUrl}`));
    return [{ kind, imageUrl, sourceUrl, confidence, flagged }];
  }));
}

export async function reverseImageSearch(photos: SearchPhoto[]): Promise<ReverseImageSearch> {
  const unavailable = (explanation: string): ReverseImageSearch => ({
    status: "unavailable", score: null, explanation,
    photos: photos.map(({ id }) => ({ id, checked: false, matches: [] })),
  });
  const apiKey = process.env.GOOGLE_API_KEY?.trim() || process.env.google_api_key?.trim();
  if (!apiKey) return unavailable("Reverse image search is unavailable because the server has no Google Vision API key.");

  try {
    const response = await fetch("https://vision.googleapis.com/v1/images:annotate", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      signal: AbortSignal.timeout(12_000),
      body: JSON.stringify({ requests: photos.map(({ content }) => ({
        image: { content }, features: [{ type: "WEB_DETECTION", maxResults: 10 }],
      })) }),
    });
    if (!response.ok) {
      console.error("Google Vision request failed", response.status);
      return unavailable("Google Vision could not complete the reverse image search.");
    }

    const result = await response.json() as { responses?: Annotation[] };
    if (!Array.isArray(result.responses)) throw new Error("Missing Google Vision annotations");
    const annotations = photos.map(({ id }, index) => {
      const annotation = result.responses?.[index];
      if (!annotation || typeof annotation !== "object" || Array.isArray(annotation) || annotation.error) {
        return { id, checked: false, matches: [] };
      }
      try {
        return { id, checked: true, matches: imageMatches(annotation.webDetection ?? {}) };
      } catch {
        return { id, checked: false, matches: [] };
      }
    });
    const checkedCount = annotations.filter(({ checked }) => checked).length;
    if (checkedCount === 0) return unavailable("Google Vision could not check any of the uploaded photos.");

    const complete = checkedCount === photos.length;
    const flagged = annotations.flatMap(({ matches }) => matches.filter((match) => match.flagged));
    const score = flagged.length ? 100 - Math.round(Math.max(...flagged.map(({ confidence }) => confidence))) : complete ? 100 : null;
    let explanation = flagged.length
      ? "Google Vision found public web matches that warrant review. A match can have a legitimate explanation."
      : "Google Vision found no public web matches that met the review threshold. This search cannot establish where a photo originated.";
    if (!complete) explanation += " Some photos could not be checked.";
    return { status: complete ? "complete" : "partial", score, explanation, photos: annotations };
  } catch {
    console.error("Google Vision reverse image search unavailable");
    return unavailable("Google Vision could not complete the reverse image search. Try again if the check is needed.");
  }
}
