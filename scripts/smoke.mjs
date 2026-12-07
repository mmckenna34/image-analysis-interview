import { readFile } from "node:fs/promises";
import { basename, extname } from "node:path";

const [baseUrl, description, ...photos] = process.argv.slice(2);

try {
  if (!baseUrl || !description?.trim() || !photos.length) {
    throw new Error('Usage: npm run smoke -- <app-url> "<product description>" <photo.jpg> [photo.png]');
  }

  const body = new FormData();
  body.set("description", description);
  for (const path of photos) {
    const extension = extname(path).toLowerCase();
    const type = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png" }[extension];
    if (!type) throw new Error(`Unsupported image extension: ${extension}`);
    body.append("images", new Blob([await readFile(path)], { type }), basename(path));
  }

  const response = await fetch(new URL("/api/v1/analysis", baseUrl), {
    method: "POST",
    body,
    signal: AbortSignal.timeout(60_000),
  });
  const report = await response.json().catch(() => null);
  if (!response.ok) {
    const code = report?.code ? ` ${report.code}` : "";
    throw new Error(`HTTP ${response.status}${code}: ${report?.error ?? response.statusText}`);
  }
  if (
    !report?.summary || !report.productMatchReason || !report.damageReason ||
    ![report.productMatchScore, report.productDamageScore, report.claimSupportScore].every((score) =>
      Number.isInteger(score) && score >= 0 && score <= 100
    ) || !report.reverseImageSearch || !["complete", "partial", "unavailable"].includes(report.reverseImageSearch.status) ||
    report.claimSupportScore !== Math.min(report.productMatchScore, report.productDamageScore, report.reverseImageSearch.score ?? 100) ||
    !Array.isArray(report.suggestedPhotos) || report.photos?.length !== photos.length ||
    !photos.every((_, index) => report.photos.some((photo) =>
      photo.id === `P${index + 1}` && photo.observation &&
      [photo.matchingFeatures, photo.conflictingFeatures, photo.damageFindings, photo.limitations].every(Array.isArray)
    ))
  ) {
    throw new Error("Unexpected report. Check the verdict explanations and per-photo evidence.");
  }
  console.log(JSON.stringify(report, null, 2));
} catch (error) {
  console.error(error.cause?.message ?? error.message);
  process.exitCode = 1;
}
