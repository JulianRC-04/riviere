"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  rectSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { compressForUpload, MAX_UPLOAD_BYTES } from "@/components/admin/compress-image";

export type ManagedImage = {
  id: string;
  color: string;
  url: string;
  thumbUrl: string;
  width: number;
  height: number;
};

type Props = {
  productId: string;
  estilo: string;
  colores: string[];
  maxImages: number;
  initialImages: ManagedImage[];
};

type UploadItem = {
  name: string;
  status: "pending" | "uploading" | "done" | "error";
  error?: string;
};

const ACCEPT = "image/jpeg,image/png,image/webp,image/avif";

function SortableImage({
  image,
  index,
  estilo,
  colores,
  busy,
  onColor,
  onMakeMain,
  onDelete,
}: {
  image: ManagedImage;
  index: number;
  estilo: string;
  colores: string[];
  busy: boolean;
  onColor: (color: string) => void;
  onMakeMain: () => void;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: image.id, disabled: busy });

  return (
    <li
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.5 : 1,
      }}
      className="flex flex-col border border-riviere-ink/10 bg-white"
    >
      <div className="relative aspect-square bg-riviere-stone">
        <Image
          src={image.thumbUrl}
          alt={`${estilo} imagen ${index + 1}`}
          fill
          unoptimized
          sizes="200px"
          className="object-cover"
        />
        <button
          type="button"
          className="absolute left-1.5 top-1.5 flex cursor-grab touch-none flex-col gap-[3px] bg-white/90 p-1.5 text-riviere-smoke hover:text-riviere-ink active:cursor-grabbing"
          {...attributes}
          {...listeners}
          aria-label={`Arrastrar imagen ${index + 1} para reordenar`}
        >
          <span className="block h-[2px] w-3.5 bg-current" />
          <span className="block h-[2px] w-3.5 bg-current" />
          <span className="block h-[2px] w-3.5 bg-current" />
        </button>
        {index === 0 && (
          <span className="absolute right-1.5 top-1.5 bg-riviere-ink px-2 py-0.5 text-[9px] uppercase tracking-[0.16em] text-white">
            Principal
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-2 p-2">
        {colores.length > 0 && (
          <select
            value={image.color}
            onChange={(e) => onColor(e.target.value)}
            disabled={busy}
            aria-label={`Color de la imagen ${index + 1}`}
            className="w-full border border-riviere-ink/15 bg-transparent px-1.5 py-1 text-[11px] outline-none focus:border-riviere-ink disabled:opacity-50"
          >
            <option value="">General</option>
            {colores.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        )}
        <div className="mt-auto flex gap-1.5">
          {index > 0 && (
            <button
              type="button"
              onClick={onMakeMain}
              disabled={busy}
              className="flex-1 border border-riviere-ink/15 px-1 py-1 text-[10px] uppercase tracking-[0.1em] hover:border-riviere-ink disabled:opacity-40"
            >
              Principal
            </button>
          )}
          <button
            type="button"
            onClick={onDelete}
            disabled={busy}
            className="flex-1 border border-red-200 px-1 py-1 text-[10px] uppercase tracking-[0.1em] text-red-600 hover:border-red-500 disabled:opacity-40"
          >
            Eliminar
          </button>
        </div>
      </div>
    </li>
  );
}

export function ProductImageManager({
  productId,
  estilo,
  colores,
  maxImages,
  initialImages,
}: Props) {
  const router = useRouter();
  const [images, setImages] = useState<ManagedImage[]>(initialImages);
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const base = `/api/admin/productos/${encodeURIComponent(productId)}/imagenes`;
  const remaining = maxImages - images.length;
  const uploading = uploads.some((u) => u.status === "pending" || u.status === "uploading");

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  async function request<T>(url: string, init: RequestInit): Promise<T> {
    const res = await fetch(url, init);
    const data = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok) throw new Error(data.error ?? "Error inesperado");
    return data;
  }

  async function saveOrder(next: ManagedImage[], previous: ManagedImage[]) {
    setImages(next);
    setBusy(true);
    setError(null);
    try {
      await request(base, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order: next.map((i) => i.id) }),
      });
      router.refresh();
    } catch (err) {
      setImages(previous);
      setError(err instanceof Error ? err.message : "No se pudo guardar el orden");
    } finally {
      setBusy(false);
    }
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const from = images.findIndex((i) => i.id === active.id);
    const to = images.findIndex((i) => i.id === over.id);
    void saveOrder(arrayMove(images, from, to), images);
  }

  async function changeColor(id: string, color: string) {
    setBusy(true);
    setError(null);
    try {
      const { image } = await request<{ image: ManagedImage }>(`${base}/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ color }),
      });
      setImages((list) => list.map((i) => (i.id === id ? { ...i, color: image.color } : i)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cambiar el color");
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    if (!window.confirm("¿Eliminar esta imagen? Esta acción no se puede deshacer.")) return;
    setBusy(true);
    setError(null);
    try {
      await request(`${base}/${id}`, { method: "DELETE" });
      setImages((list) => list.filter((i) => i.id !== id));
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo eliminar la imagen");
    } finally {
      setBusy(false);
    }
  }

  async function uploadFiles(fileList: FileList | File[]) {
    setError(null);
    const files = Array.from(fileList).slice(0, Math.max(0, remaining));
    if (files.length === 0) {
      setError(`El producto ya tiene el máximo de ${maxImages} imágenes`);
      return;
    }
    if (fileList.length > files.length) {
      setError(`Solo se subirán ${files.length} imágenes (máximo ${maxImages} por producto)`);
    }

    setUploads(files.map((f) => ({ name: f.name, status: "pending" })));

    // Una a la vez: mantiene el orden y evita saturar la función
    for (let index = 0; index < files.length; index++) {
      const file = files[index];
      const update = (patch: Partial<UploadItem>) =>
        setUploads((list) => list.map((u, i) => (i === index ? { ...u, ...patch } : u)));
      update({ status: "uploading" });

      try {
        const blob = await compressForUpload(file);
        if (blob.size > MAX_UPLOAD_BYTES) {
          throw new Error("La imagen supera el máximo de 4 MB");
        }
        const form = new FormData();
        form.append("file", blob, file.name);
        const { image } = await request<{ image: ManagedImage }>(base, {
          method: "POST",
          body: form,
        });
        setImages((list) => [...list, image]);
        update({ status: "done" });
      } catch (err) {
        update({
          status: "error",
          error: err instanceof Error ? err.message : "Error al subir",
        });
      }
    }

    setUploads((list) => list.filter((u) => u.status === "error"));
    if (inputRef.current) inputRef.current.value = "";
    router.refresh();
  }

  return (
    <div className="border border-riviere-ink/10 bg-white p-6">
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <p className="text-xs uppercase tracking-[0.24em] text-riviere-smoke">Imágenes</p>
        <p className="text-[11px] tracking-[0.08em] text-riviere-smoke/70">
          {images.length} / {maxImages} · la primera es la principal
        </p>
      </div>

      {images.length > 0 ? (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={images.map((i) => i.id)} strategy={rectSortingStrategy}>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {images.map((image, index) => (
                <SortableImage
                  key={image.id}
                  image={image}
                  index={index}
                  estilo={estilo}
                  colores={colores}
                  busy={busy || uploading}
                  onColor={(color) => changeColor(image.id, color)}
                  onMakeMain={() =>
                    saveOrder(
                      [image, ...images.filter((i) => i.id !== image.id)],
                      images,
                    )
                  }
                  onDelete={() => remove(image.id)}
                />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      ) : (
        <p className="text-sm text-riviere-smoke">Este producto aún no tiene imágenes.</p>
      )}

      {remaining > 0 && (
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            if (!uploading && e.dataTransfer.files.length) void uploadFiles(e.dataTransfer.files);
          }}
          className={`mt-4 flex cursor-pointer flex-col items-center justify-center border border-dashed px-4 py-6 text-center transition-colors ${
            dragOver ? "border-riviere-ink bg-riviere-stone/40" : "border-riviere-ink/20 hover:border-riviere-ink/50"
          } ${uploading ? "pointer-events-none opacity-50" : ""}`}
        >
          <span className="text-xs uppercase tracking-[0.18em]">
            {uploading ? "Subiendo..." : "Arrastra imágenes o haz clic para elegir"}
          </span>
          <span className="mt-1 text-[11px] text-riviere-smoke/70">
            JPG, PNG, WebP o AVIF · se optimizan automáticamente
          </span>
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT}
            multiple
            disabled={uploading}
            onChange={(e) => e.target.files && void uploadFiles(e.target.files)}
            className="sr-only"
          />
        </label>
      )}

      {uploads.some((u) => u.status !== "done") && (
        <ul className="mt-3 space-y-1 text-xs">
          {uploads.filter((u) => u.status !== "done").map((u, i) => (
            <li
              key={`${u.name}-${i}`}
              className={u.status === "error" ? "text-red-600" : "text-riviere-smoke"}
            >
              {u.name}:{" "}
              {u.status === "error" ? u.error : u.status === "uploading" ? "subiendo..." : "en cola"}
            </li>
          ))}
        </ul>
      )}

      {error && (
        <p role="alert" className="mt-3 text-xs uppercase tracking-[0.12em] text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
