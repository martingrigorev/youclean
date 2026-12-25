import { useState } from 'react';
import { YtPlayIcon } from './Icons';
import { useI18n } from '../i18n';
import type { VideoItem } from '../types';
import { ChannelAvatar } from './ChannelAvatar';

interface VideoCardProps {
  video: VideoItem;
  layout?: 'grid' | 'compact';
  onWatch: (video: VideoItem) => void;
  onSelectChannel?: (channelId: string) => void;
}

export function VideoCard({
  video,
  layout = 'grid',
  onWatch,
  onSelectChannel,
}: VideoCardProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const { t, translateCategoryName, formatRelDate } = useI18n();

  const thumbnail = (
    <div
      className={`relative overflow-hidden bg-[#1e1e1e] shrink-0 ${
        layout === 'grid'
          ? 'w-full aspect-video rounded-none sm:rounded-xl'
          : 'w-36 sm:w-40 aspect-video rounded-lg'
      }`}
    >
      {!imgFailed ? (
        <img
          src={video.thumbnailUrl}
          alt={video.title}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
        />
      ) : (
        <div className="w-full h-full bg-gradient-to-br from-[#272727] to-[#161616] flex items-center justify-center">
          <YtPlayIcon className="w-8 h-8 text-white/40" />
        </div>
      )}

      {video.isNew && (
        <div className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-[#ff0033] text-[11px] font-semibold text-white">
          {t.newBadge}
        </div>
      )}
    </div>
  );

  if (layout === 'compact') {
    return (
      <article
        onClick={() => onWatch(video)}
        className="group flex gap-2.5 cursor-pointer rounded-lg p-1 -m-1 hover:bg-black/[0.04] dark:hover:bg-white/[0.05] transition-colors"
      >
        {thumbnail}
        <div className="flex-1 min-w-0 py-0.5">
          <h3 className="text-[13px] leading-[1.35] font-semibold text-[#0f0f0f] dark:text-[#f1f1f1] line-clamp-2">
            {video.title}
          </h3>
          <div className="mt-1 text-[12px] text-[#606060] dark:text-[#aaaaaa] truncate">
            {video.channelTitle}
          </div>
          <div className="text-[12px] text-[#606060] dark:text-[#aaaaaa] font-mono-tabular">
            {formatRelDate(video.publishedAt)}
          </div>
        </div>
      </article>
    );
  }

  return (
    <article
      onClick={() => onWatch(video)}
      className="group flex flex-col cursor-pointer"
    >
      {thumbnail}

      <div className="mt-2.5 px-3 sm:px-0 flex gap-3 items-start">
        <button
          type="button"
          onClick={(e) => {
            if (!onSelectChannel) return;
            e.stopPropagation();
            onSelectChannel(video.channelId);
          }}
          className="shrink-0 mt-0.5 cursor-pointer rounded-full focus-visible:outline-2 focus-visible:outline-[#ff0033]"
          title={video.channelTitle}
        >
          <ChannelAvatar
            src={video.channelAvatarUrl}
            name={video.channelTitle}
            size="md"
          />
        </button>

        <div className="flex-1 min-w-0">
          <h3 className="text-[15px] leading-[1.35] font-semibold text-[#0f0f0f] dark:text-[#f1f1f1] line-clamp-2">
            {video.title}
          </h3>

          <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12.5px] sm:text-[13px] text-[#606060] dark:text-[#aaaaaa]">
            <button
              type="button"
              onClick={(e) => {
                if (!onSelectChannel) return;
                e.stopPropagation();
                onSelectChannel(video.channelId);
              }}
              className="hover:text-[#0f0f0f] dark:hover:text-[#f1f1f1] transition-colors truncate max-w-full cursor-pointer text-left"
            >
              {video.channelTitle}
            </button>
            {video.categoryName && (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate">{translateCategoryName(video.categoryName)}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap font-mono-tabular">
              {formatRelDate(video.publishedAt)}
            </span>
          </div>
        </div>
      </div>
    </article>
  );
}
