import React, { useEffect, useRef, useState } from 'react';
import { Heart } from 'lucide-react';
import { Button } from '@/components/ui/button';

type WishlistButtonProps = {
  isWishlisted: boolean;
  onToggle: () => void;
  className: string;
  iconSizeClassName: string;
  activeIconClassName: string;
  variant?: 'ghost' | 'outline';
  inactiveIconClassName?: string;
};

const removalDurationMs = 750;

export function WishlistButton({
  isWishlisted,
  onToggle,
  className,
  iconSizeClassName,
  activeIconClassName,
  variant = 'ghost',
  inactiveIconClassName = '',
}: WishlistButtonProps) {
  const [isRemoving, setIsRemoving] = useState(false);
  const removalTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (removalTimer.current) clearTimeout(removalTimer.current);
  }, []);

  const handleClick = () => {
    if (isRemoving) {
      if (removalTimer.current) clearTimeout(removalTimer.current);
      removalTimer.current = null;
      setIsRemoving(false);
      return;
    }

    if (!isWishlisted) {
      onToggle();
      return;
    }

    setIsRemoving(true);
    const duration = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      ? 1
      : removalDurationMs;
    removalTimer.current = setTimeout(() => {
      onToggle();
      removalTimer.current = null;
      setIsRemoving(false);
    }, duration);
  };

  return (
    <Button
      type="button"
      variant={variant}
      size="icon"
      className={className}
      aria-label={isWishlisted ? 'Удалить из избранного' : 'Добавить в избранное'}
      aria-pressed={isWishlisted}
      onClick={handleClick}
    >
      <span className={`wishlist-heart-icon ${iconSizeClassName}`} aria-hidden="true">
        <Heart
          className={`absolute inset-0 h-full w-full ${
            isRemoving ? `wishlist-heart-outline ${inactiveIconClassName}` : (
              isWishlisted ? activeIconClassName : inactiveIconClassName
            )
          }`}
        />
        {isRemoving && (
          <>
            <Heart className={`wishlist-heart-whole ${activeIconClassName}`} />
            <Heart className={`wishlist-heart-split-left ${activeIconClassName}`} />
            <Heart className={`wishlist-heart-split-right ${activeIconClassName}`} />
          </>
        )}
      </span>
    </Button>
  );
}
