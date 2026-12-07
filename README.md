# Claim Photo Review

Describe a product and upload up to three JPEG or PNG photos. The API uses OpenAI vision to report whether the photos are consistent with the description, what damage is visible, and what each photo shows. An unclear image and an image with no visible damage are separate outcomes. The app keeps no claim history.

The server uses the OpenAI Responses API with GPT-6.2 Sol by default. Override the model with the server-side `OPENAI_MODEL` environment variable.

## Run locally

Use Node.js 22. Copy `.env.example` to `.env.local` and fill in `OPENAI_API_KEY` with an API key for a project with billing and access to the configured vision model.

```sh
npm install
npm test
npm run dev
```

Open http://localhost:3000. For the interview, upload a non-sensitive photo and enter a matching product description. The photo is sent to OpenAI when you click **Analyze photos**. Automated tests simulate the provider at the HTTP boundary. The running app always uses the live provider.

Use a known photo for a live API smoke test. The same command accepts the deployed app URL.

```sh
npm run smoke -- http://localhost:3000 "Blue ceramic mug" /path/to/photo.jpg
```

The API returns an overall summary, product-match and damage verdicts with explanations, per-photo evidence, and suggested follow-up views. Each photo includes an observation, matching and conflicting features, visible damage findings with a target and location, and limitations. Lists are empty when no entries apply. The app assigns photo IDs `P1` through `P3` based on upload order and shows the full report under **View API response (JSON)**. The combined file limit is 4 MB.

The report and API JSON include three whole-number scores from 0 to 100. **Product match** measures how strongly the pictured item matches the description. **Visible product damage** measures how strongly the photos show damage to the pictured item. For both scores, 50 means the evidence is inconclusive. **Claim photo support** uses the lower of the two scores because the photos need to support both parts of the claim.

## Interview plan and checkpoints

1. **Live vertical slice.** Verified the expanded report and JSON in the browser. The synthetic plate returned **Consistent** and **Product damage** with a missing section of rim and a crack. Describing the same photo as a blue ceramic mug returned **Inconsistent** with separate color and shape conflicts. Automated tests pass for bad uploads, duplicate filenames, packaging-only findings, and invalid provider output. The checkpoint tag is pending.
2. **Hosted demo.** Commit the local checkpoint, confirm the GitHub repository is private, and push. Import it into Vercel as a Next.js project on Node.js 22. Use a protected Preview deployment with `OPENAI_API_KEY` scoped to Preview. In the deployment’s Share menu, select **Anyone with the link** so the interviewer can open the demo without signing in. Verify the link in a signed-out browser, run the sample and the remaining live photo checks there, then tag the hosted checkpoint.
3. **Demo improvements.** The expanded evidence report and **Analyze a sample photo** are implemented. The sample uses a synthetic damaged plate and calls the same live endpoint as a regular upload. It was brought forward so the local and hosted demos can be verified with repeatable input. Verified in Chrome that the upload form and report stack at 320 and 390 pixels, the expanded JSON fits both widths, and the photo thumbnail moves focus to its evidence. Live checks with real photos covering packaging-only damage and duplicate filenames are pending.

Apply a Git tag after verifying each checkpoint so the interview version is easy to find.

### Interview walkthrough

1. State the goal. A reviewer needs to compare a claimed product with the photos and understand what the visible evidence supports.
2. Explain the order of work. First prove that a photo reaches the live model and produces a report. Then make the evidence reviewable with structured fields and photo-level findings. Use the same input again to verify the deployed app.
3. Run the plate sample and inspect the verdict explanations, damage location, and photo limitations. Open **View API response (JSON)** to show how the displayed findings map to the API contract. Change the description to a blue ceramic mug and rerun the same image to demonstrate a mismatch.
4. Explain verification. The automated tests cover invalid uploads, duplicate filenames, and malformed model output. Live checks cover decisions the model makes on actual images.

## Design decisions

The thin Next.js route handles an upload in one request. A separate analysis module validates inputs, calls OpenAI with a strict report schema, and checks that every observation references a supplied photo. It preserves the legacy product match and visual evidence rules, including the distinction between packaging and product damage. The MVP leaves PDF invoices, prior-claim search, and fraud scoring outside this flow.

The browser verified both live descriptions through the same endpoint. The standalone smoke command is available for the hosted deployment check.
