import { useState } from 'react';
import { getAvatarColor } from '../utils';

interface ChannelAvatarProps {
  src?: string;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
}

const SIZE_CLASSES: Record<NonNullable<ChannelAvatarProps['size']>, string> = {
  xs: 'w-6 h-6 text-[11px]',
  sm: 'w-8 h-8 text-xs',
  md: 'w-9 h-9 text-sm',
  lg: 'w-12 h-12 text-lg',
};

export function ChannelAvatar({ src, name, size = 'md' }: ChannelAvatarProps) {
  const [failed, setFailed] = useState(false);
  const initial = (name.trim().charAt(0) || '?').toUpperCase();
  const bg = getAvatarColor(name || 'ch');

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${SIZE_CLASSES[size]} rounded-full object-cover shrink-0 bg-[#272727]`}
      />
    );
  }

  return (
    <div
      style={{ backgroundColor: bg }}
      aria-hidden="true"
      className={`${SIZE_CLASSES[size]} rounded-full shrink-0 flex items-center justify-center font-semibold text-white select-none`}
    >
      {initial}
    </div>
  );
}
