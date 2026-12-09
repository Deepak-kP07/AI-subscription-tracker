"use client";

import { MinusIcon, PlusIcon, RotateCcwIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Slider } from "@/components/ui/slider";
import { AVATAR_MAX_BYTES } from "@/lib/core/avatar";

const OUTPUT = 256; // saved picture, px square: sharp at the 104 px profile size on retina screens
const MAX_ZOOM = 4;

interface View {
  zoom: number; // 1 = the photo just covers the square
  x: number; // photo's top-left inside the square, px (always <= 0)
  y: number;
}

/** Keep the photo covering the whole square: no empty edges. */
function clamp(v: View, img: { w: number; h: number }, box: number): View {
  const scale = (box / Math.min(img.w, img.h)) * v.zoom;
  const w = img.w * scale;
  const h = img.h * scale;
  return { zoom: v.zoom, x: Math.min(0, Math.max(box - w, v.x)), y: Math.min(0, Math.max(box - h, v.y)) };
}

/** Zoom to `zoom`, keeping the point at (cx, cy) in the square still. */
function zoomAt(v: View, zoom: number, cx: number, cy: number, img: { w: number; h: number }, box: number): View {
  const z = Math.min(MAX_ZOOM, Math.max(1, zoom));
  const k = z / v.zoom;
  return clamp({ zoom: z, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k }, img, box);
}

/** The visible square, drawn into a small JPEG under the upload limit. */
function crop(image: HTMLImageElement, v: View, box: number): string {
  const scale = (box / Math.min(image.naturalWidth, image.naturalHeight)) * v.zoom;
  const canvas = document.createElement("canvas");
  canvas.width = OUTPUT;
  canvas.height = OUTPUT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not read that picture");
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#fff"; // transparent PNGs get a white background, not black
  ctx.fillRect(0, 0, OUTPUT, OUTPUT);
  ctx.drawImage(image, -v.x / scale, -v.y / scale, box / scale, box / scale, 0, 0, OUTPUT, OUTPUT);
  for (const q of [0.88, 0.8, 0.7, 0.6]) {
    const url = canvas.toDataURL("image/jpeg", q);
    if ((url.length * 3) / 4 < AVATAR_MAX_BYTES * 0.9) return url;
  }
  return canvas.toDataURL("image/jpeg", 0.5);
}

/**
 * Pick the part of a photo to use as a profile picture: drag to move it, zoom with the slider,
 * the mouse wheel, a pinch, or the + / − keys. The square is what gets saved; the circle is how
 * it shows next to your name.
 */
