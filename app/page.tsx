"use client";

import { useEffect, useRef, useState } from "react";
import type { CSSProperties, FormEvent } from "react";
import { MAX_DESCRIPTION, MAX_PHOTO_BYTES, MAX_PHOTOS } from "../lib/contract.ts";
import type { PhotoReport, Report, ReverseImageSearch } from "../lib/contract.ts";

const matchLabels = {
  consistent: "Consistent",
  uncertain: "Uncertain",
  inconsistent: "Inconsistent",
};

const damageLabels = {
  product_damage: "Product damage",
  packaging_only: "Packaging only",
  not_visible: "No damage visible",
  unclear: "Insufficient evidence",
};

const sampleDescription = "White ceramic dinner plate";

async function loadSamplePhoto() {
  const response = await fetch("/sample-plate.jpg").catch(() => null);
  if (!response?.ok) throw new Error("The sample photo could not be loaded. Try again.");
  return [new File([await response.blob()], "sample-plate.jpg", { type: "image/jpeg" })];
}

function ArrowIcon() {
  return (
    <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12h14m-7-7 7 7-7 7" />
    </svg>
  );
}

function ScoreRow({ label, score, explanation }: { label: string; score: number | null; explanation: string }) {
  return (
    <div className="score-row">
      <dt className="score-label-col">{label}</dt>
      <dd className="score-exp-col">{explanation}</dd>
      <dd className="score-chip" style={score === null ? undefined : { "--score-position": `${score}%`, "--score-hue": score * 1.2 } as CSSProperties}>
        <span className="chip-label">Score</span>
        {score === null ? <span className="chip-value score-unavailable" aria-label="Unavailable">—</span> : <>
          <span className="chip-value">{score}<span className="score-max">/100</span></span>
          <span className="score-scale" aria-hidden="true"><span /></span>
        </>}
      </dd>
    </div>
  );
}

const webMatchLabels = { full: "Full match", partial: "Partial match", visually_similar: "Visually similar" };

