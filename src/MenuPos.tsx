import { useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import { Download, Minus, Pencil, Plus, Printer, Search, Trash2 } from "lucide-react";
const fileToBase64 = (file: File) => new Promise<{ dataBase64: string; mimeType: string }>((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve({ dataBase64: String(r.result).split(",")[1] ?? "", mimeType: file.type }); r.onerror = reject; r.readAsDataURL(file); });
import { api } from "./api";
import {
  Empty, Field, Modal, MomoIcon, npr, nprExact, sortByName, titleCase,
  type MenuItem, type Mutate, type Variant, type Workspace,
} from "./ui";

const linesToVariants = (text: string): Variant[] => text.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
  const [name = "", price = "0"] = l.split("|").map((x) => x.trim());
  return { name, pricePaisa: Math.round(parseFloat(price || "0") * 100) };
}).filter((v) => v.name);
const variantsToLines = (vs: Variant[]) => vs.map((v) => `${v.name} | ${v.pricePaisa / 100}`).join("\n");

function ImageCropper({ src, onCancel, onDone }: { src: string; onCancel: () => void; onDone: (dataUrl: string) => void }) {
  const [aspect, setAspect] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [imgSize, setImgSize] = useState({ w: 0, h: 0 });
  const drag = useRef<{ startX: number; startY: number; ox: number; oy: number } | null>(null);
  const frameW = 320;
  const frameH = Math.round(frameW / aspect);
  const baseScale = imgSize.w ? Math.max(frameW / imgSize.w, frameH / imgSize.h) : 1;
  const scale = baseScale * zoom;
  const dispW = imgSize.w * scale;
  const dispH = imgSize.h * scale;
  const clamp = (x: number, y: number) => ({
    x: Math.min(0, Math.max(frameW - dispW, x)),
    y: Math.min(0, Math.max(frameH - dispH, y)),
  });
  const pos = imgSize.w ? clamp(offset.x, offset.y) : { x: 0, y: 0 };

  const apply = () => {
    const img = new Image();
    img.onload = () => {
      const outW = 800;
      const outH = Math.round(outW / aspect);
      const canvas = document.createElement("canvas");
      canvas.width = outW; canvas.height = outH;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const sx = -pos.x / scale;
      const sy = -pos.y / scale;
      const sw = frameW / scale;
      const sh = frameH / scale;
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);
      onDone(canvas.toDataURL("image/jpeg", 0.88));
    };
    img.src = src;
  };

  return (
    <Modal title="✂️ Crop photo" onClose={onCancel}>
      <div className="space-y-4">
        <div className="flex gap-2">
          {[[1, "Square 1:1"], [4 / 3, "4:3"], [16 / 9, "Wide 16:9"]].map(([v, label]) => (
            <button key={label as string} type="button" onClick={() => { setAspect(v as number); setOffset({ x: 0, y: 0 }); }}
              className={`flex-1 rounded-xl border px-3 py-2 text-sm font-bold ${aspect === v ? "border-[var(--accent)] bg-[var(--mint)] text-[var(--accent-dark)]" : "border-[var(--border)] text-[var(--dim)]"}`}>
              {label as string}
            </button>
          ))}
        </div>
        <div
          className="relative mx-auto touch-none select-none overflow-hidden rounded-2xl bg-black/85"
          style={{ width: frameW, height: frameH, maxWidth: "100%", cursor: "grab" }}
          onPointerDown={(e) => { drag.current = { startX: e.clientX, startY: e.clientY, ox: pos.x, oy: pos.y }; (e.target as HTMLElement).setPointerCapture(e.pointerId); }}
          onPointerMove={(e) => { if (drag.current) setOffset(clamp(drag.current.ox + e.clientX - drag.current.startX, drag.current.oy + e.clientY - drag.current.startY)); }}
          onPointerUp={() => { drag.current = null; }}
        >
          <img
            src={src} alt="Crop preview" draggable={false}
            onLoad={(e) => {
              const el = e.currentTarget;
              const w = el.naturalWidth, h = el.naturalHeight;
              setImgSize({ w, h });
              const s = Math.max(frameW / w, frameH / h);
              setOffset({ x: (frameW - w * s) / 2, y: (frameH - h * s) / 2 });
            }}
            style={{
              position: "absolute", width: dispW || "100%", height: dispH || "auto",
              left: pos.x,
              top: pos.y,
              maxWidth: "none",
            }}
          />
          <div className="pointer-events-none absolute inset-0 rounded-2xl ring-2 ring-inset ring-white/70" />
          <div className="pointer-events-none absolute inset-y-0 left-1/3 w-px bg-white/40" />
          <div className="pointer-events-none absolute inset-y-0 left-2/3 w-px bg-white/40" />
          <div className="pointer-events-none absolute inset-x-0 top-1/3 h-px bg-white/40" />
          <div className="pointer-events-none absolute inset-x-0 top-2/3 h-px bg-white/40" />
        </div>
        <p className="text-center text-xs text-[var(--dim)]">Drag the photo to position it inside the frame.</p>
        <div className="flex items-center gap-3">
          <span className="text-sm font-bold">Zoom</span>
          <input aria-label="Crop zoom" type="range" min="1" max="3" step="0.01" className="flex-1 accent-[var(--accent)]"
            value={zoom} onChange={(e) => setZoom(parseFloat(e.target.value))} />
          <span className="tnum w-12 text-sm text-[var(--dim)]">{zoom.toFixed(2)}×</span>
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn btn-ghost flex-1 py-3" onClick={onCancel}>Cancel</button>
          <button type="button" className="btn btn-primary flex-1 py-3" onClick={apply}>✓ Use cropped photo</button>
        </div>
      </div>
    </Modal>
  );
}



