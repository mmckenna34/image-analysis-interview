# Claim Photo Review

Describe a product and upload up to three JPEG or PNG photos. The API uses OpenAI vision to report whether the photos are consistent with the description, what damage is visible, and what each photo shows. An unclear image and an image with no visible damage are separate outcomes. The app keeps no claim history.

## Run locally

Use Node.js 22. Copy `.env.example` to `.env.local` and fill in `OPENAI_API_KEY` with an API key for a project with billing and access to the configured vision model.

```sh
npm install
npm test
npm run dev
```

Open http://localhost:3000. For the interview, upload a non-sensitive photo and enter a matching product description. The photo is sent to OpenAI when you click **Analyze photos**. Automated tests simulate the provider at the HTTP boundary. The running app always uses the live provider.

Use a known photo for a direct API smoke test.

```sh
curl --fail-with-body http://localhost:3000/api/v1/analysis \
  -F 'description=Blue ceramic mug' \
  -F 'images=@/path/to/photo.jpg;type=image/jpeg'
```

The response contains `summary`, `productMatch`, `damage`, and `photos`. The app assigns photo IDs `P1` through `P3` based on upload order. The combined file limit is 4 MB.

## Checkpoints

1. **Live vertical slice.** Run the API smoke test with one real photo and verify one report in the browser. Check a bad file and a description mismatch.
2. **Hosted demo.** Run `npm run build` locally. Initialize Git on `main`, commit the app and lockfile, and push to a new private GitHub repository. Import it into Vercel as a Next.js project on Node.js 22. Set `OPENAI_API_KEY` in Vercel for the deployment environment. Deploy and repeat the one-photo smoke test against the hosted URL. Use Vercel deployment protection if the account supports it and the interviewer can access it.
3. **Demo improvements.** Verify two photos with the same filename, a packaging-only case, and the phone layout. Once live analysis is verified, add a sample photo and a one-click action that runs it through the same live endpoint.

Apply a Git tag after verifying each checkpoint so the interview version is easy to find. Push the first working version before starting optional features.

## Design decisions

The thin Next.js route handles an upload in one request. A separate analysis module validates inputs, calls OpenAI with a strict report schema, and checks that every observation references a supplied photo. It preserves the legacy product match and visual evidence rules, including the distinction between packaging and product damage. The MVP leaves PDF invoices, prior-claim search, and fraud scoring outside this flow.

Codex inspected the BoxLang routes and analysis service, implemented the upload-to-report slice, and built local checks for invalid uploads and unexpected model references. Add the actual live smoke results to the interview notes after verification.
