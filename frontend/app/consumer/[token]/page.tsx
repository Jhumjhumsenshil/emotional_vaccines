'use client';

import React, { useState, useEffect, useCallback, use, useRef } from 'react';
import api from '@/utils/api';
import { FALLBACK_RECIPIENT_VIDEOS } from '../../data/recipientVideos';
import elcLogo from '../../assets/elc-logo.png';
import '../../content-champion/styles/globals.css';
import logoImg from '../../assets/logo.png';
import Player from '@vimeo/player';

import {
  getLanguageUrl,
  LanguageModalVideo,
} from '../../content-champion/components/ChooseLanguageModal';

// ── TypeScript Interfaces ─────────────────────────────────────────────────
interface Champion {
  id: number;
  name: string;
  email: string;
  champion_token: string;
  initials?: string;
}

export interface VideoItem {
  id: string | number;
  title: string;
  category: string;
  rating?: number;
  languages?: string[];
  selected_language?: string;
  description?: string;
  thumbnail?: string;
  video_url?: string;
  streams?: Array<{
    language: string;
    stream_url?: string;
    url?: string;
    video_url?: string;
    thumbnail_url?: string;
  }>;
  [key: string]: any;
}

interface ConsumerPageProps {
  params: Promise<{ token: string }>;
}

// ── Star Rating ───────────────────────────────────────────────────────────
interface StarRatingProps {
  value: number;
  onChange?: (val: number) => void;
}

function StarRating({ value, onChange }: StarRatingProps) {
  const [hovered, setHovered] = useState<number | null>(null);
  const display = hovered ?? value;
  return (
    <div style={{ display: 'flex', gap: 2 }} onClick={(e) => e.stopPropagation()}>
      {[1, 2, 3, 4, 5].map((star) => (
        <svg
          key={star}
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill={star <= display ? '#f59e0b' : 'none'}
          stroke={star <= display ? '#f59e0b' : '#d1d5db'}
          strokeWidth="1.5"
          style={{ cursor: 'pointer', transition: 'fill 0.1s' }}
          onMouseEnter={() => setHovered(star)}
          onMouseLeave={() => setHovered(null)}
          onClick={(e) => {
            e.stopPropagation();
            onChange?.(star);
          }}
        >
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
        </svg>
      ))}
    </div>
  );
}

// ── Media URL Parser (preserves Vimeo unlisted ?h= hash) ──────────────────
function parseMediaUrl(rawUrl: string): {
  isDirectVideo: boolean;
  isVimeo: boolean;
  embedUrl: string;
} {
  if (!rawUrl) {
    return { isDirectVideo: true, isVimeo: false, embedUrl: '' };
  }

  const clean = rawUrl.trim();

  //console.log('url', clean);

  if (/\.(mp4|webm|ogg)(\?.*)?$/i.test(clean)) {
    return { isDirectVideo: true, isVimeo: false, embedUrl: clean };
  }

  // Matches:
  // - https://vimeo.com/123456789
  // - https://vimeo.com/123456789/abcdef1234
  // - https://player.vimeo.com/video/123456789?h=abcdef1234
  const vimeoMatch = clean.match(
    /vimeo\.com\/(?:video\/)?(\d+)(?:\/([a-zA-Z0-9]+))?/i
  );

   //console.log('url1', vimeoMatch);
  if (vimeoMatch?.[1]) {
    const videoId = vimeoMatch[1];
    const pathHash = vimeoMatch[2];
    let queryHash = '';

    try {
      const parsed = new URL(clean);
      queryHash = parsed.searchParams.get('h') || '';
    } catch {
      // Ignore partial URLs
    }

    const hash = pathHash || queryHash;
    const embedUrl = hash
      ? `https://player.vimeo.com/video/${videoId}?h=${hash}`
      : `https://player.vimeo.com/video/${videoId}`;


    //  const embedUrl = hash
    //    ? `https://vimeo.com/video/${videoId}?h=${hash}`
    //    : `https://vimeo.com/video/${videoId}`;

    //const embedUrl = vimeoMatch;


      // console.log('url3', embedUrl);

    return {
      isDirectVideo: false,
      isVimeo: true,
      embedUrl,
    };

   
  }

  return { isDirectVideo: false, isVimeo: false, embedUrl: clean };
}