async function preprocessImage(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(2.5, Math.max(1, 2200 / bmp.width));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale); canvas.height = Math.round(bmp.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.filter = "grayscale(1) contrast(1.35) brightness(1.05)";
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b ?? file), "image/png"));
}
type ScanItem = { category: string; name: string; price: string };
function parseMenuText(text: string): ScanItem[] {
  const items: ScanItem[] = [];
  let category = "Menu";
  for (const raw of text.split("\n")) {
    const line = raw.replace(/[|_]+/g, " ").replace(/^\s*[•·\-*]\s*/, "").replace(/\s+/g, " ").trim();
    if (line.length < 3) continue;
    const m = line.match(/^(.*?)[.\-–—:·•\s]*(?:rs\.?|npr)?\s*(\d{2,5})(?:\.\d{1,2})?\s*\/-?\s*$/i);
    if (m && /[a-zA-Z]/.test(m[1] ?? "")) {
      const name = (m[1] ?? "").replace(/[.\-–—:·•]+$/g, "").trim();
      const price = m[2] ?? "";
      if (name.length >= 3 && Number(price) >= 10 && Number(price) <= 10000) items.push({ category, name, price });
    } else if (line.length <= 40 && !/\d{3,}/.test(line) && /[a-zA-Z]/.test(line) && !/menu|price|rs\b/i.test(line)) {
      category = line.replace(/[^a-zA-Z &/]/g, "").trim() || category;
      if (category.length < 3) category = "Menu";
    }
  }
  return items;
}
function MenuScan({ ws, mutate, notify, token, onClose }: { ws: Workspace; mutate: Mutate; notify: (m: string) => void; token: string; onClose: () => void }) {
  const [busy, setBusy] = useState("");
  const [items, setItems] = useState<ScanItem[] | null>(null);
  const [error, setError] = useState("");
  const scan = async (file: File) => {
    setError(""); setBusy("AI reading menu photo…");
    try {
      try {
        const { dataBase64, mimeType } = await fileToBase64(file);
        const ai = await api.scanMenu({ token, dataBase64, mimeType }) as { items: ScanItem[] };
        if (ai.items?.length) { setItems(ai.items); setBusy(""); return; }
      } catch { /* fall through to OCR */ }
      setBusy("Reading menu photo…");
      const w = window as unknown as { Tesseract?: { recognize: (f: File | Blob, lang: string, opts?: unknown) => Promise<{ data: { text: string } }> } };
      if (!w.Tesseract) {
        await new Promise<void>((resolve, reject) => {
          const s = document.createElement("script");
          s.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
          s.onload = () => resolve(); s.onerror = () => reject(new Error("Could not load scanner. Check internet and retry."));
          document.head.appendChild(s);
        });
      }
      const prepped = await preprocessImage(file);
      const res = await w.Tesseract!.recognize(prepped, "eng", { tessedit_pageseg_mode: "6", logger: (m: { status: string; progress: number }) => { if (m.status === "recognizing text") setBusy(`Reading menu… ${Math.round(m.progress * 100)}%`); } });
      const parsed = parseMenuText(res.data.text);
      if (!parsed.length) { setError("No items with prices found. Try a clearer, straight photo with good light."); }
      setItems(parsed);
    } catch (e) { setError(e instanceof Error ? e.message : "Scan failed. Please retry."); }
    setBusy("");
  };
  const importAll = async () => {
    if (!items?.length) return;
    setBusy("Adding items…"); setError("");
    try {
      const catIds = new Map(ws.categories.map((c) => [c.name.toLowerCase(), c.id]));
      const existing = new Set(ws.items.map((i) => i.name.toLowerCase()));
      let added = 0; let skipped = 0;
      for (const it of items) {
        if (!it.name.trim() || existing.has(it.name.trim().toLowerCase())) { skipped++; continue; }
        let catId = catIds.get(it.category.toLowerCase());
        if (!catId) {
          const r = await mutate("category.save", { name: it.category, nameNe: "", sort: catIds.size, active: 1 }) as { id?: string };
          catId = r?.id || ws.categories[0]?.id || "";
          if (catId) catIds.set(it.category.toLowerCase(), catId);
        }
        if (!catId) { skipped++; continue; }
        await mutate("item.save", { categoryId: catId, name: it.name.trim(), nameNe: "", description: "", pricePaisa: Math.round(parseFloat(it.price || "0") * 100), imageUrl: "", station: "Kitchen", variants: [], addons: [], available: 1, soldOut: 0, discountPct: 0, sort: added });
        existing.add(it.name.trim().toLowerCase()); added++;
      }
      notify(`Menu scan: ${added} items added${skipped ? `, ${skipped} skipped (duplicate/empty)` : ""}.`);
      onClose();
    } catch (e) { setError(e instanceof Error ? e.message : "Import failed."); }
    setBusy("");
  };
  return (
    <Modal title="📸 Scan menu photo" onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-[var(--dim)]">Upload a clear photo of a printed menu. Items, categories and prices are detected automatically — edit anything before adding.</p>
        {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-[var(--danger)]">{error}</p>}
        <label className="block cursor-pointer rounded-2xl border-2 border-dashed border-[var(--accent)] bg-[var(--mint)] p-6 text-center">
          <span className="text-3xl">🧾</span>
          <span className="mt-1 block font-bold">{busy || "Tap to upload / take menu photo"}</span>
          <span className="text-xs text-[var(--dim)]">JPG or PNG · straight photo, good light works best</span>
          <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void scan(f); }} />
        </label>
        {items && items.length > 0 && (
          <>
            <p className="font-bold">{items.length} items found — check & edit:</p>
            <div className="max-h-[46dvh] space-y-2 overflow-y-auto pr-1">
              {items.map((it, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input aria-label="Category" className="inp w-28 py-2 text-xs" value={it.category} onChange={(e) => setItems(items.map((x, i) => i === idx ? { ...x, category: e.target.value } : x))} />
                  <input aria-label="Item name" className="inp flex-1 py-2" value={it.name} onChange={(e) => setItems(items.map((x, i) => i === idx ? { ...x, name: e.target.value } : x))} />
                  <input aria-label="Price" inputMode="numeric" className="inp w-24 py-2" value={it.price} onChange={(e) => setItems(items.map((x, i) => i === idx ? { ...x, price: e.target.value } : x))} />
                  <button type="button" aria-label={`Remove ${it.name}`} className="btn btn-danger px-2.5" onClick={() => setItems(items.filter((_, i) => i !== idx))}><Trash2 size={15} /></button>
                </div>
              ))}
            </div>
            <button type="button" className="btn btn-primary w-full py-3" disabled={!!busy} onClick={() => void importAll()}>{busy || `Add ${items.length} items to menu`}</button>
          </>
        )}
      </div>
    </Modal>
  );
}

