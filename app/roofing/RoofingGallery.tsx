"use client";

import { useCallback, useRef, useState } from "react";
import ProtectedImage from "@/components/ProtectedImage";
import { ImageReferenceButton } from "@/components/EstimateReferences";
import { ROOF_TYPES, ROOF_SERIES, ROOF_PHASES, roofImage } from "@/lib/roofing-catalog";
import styles from "./gallery.module.css";

function RoofPhoto({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  const onError = useCallback(() => setFailed(true), []);
  if (failed) {
    return (
      <div className={styles.failed} role="status">
        <span>This view could not load.</span>
        <button type="button" onClick={() => setFailed(false)}>Try again</button>
      </div>
    );
  }
  return <ProtectedImage src={src} alt={alt} fill className="object-contain" onLoadError={onError} />;
}

function LightIcon({ night }: { night: boolean }) {
  return (
    <svg width="17" height="17" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      {night ? <path d="M20.7 14A9 9 0 0 1 10 3.3 9 9 0 1 0 20.7 14Z" /> : (
        <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5" /></>
      )}
    </svg>
  );
}

export default function RoofingGallery() {
  const [type, setType] = useState<(typeof ROOF_TYPES)[number]>(ROOF_TYPES[0]);
  const [series, setSeries] = useState<(typeof ROOF_SERIES)[number]>(1);
  const [phase, setPhase] = useState<(typeof ROOF_PHASES)[number]>(ROOF_PHASES[2]);
  const [night, setNight] = useState(false);
  const viewer = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const src = roofImage(type.id, series, phase.id, night);
  const caption = `${type.name} · Example ${series} · ${phase.label} · ${night ? "Night" : "Day"}`;
  const source = !night && phase.id === "finish" ? "Reference image" : "AI illustration";
  const shifted = (by: number) => {
    const el = list.current;
    if (el) el.scrollBy({ left: by * el.clientWidth * 0.8 });
  };

  return (
    <div className={styles.grid}>
      <div className={styles.rail}>
        <div className={styles.label}>
          Roofing systems <span>{type.id} / {ROOF_TYPES.length}</span>
        </div>
        <div className={styles.track}>
          <button type="button" aria-label="Scroll to earlier systems" onClick={() => shifted(-1)}>‹</button>
          <div className={styles.types} ref={list} role="group" aria-label="Choose a roofing system">
            {ROOF_TYPES.map((item) => (
              <button type="button" key={item.id} data-roof-category={item.id} aria-pressed={item === type}
                onClick={(event) => {
                  setType(item);
                  event.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" });
                }}>
                <span>{item.id}</span>{item.name}
              </button>
            ))}
          </div>
          <button type="button" aria-label="Scroll to more systems" onClick={() => shifted(1)}>›</button>
        </div>
      </div>

      <section className={styles.viewer} aria-label="Roofing examples">
        <div className={styles.toolbar}>
          <h2>{type.name}</h2>
          <div className={styles.switches}>
            <div className={styles.choice} role="group" aria-label="Example">
              <span>Example</span>
              {ROOF_SERIES.map((n) => (
                <button type="button" key={n} data-roof-series={n} aria-label={`Example ${n}`}
                  aria-pressed={n === series} onClick={() => setSeries(n)}>{n}</button>
              ))}
            </div>
            <div className={styles.choice} role="group" aria-label="Lighting">
              {(["day", "night"] as const).map((light) => (
                <button type="button" key={light} data-roof-light={light}
                  aria-pressed={night === (light === "night")} onClick={() => setNight(light === "night")}>
                  <LightIcon night={light === "night"} />{light === "night" ? "Night" : "Day"}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className={styles.photo} data-roof-view={src.split("/").pop()?.replace(".jpg", "")}>
          <RoofPhoto key={src} src={src} alt={caption} />
          <button type="button" className={styles.expand} data-roof-expand aria-label="Enlarge roof image"
            aria-haspopup="dialog" onClick={() => viewer.current?.showModal()}>
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6" />
            </svg>
          </button>
          <span className={styles.provenance}>{source}</span>
        </div>

        <div className={styles.stages} role="group" aria-label="Construction stage">
          {ROOF_PHASES.map((item, i) => (
            <button type="button" key={item.id} data-roof-phase={item.id}
              aria-pressed={phase === item} onClick={() => setPhase(item)}>
              <span aria-hidden="true">0{i + 1}</span>
              {item.label}
            </button>
          ))}
        </div>
        <p className="sr-only" aria-live="polite" aria-atomic="true">{caption} · {source}</p>

        <div className={styles.actions}>
          <p>Daytime finishes are reference images. Other views are AI illustrations. Confirm details with TAYCO before choosing a system.</p>
          <ImageReferenceButton src={src} />
        </div>
        <dialog ref={viewer} className={styles.dialog} aria-label="Enlarged roofing view">
          <div className={styles.dialogBar}>
            <span>{caption} · {source}</span>
            <button type="button" aria-label="Close enlarged image" onClick={() => viewer.current?.close()}>×</button>
          </div>
          <div className={styles.zoom}>
            <RoofPhoto src={src} key={src} alt={caption} />
          </div>
        </dialog>
      </section>
    </div>
  );
}
