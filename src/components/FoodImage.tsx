import { useEffect, useRef, useState } from 'react';
import { CupSoda, Utensils } from 'lucide-react';
import { resolveFoodImage } from '../lib/foodVisuals';

export function FoodImage({
  src,
  thumbSrc,
  imageKey,
  imageStatus,
  mealType,
  category,
  alt,
  className = '',
  imgClassName = '',
  eager = false,
  fetchPriority,
  width,
  height,
}: {
  src?: string | null;
  thumbSrc?: string | null;
  imageKey?: string | null;
  imageStatus?: 'ready' | 'pending';
  mealType?: string;
  category?: string;
  alt: string;
  className?: string;
  imgClassName?: string;
  eager?: boolean;
  fetchPriority?: 'high' | 'low' | 'auto';
  width?: number | null;
  height?: number | null;
}) {
  const preferredSrc = eager ? src || thumbSrc : thumbSrc || src;
  const resolved =
    preferredSrc && preferredSrc.trim() !== ''
      ? preferredSrc
      : imageStatus === 'pending'
        ? ''
        : imageKey
          ? resolveFoodImage(imageKey, mealType)
          : mealType
            ? resolveFoodImage(null, mealType)
            : '';

  const imgRef = useRef<HTMLImageElement | null>(null);
  const [loaded, setLoaded] = useState(eager);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
      setLoaded(true);
    } else {
      setLoaded(eager);
    }
  }, [resolved, eager]);

  if (failed || !resolved) {
    const isDrink = category === 'juice';
    const Icon = isDrink ? CupSoda : Utensils;
    return (
      <div
        className={`relative flex items-center justify-center bg-gradient-to-br from-[#EFECE2] via-[#E8ECDF] to-[#DCE6D4] dark:from-[#16231B] dark:via-[#19281F] dark:to-[#1E3125] text-[#2F5330] dark:text-[#86CE8A] ${className}`}
        role="img"
        aria-label={alt}
      >
        <div className="w-10 h-10 rounded-2xl bg-white/75 dark:bg-white/10 border border-[#2F5330]/12 dark:border-white/10 flex items-center justify-center shadow-xs">
          <Icon className="w-5 h-5 opacity-80" strokeWidth={1.8} />
        </div>
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden bg-[#EFECE3] dark:bg-[#18251D] ${className}`}>
      {!loaded && !eager && <div aria-hidden="true" className="absolute inset-0 nm-skeleton" />}
      <img
        ref={imgRef}
        src={resolved}
        alt={alt}
        width={width ?? (eager ? 960 : 520)}
        height={height ?? (eager ? 720 : 390)}
        referrerPolicy="no-referrer"
        loading={eager ? 'eager' : 'lazy'}
        decoding={eager ? 'sync' : 'async'}
        fetchPriority={fetchPriority ?? (eager ? 'high' : 'auto')}
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
        className={`w-full h-full object-cover transition-opacity duration-300 ${
          loaded || eager ? 'opacity-100' : 'opacity-0'
        } ${imgClassName}`}
      />
    </div>
  );
}
