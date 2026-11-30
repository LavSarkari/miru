import { useEffect, useState } from 'react';
import { Film } from 'lucide-react';

interface AnimePosterProps {
  src: string | null | undefined;
  title: string;
  className?: string;
  imgClassName?: string;
  priority?: boolean;
}

export function AnimePoster({
  src,
  title,
  className = '',
  imgClassName = '',
  priority = false,
}: AnimePosterProps) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setFailed(false);
    setLoaded(false);
  }, [src]);

  const showFallback = !src || failed;

  return (
    <div className={`relative overflow-hidden bg-[#E5E4D7] ${className}`}>
      {!showFallback ? (
        <>
          {!loaded && (
            <div
              className="absolute inset-0 bg-[#DFDEC8] animate-pulse"
              aria-hidden="true"
            />
          )}
          <img
            src={src}
            alt={title}
            loading={priority ? 'eager' : 'lazy'}
            referrerPolicy="no-referrer"
            onLoad={() => setLoaded(true)}
            onError={() => setFailed(true)}
            className={`h-full w-full object-cover transition-opacity duration-300 ${
              loaded ? 'opacity-100' : 'opacity-0'
            } ${imgClassName}`}
          />
        </>
      ) : (
        <div className="flex h-full w-full flex-col justify-between bg-[#1C1B1A] p-4 text-[#F3F3E9]">
          <Film className="h-4 w-4 text-[#E33529]" aria-hidden="true" />
          <p className="font-display text-lg uppercase leading-tight tracking-tight line-clamp-3">
            {title}
          </p>
        </div>
      )}
    </div>
  );
}
