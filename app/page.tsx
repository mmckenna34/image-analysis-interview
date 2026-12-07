"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import type { Report } from "../lib/analysis.ts";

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
    if (incoming.length > 3 || incoming.reduce((bytes, file) => bytes + file.size, 0) > 4_000_000) {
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

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !description.trim() || !files.length) return;
    setError("");
    setReport(null);
    setBusy(true);
    const form = new FormData();
    form.set("description", description);
    files.forEach((file) => form.append("images", file));

    try {
      const response = await fetch("/api/v1/analysis", { method: "POST", body: form });
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { error?: string } | null;
        throw new Error(body?.error || (response.status === 413
          ? "The upload is too large. Choose smaller photos."
          : "Analysis could not be completed. Try again."));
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
            <textarea id="description" required maxLength={300} rows={3} disabled={busy}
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
                <button type="button" key={index} aria-pressed={activePhoto === index}
                  aria-label={`Show photo ${index + 1}: ${file.name}`} onClick={() => setActivePhoto(index)}>
                  {previews[index] && <img src={previews[index]} alt="" />}
                  <span>Photo {index + 1}</span>
                </button>
              ))}
            </div>}
            <button className="primary" type="submit" disabled={busy || !files.length || !description.trim()}>
              {busy ? "Analyzing photos…" : "Analyze photos"}
            </button>
            {error && <p className="error" role="alert">{error}</p>}
          </form>
          <section className="panel report" aria-labelledby="report-title" aria-busy={busy}>
            <h2 id="report-title">Evidence report</h2>
            {!report && <p className="empty" role="status">{busy ? "Reviewing product match and visible damage…" : "Analyze photos to see the evidence report here."}</p>}
            {report && <>
              <p className="summary">{report.summary}</p>
              <dl className="findings">
                <div><dt>Product match</dt><dd>{matchLabels[report.productMatch]}</dd></div>
                <div><dt>Visible damage</dt><dd>{damageLabels[report.damage]}</dd></div>
              </dl>
            </>}
            {previews[activePhoto] && <figure className="evidence">
              <img src={previews[activePhoto]} alt={`Uploaded photo ${activePhoto + 1}`} />
              <figcaption><strong>Photo {activePhoto + 1}</strong>
                {report && <span>{report.photos.find(({ id }) => id === `P${activePhoto + 1}`)?.observation}</span>}
              </figcaption>
            </figure>}
            {report && <p className="note">AI-generated observations for human review.</p>}
          </section>
        </div>
      </main>
    </>
  );
}
