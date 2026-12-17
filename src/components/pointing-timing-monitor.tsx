"use client";

import { useEffect } from "react";
import type { TimingSample, TimingStep } from "@/lib/pointing-timing";

const deviceKey = "concept21.pointing.device.v1";
const queueKey = "concept21.pointing.timings.v1";
const factoryHash = "#medir-tablet";
const maxMs = 120_000;
const batchSize = 16;
type Device = { device: string; enrollment: "model_m11" | "factory_link" };
type Hints = { getHighEntropyValues: (fields: string[]) => Promise<{ model?: string }> };

async function enrolledDevice(): Promise<Device | null> {
  const platform = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform;
  if (platform !== "Android" && !/Android/i.test(navigator.userAgent)) return null;
  const saved: Device | null = JSON.parse(localStorage.getItem(deviceKey) || "null");
  const marked = location.pathname === "/pointing" && location.hash === factoryHash;
  if (saved && (!marked || saved.enrollment === "factory_link")) return saved;
  if (!marked) {
    const hints = (navigator as Navigator & { userAgentData?: Hints }).userAgentData;
    const model = (await hints?.getHighEntropyValues(["model"]))?.model ?? "";
    if (!/\b(?:TB[ -]?330(?:FU|XU)|Lenovo Tab M11)\b/i.test(model + " " + navigator.userAgent)) return null;
  }
  const device: Device = { device: saved?.device ?? crypto.randomUUID(), enrollment: marked ? "factory_link" : "model_m11" };
  localStorage.setItem(deviceKey, JSON.stringify(device));
  return device;
}

