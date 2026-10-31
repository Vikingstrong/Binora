"use client";
import Image from "next/image";
import { useState } from "react";
import type { Photo } from "./auth/photo-gallery";
export function PublicGallery({
  photos,
  name,
}: {
  photos: Photo[];
  name: string;
}) {
  const [selected, setSelected] = useState(0);
  const photo = photos[selected] ?? photos[0];
  if (!photo) return null;
  return (
    <div className="min-w-0 space-y-3">
      <figure className="overflow-hidden rounded-xl bg-muted">
        <Image
          unoptimized
          loading="eager"
          src={photo.url}
          width={photo.width}
          height={photo.height}
          alt={photo.altText || name}
          className="aspect-[4/3] w-full object-cover"
        />
      </figure>
      {photos.length > 1 && (
        <div
          className="flex gap-3 overflow-x-auto p-1"
          aria-label="Фотографии ЖК"
        >
          {photos.map((item, index) => (
            <button
              key={item.id}
              type="button"
              aria-label={`Фото ${index + 1}: ${item.altText || name}`}
              aria-pressed={selected === index}
              onClick={() => setSelected(index)}
              className="w-24 shrink-0 overflow-hidden rounded-lg border-2 border-transparent aria-pressed:border-ring focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <Image
                unoptimized
                src={item.url}
                width={120}
                height={90}
                alt=""
                className="aspect-[4/3] w-full object-cover"
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
