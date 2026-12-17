import React from 'react';
import type { SocialPlatformId } from '../types/socialpilot';

const SHORT_CODE: Record<SocialPlatformId, string> = {
  instagram: 'IG',
  facebook: 'FB',
  linkedin: 'in',
  youtube: 'YT',
  pinterest: 'PI',
  tiktok: 'TT',
  x: 'X',
};

const BG_MAP: Record<SocialPlatformId, string> = {
  instagram: 'bg-pink-600 text-white',
  facebook: 'bg-blue-600 text-white',
  linkedin: 'bg-sky-700 text-white',
  youtube: 'bg-red-600 text-white',
  pinterest: 'bg-rose-600 text-white',
  tiktok: 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900',
  x: 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900',
};

export function PlatformBadge({
  platform,
  size = 'md',
}: {
  platform: SocialPlatformId;
  size?: 'sm' | 'md';
}) {
  const dim = size === 'sm' ? 'w-6 h-6 text-[10px]' : 'w-8 h-8 text-xs';
  return (
    <span
      className={`inline-flex items-center justify-center rounded-lg font-bold tracking-tight shrink-0 ${dim} ${BG_MAP[platform]}`}
      aria-hidden="true"
    >
      {SHORT_CODE[platform]}
    </span>
  );
}