function startMonitor(device: Device) {
  let queue: TimingSample[] = [];
  try { queue = JSON.parse(sessionStorage.getItem(queueKey) || "[]"); } catch { /* In-memory delivery is sufficient here. */ }
  let timer = 0;
  const flushDelayMs = 8000;
  let retryMs = flushDelayMs;
  let sending = false;
  let closed = false;
  const persist = () => {
    try { sessionStorage.setItem(queueKey, JSON.stringify(queue)); } catch { /* Continue in memory. */ }
  };
  const schedule = () => {
    if (!closed && !timer && queue.length && navigator.onLine) timer = window.setTimeout(flush, retryMs);
  };
  async function flush() {
    clearTimeout(timer);
    timer = 0;
    if (sending || !queue.length || !navigator.onLine) return;
    sending = true;
    const samples = queue.slice(0, batchSize);
    try {
      const response = await fetch("/api/pointing/timings", {
        method: "POST", credentials: "same-origin", keepalive: true,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...device, samples }),
      });
      if (response.status === 204 || response.status === 400 || response.status === 403) {
        const sent = new Set(samples.map(item => item.id));
        queue = queue.filter(item => !sent.has(item.id));
        persist();
        retryMs = flushDelayMs;
      } else { retryMs = Math.min(60_000, retryMs * 2); }
    } catch { retryMs = Math.min(60_000, retryMs * 2); }
    finally { sending = false; schedule(); }
  }

  let cancel = () => {};
  function measure(step: TimingStep, start: number, ready: () => boolean) {
    cancel();
    if (document.hidden || performance.now() - start > maxMs) return;
    let frame = 0;
    const scheduleCheck = () => { if (!frame) frame = requestAnimationFrame(check); };
    const observer = new MutationObserver(scheduleCheck);
    const stop = () => {
      observer.disconnect();
      document.removeEventListener("transitionend", scheduleCheck, true);
      document.removeEventListener("scroll", scheduleCheck, true);
      window.removeEventListener("resize", scheduleCheck);
      cancelAnimationFrame(frame);
      clearTimeout(expiry);
      cancel = () => {};
    };
    const expiry = window.setTimeout(stop, maxMs - (performance.now() - start));
    function check() {
      frame = 0;
      if (!ready()) return;
      // A second visible frame allows the committed UI to paint. Recheck before reporting.
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (document.hidden || !ready()) return;
        const ms = Math.round(performance.now() - start);
        stop();
        if (ms < 0 || ms > maxMs) return;
        queue.push({ id: crypto.randomUUID(), step, ms, measured_at: new Date().toISOString() });
        queue = queue.slice(-96);
        persist();
        schedule();
      });
    }
    cancel = stop;
    document.addEventListener("transitionend", scheduleCheck, true);
    document.addEventListener("scroll", scheduleCheck, true);
    window.addEventListener("resize", scheduleCheck);
    observer.observe(document.body, { subtree: true, childList: true, attributes: true,
      attributeFilter: ["open","data-timing-content","data-pointing-ready","aria-pressed","aria-expanded","disabled","inert","class","style","hidden","checked","data-timing-selected"] });
    scheduleCheck();
  }
  const queueReady = () => location.pathname === "/pointing" && !!document.querySelector("[data-pointing-ready], [data-pointing-empty]");
  const click = (event: MouseEvent) => {
    if (event.button || event.ctrlKey || event.shiftKey || event.metaKey || event.altKey || !(event.target instanceof Element)) return;
    const control = event.target.closest<HTMLElement>("a[href], button, input, summary[data-timing-group]");
    if (!control) return;
    cancel();
    const start = event.timeStamp;
    if (control instanceof HTMLAnchorElement) {
      if (control.origin === location.origin && control.pathname === "/pointing" && !control.search &&
          location.pathname !== "/pointing" && (!control.target || control.target === "_self")) {
        measure("open_link", start, queueReady);
      }
      return;
    }
    if (!control.closest("[data-pointing-ready]")) return;
    if (control.matches("[data-timing-stage][aria-pressed=false]")) {
      const destination = control.dataset.timingDestination;
      measure("switch_stage", start, () => destination
        ? location.pathname === destination && !!document.querySelector("[data-timing-montagem]")
        : control.isConnected && control.getAttribute("aria-pressed") === "true" &&
          control.closest<HTMLElement>("[data-pointing-ready]")?.dataset.pointingReady === control.dataset.timingStage);
    } else if (control.hasAttribute("data-timing-group")) {
      const details = control.matches("summary") ? control.closest("details") : null;
      const group = details ?? control.closest("section");
      const expanded = () => details ? details.open : control.getAttribute("aria-expanded") === "true";
      if (expanded()) return;
      measure("expand_prod", start, () => control.isConnected && expanded() &&
        !!group?.querySelector("[data-timing-content]")?.getClientRects().length);
    } else if (control instanceof HTMLInputElement && control.checked && control.hasAttribute("data-timing-piece")) {
      measure("select_to_start", start, () => {
        const button = document.querySelector<HTMLButtonElement>('[role=toolbar]:not([inert]) [data-timing-start]:not(:disabled)');
        if (!button || !control.isConnected || !control.checked ||
            control.closest("article")?.dataset.timingSelected !== "true") return false;
        const rect = button.getBoundingClientRect();
        const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
        return !!hit && button.contains(hit) && getComputedStyle(button).visibility === "visible";
      });
    }
  };
  function visibility() { if (document.hidden) { cancel(); void flush(); } }
  function pageHide() { cancel(); void flush(); }
  document.addEventListener("click", click, true);
  document.addEventListener("visibilitychange", visibility);
  window.addEventListener("pagehide", pageHide);
  window.addEventListener("online", schedule);
  const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  if (nav && new URL(nav.name).pathname === "/pointing" && location.pathname === "/pointing" &&
      !location.search && nav.type !== "back_forward" && !performance.getEntriesByType("visibility-state").some(e => e.name === "hidden")) {
    measure("open_navigation", nav.startTime, queueReady);
  }
  schedule();
  return () => {
    closed = true;
    cancel();
    clearTimeout(timer);
    document.removeEventListener("click", click, true);
    document.removeEventListener("visibilitychange", visibility);
    window.removeEventListener("pagehide", pageHide);
    window.removeEventListener("online", schedule);
  };
}

export function PointingTimingMonitor() {
  useEffect(() => {
    let disposed = false;
    let stop: (() => void) | undefined;
    let currentEnrollment: Device["enrollment"] | undefined;
    const activate = () => {
      void enrolledDevice().then(device => {
        if (!disposed && device && currentEnrollment !== device.enrollment) {
          stop?.();
          currentEnrollment = device.enrollment;
          stop = startMonitor(device);
        }
      }).catch(() => { /* Device diagnostics must never interrupt production. */ });
    };
    activate();
    window.addEventListener("hashchange", activate);
    return () => { disposed = true; stop?.(); window.removeEventListener("hashchange", activate); };
  }, []);
  return null;
}
