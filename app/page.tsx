"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { MAX_DESCRIPTION, MAX_PHOTO_BYTES, MAX_PHOTOS } from "../lib/contract.ts";
import type { PhotoReport, Report } from "../lib/contract.ts";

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

function EvidenceList({ label, items }: { label: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div className="evidence-list">
      <h4>{label}</h4>
      <ul>{items.map((item, index) => <li key={index}>{item}</li>)}</ul>
    </div>
  );
}

function PhotoEvidence({ photo, preview, number }: { photo: PhotoReport; preview?: string; number: number }) {
  return (
    <article className="photo-report" id={`evidence-${photo.id}`} tabIndex={-1}>
      <h3>Photo {number}</h3>
      {preview && <img src={preview} alt={`Uploaded photo ${number}`} />}
      <div className="photo-details">
        <p>{photo.observation}</p>
        <EvidenceList label="Matching features" items={photo.matchingFeatures} />
        <EvidenceList label="Conflicting features" items={photo.conflictingFeatures} />
        {photo.damageFindings.length > 0 && <div className="evidence-list">
          <h4>Visible damage</h4>
          <ul>{photo.damageFindings.map(({ target, location, observation }, index) => (
            <li key={index}>
              <strong>{target === "product" ? "Product" : "Packaging"} · {location}</strong>
              <span>{observation}</span>
            </li>
          ))}</ul>
        </div>}
        <EvidenceList label="Limitations" items={photo.limitations} />
      </div>
    </article>
  );
}

export default function ReviewPage() {
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [description, setDescription] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [activePhoto, setActivePhoto] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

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
    setActivePhoto(0);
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
        setActivePhoto(0);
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
      <header className="top"><div className="shell brand"><span className="mark" aria-hidden="true">◈</span> Claim Photo Review</div></header>
      <main className="shell">
        <h1>Review claim photos</h1>
        <p className="intro">Compare a claimed product with the photos and document visible damage.</p>
        <div className="workspace">
          <form className="panel upload" onSubmit={submit}>
            <h2>Claim evidence</h2>
            <label htmlFor="description">Product description</label>
            <textarea id="description" required maxLength={MAX_DESCRIPTION} rows={3} disabled={busy}
              value={description} placeholder="e.g. Blue ceramic mug with a curved handle"
              onChange={(event) => { setDescription(event.target.value); setReport(null); }} />
            <div className="drop" onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
              event.preventDefault();
              selectPhotos(Array.from(event.dataTransfer.files));
            }}>
              <label htmlFor="photos">Choose photos or drag them here</label>
              <p id="upload-help">JPEG or PNG · Up to 3 photos · 4 MB total</p>
              <input id="photos" type="file" accept="image/jpeg,image/png" multiple disabled={busy}
                aria-describedby="upload-help" onChange={(event) => {
                  selectPhotos(Array.from(event.currentTarget.files ?? []));
                  event.currentTarget.value = "";
                }} />
            </div>
            {files.length > 0 && <div className="thumbs" aria-label="Uploaded photos">
              {files.map((file, index) => (
                <button type="button" key={index} aria-pressed={report ? undefined : activePhoto === index}
                  aria-label={`Show photo ${index + 1}: ${file.name}`} onClick={() => {
                    if (report) {
                      document.getElementById(`evidence-P${index + 1}`)?.focus();
                    } else {
                      setActivePhoto(index);
                    }
                  }}>
                  {previews[index] && <img src={previews[index]} alt="" />}
                  <span>Photo {index + 1}</span>
                </button>
              ))}
            </div>}
            <button className="primary" type="submit" disabled={busy || !files.length || !description.trim()}>
              {busy ? "Analyzing photos…" : "Analyze photos"}
            </button>
            <button className="sample" type="button" disabled={busy || files.length > 0 || Boolean(description)}
              onClick={() => void analyze(sampleDescription, loadSamplePhoto())}>
              Analyze a sample photo
            </button>
            {error && <p className="error" role="alert">{error}</p>}
          </form>
          <section className="panel report" aria-labelledby="report-title" aria-busy={busy}>
            <h2 id="report-title">Evidence report</h2>
            {!report && <p className="empty" role="status">{busy ? "Reviewing product match and visible damage…" : "Analyze photos to see the evidence report here."}</p>}
            {report && <>
              <p className="summary">{report.summary}</p>
              <dl className="findings">
                <div>
                  <dt>Product match</dt>
                  <dd>
                    <strong className="score">{report.productMatchScore}/100</strong>
                    <strong>{matchLabels[report.productMatch]}</strong>
                    <p>{report.productMatchReason}</p>
                  </dd>
                </div>
                <div>
                  <dt>Visible product damage</dt>
                  <dd>
                    <strong className="score">{report.productDamageScore}/100</strong>
                    <strong>{damageLabels[report.damage]}</strong>
                    <p>{report.damageReason}</p>
                  </dd>
                </div>
                <div className="claim-support">
                  <dt>Claim photo support</dt>
                  <dd>
                    <strong className="score">{report.claimSupportScore}/100</strong>
                    <p>How strongly the photos show both the claimed product and damage to it. Uses the lower of the two scores above.</p>
                  </dd>
                </div>
              </dl>
              <div className="photo-reports">
                {files.map((_, index) => {
                  const photo = report.photos.find(({ id }) => id === `P${index + 1}`);
                  return photo && <PhotoEvidence key={photo.id} photo={photo} preview={previews[index]} number={index + 1} />;
                })}
              </div>
              {report.suggestedPhotos.length > 0 && <section className="suggested">
                <h3>Suggested follow-up photos</h3>
                <ul>{report.suggestedPhotos.map((photo, index) => <li key={index}>{photo}</li>)}</ul>
              </section>}
              <details className="response-json">
                <summary>View API response (JSON)</summary>
                <pre>{JSON.stringify(report, null, 2)}</pre>
              </details>
              <p className="note">AI-generated observations for human review.</p>
            </>}
            {!report && previews[activePhoto] && <figure className="evidence">
              <img src={previews[activePhoto]} alt={`Uploaded photo ${activePhoto + 1}`} />
              <figcaption><strong>Photo {activePhoto + 1}</strong></figcaption>
            </figure>}
          </section>
        </div>
      </main>
    </>
  );
}
