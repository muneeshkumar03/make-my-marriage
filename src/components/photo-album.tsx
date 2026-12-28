"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { md5 } from "js-md5";
import { QRCodeSVG } from "qrcode.react";
import { formats, maxBytes, type Gallery } from "@/modules/albums/types";
import { CoupleName } from "./couple-name";
import styles from "./photo-album.module.css";

class AlbumRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

type Result = { link?: string; url: string; id: string };
export function PhotoAlbum({ guest = false }: { guest?: boolean }) {
  const [data, setData] = useState<Gallery>();
  const [share, setShare] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [refreshFailure, setRefreshFailure] = useState<{
    message: string;
    delay: number;
  }>();
  const [busy, setBusy] = useState(false);
  const [viewer, setViewer] = useState("");
  const [pollUntil, setPollUntil] = useState(0);
  const [pages, setPages] = useState<string[]>([]);
  const cursor = pages[pages.length - 1];
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const request = useRef(0);
  const api = useCallback(
    async <T = Result,>(
      action: string,
      fields: Record<string, unknown> = {},
    ) => {
      const response = await fetch("/api/v1/album", {
        method: "POST",
        signal: action === "list" ? AbortSignal.timeout(20000) : undefined,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          ...fields,
          ...(guest ? { token: location.hash.slice(1) } : {}),
        }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        if (response.status === 401 || response.status === 403) {
          setData(undefined);
          setShare("");
          setViewer("");
        }
        throw new AlbumRequestError(
          result?.error || "Unable to open the album.",
          response.status,
        );
      }
      return (await response.json()) as T;
    },
    [guest],
  );
  function report(e: unknown) {
    setError(e instanceof Error ? e.message : "Please try again.");
  }
  const load = useCallback(async () => {
    const seq = ++request.current;
    try {
      const page = await api<Gallery>("list", { cursor });
      if (seq === request.current) {
        setRefreshFailure(undefined);
        setData(page);
        if (!page.active) setShare("");
      }
    } catch (e) {
      if (seq !== request.current) return;
      if (
        e instanceof AlbumRequestError &&
        e.status < 500 &&
        ![408, 429].includes(e.status)
      ) {
        setRefreshFailure(undefined);
        report(e);
        return;
      }
      setRefreshFailure((previous) => ({
        message:
          e instanceof Error ? e.message : "Unable to refresh the album.",
        delay: Math.min(60000, (previous?.delay ?? 2000) * 2),
      }));
    }
  }, [api, cursor]);
  useEffect(() => {
    setRefreshFailure(undefined);
    void load();
    function reset() {
      setData(undefined);
      setError("");
      setPages([]);
      setRefreshFailure(undefined);
      setViewer("");
      void load();
    }
    if (guest) window.addEventListener("hashchange", reset);
    return () => {
      request.current++;
      window.removeEventListener("hashchange", reset);
    };
  }, [load, guest]);
  useEffect(() => {
    if (busy) return;
    if (refreshFailure) {
      const retry = setTimeout(load, refreshFailure.delay);
      return () => clearTimeout(retry);
    }
    if (!data) return;
    const pending = data.photos.some((p) =>
      ["processing", "queued", "deletion_pending"].includes(p.status),
    );
    const timer = setTimeout(
      load,
      Date.now() < pollUntil ? 4000 : pending ? 15000 : 180000,
    );
    return () => clearTimeout(timer);
  }, [data, busy, pollUntil, load, refreshFailure]);
  useEffect(() => {
    if (!guest || !data?.until) return;
    const delay = Date.parse(data.until) - Date.now();
    if (delay > 2147483647) return;
    const timer = setTimeout(
      () => {
        setData(undefined);
        setViewer("");
        request.current++;
        setRefreshFailure(undefined);
        setError("Guest access has ended.");
      },
      Math.max(0, delay),
    );
    return () => clearTimeout(timer);
  }, [guest, data]);
  useEffect(() => {
    if (viewer) dialog.current?.showModal();
  }, [viewer]);
  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await work();
    } catch (e) {
      report(e);
    } finally {
      setBusy(false);
    }
  }
  function change(action: string, fields = {}, confirmText?: string) {
    if (confirmText && !confirm(confirmText)) return;
    void run(async () => {
      const result = await api(action, fields);
      if (result.link)
        setShare(location.origin + "/album/shared#" + result.link);
      if (action === "disable") setShare("");
      await load();
    });
  }
  async function upload(files: File[]) {
    if (!files.length) return;
    if (files.length > 10) throw Error("Choose up to 10 photos at once.");
    let accepted = 0;
    const failed: string[] = [];
    for (const [i, file] of files.entries()) {
      setMessage(`Uploading ${i + 1} of ${files.length}…`);
      try {
        if (!file.size || file.size > maxBytes || !formats.includes(file.type))
          throw Error("Choose JPEG, PNG or WebP up to 10 MiB.");
        const bytes = await file.arrayBuffer();
        const contentMD5 = md5.base64(bytes);
        const digest = await crypto.subtle.digest("SHA-256", bytes);
        const checksum = btoa(String.fromCharCode(...new Uint8Array(digest)));
        const { id, url } = await api("upload", {
          size: file.size,
          type: file.type,
          checksum,
          contentMD5,
        });
        const put = await fetch(url, {
          method: "PUT",
          body: file,
          referrerPolicy: "no-referrer",
          headers: { "Content-Type": file.type, "Content-MD5": contentMD5 },
        });
        if (!put.ok)
          throw Error("Storage rejected the upload. Please try again.");
        await api("complete", { id });
        accepted++;
      } catch (e) {
        failed.push(
          file.name + " — " + (e instanceof Error ? e.message : "Try again."),
        );
      }
    }
    setMessage(
      accepted
        ? `${accepted} sent for processing. Photos appear here once verified.`
        : "",
    );
    setError(failed.join(" · "));
    if (accepted) {
      setPollUntil(Date.now() + 60000);
      if (cursor) setPages([]);
      else await load();
    }
  }
  if (!data)
    return (
      <section className="card" role="status">
        {error || refreshFailure?.message || "Opening the album…"}{" "}
        {(error || refreshFailure) && (
          <button
            className="button secondary"
            onClick={() => {
              setError("");
              setRefreshFailure(undefined);
              void load();
            }}
          >
            Try again
          </button>
        )}
      </section>
    );
  const expired = data.until && Date.parse(data.until) <= Date.now();
  const date = data.until
    ? new Date(data.until).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "";
  return (
    <div className={styles.album}>
      {guest ? (
        <header className={styles.hero}>
          <div className="guest-kicker">Our wedding album</div>
          <h1 className="guest-title">
            <CoupleName name={data.name} />
          </h1>
          <p>Shared with guests until {date}</p>
        </header>
      ) : (
        <section className={"card " + styles.share}>
          <div>
            <span className="eyebrow">Guest access</span>
            <h2>
              {!data.until
                ? "Share your wedding memories"
                : expired
                  ? "Guest access ended"
                  : data.active
                    ? data.uploads
                      ? "Guests can view and contribute"
                      : "Guests can view only"
                    : "Sharing is off"}
            </h2>
            <p>
              {!data.until
                ? "Add photos privately now. Activation shares all verified photos with anyone who has the link for one calendar month."
                : expired
                  ? "Your team can still access the photos."
                  : "Guest access ends " + date + "."}
            </p>
            {data.admin && !expired ? (
              <div className={styles.actions}>
                {!data.until ? (
                  <button
                    disabled={busy}
                    className="button"
                    onClick={() =>
                      change(
                        "activate",
                        {},
                        "Start one month of guest access and allow guest uploads now?",
                      )
                    }
                  >
                    Activate album
                  </button>
                ) : (
                  <>
                    {data.active && (
                      <button
                        className="button secondary"
                        disabled={busy}
                        onClick={() =>
                          change("uploads", { enabled: !data.uploads })
                        }
                      >
                        {data.uploads ? "Pause" : "Allow"} guest uploads
                      </button>
                    )}
                    <button
                      className="button secondary"
                      disabled={busy}
                      onClick={() =>
                        change(
                          "rotate",
                          {},
                          "Replace the guest link? The previous link and QR code will stop working. The expiry stays the same.",
                        )
                      }
                    >
                      {data.active
                        ? "Replace link & QR"
                        : "Enable with new link"}
                    </button>
                    {data.active && (
                      <button
                        className="button secondary"
                        disabled={busy}
                        onClick={() =>
                          change(
                            "disable",
                            {},
                            "Turn off guest access? Your photos will be kept.",
                          )
                        }
                      >
                        Stop sharing
                      </button>
                    )}
                  </>
                )}
              </div>
            ) : (
              !data.until && <p>An Admin can activate the album.</p>
            )}
            {data.admin && data.active && !share && (
              <p>
                Use your saved link, or replace it to generate a new QR code.
              </p>
            )}
          </div>
          {share && (
            <div className={styles.code}>
              <QRCodeSVG
                value={share}
                size={136}
                marginSize={3}
                title="Scan to open the guest album"
              />
              <p>Save this link before leaving. It is shown only once.</p>
              <input
                readOnly
                aria-label="Guest link"
                value={share}
                onFocus={(e) => e.target.select()}
              />
              <button
                className="button"
                onClick={() =>
                  run(async () => {
                    await navigator.clipboard.writeText(share);
                    setMessage("Guest link copied.");
                  })
                }
              >
                Copy guest link
              </button>
            </div>
          )}
        </section>
      )}
      {(!guest || data.until) && (
        <section className="card">
          <div className={styles.bar}>
            <div>
              <span className="eyebrow">
                {data.total} {data.total === 1 ? "photo" : "photos"}
              </span>
              <h2>Wedding memories</h2>
            </div>
            <div className={styles.actions}>
              <button
                className="button secondary"
                disabled={busy}
                onClick={() => run(load)}
              >
                Refresh
              </button>
              {(!guest || data.uploads) && (
                <>
                  <input
                    hidden
                    multiple
                    ref={input}
                    type="file"
                    accept={formats.join(",")}
                    onChange={(e) => {
                      const files = Array.from(e.target.files || []);
                      e.target.value = "";
                      void run(() => upload(files));
                    }}
                  />
                  <button
                    className="button"
                    disabled={busy}
                    onClick={() => input.current?.click()}
                  >
                    ＋ Add photos
                  </button>
                </>
              )}
            </div>
          </div>
          {(!guest || data.uploads) && (
            <p>
              Choose up to 10 JPEG, PNG or WebP images, 10 MiB each. Verified
              photos are visible to everyone with an active link.
            </p>
          )}
          {!data.photos.length && (
            <div className={styles.empty}>
              <span aria-hidden="true">♡</span>
              <h2>
                {cursor ? "No more photos" : "The first moment goes here"}
              </h2>
              <p>
                {cursor
                  ? "Go back to see earlier pages."
                  : "Photos will appear here after processing."}
              </p>
            </div>
          )}
          <div className={styles.grid}>
            {data.photos.map((p, i) => (
              <article key={p.id}>
                {p.url ? (
                  <button
                    className={styles.tile}
                    disabled={busy}
                    onClick={() =>
                      run(async () =>
                        setViewer((await api("view", { id: p.id })).url),
                      )
                    }
                  >
                    <img
                      loading="lazy"
                      alt={"Wedding photo " + (pages.length * 24 + i + 1)}
                      src={p.url}
                    />
                  </button>
                ) : (
                  <div className={styles.pending}>
                    {p.status.replaceAll("_", " ")}
                  </div>
                )}
                {!guest && (
                  <div className={styles.actions}>
                    {p.status === "failed" && (
                      <button
                        disabled={busy}
                        onClick={() => change("retry", { id: p.id })}
                      >
                        Retry
                      </button>
                    )}
                    {["ready", "failed", "delete_failed"].includes(
                      p.status,
                    ) && (
                      <button
                        disabled={busy}
                        onClick={() =>
                          change(
                            "delete",
                            { id: p.id },
                            "Permanently delete this photo and its original?",
                          )
                        }
                      >
                        {p.status === "delete_failed"
                          ? "Retry deletion"
                          : "Remove"}
                      </button>
                    )}
                  </div>
                )}
              </article>
            ))}
          </div>
          <div className={styles.bar}>
            {cursor && (
              <button
                disabled={busy}
                className="button secondary"
                onClick={() => setPages(pages.slice(0, -1))}
              >
                ← Previous
              </button>
            )}
            {data.next && (
              <button
                disabled={busy}
                className="button secondary"
                onClick={() => setPages([...pages, data.next!])}
              >
                Next →
              </button>
            )}
          </div>
        </section>
      )}
      <div role="status" className={styles.notice}>
        {message}
        {refreshFailure && (
          <div>{refreshFailure.message} Retrying automatically…</div>
        )}
        {error && <div role="alert">{error}</div>}
      </div>
      <dialog
        ref={dialog}
        className={styles.viewer}
        onClose={() => setViewer("")}
      >
        <button className="button" onClick={() => dialog.current?.close()}>
          Close ×
        </button>
        {viewer && <img src={viewer} alt="Selected wedding photo" />}
      </dialog>
    </div>
  );
}
