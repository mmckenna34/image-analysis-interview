# Claim Photo Review

A Next.js app for reviewing product damage claims from photos. Upload up to three JPEG or PNG photos, totaling 4 MB, and describe the product. The report includes scores, photo-level evidence, limitations, follow-up suggestions, and expandable API JSON.

## Getting started

Use Node.js 22.

```sh
npm ci
cp .env.example .env.local
npm run dev
```

Set these server-side variables in `.env.local` and open http://localhost:3000.

| Variable | Purpose |
| --- | --- |
| `OPENAI_API_KEY` | Required for visual analysis through the Responses API |
| `OPENAI_MODEL` | Optional vision model override. Defaults to `gpt-6.2-sol` |
| `GOOGLE_API_KEY` | Enables Google Cloud Vision Web Detection. Enable the Cloud Vision API and billing in the Google Cloud project |

**Analyze a sample photo** runs the same live analysis with a synthetic plate image. The app sends uploaded photos to OpenAI and, when configured, to Google Cloud Vision. The app keeps no claim history.

## Scores

- **Product match** measures how strongly the pictured item matches the description.
- **Visible product damage** measures how strongly the photos show damage to the item. Packaging-only damage is reported separately.
- **Reverse image search** checks for public web matches. Full matches and high-confidence partial matches from relevant sources lower the score. Visually similar images are informational.
- **Claim photo support** is the lowest available score. If Google Vision cannot complete the check, the report identifies the gap and still shows the visual assessment.

Public web matches warrant a closer look. They can have legitimate explanations, and a search with no flagged matches cannot establish where a photo originated.

## Testing and deployment

```sh
npm test
npm run build
npm run smoke -- http://localhost:3000 "White ceramic dinner plate" public/sample-plate.jpg
```

The automated tests mock both providers. The smoke command calls `POST /api/v1/analysis` with a multipart `description` and one or more `images`.

For Vercel, use Node.js 22 and configure both API keys as server-side variables for the deployment environment. Use a protected Preview deployment for the interview demo.