export function AvatarCropper({ file, onCancel, onSave }: { file: File; onCancel: () => void; onSave: (dataUrl: string) => Promise<void> }) {
  const [src, setSrc] = useState<string | null>(null);
  const [img, setImg] = useState<{ w: number; h: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [box, setBox] = useState(300);
  const [view, setView] = useState<View>({ zoom: 1, x: 0, y: 0 });
  const imageRef = useRef<HTMLImageElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; zoom: number } | null>(null);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  // The square fills the dialog width, up to 320 px.
  useEffect(() => {
    const el = frameRef.current?.parentElement;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setBox(Math.min(320, Math.floor(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Start centred, just covering the square.
  const reset = useCallback(() => {
    if (!img) return;
    const scale = box / Math.min(img.w, img.h);
    setView({ zoom: 1, x: (box - img.w * scale) / 2, y: (box - img.h * scale) / 2 });
  }, [img, box]);
  useEffect(reset, [reset]);

  const setZoom = (z: number) => img && setView((v) => zoomAt(v, z, box / 2, box / 2, img, box));
  const move = (dx: number, dy: number) => img && setView((v) => clamp({ ...v, x: v.x + dx, y: v.y + dy }, img, box));

  const local = (e: React.PointerEvent) => {
    const r = frameRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const onPointerDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, local(e));
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: view.zoom };
    }
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev || !img) return;
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const z = pinch.current.zoom * (dist / pinch.current.dist);
      setView((v) => zoomAt(v, z, (a.x + b.x) / 2, (a.y + b.y) / 2, img, box));
    } else if (pointers.current.size === 1) {
      move(p.x - prev.x, p.y - prev.y);
    }
  };
  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  };

  // Wheel zoom (needs a non-passive listener to stop the page scrolling).
  useEffect(() => {
    const el = frameRef.current;
    if (!el || !img) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      setView((v) => zoomAt(v, v.zoom * Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top, img, box));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [img, box]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 20 : 5;
    const keys: Record<string, () => void> = {
      ArrowLeft: () => move(step, 0),
      ArrowRight: () => move(-step, 0),
      ArrowUp: () => move(0, step),
      ArrowDown: () => move(0, -step),
      "+": () => setZoom(view.zoom + 0.1),
      "=": () => setZoom(view.zoom + 0.1),
      "-": () => setZoom(view.zoom - 0.1),
    };
    if (keys[e.key]) {
      e.preventDefault();
      keys[e.key]();
    }
  };

  const save = async () => {
    if (!imageRef.current || !img) return;
    setSaving(true);
    try {
      await onSave(crop(imageRef.current, view, box));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save the picture");
      setSaving(false);
    }
  };

  const scale = img ? (box / Math.min(img.w, img.h)) * view.zoom : 1;

  return (
    <Dialog open onOpenChange={(o) => !o && !saving && onCancel()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Choose your picture</DialogTitle>
          <DialogDescription>Drag to move it, zoom in or out, and keep your face inside the circle.</DialogDescription>
        </DialogHeader>

        <div className="grid justify-items-center gap-4">
          <div
            ref={frameRef}
            role="application"
            aria-label="Picture crop area. Drag or use the arrow keys to move, plus and minus to zoom."
            tabIndex={0}
            onKeyDown={onKeyDown}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            className="relative cursor-grab touch-none overflow-hidden rounded-lg bg-muted outline-none select-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
            style={{ width: box, height: box }}
          >
            {src && (
              // eslint-disable-next-line @next/next/no-img-element -- a local file being cropped, not a page image
              <img
                ref={imageRef}
                src={src}
                alt=""
                draggable={false}
                onLoad={(e) => setImg({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
                onError={() => setError("This photo can't be opened here. Try a JPEG or PNG.")}
                className="pointer-events-none absolute top-0 left-0 max-w-none origin-top-left"
                style={img ? { width: img.w * scale, height: img.h * scale, transform: `translate(${view.x}px, ${view.y}px)` } : { opacity: 0 }}
              />
            )}
            {/* Dim outside the circle; the square itself is what gets saved. */}
            <div className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" aria-hidden />
            <div className="pointer-events-none absolute inset-0 rounded-full ring-2 ring-white/90" aria-hidden />
            <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3 opacity-30" aria-hidden>
              {Array.from({ length: 9 }, (_, i) => (
                <span key={i} className="border border-white/50" />
              ))}
            </div>
            {!img && !error && <p className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">Loading…</p>}
          </div>

          <div className="flex w-full max-w-80 items-center gap-2">
            <Button type="button" variant="ghost" size="icon-sm" aria-label="Zoom out" disabled={!img || view.zoom <= 1} onClick={() => setZoom(view.zoom - 0.25)}>
              <MinusIcon />
            </Button>
            <Slider
              aria-label="Zoom"
              min={1}
              max={MAX_ZOOM}
              step={0.01}
              value={[view.zoom]}
              disabled={!img}
              onValueChange={(v) => setZoom(Array.isArray(v) ? v[0] : (v as number))}
              className="flex-1"
            />
            <Button type="button" variant="ghost" size="icon-sm" aria-label="Zoom in" disabled={!img || view.zoom >= MAX_ZOOM} onClick={() => setZoom(view.zoom + 0.25)}>
              <PlusIcon />
            </Button>
            <Button type="button" variant="ghost" size="icon-sm" aria-label="Start again" disabled={!img} onClick={reset}>
              <RotateCcwIcon />
            </Button>
          </div>

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}

          <div className="flex w-full justify-end gap-2">
            <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>
              Cancel
            </Button>
            <Button type="button" disabled={!img || saving} onClick={() => void save()}>
              {saving ? "Saving…" : "Save picture"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
