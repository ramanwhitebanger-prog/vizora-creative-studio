import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Brush,
  Check,
  Circle,
  Crop,
  Download,
  Eraser,
  Eye,
  EyeOff,
  FlipHorizontal,
  FlipVertical,
  Image as ImageIcon,
  Layers,
  Loader2,
  Maximize2,
  MousePointer,
  Plus,
  Redo2,
  RotateCw,
  Save,
  Scissors,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Type,
  Undo2,
  Wand2,
} from 'lucide-react';
import { PhotoAdjustments, PhotoLayer, PhotoProject } from '../../types';
import { SAMPLE_MEDIA } from '../../lib/constants';
import {
  generateRequestId,
  getAdminAuthToken,
  getRequestAuthHeaders,
  useVizoraStore,
} from '../../lib/store';
import { safeFetchJson } from '../../lib/http';

interface PhotoEditorProps {
  initialProject?: PhotoProject | null;
  initialImageUrl?: string | null;
}

type ToolMode = 'select' | 'brush' | 'eraser' | 'crop';

interface PhotoSnapshot {
  imageUrl: string;
  adjustments: PhotoAdjustments;
  filterPreset: string;
  layers: PhotoLayer[];
  paintDataUrl: string;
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
  warmth: 0,
  vignette: 0,
  highlights: 0,
  shadows: 0,
};

const BLEND_MODES: Array<{ value: GlobalCompositeOperation; label: string }> = [
  { value: 'source-over', label: 'Normal' },
  { value: 'multiply', label: 'Multiply' },
  { value: 'screen', label: 'Screen' },
  { value: 'overlay', label: 'Overlay' },
  { value: 'darken', label: 'Darken' },
  { value: 'lighten', label: 'Lighten' },
];