function WebSearchEvidence({ search }: { search: ReverseImageSearch }) {
  const photos = search.photos.filter(({ checked, matches }) => !checked || matches.length);
  if (search.status === "unavailable" || !photos.length) return null;

  return (
    <section className="panel-box" aria-labelledby="web-evidence-title">
      <h3 id="web-evidence-title">Reverse image search evidence</h3>
      <ul className="panel-list">
        {photos.map(({ id, checked, matches }) => (
          <li key={id}>
            <strong>Photo {id.slice(1)}</strong> · {checked ? `${matches.length} web results` : "Search unavailable"}
            {matches.length > 0 && <ul className="web-matches">
              {matches.toSorted((first, second) => Number(second.flagged) - Number(first.flagged) || second.confidence - first.confidence)
                .slice(0, 3).map((match, index) => (
                  <li key={`${match.kind}-${match.imageUrl}-${index}`}>
                    <a href={match.sourceUrl} target="_blank" rel="noreferrer">{webMatchLabels[match.kind]}</a>
                    {match.flagged && " · Flagged for review"}
                  </li>
                ))}
            </ul>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function PhotoEvidence({ photo, number, total }: { photo: PhotoReport; number: number; total: number }) {
  return (
    <article className="photo-evidence" id={`evidence-${photo.id}`} tabIndex={-1} aria-label={`Evidence for photo ${number}`}>
      {total > 1 && <h3 className="section-label">Photo {number} of {total}</h3>}
      <div className="panels-grid">
        <div className="panel-box">
          <h4>Evidence</h4>
          <ul className="panel-list">
            <li>{photo.observation}</li>
            {photo.matchingFeatures.map((feature, index) => <li key={`match-${index}`}><strong>Match</strong> · {feature}</li>)}
            {photo.conflictingFeatures.map((feature, index) => <li key={`conflict-${index}`}><strong>Conflict</strong> · {feature}</li>)}
            {photo.damageFindings.map(({ target, location, observation }, index) => (
              <li key={`damage-${index}`}><strong>{target === "product" ? "Product" : "Packaging"} · {location}</strong> · {observation}</li>
            ))}
          </ul>
        </div>
        <div className="panel-box">
          <h4>Limitations</h4>
          {photo.limitations.length ? <ul className="panel-list">
            {photo.limitations.map((limitation, index) => <li key={index}>{limitation}</li>)}
          </ul> : <p>No limitations noted for this view.</p>}
        </div>
      </div>
    </article>
  );
}

const jsonToken = /("(?:\\.|[^"\\])*"(?=\s*:))|("(?:\\.|[^"\\])*")|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|([{}\[\],:]|true|false|null)|(\s+)/g;

function JsonResponse({ report }: { report: Report }) {
  const json = JSON.stringify(report, null, 2);
  const [copyStatus, setCopyStatus] = useState("");

  return (
    <details className="response-json">
      <summary className="api-toggle-row">
        <span>View API response (JSON)</span>
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </summary>
      <div className="api-response-panel">
        <pre className="api-code">{Array.from(json.matchAll(jsonToken), ([token, key, string, number, punctuation], index) => (
          <span key={index} className={key ? "k" : string ? "s" : number ? "n" : punctuation ? "p" : undefined}>{token}</span>
        ))}</pre>
        <div className="api-copy">
          <button className="copy-btn" type="button" aria-label="Copy JSON" title="Copy JSON" onClick={async () => {
            try {
              await navigator.clipboard.writeText(json);
              setCopyStatus("Copied");
            } catch {
              setCopyStatus("Copy unavailable");
            }
          }}>
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
              <rect x="9" y="9" width="13" height="13" rx="2" />
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
            </svg>
          </button>
          <span className="copy-status" role="status">{copyStatus}</span>
        </div>
      </div>
    </details>
  );
}

export default function ReviewPage() {
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [description, setDescription] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const urls = files.map((file) => URL.createObjectURL(file));
    setPreviews(urls);
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, [files]);

  function selectPhotos(incoming: File[]) {
    if (!incoming.length || busy) return;
    if (incoming.length > MAX_PHOTOS || incoming.reduce((bytes, file) => bytes + file.size, 0) > MAX_PHOTO_BYTES) {
      setError("Choose up to three photos totaling 4 MB or less.");
      return;
    }
    if (incoming.some(({ type }) => type !== "image/jpeg" && type !== "image/png")) {
      setError("Choose JPEG or PNG photos.");
      return;
    }
    setFiles(incoming);
    setReport(null);
    setError("");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !description.trim() || !files.length) return;
    void analyze(description, files);
  }

  async function analyze(claim: string, selectedFiles: File[] | Promise<File[]>) {
    setError("");
    setReport(null);
    setBusy(true);

    try {
      const photos = await selectedFiles;
      if (photos !== files) {
        setDescription(claim);
        setFiles(photos);
      }
      const form = new FormData();
      form.set("description", claim);
      photos.forEach((file) => form.append("images", file));
      const response = await fetch("/api/v1/analysis", { method: "POST", body: form }).catch(() => null);
      if (!response) throw new Error("Could not reach the app. Check your connection and try again.");
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { error?: unknown } | null;
        if (typeof body?.error === "string" && body.error) throw new Error(body.error);
        if (response.status === 413) throw new Error("The upload is too large. Choose smaller photos.");
        if (response.status === 504) throw new Error("Analysis timed out. Try again, or submit fewer photos.");
        throw new Error("The app could not complete analysis. Contact the demo owner if the issue persists.");
      }
      setReport(await response.json());
    } catch (error) {
      setError(error instanceof Error ? error.message : "Analysis could not be completed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <header id="top">
        <a className="wordmark" href="#top">Claim Photo Review</a>
      </header>
      <main>
        <section className="hero">
          <h1 className="hero-title">
            <span className="line1">Review claim</span>
            <span className="line2">photos</span>
          </h1>
          <p className="hero-lead">Compare a claimed product with the photos and document visible damage.</p>
          <button className="pill-btn" type="button" disabled={busy || files.length > 0 || Boolean(description)}
            onClick={() => void analyze(sampleDescription, loadSamplePhoto())}>
            Analyze a sample photo <ArrowIcon />
          </button>
        </section>

        <form onSubmit={submit}>
          <section className="card upload-card" aria-labelledby="upload-title"
            onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
              event.preventDefault();
              selectPhotos(Array.from(event.dataTransfer.files));
            }}>
            <h2 id="upload-title" className="card-title">Upload photos</h2>
            <p id="upload-help" className="upload-hint">Up to 3 photos, 4 MB total (JPEG or PNG)</p>
            <input ref={fileInput} id="photos" type="file" accept="image/jpeg,image/png" multiple hidden disabled={busy}
              aria-label="Choose claim photos" aria-describedby="upload-help" onChange={(event) => {
                selectPhotos(Array.from(event.currentTarget.files ?? []));
                event.currentTarget.value = "";
              }} />
            <div className="upload-action-row">
              <span className="upload-or">Drag and drop photos or</span>
              <button className="browse-trigger" type="button" disabled={busy} onClick={() => fileInput.current?.click()}>
                <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="3" width="18" height="18" rx="2" />
                  <path d="M9 3v18" />
                </svg>
                Browse files
              </button>
            </div>
            {!report && files.length > 0 && (
              <div className="photo-grid upload-previews" aria-label="Selected photos">
                {files.map((file, index) => (
                  <figure className="photo-cell" key={index}>
                    {previews[index] && <div className="photo-frame"><img src={previews[index]} alt="" /></div>}
                    <figcaption className="photo-caption">Photo {index + 1} · {file.name}</figcaption>
                  </figure>
                ))}
              </div>
            )}
          </section>

          <section className="card description-card" aria-labelledby="description-title">
            <div className="desc-header">
              <h2 id="description-title" className="card-title"><label htmlFor="description">Product description</label></h2>
              <span id="description-range" className="desc-range">{description.length}/{MAX_DESCRIPTION}</span>
            </div>
            <textarea id="description" className="desc-textarea" required maxLength={MAX_DESCRIPTION} disabled={busy}
              aria-describedby="description-range" value={description} placeholder="Exact product name, style, and any relevant identifiers"
              onChange={(event) => { setDescription(event.target.value); setReport(null); }} />
          </section>

          <div className="analysis-divider-wrap">
            <button className="dark-pill-btn" type="submit" disabled={busy || !files.length || !description.trim()}>
              {busy ? "Analyzing photos…" : "Analyze photos"} <ArrowIcon />
            </button>
          </div>
          {error && <p className="error" role="alert">{error}</p>}
        </form>

        <section className="report-section" aria-labelledby="report-title" aria-busy={busy}>
          <h2 id="report-title" className="section-label">Evidence report</h2>
          {!report && <p className="empty" role="status">{busy ? "Reviewing product match and visible damage…" : "Analyze photos to see the evidence report here."}</p>}
          {report && <>
            <p className="report-summary">{report.summary}</p>
            <dl className="score-rows">
              <ScoreRow label="Product match" score={report.productMatchScore}
                explanation={`${matchLabels[report.productMatch]} · ${report.productMatchReason}`} />
              <ScoreRow label="Visible product damage" score={report.productDamageScore}
                explanation={`${damageLabels[report.damage]} · ${report.damageReason}`} />
              <ScoreRow label="Reverse image search" score={report.reverseImageSearch.score}
                explanation={report.reverseImageSearch.explanation} />
              <ScoreRow label="Claim photo support" score={report.claimSupportScore}
                explanation={report.reverseImageSearch.score === null
                  ? "The lower of product match and visible damage. Reverse image search could not provide a score."
                  : "The lowest of product match, visible product damage, and reverse image search. Flagged web matches can lower this score."} />
            </dl>

            <div className="photo-grid" aria-label="Claim photo thumbnails">
              {files.map((file, index) => (
                <button className="photo-cell photo-thumbnail" type="button" key={index}
                  aria-label={`Show evidence for photo ${index + 1}: ${file.name}`}
                  onClick={() => document.getElementById(`evidence-P${index + 1}`)?.focus()}>
                  {previews[index] && <div className="photo-frame"><img src={previews[index]} alt="" /></div>}
                  <span className="photo-caption">Claim photo {index + 1} of {files.length}</span>
                </button>
              ))}
            </div>
            {files.map((_, index) => {
              const photo = report.photos.find(({ id }) => id === `P${index + 1}`);
              return photo && <PhotoEvidence key={photo.id} photo={photo} number={index + 1} total={files.length} />;
            })}
            <WebSearchEvidence search={report.reverseImageSearch} />
            {report.suggestedPhotos.length > 0 && <section className="panel-box" aria-labelledby="follow-up-title">
              <h3 id="follow-up-title">Suggested follow-up photos</h3>
              <ul className="panel-list">
                {report.suggestedPhotos.map((photo, index) => <li key={index}>{photo}</li>)}
              </ul>
            </section>}
            <JsonResponse report={report} />
          </>}
        </section>
      </main>
      <footer>
        <p className="footer-left">AI-generated observations for human review.</p>
      </footer>
    </>
  );
}