export function MenuManager({ ws, mutate, notify, token }: { ws: Workspace; mutate: Mutate; notify: (m: string) => void; token: string }) {
  const [catForm, setCatForm] = useState<{ id: string; name: string; nameNe: string; sort: number } | null>(null);
  const [itemForm, setItemForm] = useState<Record<string, string> | null>(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [cropping, setCropping] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const run = async (op: string, payload: Record<string, unknown>, msg: string) => {
    try { await mutate(op, payload); notify(msg); setError(""); }
    catch (e) { setError(e instanceof Error ? e.message : "Something went wrong."); }
  };
  const openItem = (item?: MenuItem) => setItemForm(item ? {
    id: item.id, categoryId: item.categoryId, name: item.name, nameNe: item.nameNe, description: item.description,
    price: String(item.pricePaisa / 100), imageUrl: item.imageUrl, station: item.station,
    variants: variantsToLines(item.variants), addons: variantsToLines(item.addons),
    available: item.available ? "1" : "0", soldOut: item.soldOut ? "1" : "0",
    discountPct: String(item.discountPct), sort: String(item.sort),
  } : {
    id: "", categoryId: ws.categories[0]?.id ?? "", name: "", nameNe: "", description: "", price: "",
    imageUrl: "", station: "Kitchen", variants: "", addons: "", available: "1", soldOut: "0", discountPct: "0",
    sort: String(ws.items.length),
  });
  const saveItem = async () => {
    if (!itemForm) return;
    if (!itemForm.name?.trim()) { setError("Item name is required."); return; }
    await run("item.save", {
      id: itemForm.id, categoryId: itemForm.categoryId, name: itemForm.name, nameNe: itemForm.nameNe,
      description: itemForm.description, pricePaisa: Math.round(parseFloat(itemForm.price || "0") * 100),
      imageUrl: itemForm.imageUrl, station: itemForm.station,
      variants: linesToVariants(itemForm.variants ?? ""), addons: linesToVariants(itemForm.addons ?? ""),
      available: itemForm.available === "1" ? 1 : 0, soldOut: itemForm.soldOut === "1" ? 1 : 0,
      discountPct: parseFloat(itemForm.discountPct || "0"), sort: parseInt(itemForm.sort || "0", 10),
    }, "Menu item saved.");
    setItemForm(null);
  };
  const upload = async (file: File) => {
    const url = URL.createObjectURL(file);
    setCropping(url);
  };
  const uploadCropped = async (dataUrl: string) => {
    const dataBase64 = dataUrl.split(",")[1] ?? "";
    const res = await api.uploadImage({ token, dataBase64, mimeType: "image/jpeg" }) as { url: string };
    setItemForm((f) => (f ? { ...f, imageUrl: res.url } : f));
    setCropping(null);
    notify("Photo cropped and uploaded.");
  };

  return (
    <div className="space-y-5">
      {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-[var(--danger)]">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary" onClick={() => openItem()} disabled={!ws.categories.length}><Plus size={16} /> Add menu item</button>
        <button type="button" className="btn btn-ghost" onClick={() => setCatForm({ id: "", name: "", nameNe: "", sort: ws.categories.length })}><Plus size={16} /> Add category</button>
        <button type="button" className="btn btn-ghost" onClick={() => setScanning(true)}>📸 Scan menu</button>
        <label className="relative ml-auto"><Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" /><input aria-label="Search menu items" placeholder="Search items…" className="inp w-52 py-2 pl-9" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
        <span className="self-center text-sm text-[var(--dim)]">Public menu code: <strong className="text-[var(--accent-dark)]">{ws.restaurant?.slug}</strong></span>
      </div>
      {!ws.categories.length && <Empty title="No categories yet" hint="Create categories like Mains, Momo & Snacks and Drinks, then add items with Nepali and English names." />}
      {ws.categories.filter((cat) => !search.trim() || ws.items.some((i) => i.categoryId === cat.id && `${i.name} ${i.nameNe}`.toLowerCase().includes(search.trim().toLowerCase()))).map((cat) => (
        <section key={cat.id} className="card p-5">
          <div className="flex items-center justify-between">
            <h3 className="font-extrabold">{cat.name} {cat.nameNe && <span className="text-sm font-medium text-[var(--dim)]">{cat.nameNe}</span>}</h3>
            <div className="flex gap-1">
              <button type="button" aria-label={`Edit category ${cat.name}`} className="btn btn-ghost px-2.5" onClick={() => setCatForm({ id: cat.id, name: cat.name, nameNe: cat.nameNe, sort: cat.sort })}><Pencil size={15} /></button>
              <button type="button" aria-label={`Delete category ${cat.name}`} className="btn btn-danger px-2.5" onClick={() => run("category.delete", { id: cat.id }, "Category deleted.")}><Trash2 size={15} /></button>
            </div>
          </div>
          <div className="mt-3 divide-y divide-[var(--border)]">
            {ws.items.filter((i) => i.categoryId === cat.id && (!search.trim() || `${i.name} ${i.nameNe}`.toLowerCase().includes(search.trim().toLowerCase()))).map((item) => (
              <div key={item.id} className="flex flex-wrap items-center gap-3 py-3">
                {item.imageUrl
                  ? <img src={item.imageUrl} alt={item.name} className="h-12 w-12 rounded-xl object-cover" />
                  : <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--mint)] font-extrabold text-[var(--accent-dark)]">{item.name.slice(0, 1)}</div>}
                <div className="min-w-40 flex-1">
                  <p className="font-semibold">{item.name} {item.nameNe && <span className="text-sm font-normal text-[var(--dim)]">{item.nameNe}</span>}</p>
                  <p className="text-xs text-[var(--dim)]">{item.station} · {item.variants.length} variants · {item.addons.length} add-ons{item.discountPct ? ` · ${item.discountPct}% off` : ""}</p>
                </div>
                <span className="tnum font-extrabold text-[var(--accent-dark)]">{npr(item.pricePaisa)}</span>
                <label className="flex items-center gap-1.5 text-xs font-medium">
                  <input type="checkbox" aria-label={`${item.name} available`} checked={!!item.available}
                    onChange={(e) => run("item.save", { ...item, available: e.target.checked ? 1 : 0 }, "Availability updated.")} /> Available
                </label>
                <label className="flex items-center gap-1.5 text-xs font-medium">
                  <input type="checkbox" aria-label={`${item.name} sold out`} checked={!!item.soldOut}
                    onChange={(e) => run("item.save", { ...item, soldOut: e.target.checked ? 1 : 0 }, "Sold-out status updated.")} /> Sold out
                </label>
                <button type="button" aria-label={`Edit ${item.name}`} className="btn btn-ghost px-2.5" onClick={() => openItem(item)}><Pencil size={15} /></button>
                <button type="button" aria-label={`Delete ${item.name}`} className="btn btn-danger px-2.5" onClick={() => run("item.delete", { id: item.id }, "Item deleted.")}><Trash2 size={15} /></button>
              </div>
            ))}
            {!ws.items.some((i) => i.categoryId === cat.id) && <p className="py-3 text-sm text-[var(--dim)]">No items in this category yet.</p>}
          </div>
        </section>
      ))}

      {scanning && <MenuScan ws={ws} mutate={mutate} notify={notify} token={token} onClose={() => setScanning(false)} />}
      {catForm && (
        <Modal title={catForm.id ? "Edit category" : "Add category"} onClose={() => setCatForm(null)}>
          <div className="space-y-3">
            <Field label="Category name (English)"><input aria-label="Category name" className="inp" value={catForm.name} onChange={(e) => setCatForm({ ...catForm, name: e.target.value })} /></Field>
            <Field label="Category name (Nepali)"><input aria-label="Category name in Nepali" className="inp" value={catForm.nameNe} onChange={(e) => setCatForm({ ...catForm, nameNe: e.target.value })} /></Field>
            <Field label="Sort order"><input aria-label="Sort order" type="number" className="inp" value={catForm.sort} onChange={(e) => setCatForm({ ...catForm, sort: parseInt(e.target.value || "0", 10) })} /></Field>
            <button type="button" className="btn btn-primary w-full" onClick={async () => { await run("category.save", { ...catForm, active: 1 }, "Category saved."); setCatForm(null); }}>Save category</button>
          </div>
        </Modal>
      )}
      {itemForm && (
        <Modal title={itemForm.id ? "Edit menu item" : "Add menu item"} onClose={() => setItemForm(null)} wide>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Item name (English)"><input aria-label="Item name" className="inp" value={itemForm.name} onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })} /></Field>
            <Field label="Item name (Nepali)"><input aria-label="Item name in Nepali" className="inp" value={itemForm.nameNe} onChange={(e) => setItemForm({ ...itemForm, nameNe: e.target.value })} /></Field>
            <Field label="Category">
              <select aria-label="Category" className="inp" value={itemForm.categoryId} onChange={(e) => setItemForm({ ...itemForm, categoryId: e.target.value })}>
                {ws.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
            <Field label="Price (NPR)"><input aria-label="Price in NPR" type="number" min="0" className="inp" value={itemForm.price} onChange={(e) => setItemForm({ ...itemForm, price: e.target.value })} /></Field>
            <Field label="Kitchen station">
              <select aria-label="Kitchen station" className="inp" value={itemForm.station} onChange={(e) => setItemForm({ ...itemForm, station: e.target.value })}>
                {["Kitchen", "Momo Station", "Grill", "Bar", "Bakery"].map((st) => <option key={st}>{st}</option>)}
              </select>
            </Field>
            <Field label="Discount % (special offer)"><input aria-label="Discount percent" type="number" min="0" max="90" className="inp" value={itemForm.discountPct} onChange={(e) => setItemForm({ ...itemForm, discountPct: e.target.value })} /></Field>
            <div className="sm:col-span-2"><Field label="Description"><textarea aria-label="Description" className="inp" rows={2} value={itemForm.description} onChange={(e) => setItemForm({ ...itemForm, description: e.target.value })} /></Field></div>
            <Field label="Variants — one per line: Name | extra NPR">
              <textarea aria-label="Variants" className="inp" rows={3} placeholder={"Half (5 pc) | -80\nFull (10 pc) | 0"} value={itemForm.variants} onChange={(e) => setItemForm({ ...itemForm, variants: e.target.value })} />
            </Field>
            <Field label="Add-ons / extras — one per line: Name | NPR">
              <textarea aria-label="Add-ons" className="inp" rows={3} placeholder={"Extra rice | 80\nCheese | 60"} value={itemForm.addons} onChange={(e) => setItemForm({ ...itemForm, addons: e.target.value })} />
            </Field>
            <Field label="Photo">
              <input aria-label="Upload item photo" type="file" accept="image/*" className="inp" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); }} />
            </Field>
            <Field label="Sort order"><input aria-label="Item sort order" type="number" className="inp" value={itemForm.sort} onChange={(e) => setItemForm({ ...itemForm, sort: e.target.value })} /></Field>
            {itemForm.imageUrl && (
              <div className="flex items-start gap-3">
                <img src={itemForm.imageUrl} alt="Item preview" className="h-24 w-24 rounded-xl object-cover" />
                <button type="button" className="btn btn-ghost px-3 py-1.5 text-[13px]" onClick={() => setCropping(itemForm.imageUrl ?? null)}>✂️ Crop</button>
              </div>
            )}
            <div className="flex items-center gap-5">
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" aria-label="Available" checked={itemForm.available === "1"} onChange={(e) => setItemForm({ ...itemForm, available: e.target.checked ? "1" : "0" })} /> Available</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" aria-label="Sold out" checked={itemForm.soldOut === "1"} onChange={(e) => setItemForm({ ...itemForm, soldOut: e.target.checked ? "1" : "0" })} /> Sold out</label>
            </div>
          </div>
          <button type="button" className="btn btn-primary mt-5 w-full" onClick={saveItem}>Save item</button>
        </Modal>
      )}
      {cropping && <ImageCropper src={cropping} onCancel={() => setCropping(null)} onDone={(d) => void uploadCropped(d)} />}
    </div>
  );
}

