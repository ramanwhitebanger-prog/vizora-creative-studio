import React, { useState, useRef, useEffect } from 'react';
import {
  RotateCw,
  FlipHorizontal,
  FlipVertical,
  Download,
  Save,
  Undo2,
  Redo2,
  Sliders,
  Type,
  Square,
  Circle,
  Scissors,
  Check,
  Plus,
  Trash2,
  Image as ImageIcon,
} from 'lucide-react';
import { PhotoAdjustments, PhotoLayer, PhotoProject } from '../../types';
import { SAMPLE_MEDIA } from '../../lib/constants';
import { useVizoraStore } from '../../lib/store';

interface PhotoEditorProps {
  initialProject?: PhotoProject | null;
  initialImageUrl?: string | null;
}

const DEFAULT_ADJUSTMENTS: PhotoAdjustments = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  blur: 0,
  sepia: 0,
  invert: 0,
  hueRotate: 0,
  rotation: 0,
  flipH: false,
  flipV: false,
};

export const PhotoEditor: React.FC<PhotoEditorProps> = ({
  initialProject,
  initialImageUrl,
}) => {
  const { user, store } = useVizoraStore();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageObjRef = useRef<HTMLImageElement | null>(null);

  const [projectId, setProjectId] = useState<string>(
    initialProject?.id || `proj_photo_${Date.now()}`
  );
  const [imageUrl, setImageUrl] = useState<string>(
    initialImageUrl || initialProject?.data?.imageUrl || SAMPLE_MEDIA.samplePhoto
  );
  const [projectTitle, setProjectTitle] = useState(
    initialProject?.title || 'Studio Photo Retouch'
  );
  const [adjustments, setAdjustments] = useState<PhotoAdjustments>(
    initialProject?.data?.adjustments || DEFAULT_ADJUSTMENTS
  );
  const [filterPreset, setFilterPreset] = useState<string>(
    initialProject?.data?.filter || 'normal'
  );
  const [layers, setLayers] = useState<PhotoLayer[]>(
    initialProject?.data?.layers || [
      {
        id: 'layer_1',
        type: 'text',
        content: 'VIZORA EDIT',
        x: 540,
        y: 120,
        size: 32,
        color: '#ffffff',
      },
    ]
  );
  const [newText, setNewText] = useState('');
  const [notification, setNotification] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  const [history, setHistory] = useState<PhotoAdjustments[]>([
    initialProject?.data?.adjustments || DEFAULT_ADJUSTMENTS,
  ]);
  const [historyIdx, setHistoryIdx] = useState(0);

  useEffect(() => {
    if (initialProject && initialProject.type === 'photo') {
      setProjectId(initialProject.id);
      setProjectTitle(initialProject.title);
      setImageUrl(initialProject.data.imageUrl);
      setAdjustments(initialProject.data.adjustments);
      setFilterPreset(initialProject.data.filter);
      setLayers(initialProject.data.layers || []);
      setHistory([initialProject.data.adjustments]);
      setHistoryIdx(0);
    }
  }, [initialProject]);

  useEffect(() => {
    if (initialImageUrl) {
      setImageUrl(initialImageUrl);
    }
  }, [initialImageUrl]);

  useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = imageUrl;
    img.onload = () => {
      imageObjRef.current = img;
      renderCanvas();
    };
  }, [imageUrl]);

  useEffect(() => {
    if (imageObjRef.current) {
      renderCanvas();
    }
  }, [adjustments, filterPreset, layers]);

  const updateAdjustment = (field: keyof PhotoAdjustments, val: any) => {
    const updated = { ...adjustments, [field]: val };
    setAdjustments(updated);

    const newHist = history.slice(0, historyIdx + 1);
    newHist.push(updated);
    setHistory(newHist);
    setHistoryIdx(newHist.length - 1);
  };

  const handleUndo = () => {
    if (historyIdx > 0) {
      const prev = history[historyIdx - 1];
      setHistoryIdx(historyIdx - 1);
      setAdjustments(prev);
    }
  };

  const handleRedo = () => {
    if (historyIdx < history.length - 1) {
      const next = history[historyIdx + 1];
      setHistoryIdx(historyIdx + 1);
      setAdjustments(next);
    }
  };

  const renderCanvas = () => {
    const canvas = canvasRef.current;
    const img = imageObjRef.current;
    if (!canvas || !img) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = img.naturalWidth || 1080;
    canvas.height = img.naturalHeight || 720;

    ctx.save();
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.translate(canvas.width / 2, canvas.height / 2);
    if (adjustments.rotation) {
      ctx.rotate((adjustments.rotation * Math.PI) / 180);
    }
    ctx.scale(adjustments.flipH ? -1 : 1, adjustments.flipV ? -1 : 1);
    ctx.translate(-canvas.width / 2, -canvas.height / 2);

    let filterString = `brightness(${100 + adjustments.brightness}%) contrast(${
      100 + adjustments.contrast
    }%) saturate(${100 + adjustments.saturation}%) hue-rotate(${
      adjustments.hueRotate
    }deg) sepia(${adjustments.sepia}%) invert(${adjustments.invert}%) blur(${
      adjustments.blur
    }px)`;

    if (filterPreset === 'vibrant') {
      filterString += ' saturate(150%) contrast(115%)';
    } else if (filterPreset === 'mono') {
      filterString += ' grayscale(100%) contrast(130%)';
    } else if (filterPreset === 'vintage') {
      filterString += ' sepia(60%) contrast(90%) brightness(105%)';
    } else if (filterPreset === 'warm') {
      filterString += ' sepia(30%) saturate(140%)';
    } else if (filterPreset === 'drama') {
      filterString += ' contrast(160%) brightness(90%) saturate(120%)';
    }

    ctx.filter = filterString;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    ctx.filter = 'none';

    layers.forEach((layer) => {
      ctx.save();
      if (layer.type === 'text') {
        ctx.font = `bold ${layer.size * 1.5}px sans-serif`;
        ctx.fillStyle = layer.color;
        ctx.textAlign = 'center';
        ctx.shadowColor = 'rgba(0,0,0,0.7)';
        ctx.shadowBlur = 8;
        ctx.fillText(layer.content, layer.x, layer.y);
      } else if (layer.type === 'shape') {
        ctx.fillStyle = layer.color;
        if (layer.content === 'rect') {
          ctx.fillRect(layer.x - layer.size, layer.y - layer.size / 2, layer.size * 2, layer.size);
        } else if (layer.content === 'circle') {
          ctx.beginPath();
          ctx.arc(layer.x, layer.y, layer.size, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    });

    ctx.restore();
  };

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result) {
        setImageUrl(String(reader.result));
        setNotification(`Loaded ${file.name}!`);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAddText = () => {
    if (!newText.trim()) return;
    const layer: PhotoLayer = {
      id: `layer_${Date.now()}`,
      type: 'text',
      content: newText.trim(),
      x: (canvasRef.current?.width || 800) / 2,
      y: (canvasRef.current?.height || 600) / 2,
      size: 28,
      color: '#ffffff',
    };
    setLayers((prev) => [...prev, layer]);
    setNewText('');
    setNotification('Text layer added to canvas!');
  };

  const handleAddShape = (shapeType: 'rect' | 'circle') => {
    const layer: PhotoLayer = {
      id: `layer_${Date.now()}`,
      type: 'shape',
      content: shapeType,
      x: (canvasRef.current?.width || 800) / 2,
      y: (canvasRef.current?.height || 600) / 2,
      size: 60,
      color: '#3b82f6',
    };
    setLayers((prev) => [...prev, layer]);
    setNotification(`Added ${shapeType} shape layer!`);
  };

  const handleRemoveBackground = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    setIsProcessing(true);
    setNotification('Extracting subject & removing background...');

    setTimeout(() => {
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const data = imgData.data;

      const r0 = data[0];
      const g0 = data[1];
      const b0 = data[2];
      const tolerance = 45;

      for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const dist = Math.sqrt((r - r0) ** 2 + (g - g0) ** 2 + (b - b0) ** 2);

        if (dist < tolerance) {
          data[i + 3] = 0;
        } else if (dist < tolerance + 15) {
          data[i + 3] = Math.round(((dist - tolerance) / 15) * 255);
        }
      }

      ctx.putImageData(imgData, 0, 0);
      setIsProcessing(false);
      setNotification('Background removed! Transparent PNG ready.');
    }, 300);
  };

  const handleExport = (format: 'png' | 'jpeg' | 'webp') => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const mime = format === 'png' ? 'image/png' : format === 'webp' ? 'image/webp' : 'image/jpeg';
    const quality = format === 'jpeg' ? 0.95 : undefined;

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const downloadUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = downloadUrl;
        a.download = `${projectTitle.toLowerCase().replace(/\s+/g, '_')}_retouched.${format}`;
        a.click();

        store.addExport({
          id: `exp_${Date.now()}`,
          userId: user.id,
          projectId,
          title: `${projectTitle} (${format.toUpperCase()})`,
          fileFormat: format.toUpperCase(),
          fileSizeMB: Math.round((blob.size / (1024 * 1024)) * 10) / 10 || 1.5,
          downloadUrl,
          projectType: 'photo',
          exportedAt: new Date().toISOString(),
        });

        store.addGenerationHistory({
          id: `gen_${Date.now()}`,
          userId: user.id,
          projectId,
          projectName: projectTitle,
          projectType: 'image',
          toolId: 'photo_editor',
          toolName: 'Photo Editor Export',
          prompt: `Exported ${format.toUpperCase()} (${filterPreset})`,
          previewUrl: downloadUrl,
          status: 'completed',
          usedCredits: 0,
          createdAt: new Date().toISOString(),
        });

        setNotification(`Downloaded ${format.toUpperCase()} photo!`);
      },
      mime,
      quality
    );
  };

  const handleSaveProject = () => {
    const thumb = canvasRef.current?.toDataURL('image/jpeg', 0.7) || imageUrl;
    const proj: PhotoProject = {
      id: projectId,
      userId: user.id,
      title: projectTitle || 'Untitled Photo',
      type: 'photo',
      thumbnailUrl: thumb,
      createdAt: initialProject?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      sizeMB: 3.8,
      isDraft: false,
      data: {
        imageUrl,
        adjustments,
        filter: filterPreset,
        layers,
        width: canvasRef.current?.width || 800,
        height: canvasRef.current?.height || 600,
      },
    };
    store.saveProject(proj);
    setNotification('Photo project saved to your Customer Dashboard!');
  };

  return (
    <div className="bg-slate-50 min-h-screen py-6 px-4 sm:px-6 lg:px-8">
      {notification && (
        <div className="fixed top-20 right-6 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-xl text-xs font-semibold flex items-center gap-2 border border-slate-700">
          <Check className="w-4 h-4 text-emerald-400" />
          <span>{notification}</span>
        </div>
      )}

      <div className="max-w-7xl mx-auto mb-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 bg-white p-4 rounded-2xl shadow-xs border border-slate-200">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-purple-600 text-white flex items-center justify-center shadow-md shadow-purple-500/20">
            <ImageIcon className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={projectTitle}
                onChange={(e) => setProjectTitle(e.target.value)}
                className="font-extrabold text-slate-900 text-base sm:text-lg border-b border-transparent hover:border-slate-300 focus:border-purple-500 focus:outline-none"
              />
              <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 border border-purple-200">
                RAW / WebP / PNG
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Curves, color grading, background removal, shapes, and undo/redo
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap justify-end">
          <div className="flex items-center border border-slate-200 rounded-xl overflow-hidden bg-slate-50">
            <button
              onClick={handleUndo}
              disabled={historyIdx <= 0}
              className="p-2 text-slate-600 hover:bg-slate-200 disabled:opacity-40"
              title="Undo"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              onClick={handleRedo}
              disabled={historyIdx >= history.length - 1}
              className="p-2 text-slate-600 hover:bg-slate-200 disabled:opacity-40"
              title="Redo"
            >
              <Redo2 className="w-4 h-4" />
            </button>
          </div>

          <button
            onClick={handleSaveProject}
            className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5"
          >
            <Save className="w-4 h-4 text-slate-600" />
            Save Project
          </button>

          <div className="flex items-center gap-1">
            <button
              onClick={() => handleExport('png')}
              className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              PNG
            </button>
            <button
              onClick={() => handleExport('jpeg')}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold"
            >
              JPG
            </button>
            <button
              onClick={() => handleExport('webp')}
              className="px-3 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold"
            >
              WebP
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          <div className="bg-slate-900 rounded-2xl p-6 min-h-[500px] flex items-center justify-center relative shadow-xl border border-slate-800 overflow-hidden">
            <div
              className="p-1 rounded-xl shadow-2xl max-w-full max-h-[560px] overflow-auto flex items-center justify-center"
              style={{
                backgroundImage:
                  'radial-gradient(#334155 1px, transparent 1px), radial-gradient(#334155 1px, #1e293b 1px)',
                backgroundSize: '20px 20px',
              }}
            >
              <canvas
                ref={canvasRef}
                className="max-h-[500px] max-w-full object-contain rounded-lg shadow-2xl"
              />
            </div>

            <div className="absolute top-4 right-4 flex items-center gap-1.5 bg-slate-800/90 backdrop-blur-md px-3 py-1.5 rounded-xl border border-slate-700 text-white text-xs shadow-md">
              <button
                onClick={() =>
                  updateAdjustment('rotation', ((adjustments.rotation + 90) % 360) as any)
                }
                className="p-1.5 hover:text-blue-400"
                title="Rotate 90°"
              >
                <RotateCw className="w-4 h-4" />
              </button>
              <button
                onClick={() => updateAdjustment('flipH', !adjustments.flipH)}
                className="p-1.5 hover:text-blue-400"
                title="Flip Horizontal"
              >
                <FlipHorizontal className="w-4 h-4" />
              </button>
              <button
                onClick={() => updateAdjustment('flipV', !adjustments.flipV)}
                className="p-1.5 hover:text-blue-400"
                title="Flip Vertical"
              >
                <FlipVertical className="w-4 h-4" />
              </button>
              <div className="w-[1px] h-4 bg-slate-700 mx-1" />
              <button
                onClick={handleRemoveBackground}
                disabled={isProcessing}
                className="p-1.5 text-purple-300 hover:text-purple-100 flex items-center gap-1 font-bold text-[11px]"
                title="Smart Background Remover"
              >
                <Scissors className="w-4 h-4" />
                Remove BG
              </button>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200">
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-2.5">
              Preset Photo Grades
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
              {[
                { id: 'normal', label: 'Original' },
                { id: 'vibrant', label: 'Vibrant' },
                { id: 'mono', label: 'B&W Mono' },
                { id: 'vintage', label: 'Retro' },
                { id: 'warm', label: 'Golden Warm' },
                { id: 'drama', label: 'Dramatic' },
              ].map((p) => (
                <button
                  key={p.id}
                  onClick={() => setFilterPreset(p.id)}
                  className={`py-2 px-2.5 rounded-xl text-xs font-semibold border transition-all ${
                    filterPreset === p.id
                      ? 'border-purple-600 bg-purple-50 text-purple-700 font-bold ring-1 ring-purple-500'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200">
            <label className="w-full py-2.5 px-3 rounded-xl border border-dashed border-slate-300 hover:border-purple-500 bg-purple-50/50 text-purple-700 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors">
              <Plus className="w-4 h-4 text-purple-600" />
              Upload Image (JPG, PNG, WebP)
              <input type="file" accept="image/*" onChange={handleUpload} className="hidden" />
            </label>
          </div>

          <div className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                <Sliders className="w-4 h-4 text-blue-600" />
                Color & Tone Adjustments
              </h4>
              <button
                onClick={() => setAdjustments(DEFAULT_ADJUSTMENTS)}
                className="text-[10px] text-slate-400 hover:text-slate-700 font-bold uppercase"
              >
                Reset
              </button>
            </div>

            {[
              { key: 'brightness', label: 'Brightness', min: -100, max: 100, suffix: '' },
              { key: 'contrast', label: 'Contrast', min: -100, max: 100, suffix: '' },
              { key: 'saturation', label: 'Saturation', min: -100, max: 100, suffix: '' },
              { key: 'blur', label: 'Blur', min: 0, max: 20, suffix: 'px' },
              { key: 'sepia', label: 'Sepia', min: 0, max: 100, suffix: '%' },
              { key: 'hueRotate', label: 'Hue Rotate', min: 0, max: 360, suffix: '°' },
            ].map((slider) => (
              <div key={slider.key} className="space-y-1">
                <div className="flex justify-between text-xs text-slate-600">
                  <span>{slider.label}</span>
                  <span className="font-mono tabular-nums">
                    {(adjustments as any)[slider.key]}
                    {slider.suffix}
                  </span>
                </div>
                <input
                  type="range"
                  min={slider.min}
                  max={slider.max}
                  value={(adjustments as any)[slider.key]}
                  onChange={(e) =>
                    updateAdjustment(slider.key as keyof PhotoAdjustments, parseInt(e.target.value))
                  }
                  className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                />
              </div>
            ))}
          </div>

          <div className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200 space-y-3">
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
              <Type className="w-4 h-4 text-purple-600" />
              Add Text & Shape Overlays
            </h4>

            <div className="flex gap-2">
              <input
                type="text"
                value={newText}
                onChange={(e) => setNewText(e.target.value)}
                placeholder="Custom watermark or title"
                className="flex-1 px-3 py-1.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500"
              />
              <button
                onClick={handleAddText}
                className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-xs"
              >
                Add Text
              </button>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                onClick={() => handleAddShape('rect')}
                className="flex-1 py-1.5 px-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Square className="w-3.5 h-3.5" />
                Add Box
              </button>
              <button
                onClick={() => handleAddShape('circle')}
                className="flex-1 py-1.5 px-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Circle className="w-3.5 h-3.5" />
                Add Circle
              </button>
            </div>

            {layers.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-slate-100">
                <p className="text-[10px] text-slate-400 font-bold uppercase">Active Layers</p>
                {layers.map((l) => (
                  <div
                    key={l.id}
                    className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-50 text-xs text-slate-700 border border-slate-200"
                  >
                    <span className="truncate max-w-[150px] font-medium">
                      {l.type === 'text' ? `Text: "${l.content}"` : `Shape: ${l.content}`}
                    </span>
                    <button
                      onClick={() => setLayers(layers.filter((layer) => layer.id !== l.id))}
                      className="text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
