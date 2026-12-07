import { analyzeUpload } from "../../../../lib/analysis.ts";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  return analyzeUpload(request);
}