// ── Main Page ─────────────────────────────────────────────────────────────
export default function ConsumerVideosPage({ params }: ConsumerPageProps) {
  const { token } = use(params);

  const [champion, setChampion] = useState<Champion | null>(null);
  const [videos, setVideos] = useState<VideoItem[]>(FALLBACK_RECIPIENT_VIDEOS);
  const [selectedVideoId, setSelectedVideoId] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedLanguage, setSelectedLanguage] = useState<'EN' | 'SP'>('EN');
  const [sortAlpha, setSortAlpha] = useState<boolean>(false);
  const [ratings, setRatings] = useState<Record<string, number>>({});
  const [langToggles, setLangToggles] = useState<Record<string, boolean>>({});

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const playerContainerRef = useRef<HTMLDivElement | null>(null);
  const vimeoPlayerRef = useRef<Player | null>(null);

 const vimeoIframeRef = useRef<HTMLIFrameElement | null>(null);

  type WatchEventType = 'play' | 'pause' | 'ended';

const lastWatchLogRef = useRef<{ key: string; at: number } | null>(null);

const [resumeFromSec, setResumeFromSec] = useState<number>(0);
const resumeFromSecRef = useRef<number>(0);
resumeFromSecRef.current = resumeFromSec;
const hasAppliedResumeRef = useRef<string | null>(null);



  const API_BASE_URL = (
    process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000'
  ).replace(/\/+$/, '');

  const getDefaultVideos = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/videos/default_video`, { cache: 'no-store' });
      if (!res.ok) return [];
      const videoList = await res.json();
      if (Array.isArray(videoList)) {
        return videoList
          .filter((v: any) => v.is_default)
          .map((v: any) => ({
            id: String(v.id),
            title: v.default_title,
            description: v.default_description,
            thumbnail: v.default_thumbnail_url,
            isDefault: v.is_default,
            category: v.categories?.[0]?.name || 'General',
            languages: v.streams?.map((s: any) => s.language) || ['EN'],
            streams: v.streams || [],
          }));
      }
      return [];
    } catch (err) {
      console.error('Failed to fetch default videos:', err);
      return [];
    }
  }, [API_BASE_URL]);

  const loadChampionAndVideos = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);

    try {
      const formattedToken = token.startsWith('CC-') ? token : `CC-${token}`;
      const champRes = await api.get(`${API_BASE_URL}/videos/champions/${formattedToken}`);
      const champData: Champion = champRes.data;
      setChampion(champData);

      const [defaultVideos, videosRes] = await Promise.all([
        getDefaultVideos(),
        api.get(`${API_BASE_URL}/videos/champions/${champData.id}/videos`),
      ]);

      const savedVideos: VideoItem[] = Array.isArray(videosRes.data) ? videosRes.data : [];
      const videoMap = new Map<string, VideoItem>();
      const initialRatings: Record<string, number> = {};

      defaultVideos.forEach((video) => {
        videoMap.set(String(video.id), video);
      });

      savedVideos.forEach((video: any) => {
        const key = String(video.id);
        const existing = videoMap.get(key);
        if (typeof video.rating === 'number' && video.rating > 0) {
          initialRatings[key] = video.rating;
        }
        videoMap.set(key, {
          ...existing,
          ...video,
          id: key,
          title: video.title || video.default_title || existing?.title || '',
          description: video.description || video.default_description || existing?.description || '',
          thumbnail: video.thumbnail || video.default_thumbnail_url || existing?.thumbnail || '',
          category: video.category || video.categories?.[0]?.name || existing?.category || 'General',
          streams:
            Array.isArray(video.streams) && video.streams.length > 0
              ? video.streams
              : existing?.streams || [],
        });
      });

      let mergedVideos = Array.from(videoMap.values());

      // Hydrate streams from /videos if any saved video didn't include streams
      const missingStreams = mergedVideos.some(
        (v) => !Array.isArray(v.streams) || v.streams.length === 0
      );
      if (missingStreams) {
        try {
          const catalogRes = await fetch(`${API_BASE_URL}/videos?limit=100&offset=0`);
          if (catalogRes.ok) {
            const catalogJson = await catalogRes.json();
            const catalogList = Array.isArray(catalogJson) ? catalogJson : catalogJson.videos || [];
            const streamsById = new Map<string, any[]>();
            catalogList.forEach((cv: any) => {
              if (Array.isArray(cv.streams) && cv.streams.length > 0) {
                streamsById.set(String(cv.id), cv.streams);
              }
            });

            mergedVideos = mergedVideos.map((v) => {
              const found = streamsById.get(String(v.id));
              return (!v.streams || v.streams.length === 0) && found
                ? { ...v, streams: found }
                : v;
            });
          }
        } catch (catalogErr) {
          console.error('Failed to hydrate video streams:', catalogErr);
        }
      }

      setRatings((prev) => ({ ...initialRatings, ...prev }));
      setVideos(mergedVideos);
      if (mergedVideos.length > 0) {
        setSelectedVideoId((prev) => prev || String(mergedVideos[0].id));
      }
    } catch (err: any) {
      console.error('Failed to load champion video list:', err);
      setError('Invalid or Expired Content Champion Link');
    } finally {
      setLoading(false);
    }
  }, [API_BASE_URL, getDefaultVideos, token]);

  const resolveVideoUrl = useCallback(
    (video: VideoItem | null): { url: string; lang: 'EN' | 'SP' } => {
      if (!video) return { url: '', lang: selectedLanguage };

      const modalVid = video as unknown as LanguageModalVideo;
      const fallbackLang: 'EN' | 'SP' = selectedLanguage === 'EN' ? 'SP' : 'EN';

      // Helper to extract URL directly from streams array if getLanguageUrl misses a field
      const findStreamUrl = (langCode: 'EN' | 'SP') => {
        const aliases = langCode === 'EN' ? ['EN', 'ENGLISH'] : ['SP', 'ES', 'SPANISH'];
        const match = video.streams?.find((s) =>
          aliases.includes((s.language || '').trim().toUpperCase())
        );
        return match?.stream_url || match?.video_url || match?.url || '';
      };

      const preferredUrl =
        getLanguageUrl(modalVid, selectedLanguage) || findStreamUrl(selectedLanguage);
      const fallbackUrl =
        getLanguageUrl(modalVid, fallbackLang) || findStreamUrl(fallbackLang);
      const directFallback =
        video.video_url ||
        video.videoUrl ||
        video.streams?.[0]?.stream_url ||
        video.streams?.[0]?.video_url ||
        video.streams?.[0]?.url ||
        '';

      return {
        url: preferredUrl || fallbackUrl || directFallback,
        lang: preferredUrl ? selectedLanguage : fallbackLang,
      };
    },
    [selectedLanguage]
  );


  

  const displayed = sortAlpha
    ? [...videos].sort((a, b) => (a.title || '').localeCompare(b.title || ''))
    : videos;

  const activeVideo =
    displayed.find((v) => String(v.id) === String(selectedVideoId)) ||
    displayed[0] ||
    null;

  const activeMedia = resolveVideoUrl(activeVideo);
  const mediaInfo = parseMediaUrl(activeMedia.url);

  const currentVideo = activeVideo
    ? {
        ...activeVideo,
        videoUrl: activeMedia.url,
        embedUrl: mediaInfo.embedUrl,
        isDirectVideo: mediaInfo.isDirectVideo,
        isVimeo: mediaInfo.isVimeo,
        resolvedLang: activeMedia.lang,
      }
    : null;


  const sendWatchLog = useCallback(
  async (
    eventType: WatchEventType,
    seconds = 0,
    videoOverride?: typeof currentVideo
  ) => {
    const targetVideo = videoOverride ?? currentVideo;
    if (!targetVideo || !champion?.id) return;

    const safeSeconds = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
    const dedupeKey = `${targetVideo.id}-${eventType}-${safeSeconds}`;
    const now = Date.now();

    // Prevent duplicate bursts within 400ms for the same event & second
    if (
      lastWatchLogRef.current &&
      lastWatchLogRef.current.key === dedupeKey &&
      now - lastWatchLogRef.current.at < 400
    ) {
      return;
    }
    lastWatchLogRef.current = { key: dedupeKey, at: now };

    try {
      await api.post(`${API_BASE_URL}/videos/watch-log`, {
        customer_id: champion.id,
        video_id: String(targetVideo.id),
        video_title: targetVideo.title || '',
        language: targetVideo.resolvedLang || selectedLanguage,
        event_type: eventType,
        position_seconds: safeSeconds,
        completed: eventType === 'ended',
      });
    } catch (err) {
      console.error(`Failed to send ${eventType} watch log:`, err);
    }
  },
  [API_BASE_URL, champion?.id, currentVideo, selectedLanguage]
);

  useEffect(() => {
    loadChampionAndVideos();
  }, [loadChampionAndVideos]);

  // Reload HTML5 <video> when a direct .mp4 URL changes
  useEffect(() => {
    if (currentVideo?.isDirectVideo && videoRef.current && currentVideo.embedUrl) {
      videoRef.current.load();
    }
  }, [currentVideo?.isDirectVideo, currentVideo?.embedUrl]);


  const currentVideoRef = useRef(currentVideo);
currentVideoRef.current = currentVideo;

  // Mount / destroy @vimeo/player SDK when a Vimeo URL is selected
  useEffect(() => {
    if (
      loading ||
      error ||
      !currentVideo?.isVimeo ||
      !currentVideo?.embedUrl ||
      !vimeoIframeRef.current
    ) {
      if (vimeoPlayerRef.current) {
        vimeoPlayerRef.current.destroy().catch(() => {});
        vimeoPlayerRef.current = null;
      }
      return;
    }

    let isCancelled = false;
    let isMounted = true;

    const player = new Player(vimeoIframeRef.current);
  vimeoPlayerRef.current = player;


  const applyVimeoResumeIfNeeded = async (player: Player) => {
  const targetSec = resumeFromSecRef.current;
  const vid = currentVideoRef.current;
  if (!vid || targetSec <= 2) return;

  const sessionKey = `${vid.id}-${vid.resolvedLang || selectedLanguage}`;
  if (hasAppliedResumeRef.current === sessionKey) return;

  hasAppliedResumeRef.current = sessionKey;
  try {
    await player.ready();
    await player.setCurrentTime(targetSec);
  } catch (err) {
    console.warn('Vimeo seek to saved position failed:', err);
  }
};


player.ready().then(() => {
  if (isMounted && resumeFromSecRef.current > 2) {
    applyVimeoResumeIfNeeded(player);
  }
}).catch(() => {});

      const handleVimeoPlay = async (data: { seconds?: number }) => {
        if (!isMounted) return;

          const vid = currentVideoRef.current;
          const sessionKey = `${vid?.id}-${vid?.resolvedLang || selectedLanguage}`;
          const targetSec = resumeFromSecRef.current;

          if (targetSec > 2 && hasAppliedResumeRef.current !== sessionKey) {
            hasAppliedResumeRef.current = sessionKey;
            try {
              await player.setCurrentTime(targetSec);
              sendWatchLog('play', targetSec, vid);
              return;
            } catch {
              // Fall through to normal play log if seek fails
            }
          }

          sendWatchLog('play', data?.seconds ?? 0, vid);
  };

  const handleVimeoPause = (data: { seconds?: number }) => {
    if (isMounted) sendWatchLog('pause', data?.seconds ?? 0, currentVideoRef.current);
  };

  const handleVimeoEnded = (data: { seconds?: number; duration?: number }) => {
    if (isMounted) {
      sendWatchLog('ended', data?.seconds ?? data?.duration ?? 0, currentVideoRef.current);
    }
  };

    // const initPlayer = async () => {
    //   if (vimeoPlayerRef.current) {
    //     await vimeoPlayerRef.current.destroy().catch(() => {});
    //     vimeoPlayerRef.current = null;
    //   }

    //   if (isCancelled || !playerContainerRef.current) return;

    //   try {
    //     const player = new Player(playerContainerRef.current, {
    //       url: currentVideo.embedUrl as any,
    //       responsive: true,
    //       playsinline: true,
    //     });

    //     vimeoPlayerRef.current = player;

    //     player.on('play', handleVimeoPlay);
    //     player.on('pause', handleVimeoPause);
    //     player.on('ended', handleVimeoEnded);
    //   } catch (playerErr) {
    //     console.error('Vimeo Player initialization failed:', playerErr);
    //   }
    // };

    // initPlayer();

  player.on('play', handleVimeoPlay);
  player.on('pause', handleVimeoPause);
  player.on('ended', handleVimeoEnded);

    return () => {
      isMounted = false;
    vimeoPlayerRef.current = null;
   try {
      player.off('play', handleVimeoPlay);
      player.off('pause', handleVimeoPause);
      player.off('ended', handleVimeoEnded);
    } catch {
      // Ignore listener cleanup errors if frame is already gone
    }

    // Let React unmount the keyed <iframe> cleanly rather than letting Vimeo remove React's node
    player.unload().catch(() => {});
  };
  }, [loading, error, currentVideo?.isVimeo, currentVideo?.embedUrl, sendWatchLog]);


  useEffect(() => {
  const numericVideoId = Number(currentVideo?.id);
  const customerId = champion?.id;
  if (!customerId || !Number.isFinite(numericVideoId)) {
    setResumeFromSec(0);
    return;
  }

  let cancelled = false;
  const lang = currentVideo?.resolvedLang || selectedLanguage;

  api
    .get(`${API_BASE_URL}/videos/watch-log`, {
      params: {
        customer_id: customerId,
        video_id: numericVideoId,
        language: lang,
      },
    })
    .then((res) => {
      if (cancelled) return;
      const savedSec = Number(res.data?.watch_time_seconds ?? 0);
      const isDone = Boolean(res.data?.completed);
      setResumeFromSec(!isDone && savedSec > 2 ? savedSec : 0);
      hasAppliedResumeRef.current = null;
    })
    .catch((err) => {
      console.warn('Could not load saved watch position:', err);
      if (!cancelled) setResumeFromSec(0);
    });

  return () => {
    cancelled = true;
  };
}, [champion?.id, currentVideo?.id, currentVideo?.resolvedLang, selectedLanguage]);

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '60vh', color: '#6b7280' }}>
        Loading videos...
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '60vh', fontWeight: 500, color: '#374151' }}>
        {error}
      </div>
    );
  }

  const getLangToggle = (videoId: string | number, lang: string): boolean => {
    const key = `${videoId}-${lang}`;
    if (key in langToggles) return langToggles[key];
    const vid = videos.find((v) => String(v.id) === String(videoId));
    return vid?.languages?.includes(lang) ?? false;
  };

  const toggleLang = (videoId: string | number, lang: string) => {
    const key = `${videoId}-${lang}`;
    setLangToggles((t) => ({ ...t, [key]: !getLangToggle(videoId, lang) }));
  };

  const championName = champion?.name || 'Content Champion';
  const initials =
    champion?.initials ||
    championName
      .split(' ')
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);

  const trackClick = (video: VideoItem, resolvedLang: 'EN' | 'SP') => {
    if (!champion?.id) return;
    api
      .post(`${API_BASE_URL}/videos/track-click`, {
        customer_id: champion.id,
        video_id: String(video.id),
        video_title: video.title || video.default_title || '',
        language: resolvedLang,
        count: 1,
      })
      .catch((err) => console.error('Failed to track video click:', err));
  };

  const handleSelectVideo = (video: VideoItem) => {
    setSelectedVideoId(String(video.id));
    const { url, lang } = resolveVideoUrl(video);
    if (url) {
      trackClick(video, lang);
    }
  };

  const handleRateVideo = async (videoId: string | number, val: number) => {
    const videoIdStr = String(videoId);
    const previousRating = ratings[videoIdStr];

    setRatings((prev) => ({ ...prev, [videoIdStr]: val }));

    if (!champion?.id) return;

    try {
      const vid = videos.find((v) => String(v.id) === videoIdStr);
      const selectedLang = getLangToggle(videoIdStr, 'SP') ? 'SP' : 'EN';

      const res = await fetch(
        `${API_BASE_URL}/videos/champions/${champion.id}/videos`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            video_id: Number(videoId),
            rating: val,
            selected_language: vid?.selected_language || selectedLang,
          }),
        }
      );

      if (!res.ok) {
        throw new Error(`Failed to save rating (${res.status})`);
      }
    } catch (err) {
      console.error('Error saving video rating:', err);
      setRatings((prev) => ({
        ...prev,
        [videoIdStr]: previousRating ?? 0,
      }));
    }
  };

  



  return (
    <div>
      {/* Header */}
      <header className="app-header">
        <div className="header-title-bar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <img
              src={(logoImg as any).src || logoImg}
              alt="Emotional Vaccines Logo"
              style={{ width: 38, height: 38, objectFit: 'contain', flexShrink: 0, display: 'block' }}
            />
            <div>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#4a4a4a', lineHeight: 1.2, letterSpacing: '-0.01em' }}>
                Emotional<br />
                Vaccines<sup style={{ fontSize: 9, verticalAlign: 'super', fontWeight: 500, color: '#9ca3af' }}>®</sup>
              </div>
              <div style={{ fontSize: 10, fontWeight: 400, color: '#9ca3af', letterSpacing: '0.01em', marginTop: 3 }}>
                Resiliency Education
              </div>
            </div>
          </div>

          <div className="header-title-left" style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <button className="hamburger-btn" aria-label="Open sidebar" type="button">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            </button>

            <h1 className="header-app-title">My Videos</h1>
          </div>

          {/* Partner Org Logo & User profile */}
          <div className="header-user-section">
            <div
              role="radiogroup"
              aria-label="Select video language"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 14, marginLeft: 25 }}
            >
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer', fontSize: 13, fontWeight: 500, color: '#374151' }}>
                <input
                  type="radio"
                  name="consumer-language"
                  value="EN"
                  checked={selectedLanguage === 'EN'}
                  onChange={() => setSelectedLanguage('EN')}
                  style={{ accentColor: '#f97316', cursor: 'pointer' }}
                />
                English
              </label>

              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer', fontSize: 13, fontWeight: 500, color: '#374151' }}>
                <input
                  type="radio"
                  name="consumer-language"
                  value="SP"
                  checked={selectedLanguage === 'SP'}
                  onChange={() => setSelectedLanguage('SP')}
                  style={{ accentColor: '#f97316', cursor: 'pointer' }}
                />
                Spanish
              </label>
            </div>

            <div className="header-org-badge" title="Early Learning Coalition of Marine County">
              <img
                src={(elcLogo as any).src || elcLogo}
                alt="Early Learning Coalition of Marine County"
                className="header-org-img"
              />
            </div>

            <div className="header-user-divider" />

            <div className="user-profile">
              <div className="user-info">
                <div className="user-name">Welcome {championName}</div>
                <div className="user-org">{champion?.email || 'Content Champion'}</div>
              </div>
              <div className="user-avatar" title={championName}>
                {initials}
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Video Table */}
      <div className="row g-4">
        <div className="col-12 col-xl-6">
          <aside className="playlist" aria-label="Video playlist">
            <div className="panel-heading">
              <h2>Video Library</h2>
              <p>Select a video to watch</p>
            </div>

            <div className="video-list-wrapper">
              <div className="video-list" id="videoList">
                {displayed.map((vid) => {
                  const isActive = String(vid.id) === String(activeVideo?.id);

                  return (
                    <div
                      key={vid.id}                      
                      role="button"
                      tabIndex={0}
                      className={`video-item${isActive ? ' active' : ''}`}
                      aria-pressed={isActive}
                      onClick={() => handleSelectVideo(vid)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleSelectVideo(vid);
                        }
                      }}
                    >
                      <span
                        className="thumbnail"
                        style={
                          vid.thumbnail
                            ? {
                                backgroundImage: `linear-gradient(rgba(0, 0, 0, 0.35), rgba(0, 0, 0, 0.35)), url("${vid.thumbnail}")`,
                                backgroundSize: 'cover',
                                backgroundPosition: 'center',
                              }
                            : undefined
                        }
                      >
                        <span className="play-icon" />
                      </span>

                      <span className="video-info">
                        <strong>{vid.title}</strong>
                        <small>{vid.category}</small>
                      </span>

                      <span className="video-meta">
                        <StarRating
                          value={ratings[String(vid.id)] ?? vid.rating ?? 0}
                          onChange={(val) => handleRateVideo(vid.id, val)}
                        />
                        <span
                          role="button"
                          tabIndex={0}
                          className={`language-check${
                            getLangToggle(vid.id, 'English') || getLangToggle(vid.id, 'EN') ? '' : ' unchecked'
                          }`}
                          title="English"
                          aria-label="Toggle English"
                          aria-pressed={getLangToggle(vid.id, 'English') || getLangToggle(vid.id, 'EN')}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleLang(vid.id, 'EN');
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              e.stopPropagation();
                              toggleLang(vid.id, 'EN');
                            }
                          }}
                        >
                          ☑
                        </span>

                        <span
                          role="button"
                          tabIndex={0}
                          className={`language-check${
                            getLangToggle(vid.id, 'Spanish') || getLangToggle(vid.id, 'SP') ? '' : ' unchecked'
                          }`}
                          title="Spanish"
                          aria-label="Toggle Spanish"
                          aria-pressed={getLangToggle(vid.id, 'Spanish') || getLangToggle(vid.id, 'SP')}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleLang(vid.id, 'SP');
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              e.stopPropagation();
                              toggleLang(vid.id, 'SP');
                            }
                          }}
                        >
                          ☑
                        </span>
                      </span>

                      <span className="video-description">
                        {vid.description}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </aside>
        </div>

        <div className="col-12 col-xl-6">
          <section className="player-panel" aria-label="Selected video">
            <div className="player-header">
              <div>
                <h1 id="currentTitle">{currentVideo?.title || 'Select a video'}</h1>
                <p id="currentCategory">{currentVideo?.category || 'General'}</p>
              </div>

              <span className="now-playing">NOW PLAYING</span>
            </div>

            <div className="video-wrap">
            {!currentVideo?.embedUrl ? (
              <div style={{ padding: 48, textAlign: 'center', color: '#9ca3af' }}>
                No playable stream URL available for this video.
              </div>
            ) : currentVideo.isVimeo ? (
              <iframe
                ref={vimeoIframeRef}
                key={currentVideo.embedUrl}
                src={currentVideo.embedUrl}
                title={currentVideo.title || 'Selected Video'}
                referrerPolicy="strict-origin-when-cross-origin"
                style={{ width: '100%', aspectRatio: '16 / 9', border: 0, display: 'block' }}
                allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
                allowFullScreen
              />
            ) : currentVideo.isDirectVideo ? (
              <video
                ref={videoRef}
                id="mainVideo"
                key={currentVideo.embedUrl}
                controls
                playsInline
                preload="metadata"
                poster={currentVideo.thumbnail}
               // onPlay={(e) => sendWatchLog('play', e.currentTarget.currentTime, currentVideo)}
               onLoadedMetadata={(e) => {
                const el = e.currentTarget;
                const targetSec = resumeFromSecRef.current;
                const sessionKey = `${currentVideo.id}-${currentVideo.resolvedLang || selectedLanguage}`;
                if (targetSec > 2 && hasAppliedResumeRef.current !== sessionKey && el.duration > targetSec) {
                  hasAppliedResumeRef.current = sessionKey;
                  el.currentTime = targetSec;
                }
              }}
               onPlay={(e) => {
                  const el = e.currentTarget;
                  const sessionKey = `${currentVideo.id}-${currentVideo.resolvedLang || selectedLanguage}`;
                  if (resumeFromSec > 2 && hasAppliedResumeRef.current !== sessionKey) {
                    hasAppliedResumeRef.current = sessionKey;
                    el.currentTime = resumeFromSec;
                  }
                  sendWatchLog('play', el.currentTime, currentVideo);
                }}
                onPause={(e) => sendWatchLog('pause', e.currentTarget.currentTime, currentVideo)}
                onEnded={(e) => sendWatchLog('ended', e.currentTarget.currentTime, currentVideo)}
              >
                <source src={currentVideo.embedUrl} type="video/mp4" />
                Your browser does not support HTML video.
              </video>
            ) : (
              <iframe
                ref={vimeoIframeRef}
                key={currentVideo.embedUrl}
                src={currentVideo.embedUrl}
                title={currentVideo.title || 'Selected Video'}
                referrerPolicy="strict-origin-when-cross-origin"
                style={{ width: '100%', aspectRatio: '16 / 9', border: 0, display: 'block' }}
                allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
              />
            )}
          </div>

            <div className="video-description">
              <h3>About this video</h3>
              <p id="currentDescription">
                {currentVideo?.description || 'No description available.'}
              </p>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}