export interface QrPreviewOpts { tableId?: string; branchId?: string; orderType?: string }

export function QrCodes({ ws, mutate, notify, onPreview }: { ws: Workspace; mutate: Mutate; notify: (m: string) => void; onPreview: (slug: string, opts?: QrPreviewOpts) => void }) {
  const [codes, setCodes] = useState<{ label: string; payload: string; img: string; opts: QrPreviewOpts; previewLabel: string }[]>([]);
  const [urlDraft, setUrlDraft] = useState("");
  const [urlError, setUrlError] = useState("");
  const slug = ws.restaurant?.slug ?? "";
  const publicUrl = ws.restaurant?.publicUrl ?? "";
  useEffect(() => {
    // Every code is distinct: table codes carry the table, branch codes the
    // branch, the takeaway code the order type. With a public URL configured
    // (your deployed domain) they encode a real scannable link; without one
    // they encode the KhajaOS menu code for in-app preview.
    const link = (opts: QrPreviewOpts) => {
      const base = publicUrl || window.location.origin;
      const q = new URLSearchParams({ menu: slug });
      if (opts.tableId) q.set("table", opts.tableId);
      if (opts.branchId) q.set("branch", opts.branchId);
      if (opts.orderType) q.set("type", opts.orderType);
      return `${base}/?${q.toString()}`;
    };
    const targets: { label: string; opts: QrPreviewOpts; previewLabel: string }[] = [
      { label: `${ws.restaurant?.name ?? "Restaurant"} — main menu`, opts: {}, previewLabel: "Open menu" },
      ...ws.branches.map((b) => ({ label: `${b.name} branch`, opts: { branchId: b.id }, previewLabel: "Open branch menu" })),
      { label: "Takeaway counter", opts: { orderType: "takeaway" }, previewLabel: "Open takeaway menu" },
      ...sortByName(ws.tables).map((t) => ({ label: `Table ${t.name}`, opts: { tableId: t.id }, previewLabel: "Open table menu" })),
    ];
    let live = true;
    void Promise.all(targets.map(async (t) => {
      const payload = link(t.opts);
      return { ...t, payload, img: await QRCode.toDataURL(payload, { width: 360, margin: 1, color: { dark: "#116149" } }) };
    })).then((rows) => { if (live) setCodes(rows); });
    return () => { live = false; };
  }, [slug, publicUrl, ws.branches, ws.tables, ws.restaurant?.name]);
  const savePublicUrl = async () => {
    const r = ws.restaurant;
    if (!r) return;
    const url = urlDraft.trim().replace(/\/$/, "");
    if (!/^https?:\/\/.+/.test(url)) { setUrlError("Enter your deployed address, e.g. https://your-restaurant.netlify.app"); return; }
    try {
      await mutate("restaurant.update", {
        name: r.name, city: r.city, phone: r.phone, email: r.email, pan: r.pan,
        vatRate: r.vatRate, serviceRate: r.serviceRate, publicUrl: url,
      });
      notify("Public menu URL saved — QR codes now encode scannable links.");
      setUrlError(""); setUrlDraft("");
    } catch (e) { setUrlError(e instanceof Error ? e.message : "Could not save."); }
  };
  return (
    <div className="space-y-5">
      <div className="card p-5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex-1">
            <h3 className="font-extrabold">QR ordering codes</h3>
            <p className="text-sm text-[var(--dim)]">Each table has its own QR code. When a guest scans it, <strong className="text-[var(--accent-dark)]">your menu opens already set to that table</strong> — they order, and your staff get a pop-up notification with a sound alert. Branch codes open that branch's menu and the takeaway code opens takeaway ordering. No app, no registration.{publicUrl ? ` Codes encode your public link ${publicUrl} — ready to print and scan with any phone camera.` : ""}</p>
          </div>
          <button type="button" className="btn btn-primary" onClick={() => onPreview(slug)}>Preview customer menu</button>
          <button type="button" className="btn btn-ghost" onClick={() => window.print()}><Printer size={16} /> Print codes</button>
        </div>
        {!publicUrl && (
          <div className="mt-4 rounded-xl bg-[var(--mint)] p-4">
            <p className="text-sm font-bold text-[var(--accent-dark)]">Make printed codes scannable by any phone camera</p>
            <p className="mt-1 text-sm text-[var(--dim)]">Codes already point at this site's own address, so printed codes scan straight to the menu. Only set this if guests should land on a different custom domain; then every code becomes a link like <span className="break-all font-mono text-xs">your-domain/?menu={slug}&amp;table=…</span> that opens the menu set to the scanned table. Use the “Open … menu” buttons to preview exactly what guests see after scanning.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <input aria-label="Public menu URL" className="inp min-w-56 flex-1" placeholder="https://your-restaurant.netlify.app" value={urlDraft} onChange={(e) => setUrlDraft(e.target.value)} />
              <button type="button" className="btn btn-primary" onClick={savePublicUrl}>Save &amp; regenerate codes</button>
            </div>
            {urlError && <p role="alert" className="mt-2 text-sm font-medium text-[var(--danger)]">{urlError}</p>}
          </div>
        )}
      </div>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
        {codes.map((c) => (
          <div key={c.label} className="card flex flex-col items-center p-4 text-center">
            <img src={c.img} alt={`QR code for ${c.label}`} className="h-36 w-36" />
            <p className="mt-2 text-sm font-bold">{c.label}</p>
            <p className="break-all text-[11px] text-[var(--dim)]">{c.payload}</p>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <button type="button" className="btn btn-primary px-3 py-1.5 text-[13px]" onClick={() => onPreview(slug, c.opts)}>{c.previewLabel}</button>
              <a href={c.img} download={`khajaos-qr-${c.label.replace(/\W+/g, "-").toLowerCase()}.png`} className="btn btn-mint px-3 py-1.5 text-[13px]"><Download size={15} /> Download</a>
            </div>
          </div>
        ))}
      </div>
      {!ws.tables.length && <Empty title="No tables yet" hint="Add tables in Table Management and a QR code will be generated for each one." />}
    </div>
  );
}

