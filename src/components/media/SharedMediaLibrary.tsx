import React, { useMemo, useState } from 'react';
import {
  Download,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Music,
  Palette,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Video,
} from 'lucide-react';
import { useVizoraStore } from '../../lib/store';
import { SharedMediaItem, SharedMediaType } from '../../types';
import { getStorageDownloadUrl, isSupabaseConfigured } from '../../lib/supabaseClient';
import { isUuid, uploadAndRegisterMediaFile } from '../../lib/supabaseData';

interface SharedMediaLibraryProps {
  onNavigate?: (tab: string) => void;
  onOpenInPhotoEditor?: (imageUrl: string, title?: string) => void;
}

const FILTER_TABS: Array<{ id: SharedMediaType | 'all'; label: string }> = [
  { id: 'all', label: 'All Assets' },
  { id: 'image', label: 'Images' },
  { id: 'video', label: 'Videos' },
  { id: 'audio', label: 'Audio & Voice' },
  { id: 'design', label: 'Designs' },
  { id: 'template', label: 'Templates' },
  { id: 'export', label: 'Exports' },
];

export const SharedMediaLibrary: React.FC<SharedMediaLibraryProps> = ({
  onNavigate,
  onOpenInPhotoEditor,
}) => {
  const { user, store } = useVizoraStore();
  const [filter, setFilter] = useState<SharedMediaType | 'all'>('all');
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState('');
  const [errorNotice, setErrorNotice] = useState('');
  const [uploading, setUploading] = useState(false);

  const items = store.getMediaLibrary(filter);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (it) =>
        it.title.toLowerCase().includes(q) ||
        it.sourceStudio.toLowerCase().includes(q) ||
        (it.tags || []).some((t) => t.toLowerCase().includes(q))
    );
  }, [items, search]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0 || uploading) return;

    setErrorNotice('');
    setNotice('');
    setUploading(true);
    const useCloudStorage = isSupabaseConfigured() && isUuid(user.id);
    let uploadedCount = 0;

    try {
      for (const file of Array.from(files)) {
        let mediaType: SharedMediaType = 'image';
        let folder: 'images' | 'videos' | 'audio' | 'uploads' = 'images';
        if (file.type.startsWith('video/')) {
          mediaType = 'video';
          folder = 'videos';
        } else if (file.type.startsWith('audio/')) {
          mediaType = 'audio';
          folder = 'audio';
        }

        const ext = file.name.split('.').pop()?.toLowerCase() || mediaType;
        let finalUrl = '';
        let storagePath: string | undefined;

        if (useCloudStorage) {
          const cloudRes = await uploadAndRegisterMediaFile({
            userId: user.id,
            file,
            fileName: file.name,
            folder,
            fileType: mediaType === 'video' ? 'video' : mediaType === 'audio' ? 'audio' : 'image',
          });
          if (cloudRes.error || !cloudRes.record) {
            setErrorNotice(cloudRes.error || `Failed to upload ${file.name} to Supabase Storage.`);
            continue;
          }
          store.addMediaFile(cloudRes.record);
          finalUrl = cloudRes.record.publicUrl;
          storagePath = cloudRes.record.storagePath;
        } else {
          finalUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('Read error'));
            reader.readAsDataURL(file);
          }).catch(() => '');
        }

        if (!finalUrl) continue;

        store.addMediaItem({
          title: file.name.replace(/\.[^.]+$/, ''),
          mediaType,
          sourceStudio: 'upload',
          fileFormat: ext,
          url: finalUrl,
          thumbnailUrl: mediaType === 'image' ? finalUrl : undefined,
          storagePath,
          sizeMB: Math.max(0.1, Number((file.size / (1024 * 1024)).toFixed(2))),
          tags: ['upload', mediaType],
        });
        uploadedCount++;
      }

      if (uploadedCount > 0) {
        setNotice(
          useCloudStorage
            ? `${uploadedCount} file(s) uploaded to Supabase Storage & Shared Media Library.`
            : 'Media uploaded to Shared Media Library (accessible across Design, Video, Photo & Voice studios).'
        );
      }
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleOpenInDesign = (item: SharedMediaItem) => {
    store.setStudioHandoff({
      targetStudio: 'design',
      kind: 'image',
      title: item.title,
      url: item.url,
      thumbnailUrl: item.thumbnailUrl,
    });
    onNavigate?.('design-studio');
  };

  const handleSendToVideo = (item: SharedMediaItem) => {
    const kind =
      item.mediaType === 'audio' ? 'audio' : item.mediaType === 'video' ? 'video' : 'image';
    store.setStudioHandoff({
      targetStudio: 'video',
      kind,
      title: item.title,
      url: item.url,
      thumbnailUrl: item.thumbnailUrl,
      meta: item.mediaType === 'audio' ? { trackKind: 'music' } : undefined,
    });
    onNavigate?.('video-editor');
  };

  const handleDownload = async (item: SharedMediaItem) => {
    let downloadHref = item.url;
    if (item.storagePath && isSupabaseConfigured()) {
      const signed = await getStorageDownloadUrl(item.storagePath);
      if (signed) downloadHref = signed;
    }
    const a = document.createElement('a');
    a.href = downloadHref;
    a.target = '_blank';
    a.rel = 'noreferrer';
    a.download = `${item.title.replace(/\s+/g, '-')}.${item.fileFormat || 'png'}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4 sm:px-6">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-blue-600 to-purple-600 text-white flex items-center justify-center shadow-lg shadow-blue-500/20">
              <FolderOpen className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-slate-900">Shared Media Library</h1>
              <p className="text-xs text-slate-500">
                Unified asset hub — upload once and open directly inside Design Studio, Video Studio, or Photo Editor
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-blue-600 to-purple-600 text-white text-xs font-bold cursor-pointer shadow-md hover:opacity-95">
              <Upload className="w-4 h-4" />
              {uploading ? 'Uploading...' : 'Upload Media'}
              <input
                type="file"
                multiple
                disabled={uploading}
                accept="image/*,video/*,audio/*"
                className="hidden"
                onChange={handleUpload}
              />
            </label>
          </div>
        </div>

        {notice && (
          <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold">
            {notice}
          </div>
        )}
        {errorNotice && (
          <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
            {errorNotice}
          </div>
        )}

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {FILTER_TABS.map((t) => (
              <button
                key={t.id}
                onClick={() => setFilter(t.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${
                  filter === t.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search assets, studios, tags..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="bg-white rounded-3xl border border-slate-200 p-14 text-center space-y-3">
            <Layers className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="text-sm font-bold text-slate-700">No media assets in this view yet</p>
            <p className="text-xs text-slate-500">
              Upload photos, videos, or audio files, or generate assets in any Vizora studio.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {filtered.map((item) => (
              <div
                key={item.id}
                className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-sm flex flex-col justify-between"
              >
                <div className="h-44 bg-slate-900 relative flex items-center justify-center overflow-hidden">
                  {item.mediaType === 'video' ? (
                    <video src={item.url} className="w-full h-full object-cover" controls />
                  ) : item.mediaType === 'audio' ? (
                    <div className="w-full h-full bg-gradient-to-br from-slate-900 to-indigo-950 p-4 flex flex-col items-center justify-center gap-3">
                      <Music className="w-8 h-8 text-purple-300" />
                      <audio controls src={item.url} className="w-full h-9" />
                    </div>
                  ) : (
                    <img
                      src={item.thumbnailUrl || item.url}
                      alt={item.title}
                      className="w-full h-full object-cover"
                    />
                  )}
                  <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-slate-900/80 text-white text-[10px] font-bold uppercase">
                    {item.mediaType} • {item.fileFormat}
                  </span>
                </div>

                <div className="p-4 space-y-3">
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900 truncate">{item.title}</h3>
                    <p className="text-[11px] text-slate-400">
                      From {item.sourceStudio} • {item.sizeMB} MB
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {(item.mediaType === 'image' || item.mediaType === 'design' || item.mediaType === 'export') && (
                      <button
                        onClick={() => handleOpenInDesign(item)}
                        className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-xl bg-blue-50 text-blue-700 text-[11px] font-bold hover:bg-blue-100"
                      >
                        <Palette className="w-3.5 h-3.5" /> Design Studio
                      </button>
                    )}

                    <button
                      onClick={() => handleSendToVideo(item)}
                      className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-xl bg-purple-50 text-purple-700 text-[11px] font-bold hover:bg-purple-100"
                    >
                      <Film className="w-3.5 h-3.5" /> Video Studio
                    </button>

                    {(item.mediaType === 'image' || item.mediaType === 'design') && onOpenInPhotoEditor && (
                      <button
                        onClick={() => onOpenInPhotoEditor(item.url, item.title)}
                        className="w-full inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-xl bg-slate-100 text-slate-700 text-[11px] font-bold hover:bg-slate-200"
                      >
                        <ImageIcon className="w-3.5 h-3.5" /> Edit in Photo Studio
                      </button>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    <button
                      onClick={() => handleDownload(item)}
                      className="inline-flex items-center gap-1 text-xs font-bold text-slate-600 hover:text-slate-900"
                    >
                      <Download className="w-3.5 h-3.5" /> Download
                    </button>
                    <button
                      onClick={() => store.deleteMediaItem(item.id)}
                      className="inline-flex items-center gap-1 text-xs font-bold text-red-500 hover:text-red-700"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Remove
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
