import React from 'react';
import { getAvatarColor, getInitials } from '../utils/format';

interface AvatarProps {
  src?: string;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  online?: boolean;
  ring?: 'none' | 'unseen' | 'seen';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'w-7 h-7 text-[11px]',
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-14 h-14 text-base',
  xl: 'w-24 h-24 text-2xl',
};

export const Avatar: React.FC<AvatarProps> = ({
  src,
  name,
  size = 'md',
  online,
  ring = 'none',
  className = '',
}) => {
  const ringClass =
    ring === 'unseen'
      ? 'ring-2 ring-[var(--dc-primary)] ring-offset-2 ring-offset-white dark:ring-offset-[#111b21]'
      : ring === 'seen'
        ? 'ring-2 ring-[#8696a0]/50 ring-offset-2 ring-offset-white dark:ring-offset-[#111b21]'
        : '';

  return (
    <div className={`relative inline-flex shrink-0 ${className}`}>
      {src ? (
        <img
          src={src}
          alt={name}
          className={`${SIZE_CLASSES[size]} ${ringClass} rounded-full object-cover bg-[#dfe5e7] dark:bg-[#2a3942]`}
        />
      ) : (
        <div
          style={{ backgroundColor: getAvatarColor(name || 'dchat') }}
          className={`${SIZE_CLASSES[size]} ${ringClass} rounded-full flex items-center justify-center font-semibold text-white select-none`}
        >
          {getInitials(name)}
        </div>
      )}
      {online && (
        <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full dc-bg-primary border-2 border-white dark:border-[#111b21]" />
      )}
    </div>
  );
};