export const PhotoEditor: React.FC<PhotoEditorProps> = ({
  initialProject,
  initialImageUrl,
}) => {
  const { user, store, aiTools } = useVizoraStore();
  const isAdminSession = Boolean(getAdminAuthToken()) || user.role === 'admin';

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const paintCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageObjRef = useRef<HTMLImageElement | null>(null);

  const [projectId, setProjectId] = useState<string>(
    initialProject?.id || `proj_photo_${Date.now()}`
  );
  const [imageUrl, setImageUrl] = useState<string>(
    initialImageUrl || initialProject?.data?.imageUrl || SAMPLE_MEDIA.samplePhoto
  );
  const [projectTitle, setProjectTitle] = useState(
    initialProject?.title || 'Photoshop-Style Retouch'
  );
  const [adjustments, setAdjustments] = useState<PhotoAdjustments>({
    ...DEFAULT_ADJUSTMENTS,
    ...(initialProject?.data?.adjustments || {}),
  });
  const [filterPreset, setFilterPreset] = useState<string>(
    initialProject?.data?.filter || 'normal'
  );
  const [layers, setLayers] = useState<PhotoLayer[]>(
    initialProject?.data?.layers || [
      {
        id: 'layer_1',
        type: 'text',
        content: 'VIZORA STUDIO',
        x: 540,
        y: 120,
        size: 34,
        color: '#ffffff',
        opacity: 1,
        blendMode: 'source-over',
        visible: true,
      },
    ]
  );

  const [toolMode, setToolMode] = useState<ToolMode>('select');
  const [brushSize, setBrushSize] = useState<number>(18);
  const [brushColor, setBrushColor] = useState<string>('#f97316');
  const [paintDataUrl, setPaintDataUrl] = useState<string>(
    initialProject?.data?.paintDataUrl || ''
  );
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>('layer_1');
  const draggingLayerRef = useRef<string | null>(null);
  const isPaintingRef = useRef(false);
  const lastPaintPosRef = useRef<{ x: number; y: number } | null>(null);

  // Crop & Resize controls
  const [cropRect, setCropRect] = useState<{ xPct: number; yPct: number; wPct: number; hPct: number }>({
    xPct: 5,
    yPct: 5,
    wPct: 90,
    hPct: 90,
  });
  const [resizeModalOpen, setResizeModalOpen] = useState(false);
  const [resizeW, setResizeW] = useState<number>(1080);
  const [resizeH, setResizeH] = useState<number>(720);

  // AI Photo Prompt Bar
  const [aiEditPrompt, setAiEditPrompt] = useState('');
  const [newText, setNewText] = useState('');
  const [notification, setNotification] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  const [history, setHistory] = useState<PhotoSnapshot[]>([
    {
      imageUrl: initialImageUrl || initialProject?.data?.imageUrl || SAMPLE_MEDIA.samplePhoto,
      adjustments: { ...DEFAULT_ADJUSTMENTS, ...(initialProject?.data?.adjustments || {}) },
      filterPreset: initialProject?.data?.filter || 'normal',
      layers: initialProject?.data?.layers || [],
      paintDataUrl: initialProject?.data?.paintDataUrl || '',
    },
  ]);
  const [historyIdx, setHistoryIdx] = useState(0);

  const getCost = (toolId: string, fallback = 2) =>
    aiTools.find((t) => t.toolId === toolId)?.creditCost ?? fallback;

  const pushSnapshot = (next: Partial<PhotoSnapshot>) => {
    const snap: PhotoSnapshot = {
      imageUrl: next.imageUrl ?? imageUrl,
      adjustments: next.adjustments ?? adjustments,
      filterPreset: next.filterPreset ?? filterPreset,
      layers: next.layers ?? layers,
      paintDataUrl: next.paintDataUrl ?? paintDataUrl,
    };
    const sliced = history.slice(0, historyIdx + 1);
    sliced.push(snap);
    setHistory(sliced.slice(-25));
    setHistoryIdx(Math.min(24, sliced.length - 1));
  };

  useEffect(() => {
    if (initialProject && initialProject.type === 'photo') {
      setProjectId(initialProject.id);
      setProjectTitle(initialProject.title);
      setImageUrl(initialProject.data.imageUrl);
      const nextAdj = { ...DEFAULT_ADJUSTMENTS, ...initialProject.data.adjustments };
      setAdjustments(nextAdj);
      setFilterPreset(initialProject.data.filter);
      setLayers(initialProject.data.layers || []);
      setPaintDataUrl(initialProject.data.paintDataUrl || '');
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
      const w = img.naturalWidth || 1080;
      const h = img.naturalHeight || 720;
      setResizeW(w);
      setResizeH(h);

      if (!paintCanvasRef.current) {
        paintCanvasRef.current = document.createElement('canvas');
      }
      const pCanvas = paintCanvasRef.current;
      pCanvas.width = w;
      pCanvas.height = h;
      const pCtx = pCanvas.getContext('2d');
      if (pCtx) {
        pCtx.clearRect(0, 0, w, h);
        if (paintDataUrl) {
          const pImg = new Image();
          pImg.onload = () => {
            pCtx.drawImage(pImg, 0, 0, w, h);
            renderCanvas();
          };
          pImg.src = paintDataUrl;
        } else {
          renderCanvas();
        }
      } else {
        renderCanvas();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageUrl]);

  useEffect(() => {
    if (imageObjRef.current) {
      renderCanvas();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adjustments, filterPreset, layers, toolMode, cropRect]);

  const updateAdjustment = (field: keyof PhotoAdjustments, val: any) => {
    const updated = { ...adjustments, [field]: val };
    setAdjustments(updated);
    pushSnapshot({ adjustments: updated });
  };

  const handleUndo = () => {
    if (historyIdx > 0) {
      const prev = history[historyIdx - 1];
      setHistoryIdx(historyIdx - 1);
      setImageUrl(prev.imageUrl);
      setAdjustments(prev.adjustments);
      setFilterPreset(prev.filterPreset);
      setLayers(prev.layers);
      setPaintDataUrl(prev.paintDataUrl);
    }
  };

  const handleRedo = () => {
    if (historyIdx < history.length - 1) {
      const next = history[historyIdx + 1];
      setHistoryIdx(historyIdx + 1);
      setImageUrl(next.imageUrl);
      setAdjustments(next.adjustments);
      setFilterPreset(next.filterPreset);
      setLayers(next.layers);
      setPaintDataUrl(next.paintDataUrl);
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

    const hlBoost = (adjustments.highlights || 0) * 0.25;
    const shBoost = (adjustments.shadows || 0) * 0.25;
    let filterString = `brightness(${Math.max(10, 100 + adjustments.brightness + hlBoost + shBoost * 0.5)}%) contrast(${
      Math.max(10, 100 + adjustments.contrast)
    }%) saturate(${Math.max(0, 100 + adjustments.saturation)}%) hue-rotate(${
      adjustments.hueRotate
    }deg) sepia(${Math.max(0, adjustments.sepia)}%) invert(${adjustments.invert}%) blur(${
      adjustments.blur
    }px)`;

    if (filterPreset === 'vibrant') filterString += ' saturate(150%) contrast(115%)';
    else if (filterPreset === 'mono') filterString += ' grayscale(100%) contrast(130%)';
    else if (filterPreset === 'vintage') filterString += ' sepia(60%) contrast(90%) brightness(105%)';
    else if (filterPreset === 'warm') filterString += ' sepia(30%) saturate(140%)';
    else if (filterPreset === 'drama') filterString += ' contrast(160%) brightness(90%) saturate(120%)';

    ctx.filter = filterString;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    ctx.filter = 'none';

    // Warmth tint overlay
    if ((adjustments.warmth || 0) !== 0) {
      const wVal = adjustments.warmth || 0;
      ctx.save();
      ctx.globalCompositeOperation = 'soft-light';
      ctx.fillStyle = wVal > 0 ? `rgba(251, 146, 60, ${Math.min(0.6, wVal / 120)})` : `rgba(56, 189, 248, ${Math.min(0.6, Math.abs(wVal) / 120)})`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
    }

    // Vignette radial overlay
    if ((adjustments.vignette || 0) > 0) {
      const vig = (adjustments.vignette || 0) / 100;
      const grad = ctx.createRadialGradient(
        canvas.width / 2,
        canvas.height / 2,
        Math.min(canvas.width, canvas.height) * 0.28,
        canvas.width / 2,
        canvas.height / 2,
        Math.max(canvas.width, canvas.height) * 0.72
      );
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, `rgba(0,0,0,${Math.min(0.85, vig)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    // Paint / Retouch Layer
    if (paintCanvasRef.current) {
      ctx.drawImage(paintCanvasRef.current, 0, 0, canvas.width, canvas.height);
    }

    // Ordered Graphic / Text Layers with Blend Mode & Opacity
    layers.forEach((layer) => {
      if (layer.visible === false) return;
      ctx.save();
      ctx.globalAlpha = typeof layer.opacity === 'number' ? layer.opacity : 1;
      ctx.globalCompositeOperation = layer.blendMode || 'source-over';
      if (layer.type === 'text') {
        ctx.font = `bold ${layer.size * 1.5}px sans-serif`;
        ctx.fillStyle = layer.color;
        ctx.textAlign = 'center';
        ctx.shadowColor = 'rgba(0,0,0,0.65)';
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

    // Crop overlay guide (never included in exported bitmap when toolMode switched away)
    if (toolMode === 'crop') {
      const cx = (cropRect.xPct / 100) * canvas.width;
      const cy = (cropRect.yPct / 100) * canvas.height;
      const cw = (cropRect.wPct / 100) * canvas.width;
      const ch = (cropRect.hPct / 100) * canvas.height;
      ctx.save();
      ctx.fillStyle = 'rgba(2, 6, 23, 0.55)';
      ctx.fillRect(0, 0, canvas.width, cy);
      ctx.fillRect(0, cy + ch, canvas.width, canvas.height - (cy + ch));
      ctx.fillRect(0, cy, cx, ch);
      ctx.fillRect(cx + cw, cy, canvas.width - (cx + cw), ch);
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = Math.max(3, canvas.width / 320);
      ctx.strokeRect(cx, cy, cw, ch);
      ctx.restore();
    }
  };

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const drawStroke = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    const pCanvas = paintCanvasRef.current;
    if (!pCanvas) return;
    const pCtx = pCanvas.getContext('2d');
    if (!pCtx) return;

    pCtx.save();
    pCtx.lineCap = 'round';
    pCtx.lineJoin = 'round';
    pCtx.lineWidth = brushSize;
    if (toolMode === 'eraser') {
      pCtx.globalCompositeOperation = 'destination-out';
      pCtx.strokeStyle = 'rgba(0,0,0,1)';
    } else {
      pCtx.globalCompositeOperation = 'source-over';
      pCtx.strokeStyle = brushColor;
    }
    pCtx.beginPath();
    pCtx.moveTo(from.x, from.y);
    pCtx.lineTo(to.x, to.y);
    pCtx.stroke();
    pCtx.restore();
    renderCanvas();
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getCanvasPoint(e);
    if (toolMode === 'brush' || toolMode === 'eraser') {
      isPaintingRef.current = true;
      lastPaintPosRef.current = pt;
      drawStroke(pt, pt);
      return;
    }
    if (toolMode === 'select') {
      for (let i = layers.length - 1; i >= 0; i--) {
        const l = layers[i];
        if (l.visible === false) continue;
        const hitRadius = Math.max(48, l.size * 1.4);
        if (Math.abs(pt.x - l.x) <= hitRadius && Math.abs(pt.y - l.y) <= hitRadius) {
          draggingLayerRef.current = l.id;
          setSelectedLayerId(l.id);
          return;
        }
      }
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getCanvasPoint(e);
    if (isPaintingRef.current && (toolMode === 'brush' || toolMode === 'eraser')) {
      const from = lastPaintPosRef.current || pt;
      drawStroke(from, pt);
      lastPaintPosRef.current = pt;
      return;
    }
    if (draggingLayerRef.current && toolMode === 'select') {
      const id = draggingLayerRef.current;
      setLayers((prev) =>
        prev.map((l) => (l.id === id ? { ...l, x: Math.round(pt.x), y: Math.round(pt.y) } : l))
      );
    }
  };

  const handleCanvasPointerUp = () => {
    if (isPaintingRef.current) {
      isPaintingRef.current = false;
      lastPaintPosRef.current = null;
      const nextPaint = paintCanvasRef.current?.toDataURL('image/png') || '';
      setPaintDataUrl(nextPaint);
      pushSnapshot({ paintDataUrl: nextPaint });
    }
    if (draggingLayerRef.current) {
      draggingLayerRef.current = null;
      pushSnapshot({ layers });
    }
  };

  const handleApplyCrop = () => {
    const img = imageObjRef.current;
    if (!img) return;
    const sx = Math.round((cropRect.xPct / 100) * img.naturalWidth);
    const sy = Math.round((cropRect.yPct / 100) * img.naturalHeight);
    const sw = Math.max(20, Math.round((cropRect.wPct / 100) * img.naturalWidth));
    const sh = Math.max(20, Math.round((cropRect.hPct / 100) * img.naturalHeight));

    const off = document.createElement('canvas');
    off.width = sw;
    off.height = sh;
    const oCtx = off.getContext('2d');
    if (!oCtx) return;
    oCtx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
    const croppedUrl = off.toDataURL('image/png');
    setImageUrl(croppedUrl);
    setPaintDataUrl('');
    setToolMode('select');
    pushSnapshot({ imageUrl: croppedUrl, paintDataUrl: '' });
    setNotification(`Cropped image to ${sw} × ${sh}px!`);
  };

  const handleApplyResize = () => {
    const img = imageObjRef.current;
    if (!img) return;
    const w = Math.max(64, Math.min(4096, resizeW));
    const h = Math.max(64, Math.min(4096, resizeH));
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const oCtx = off.getContext('2d');
    if (!oCtx) return;
    oCtx.drawImage(img, 0, 0, w, h);
    const resizedUrl = off.toDataURL('image/png');
    setImageUrl(resizedUrl);
    setResizeModalOpen(false);
    pushSnapshot({ imageUrl: resizedUrl });
    setNotification(`Resized canvas to ${w} × ${h}px.`);
  };

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result) {
        const nextUrl = String(reader.result);
        setImageUrl(nextUrl);
        setPaintDataUrl('');
        pushSnapshot({ imageUrl: nextUrl, paintDataUrl: '' });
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
      size: 30,
      color: '#ffffff',
      opacity: 1,
      blendMode: 'source-over',
      visible: true,
    };
    const nextLayers = [...layers, layer];
    setLayers(nextLayers);
    setSelectedLayerId(layer.id);
    setNewText('');
    pushSnapshot({ layers: nextLayers });
    setNotification('Text layer added! Drag directly on canvas to reposition.');
  };

  const handleAddShape = (shapeType: 'rect' | 'circle') => {
    const layer: PhotoLayer = {
      id: `layer_${Date.now()}`,
      type: 'shape',
      content: shapeType,
      x: (canvasRef.current?.width || 800) / 2,
      y: (canvasRef.current?.height || 600) / 2,
      size: 64,
      color: brushColor,
      opacity: 0.9,
      blendMode: 'source-over',
      visible: true,
    };
    const nextLayers = [...layers, layer];
    setLayers(nextLayers);
    setSelectedLayerId(layer.id);
    pushSnapshot({ layers: nextLayers });
  };

  const handleRemoveBackground = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    setIsProcessing(true);
    setErrorBanner(null);
    setNotification('Extracting subject & removing background...');

    setTimeout(() => {
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const data = imgData.data;
      const r0 = data[0];
      const g0 = data[1];
      const b0 = data[2];
      const tolerance = 45;

      for (let i = 0; i < data.length; i += 4) {
        const dist = Math.sqrt((data[i] - r0) ** 2 + (data[i + 1] - g0) ** 2 + (data[i + 2] - b0) ** 2);
        if (dist < tolerance) data[i + 3] = 0;
        else if (dist < tolerance + 15) data[i + 3] = Math.round(((dist - tolerance) / 15) * 255);
      }
      ctx.putImageData(imgData, 0, 0);
      const cutUrl = canvas.toDataURL('image/png');
      setImageUrl(cutUrl);
      pushSnapshot({ imageUrl: cutUrl });
      setIsProcessing(false);
      setNotification('Background removed! Transparent PNG ready.');
    }, 250);
  };

  const handleAIPhotoTransform = async (mode: 'enhance' | 'edit') => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (mode === 'edit' && !aiEditPrompt.trim()) {
      setErrorBanner('Enter an AI retouch / edit instruction first.');
      return;
    }

    setErrorBanner(null);
    setIsProcessing(true);
    try {
      const baseImg = canvas.toDataURL('image/png');
      const headers = await getRequestAuthHeaders(true);
      const toolId = mode === 'enhance' ? 'ai_photo_enhancer' : 'ai_img2img';
      const toolName = mode === 'enhance' ? 'AI Image Enhancement' : 'AI Photo Edit (Img2Img)';
      const promptText =
        mode === 'enhance'
          ? 'Enhance lighting, clarity, color balance, dynamic range, and crisp studio detail while keeping the exact subject intact.'
          : aiEditPrompt.trim();

      const { ok, data, error } = await safeFetchJson('/api/ai/image', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          prompt: promptText,
          imageBase64: baseImg,
          imageMimeType: 'image/png',
          toolId,
          toolName,
          userId: user.id,
          userEmail: user.email,
          userName: user.name,
          requestId: generateRequestId(),
        }),
      });
      if (typeof data?.creditsBalance === 'number') {
        store.syncCreditsFromServer(
          data.creditsBalance,
          data.refunded ? 'refund' : 'deduction',
          toolName,
          data.refunded ? 0 : -(data.creditsUsed || 0),
          data.refunded ? data.error : `Completed ${toolName}`
        );
      }
      if (data?.historyItem) store.addGenerationHistory(data.historyItem);
      if (!ok || !data?.success || !data?.imageUrl) {
        throw new Error(data?.error || error || 'AI photo processing failed.');
      }

      setImageUrl(data.imageUrl);
      setPaintDataUrl('');
      pushSnapshot({ imageUrl: data.imageUrl, paintDataUrl: '' });
      setNotification(mode === 'enhance' ? 'AI HDR enhancement applied!' : 'AI retouch edit applied!');
    } catch (err: any) {
      setErrorBanner(err?.message || 'AI photo edit error.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleExport = (format: 'png' | 'jpeg' | 'webp') => {
    const prevMode = toolMode;
    if (prevMode === 'crop') setToolMode('select');
    setTimeout(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const mime = format === 'png' ? 'image/png' : format === 'webp' ? 'image/webp' : 'image/jpeg';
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
          setNotification(`Downloaded ${format.toUpperCase()} photo!`);
        },
        mime,
        format === 'jpeg' ? 0.95 : undefined
      );
    }, 30);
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
        paintDataUrl,
      },
    };
    store.saveProject(proj);
    setNotification('Photo project saved to your Customer Dashboard!');
  };

  const selectedLayer = layers.find((l) => l.id === selectedLayerId) || null;

  const moveLayer = (id: string, dir: -1 | 1) => {
    const idx = layers.findIndex((l) => l.id === id);
    if (idx < 0) return;
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= layers.length) return;
    const copy = [...layers];
    const [removed] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, removed);
    setLayers(copy);
    pushSnapshot({ layers: copy });
  };

  return (
    <div className="bg-slate-50 min-h-screen py-6 px-4 sm:px-6 lg:px-8">
      {notification && (
        <div className="fixed top-20 right-6 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-xl text-xs font-semibold flex items-center gap-2 border border-slate-700">
          <Check className="w-4 h-4 text-emerald-400" />
          <span>{notification}</span>
        </div>
      )}

      {/* Top Toolbar */}
      <div className="max-w-7xl mx-auto mb-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 bg-white p-4 rounded-2xl shadow-xs border border-slate-200">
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
                Photoshop-Style Layers
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Layers, Blend Modes, Brush/Eraser, Crop/Resize, AI BG Remove & AI Enhance
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap justify-end">
          <div className="flex items-center border border-slate-200 rounded-xl overflow-hidden bg-slate-50">
            <button onClick={handleUndo} disabled={historyIdx <= 0} className="p-2 text-slate-600 hover:bg-slate-200 disabled:opacity-40" title="Undo">
              <Undo2 className="w-4 h-4" />
            </button>
            <button onClick={handleRedo} disabled={historyIdx >= history.length - 1} className="p-2 text-slate-600 hover:bg-slate-200 disabled:opacity-40" title="Redo">
              <Redo2 className="w-4 h-4" />
            </button>
          </div>

          <button
            onClick={() => setResizeModalOpen((v) => !v)}
            className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5"
          >
            <Maximize2 className="w-3.5 h-3.5" /> Resize ({resizeW}×{resizeH})
          </button>

          <button
            onClick={handleSaveProject}
            className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5"
          >
            <Save className="w-4 h-4 text-slate-600" /> Save
          </button>

          <div className="flex items-center gap-1">
            <button onClick={() => handleExport('png')} className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5">
              <Download className="w-3.5 h-3.5" /> PNG
            </button>
            <button onClick={() => handleExport('jpeg')} className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold">
              JPG
            </button>
            <button onClick={() => handleExport('webp')} className="px-3 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold">
              WebP
            </button>
          </div>
        </div>
      </div>

      {errorBanner && (
        <div className="max-w-7xl mx-auto mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
          {errorBanner}
        </div>
      )}

      {resizeModalOpen && (
        <div className="max-w-7xl mx-auto mb-4 bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center gap-3 shadow-sm">
          <span className="text-xs font-extrabold text-slate-800">Resize Image Canvas:</span>
          <input
            type="number"
            value={resizeW}
            onChange={(e) => setResizeW(Number(e.target.value))}
            className="w-24 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-mono"
          />
          <span className="text-xs text-slate-400">×</span>
          <input
            type="number"
            value={resizeH}
            onChange={(e) => setResizeH(Number(e.target.value))}
            className="w-24 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-mono"
          />
          <button onClick={handleApplyResize} className="px-3.5 py-1.5 rounded-lg bg-purple-600 text-white text-xs font-bold">
            Apply Resize
          </button>
          <button onClick={() => setResizeModalOpen(false)} className="px-3 py-1.5 rounded-lg bg-slate-100 text-xs font-semibold text-slate-600">
            Cancel
          </button>
        </div>
      )}

      <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Vertical Tool Dock + Main Canvas */}
        <div className="lg:col-span-8 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-2 shadow-xs">
            <div className="flex items-center gap-1.5">
              {[
                { id: 'select' as const, label: 'Move', icon: <MousePointer className="w-3.5 h-3.5" /> },
                { id: 'brush' as const, label: 'Brush', icon: <Brush className="w-3.5 h-3.5" /> },
                { id: 'eraser' as const, label: 'Eraser', icon: <Eraser className="w-3.5 h-3.5" /> },
                { id: 'crop' as const, label: 'Crop', icon: <Crop className="w-3.5 h-3.5" /> },
              ].map((t) => (
                <button
                  key={t.id}
                  onClick={() => setToolMode(t.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
                    toolMode === t.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {t.icon} {t.label}
                </button>
              ))}
            </div>

            {(toolMode === 'brush' || toolMode === 'eraser') && (
              <div className="flex items-center gap-2 text-xs">
                <label className="text-slate-500 font-semibold">Size {brushSize}px</label>
                <input type="range" min={2} max={80} value={brushSize} onChange={(e) => setBrushSize(Number(e.target.value))} className="w-24 accent-purple-600" />
                {toolMode === 'brush' && (
                  <input type="color" value={brushColor} onChange={(e) => setBrushColor(e.target.value)} className="w-7 h-7 rounded cursor-pointer border-0" />
                )}
                <button
                  onClick={() => {
                    const p = paintCanvasRef.current;
                    if (p) {
                      p.getContext('2d')?.clearRect(0, 0, p.width, p.height);
                      setPaintDataUrl('');
                      renderCanvas();
                    }
                  }}
                  className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-600 font-bold"
                >
                  Clear Paint
                </button>
              </div>
            )}

            {toolMode === 'crop' && (
              <div className="flex items-center gap-2 text-xs">
                <button onClick={() => setCropRect({ xPct: 12, yPct: 5, wPct: 76, hPct: 90 })} className="px-2 py-1 rounded bg-slate-100 font-semibold">4:5</button>
                <button onClick={() => setCropRect({ xPct: 20, yPct: 10, wPct: 60, hPct: 80 })} className="px-2 py-1 rounded bg-slate-100 font-semibold">1:1</button>
                <button onClick={() => setCropRect({ xPct: 5, yPct: 18, wPct: 90, hPct: 64 })} className="px-2 py-1 rounded bg-slate-100 font-semibold">16:9</button>
                <button onClick={handleApplyCrop} className="px-3 py-1 rounded-lg bg-orange-600 text-white font-bold">
                  Apply Crop
                </button>
              </div>
            )}
          </div>

          {/* Canvas Viewport */}
          <div className="bg-slate-900 rounded-2xl p-5 min-h-[480px] flex items-center justify-center relative shadow-xl border border-slate-800 overflow-hidden">
            <div
              className="p-1 rounded-xl shadow-2xl max-w-full max-h-[540px] overflow-auto flex items-center justify-center"
              style={{
                backgroundImage:
                  'radial-gradient(#334155 1px, transparent 1px), radial-gradient(#334155 1px, #1e293b 1px)',
                backgroundSize: '20px 20px',
              }}
            >
              <canvas
                ref={canvasRef}
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerUp}
                onPointerLeave={handleCanvasPointerUp}
                className={`max-h-[490px] max-w-full object-contain rounded-lg shadow-2xl ${
                  toolMode === 'brush' || toolMode === 'eraser' ? 'cursor-crosshair' : 'cursor-move'
                }`}
              />
            </div>

            <div className="absolute top-4 right-4 flex items-center gap-1.5 bg-slate-800/90 backdrop-blur-md px-3 py-1.5 rounded-xl border border-slate-700 text-white text-xs shadow-md">
              <button onClick={() => updateAdjustment('rotation', (adjustments.rotation + 90) % 360)} className="p-1.5 hover:text-blue-400" title="Rotate 90°">
                <RotateCw className="w-4 h-4" />
              </button>
              <button onClick={() => updateAdjustment('flipH', !adjustments.flipH)} className="p-1.5 hover:text-blue-400" title="Flip Horizontal">
                <FlipHorizontal className="w-4 h-4" />
              </button>
              <button onClick={() => updateAdjustment('flipV', !adjustments.flipV)} className="p-1.5 hover:text-blue-400" title="Flip Vertical">
                <FlipVertical className="w-4 h-4" />
              </button>
              <div className="w-[1px] h-4 bg-slate-700 mx-1" />
              <button onClick={handleRemoveBackground} disabled={isProcessing} className="p-1.5 text-purple-300 hover:text-purple-100 flex items-center gap-1 font-bold text-[11px]">
                <Scissors className="w-4 h-4" /> Remove BG
              </button>
            </div>
          </div>

          {/* AI Retouch Bar */}
          <div className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-purple-600" /> AI Photo Studio Bar
              </span>
              <button
                onClick={() => void handleAIPhotoTransform('enhance')}
                disabled={isProcessing}
                className="px-3.5 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
              >
                {isProcessing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                AI HDR Enhance ({isAdminSession ? 'Admin Free' : `${getCost('ai_photo_enhancer', 1)} cr`})
              </button>
            </div>
            <div className="flex gap-2">
              <input
                value={aiEditPrompt}
                onChange={(e) => setAiEditPrompt(e.target.value)}
                placeholder="Describe an AI edit (e.g. 'Change backdrop to modern marble studio' or 'Remove shadows')"
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs"
              />
              <button
                onClick={() => void handleAIPhotoTransform('edit')}
                disabled={isProcessing}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-blue-600 text-white text-xs font-bold disabled:opacity-50"
              >
                Apply AI Edit ({isAdminSession ? 'Admin Free' : `${getCost('ai_img2img', 3)} cr`})
              </button>
            </div>
          </div>

          {/* Preset Grades */}
          <div className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200">
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-2.5">Preset Color Grades</h4>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {[
                { id: 'normal', label: 'Original' },
                { id: 'vibrant', label: 'Vibrant' },
                { id: 'mono', label: 'B&W Mono' },
                { id: 'vintage', label: 'Retro' },
                { id: 'warm', label: 'Warm' },
                { id: 'drama', label: 'Dramatic' },
              ].map((p) => (
                <button
                  key={p.id}
                  onClick={() => {
                    setFilterPreset(p.id);
                    pushSnapshot({ filterPreset: p.id });
                  }}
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

        {/* Right Inspector: Upload, Tone Adjustments, & Photoshop Layers */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200">
            <label className="w-full py-2.5 px-3 rounded-xl border border-dashed border-slate-300 hover:border-purple-500 bg-purple-50/50 text-purple-700 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors">
              <Plus className="w-4 h-4 text-purple-600" /> Upload Image (JPG, PNG, WebP)
              <input type="file" accept="image/*" onChange={handleUpload} className="hidden" />
            </label>
          </div>

          <div className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                <Sliders className="w-4 h-4 text-blue-600" /> Tone, Light & Vignette
              </h4>
              <button onClick={() => setAdjustments(DEFAULT_ADJUSTMENTS)} className="text-[10px] text-slate-400 hover:text-slate-700 font-bold uppercase">
                Reset
              </button>
            </div>

            {[
              { key: 'brightness', label: 'Brightness', min: -100, max: 100, suffix: '' },
              { key: 'contrast', label: 'Contrast', min: -100, max: 100, suffix: '' },
              { key: 'saturation', label: 'Saturation', min: -100, max: 100, suffix: '' },
              { key: 'warmth', label: 'Warmth / Temp', min: -100, max: 100, suffix: '' },
              { key: 'vignette', label: 'Vignette', min: 0, max: 100, suffix: '%' },
              { key: 'blur', label: 'Gaussian Blur', min: 0, max: 20, suffix: 'px' },
              { key: 'hueRotate', label: 'Hue Shift', min: 0, max: 360, suffix: '°' },
            ].map((slider) => (
              <div key={slider.key} className="space-y-1">
                <div className="flex justify-between text-xs text-slate-600">
                  <span>{slider.label}</span>
                  <span className="font-mono tabular-nums">
                    {(adjustments as any)[slider.key] ?? 0}
                    {slider.suffix}
                  </span>
                </div>
                <input
                  type="range"
                  min={slider.min}
                  max={slider.max}
                  value={(adjustments as any)[slider.key] ?? 0}
                  onChange={(e) => updateAdjustment(slider.key as keyof PhotoAdjustments, parseInt(e.target.value, 10))}
                  className="w-full accent-blue-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                />
              </div>
            ))}
          </div>

          {/* Photoshop Layers Stack */}
          <div className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200 space-y-3">
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-purple-600" /> Layers & Blend Modes
            </h4>

            <div className="flex gap-2">
              <input
                type="text"
                value={newText}
                onChange={(e) => setNewText(e.target.value)}
                placeholder="Add text layer..."
                className="flex-1 px-3 py-1.5 text-xs rounded-xl border border-slate-200"
              />
              <button onClick={handleAddText} className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold">
                <Type className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button onClick={() => handleAddShape('rect')} className="flex-1 py-1.5 px-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5">
                <Square className="w-3.5 h-3.5" /> Box
              </button>
              <button onClick={() => handleAddShape('circle')} className="flex-1 py-1.5 px-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5">
                <Circle className="w-3.5 h-3.5" /> Circle
              </button>
            </div>

            {selectedLayer && (
              <div className="p-3 rounded-xl bg-purple-50/70 border border-purple-200 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-purple-900 truncate">Selected: {selectedLayer.content}</span>
                  <span className="font-mono text-purple-700">{Math.round((selectedLayer.opacity ?? 1) * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={1}
                  step={0.05}
                  value={selectedLayer.opacity ?? 1}
                  onChange={(e) =>
                    setLayers((prev) =>
                      prev.map((l) => (l.id === selectedLayer.id ? { ...l, opacity: parseFloat(e.target.value) } : l))
                    )
                  }
                  className="w-full accent-purple-600 h-1.5"
                />
                <div className="flex items-center gap-2">
                  <select
                    value={selectedLayer.blendMode || 'source-over'}
                    onChange={(e) =>
                      setLayers((prev) =>
                        prev.map((l) =>
                          l.id === selectedLayer.id ? { ...l, blendMode: e.target.value as GlobalCompositeOperation } : l
                        )
                      )
                    }
                    className="flex-1 px-2 py-1 rounded-lg border border-purple-200 bg-white text-xs"
                  >
                    {BLEND_MODES.map((bm) => (
                      <option key={bm.value} value={bm.value}>
                        Blend: {bm.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="color"
                    value={selectedLayer.color}
                    onChange={(e) =>
                      setLayers((prev) =>
                        prev.map((l) => (l.id === selectedLayer.id ? { ...l, color: e.target.value } : l))
                      )
                    }
                    className="w-7 h-7 rounded border-0 cursor-pointer"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5 pt-1 max-h-56 overflow-y-auto">
              {[...layers].reverse().map((l) => (
                <div
                  key={l.id}
                  onClick={() => setSelectedLayerId(l.id)}
                  className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs border cursor-pointer ${
                    selectedLayerId === l.id
                      ? 'bg-purple-50 border-purple-400 text-purple-900'
                      : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  <span className="truncate max-w-[125px] font-medium">
                    {l.type === 'text' ? `T: ${l.content}` : `Shape: ${l.content}`}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setLayers((prev) =>
                          prev.map((item) =>
                            item.id === l.id ? { ...item, visible: item.visible === false ? true : false } : item
                          )
                        );
                      }}
                      className="p-1 text-slate-400 hover:text-slate-700"
                    >
                      {l.visible === false ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    </button>
                    <button onClick={(e) => { e.stopPropagation(); moveLayer(l.id, 1); }} className="p-1 text-slate-400 hover:text-slate-700">
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button onClick={(e) => { e.stopPropagation(); moveLayer(l.id, -1); }} className="p-1 text-slate-400 hover:text-slate-700">
                      <ArrowDown className="w-3 h-3" />
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setLayers((prev) => prev.filter((layer) => layer.id !== l.id));
                      }}
                      className="p-1 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
