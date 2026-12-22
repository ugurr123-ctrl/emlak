import React, { useEffect, useState } from 'react';
import { Building2 } from 'lucide-react';
import { getMediaObjectUrl } from '../../db/indexedDb';

interface MediaImageProps {
  mediaId?: string;
  preferOriginal?: boolean;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export const MediaImage: React.FC<MediaImageProps> = ({
  mediaId,
  preferOriginal = false,
  alt,
  className = 'w-full h-full object-cover',
  fallbackLabel,
}) => {
  const [url, setUrl] = useState<string | null>(null);
  const [errored, setErrored] = useState(false);

  useEffect(() => {
    let active = true;
    setErrored(false);
    if (!mediaId) {
      setUrl(null);
      return;
    }
    getMediaObjectUrl(mediaId, preferOriginal)
      .then((resolved) => {
        if (active) setUrl(resolved);
      })
      .catch(() => {
        if (active) setErrored(true);
      });
    return () => {
      active = false;
    };
  }, [mediaId, preferOriginal]);

  if (!url || errored) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#122B40] to-[#1A3B56] dark:from-[#0F2031] dark:to-[#183147] text-white/80 select-none ${className}`}
        aria-label={alt}
      >
        <Building2 className="w-7 h-7 opacity-60 mb-1.5" strokeWidth={1.5} />
        {fallbackLabel && (
          <span className="text-[11px] font-medium px-3 text-center opacity-80 truncate max-w-full">
            {fallbackLabel}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={url}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setErrored(true)}
      className={className}
      loading="lazy"
    />
  );
};

export const MediaVideo: React.FC<{ mediaId: string; className?: string }> = ({
  mediaId,
  className = 'w-full rounded-xl bg-black max-h-[260px]',
}) => {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getMediaObjectUrl(mediaId, true).then((resolved) => {
      if (active) setUrl(resolved);
    });
    return () => {
      active = false;
    };
  }, [mediaId]);

  if (!url) {
    return (
      <div className="w-full h-36 rounded-xl bg-slate-100 dark:bg-slate-900 flex items-center justify-center text-xs text-[#718096]">
        Video yükleniyor...
      </div>
    );
  }

  return <video src={url} controls playsInline preload="metadata" className={className} />;
};