interface PosLine { key: string; item: MenuItem; qty: number; variant: string; addons: string[]; note: string; unitPrice: number }
const PAYMENT_METHODS = ["Cash", "Card", "eSewa (recorded)", "Khalti (recorded)", "Fonepay QR (recorded)", "Bank transfer"];

export function Pos({ ws, mutate, notify, branchId, initialTableId = "" }: { ws: Workspace; mutate: Mutate; notify: (m: string) => void; branchId: string; initialTableId?: string }) {
  const [search, setSearch] = useState("");
  const [cat, setCat] = useState("all");
  const [cart, setCart] = useState<PosLine[]>([]);
  const [type, setType] = useState("dine_in");
  const [tableId, setTableId] = useState(initialTableId);
  useEffect(() => { if (initialTableId) { setTableId(initialTableId); setType("dine_in"); } }, [initialTableId]);
  const [waiterId, setWaiterId] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [discountNpr, setDiscountNpr] = useState("0");
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<{ orderNo: number; lines: PosLine[]; subtotal: number; discount: number; service: number; tax: number; total: number; paidMethod: string } | null>(null);
  const [split, setSplit] = useState(2);
  const items = useMemo(() => ws.items.filter((i) => i.available && (cat === "all" || i.categoryId === cat)
    && i.name.toLowerCase().includes(search.toLowerCase())), [ws.items, cat, search]);
  const subtotal = cart.reduce((t, l) => t + l.unitPrice * l.qty, 0);
  const discount = Math.min(subtotal, Math.round(parseFloat(discountNpr || "0") * 100));
  const service = type === "dine_in" ? Math.round((subtotal - discount) * (ws.restaurant?.serviceRate ?? 10) / 100) : 0;
  const tax = Math.round((subtotal - discount + service) * (ws.restaurant?.vatRate ?? 13) / 100);
  const total = subtotal - discount + service + tax;

  const addItem = (item: MenuItem) => {
    const variant = item.variants[0]?.name ?? "";
    const unit = Math.round(item.pricePaisa * (1 - item.discountPct / 100)) + (item.variants[0]?.pricePaisa ?? 0);
    const key = `${item.id}|${variant}`;
    setCart((prev) => prev.some((l) => l.key === key)
      ? prev.map((l) => (l.key === key ? { ...l, qty: l.qty + 1 } : l))
      : [...prev, { key, item, qty: 1, variant, addons: [], note: "", unitPrice: unit }]);
  };
  const removeOne = (item: MenuItem) => setCart((prev) => {
    const idx = prev.map((l) => l.item.id).lastIndexOf(item.id);
    if (idx < 0) return prev;
    const line = prev[idx]!;
    if (line.qty <= 1) return prev.filter((_, i) => i !== idx);
    return prev.map((l, i) => (i === idx ? { ...l, qty: l.qty - 1 } : l));
  });
  const updateLine = (key: string, patch: Partial<PosLine>) => setCart((prev) => prev.map((l) => {
    if (l.key !== key) return l;
    const next = { ...l, ...patch };
    next.unitPrice = Math.round(next.item.pricePaisa * (1 - next.item.discountPct / 100))
      + (next.item.variants.find((v) => v.name === next.variant)?.pricePaisa ?? 0)
      + next.item.addons.filter((a) => next.addons.includes(a.name)).reduce((t, a) => t + a.pricePaisa, 0);
    next.key = `${next.item.id}|${next.variant}|${next.addons.join(",")}`;
    return next;
  }));

  const place = async (payMethod: string) => {
    setError("");
    if (!cart.length) { setError("Add items to the bill first."); return; }
    if (type === "dine_in" && !tableId) { setError("Choose a table for dine-in, or switch to takeaway."); return; }
    try {
      const res = await mutate("order.create", {
        type, tableId, waiterId, customerName, branchId: branchId || ws.branches[0]?.id || "",
        discountPaisa: discount,
        items: cart.map((l) => ({ menuItemId: l.item.id, qty: l.qty, variant: l.variant, addons: l.addons, note: l.note })),
      });
      if (payMethod && res.id) await mutate("order.pay", { id: res.id, method: payMethod, amountPaisa: total });
      const orderNo = Math.max(1000, ...ws.orders.map((o) => o.orderNo)) + 1;
      setReceipt({ orderNo, lines: cart, subtotal, discount, service, tax, total, paidMethod: payMethod });
      setCart([]); setDiscountNpr("0"); setCustomerName("");
      notify(payMethod ? `Order #${orderNo} billed and paid by ${payMethod}.` : `Order #${orderNo} sent to kitchen.`);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not place order."); }
  };

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
      <div>
        <div className="relative">
          <MomoIcon className="pointer-events-none absolute left-3.5 top-1/2 h-6 w-6 -translate-y-1/2 text-[var(--accent)]" />
          <input aria-label="Search products" placeholder="Search products…" className="inp rounded-full py-3 pl-12 shadow-sm" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
          <button type="button" onClick={() => setCat("all")} className={`chip shrink-0 px-4 py-2 ${cat === "all" ? "bg-[var(--accent)] text-white" : "border border-[var(--border)] bg-white text-[var(--dim)]"}`}>All</button>
          {ws.categories.map((c) => (
            <button key={c.id} type="button" onClick={() => setCat(c.id)} className={`chip shrink-0 px-4 py-2 ${cat === c.id ? "bg-[var(--accent)] text-white" : "border border-[var(--border)] bg-white text-[var(--dim)]"}`}>{c.name}</button>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {items.map((item) => {
            const inCart = cart.filter((l) => l.item.id === item.id).reduce((sum, l) => sum + l.qty, 0);
            return (
            <div key={item.id} role="button" tabIndex={item.soldOut ? -1 : 0} aria-label={`Add ${item.name}`}
              onClick={() => { if (!item.soldOut) addItem(item); }}
              onKeyDown={(e) => { if (!item.soldOut && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); addItem(item); } }}
              className={`card group relative overflow-hidden p-0 text-left transition hover:border-[var(--accent)] hover:shadow-md ${item.soldOut ? "opacity-50" : "cursor-pointer"}`}>
              <span className="relative block">
                {item.imageUrl
                  ? <img src={item.imageUrl} alt={item.name} className="h-28 w-full object-cover" loading="lazy" />
                  : <span className="flex h-28 w-full items-center justify-center bg-[var(--mint)] text-4xl font-extrabold text-[var(--accent-dark)]">{item.name.slice(0, 1)}</span>}

                {item.soldOut && (
                  <span className="absolute inset-0 flex items-center justify-center bg-white/60 text-sm font-extrabold text-[var(--danger)]">Sold out</span>
                )}
              </span>
              <span className="block p-3">
                <span className="block text-sm font-bold leading-snug">{item.name}</span>
                <span className="mt-1.5 flex items-center justify-between gap-2">
                  <span className="tnum whitespace-nowrap font-extrabold text-[var(--accent-dark)]">{npr(Math.round(item.pricePaisa * (1 - item.discountPct / 100)))}</span>
                  {!item.soldOut && (inCart === 0 ? (
                    <button type="button" aria-label={`Add ${item.name}`} onClick={(e) => { e.stopPropagation(); addItem(item); }}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)] text-white shadow transition hover:scale-105 active:scale-95">
                      <Plus size={20} strokeWidth={3} />
                    </button>
                  ) : (
                    <span className="flex shrink-0 items-center gap-1" onClick={(e) => e.stopPropagation()}>
                      <button type="button" aria-label={`Remove one ${item.name}`} onClick={() => removeOne(item)}
                        className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--mint)] font-extrabold text-[var(--accent-dark)] transition active:scale-95">
                        <Minus size={18} strokeWidth={3} />
                      </button>
                      <span className="tnum w-7 text-center font-extrabold">{inCart}</span>
                      <button type="button" aria-label={`Add one more ${item.name}`} onClick={() => addItem(item)}
                        className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent)] text-white shadow transition hover:scale-105 active:scale-95">
                        <Plus size={20} strokeWidth={3} />
                      </button>
                    </span>
                  ))}
                </span>
              </span>
            </div>
            );
          })}
        </div>
        {!items.length && <div className="mt-4"><Empty title="No products to sell yet" hint="Add menu items first, then bill them here." /></div>}
      </div>

      <aside className="card h-fit p-5 xl:sticky xl:top-4">
        <h3 className="font-extrabold">Current bill</h3>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {[["dine_in", "Dine-in"], ["takeaway", "Takeaway"], ["delivery", "Delivery"]].map(([v, label]) => (
            <button key={v} type="button" onClick={() => setType(v ?? "dine_in")} className={`btn px-2 text-[13px] ${type === v ? "btn-primary" : "btn-ghost"}`}>{label}</button>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {type === "dine_in" && (
            <Field label="Table">
              <select aria-label="Table" className="inp" value={tableId} onChange={(e) => setTableId(e.target.value)}>
                <option value="">Choose…</option>
                {sortByName(ws.tables).map((t) => <option key={t.id} value={t.id}>{t.name} ({titleCase(t.status)})</option>)}
              </select>
            </Field>
          )}
          <Field label="Waiter">
            <select aria-label="Waiter" className="inp" value={waiterId} onChange={(e) => setWaiterId(e.target.value)}>
              <option value="">Unassigned</option>
              {ws.members.filter((m) => ["waiter", "manager", "owner"].includes(m.role)).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </Field>
        </div>
        <div className="mt-2"><Field label="Customer name (delivery / takeaway)"><input aria-label="Customer name" className="inp" value={customerName} onChange={(e) => setCustomerName(e.target.value)} /></Field></div>

        <div className="mt-4 space-y-3">
          {cart.map((l) => (
            <div key={l.key} className="rounded-xl border border-[var(--border)] p-3">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-bold">{l.item.name}</p>
                <p className="tnum text-sm font-extrabold">{npr(l.unitPrice * l.qty)}</p>
              </div>
              {l.item.variants.length > 0 && (
                <select aria-label={`Variant for ${l.item.name}`} className="inp mt-2 py-1.5 text-[13px]" value={l.variant} onChange={(e) => updateLine(l.key, { variant: e.target.value })}>
                  {l.item.variants.map((v) => <option key={v.name} value={v.name}>{v.name}</option>)}
                </select>
              )}
              {l.item.addons.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {l.item.addons.map((a) => (
                    <button key={a.name} type="button" aria-pressed={l.addons.includes(a.name)}
                      onClick={() => updateLine(l.key, { addons: l.addons.includes(a.name) ? l.addons.filter((x) => x !== a.name) : [...l.addons, a.name] })}
                      className={`chip px-2.5 py-1 ${l.addons.includes(a.name) ? "bg-[var(--accent)] text-white" : "bg-[var(--mint)] text-[var(--accent-dark)]"}`}>
                      + {a.name} {npr(a.pricePaisa)}
                    </button>
                  ))}
                </div>
              )}
              <input aria-label={`Instructions for ${l.item.name}`} className="inp mt-2 py-1.5 text-[13px]" placeholder="Special instructions" value={l.note} onChange={(e) => updateLine(l.key, { note: e.target.value })} />
              <div className="mt-2 flex items-center gap-2">
                <button type="button" aria-label="Decrease" className="btn btn-ghost px-2" onClick={() => setCart(cart.map((x) => x.key === l.key ? { ...x, qty: Math.max(1, x.qty - 1) } : x))}><Minus size={14} /></button>
                <span className="tnum w-6 text-center font-bold">{l.qty}</span>
                <button type="button" aria-label="Increase" className="btn btn-ghost px-2" onClick={() => setCart(cart.map((x) => x.key === l.key ? { ...x, qty: x.qty + 1 } : x))}><Plus size={14} /></button>
                <button type="button" aria-label={`Remove ${l.item.name}`} className="btn btn-danger ml-auto px-2" onClick={() => setCart(cart.filter((x) => x.key !== l.key))}><Trash2 size={14} /></button>
              </div>
            </div>
          ))}
          {!cart.length && <p className="rounded-xl bg-[var(--bg)] p-4 text-center text-sm text-[var(--dim)]">Tap products to build the bill.</p>}
        </div>

        <div className="mt-4"><Field label="Discount (NPR)"><input aria-label="Discount in NPR" type="number" min="0" className="inp" value={discountNpr} onChange={(e) => setDiscountNpr(e.target.value)} /></Field></div>
        <dl className="mt-3 space-y-1 text-sm">
          <div className="flex justify-between"><dt>Subtotal</dt><dd className="tnum">{nprExact(subtotal)}</dd></div>
          {discount > 0 && <div className="flex justify-between text-[var(--accent-dark)]"><dt>Discount</dt><dd className="tnum">−{nprExact(discount)}</dd></div>}
          {service > 0 && <div className="flex justify-between"><dt>Service charge ({ws.restaurant?.serviceRate}%)</dt><dd className="tnum">{nprExact(service)}</dd></div>}
          <div className="flex justify-between"><dt>VAT ({ws.restaurant?.vatRate}%)</dt><dd className="tnum">{nprExact(tax)}</dd></div>
          <div className="flex justify-between border-t border-[var(--border)] pt-2 text-lg font-extrabold"><dt>Total</dt><dd className="tnum">{nprExact(total)}</dd></div>
        </dl>
        <div className="mt-3 flex items-center gap-2 text-sm">
          <label htmlFor="split-count" className="font-medium text-[var(--dim)]">Split bill between</label>
          <input id="split-count" aria-label="Split bill count" type="number" min="1" max="20" className="inp w-20 py-1.5" value={split} onChange={(e) => setSplit(Math.max(1, parseInt(e.target.value || "1", 10)))} />
          <span className="tnum font-bold">{nprExact(Math.round(total / split))} each</span>
        </div>
        {error && <p role="alert" className="mt-3 text-sm font-medium text-[var(--danger)]">{error}</p>}
        <button type="button" className="btn btn-ghost mt-4 w-full" onClick={() => place("")}>Send to kitchen (pay later)</button>
        <p className="mb-2 mt-4 text-xs font-semibold text-[var(--dim)]">Or bill & record payment now — wallet payments are recorded after you receive them; gateway confirmation is never faked.</p>
        <div className="grid grid-cols-2 gap-2">
          {PAYMENT_METHODS.map((m) => (
            <button key={m} type="button" disabled={!cart.length} className={`btn btn-primary px-2 text-[13px] ${!cart.length ? "opacity-40" : ""}`} onClick={() => place(m)}>{m}</button>
          ))}
        </div>
        <p className="mt-3 text-xs text-[var(--dim)]">Merge bills from Table Management. Void/cancel with reason from Orders (audit logged).</p>
      </aside>

      {receipt && (
        <Modal title={`Receipt · Order #${receipt.orderNo}`} onClose={() => setReceipt(null)}>
          <div className="rounded-xl border border-dashed border-[var(--border)] p-4 text-sm">
            <p className="text-center font-extrabold">{ws.restaurant?.name}</p>
            <p className="text-center text-xs text-[var(--dim)]">{ws.restaurant?.city}{ws.restaurant?.pan ? ` · PAN ${ws.restaurant.pan}` : ""}</p>
            <div className="mt-3 space-y-1">
              {receipt.lines.map((l) => (
                <div key={l.key} className="flex justify-between"><span>{l.qty} × {l.item.name}{l.variant ? ` (${l.variant})` : ""}</span><span className="tnum">{nprExact(l.unitPrice * l.qty)}</span></div>
              ))}
            </div>
            <dl className="mt-3 space-y-1 border-t border-[var(--border)] pt-2">
              <div className="flex justify-between"><dt>Subtotal</dt><dd className="tnum">{nprExact(receipt.subtotal)}</dd></div>
              {receipt.discount > 0 && <div className="flex justify-between"><dt>Discount</dt><dd className="tnum">−{nprExact(receipt.discount)}</dd></div>}
              {receipt.service > 0 && <div className="flex justify-between"><dt>Service charge</dt><dd className="tnum">{nprExact(receipt.service)}</dd></div>}
              <div className="flex justify-between"><dt>VAT</dt><dd className="tnum">{nprExact(receipt.tax)}</dd></div>
              <div className="flex justify-between font-extrabold"><dt>Total</dt><dd className="tnum">{nprExact(receipt.total)}</dd></div>
              <div className="flex justify-between"><dt>Payment</dt><dd>{receipt.paidMethod || "Pay later"}</dd></div>
            </dl>
            <p className="mt-3 text-center text-xs text-[var(--dim)]">Thank you for dining with us. VAT/PAN invoice fields prepared for IRD/CBMS integration.</p>
          </div>
          <button type="button" className="btn btn-primary mt-4 w-full" onClick={() => window.print()}><Printer size={16} /> Print receipt</button>
        </Modal>
      )}
    </div>
  );
}
