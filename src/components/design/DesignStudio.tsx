import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActiveSelection,
  Canvas,
  Circle,
  FabricImage,
  FabricObject,
  Gradient,
  Group,
  IText,
  Line,
  Polygon,
  Rect,
  Shadow,
  Textbox,
  Triangle,
  filters,
} from 'fabric';
import { jsPDF } from 'jspdf';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Crop,
  Download,
  FilePlus,
  Film,
  FolderOpen,
  Grid,
  Image as ImageIcon,
  Layers,
  LayoutTemplate,
  Lock,
  Palette,
  Plus,
  Redo2,
  Ruler,
  Save,
  Shapes,
  Sliders,
  Sparkles,
  Sticker,
  Trash2,
  Type as TypeIcon,
  Undo2,
  Ungroup,
  Unlock,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { DESIGN_TEMPLATES, VIDEO_STICKER_ASSETS } from '../../lib/constants';
import { useVizoraStore } from '../../lib/store';
import {
  DesignPageData,
  DesignProject,
  DesignTemplate,
  DesignTemplateCategory,
  Project,
} from '../../types';

interface DesignStudioProps {
  initialProject?: Project | null;
  initialImageUrl?: string | null;
  onNavigate?: (tab: string) => void;
}

const FONT_FAMILIES = [
  'Plus Jakarta Sans',
  'Poppins',
  'Montserrat',
  'Playfair Display',
  'Bebas Neue',
  'Oswald',
  'Space Grotesk',
  'Noto Sans Devanagari',
];

const CANVAS_PRESETS = [
  { label: 'Instagram Post (1080×1080)', width: 1080, height: 1080 },
  { label: 'Instagram Story / Reel (1080×1920)', width: 1080, height: 1920 },
  { label: 'YouTube Thumbnail (1280×720)', width: 1280, height: 720 },
  { label: 'Facebook / Link Post (1200×630)', width: 1200, height: 630 },
  { label: 'Poster / Portrait (1080×1350)', width: 1080, height: 1350 },
  { label: 'Visiting Card (1050×600)', width: 1050, height: 600 },
];

const TEMPLATE_CATEGORIES: DesignTemplateCategory[] = [
  'Instagram Posts',
  'Instagram Stories',
  'Instagram Reel Covers',
  'Facebook Posts',
  'YouTube Thumbnails',
  'YouTube Banners',
  'Business Posters',
  'Promotional Advertisements',
  'Festival Posters',
  'Wedding Invitations',
  'Product Advertisements',
  'Visiting Cards',
  'Presentations',
  'Custom Designs',
];

const BG_SWATCHES = [
  '#ffffff',
  '#f8fafc',
  '#0f172a',
  '#1e1b4b',
  '#311042',
  '#450a0a',
  '#064e3b',
  '#1d4ed8',
  '#7c3aed',
  '#fffbeb',
  '#ecfdf5',
  '#eff6ff',
];

const GRADIENT_PRESETS = [
  { name: 'Royal Indigo', c1: '#1e1b4b', c2: '#4338ca' },
  { name: 'Sunset Flame', c1: '#7c2d12', c2: '#dc2626' },
  { name: 'Electric Violet', c1: '#2563eb', c2: '#7c3aed' },
  { name: 'Emerald Mint', c1: '#064e3b', c2: '#059669' },
  { name: 'Champagne Cream', c1: '#fffbeb', c2: '#fde68a' },
];

interface LayerMeta {
  index: number;
  label: string;
  type: string;
  locked: boolean;
  isActive: boolean;
}

export const DesignStudio: React.FC<DesignStudioProps> = ({
  initialProject,
  initialImageUrl,
  onNavigate,
}) => {
  const { user, store } = useVizoraStore();
  const canvasElRef = useRef<HTMLCanvasElement | null>(null);
  const fabricRef = useRef<Canvas | null>(null);
  const clipboardRef = useRef<FabricObject | null>(null);
  const undoStackRef = useRef<string[]>([]);
  const redoStackRef = useRef<string[]>([]);
  const isRestoringRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const designInit =
    initialProject && initialProject.type === 'design'
      ? (initialProject as DesignProject)
      : null;

  const [projectId, setProjectId] = useState<string>(
    designInit?.id || `proj_design_${Date.now()}`
  );
  const [projectTitle, setProjectTitle] = useState<string>(
    designInit?.title || 'Untitled Design'
  );
  const [category, setCategory] = useState<string>(
    designInit?.data.category || 'Instagram Posts'
  );
  const [canvasWidth, setCanvasWidth] = useState<number>(
    designInit?.data.width || 1080
  );
  const [canvasHeight, setCanvasHeight] = useState<number>(
    designInit?.data.height || 1080
  );
  const [pages, setPages] = useState<DesignPageData[]>(
    designInit?.data.pages?.length
      ? designInit.data.pages
      : [
          {
            id: 'page_1',
            name: 'Page 1',
            backgroundColor: '#ffffff',
            canvasJson: {},
          },
        ]
  );
  const [activePageIndex, setActivePageIndex] = useState<number>(
    designInit?.data.activePageIndex || 0
  );

  const [leftTab, setLeftTab] = useState<
    'templates' | 'text' | 'elements' | 'uploads' | 'background' | 'layers'
  >('templates');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [templateSearch, setTemplateSearch] = useState('');
  const [zoom, setZoom] = useState<number>(0.48);
  const [showGrid, setShowGrid] = useState(true);
  const [showRulers, setShowRulers] = useState(true);
  const [transparentMode, setTransparentMode] = useState(false);

  const [layers, setLayers] = useState<LayerMeta[]>([]);
  const [activeType, setActiveType] = useState<string | null>(null);
  const [activeLocked, setActiveLocked] = useState(false);
  const [propOpacity, setPropOpacity] = useState(1);
  const [propFill, setPropFill] = useState('#1e293b');
  const [propStroke, setPropStroke] = useState('#000000');
  const [propStrokeWidth, setPropStrokeWidth] = useState(0);
  const [propRadius, setPropRadius] = useState(0);
  const [propShadowBlur, setPropShadowBlur] = useState(0);
  const [propShadowColor, setPropShadowColor] = useState('#0f172a');
  const [propFontFamily, setPropFontFamily] = useState('Plus Jakarta Sans');
  const [propFontSize, setPropFontSize] = useState(48);
  const [propCharSpacing, setPropCharSpacing] = useState(0);

  // Image adjustments & crop state
  const [imgBrightness, setImgBrightness] = useState(0);
  const [imgContrast, setImgContrast] = useState(0);
  const [imgSaturation, setImgSaturation] = useState(0);
  const [imgBlur, setImgBlur] = useState(0);
  const [imgGrayscale, setImgGrayscale] = useState(false);
  const [imgSepia, setImgSepia] = useState(false);
  const [cropPreset, setCropPreset] = useState<'none' | 'square' | 'landscape' | 'portrait'>('none');

  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState<'png' | 'jpg' | 'transparent-png' | 'pdf'>('png');
  const [exportMultiplier, setExportMultiplier] = useState<1 | 2 | 3>(2);
  const [isExporting, setIsExporting] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  const designTemplates = useMemo(() => store.getDesignTemplates(false), [store]);
  const mediaLibrary = useMemo(() => store.getMediaLibrary('all'), [store]);

  const showToast = (msg: string) => {
    setStatusNotice(msg);
    setTimeout(() => setStatusNotice((cur) => (cur === msg ? null : cur)), 3200);
  };

  // Auto-fit zoom based on canvas size
  useEffect(() => {
    const maxDim = Math.max(canvasWidth, canvasHeight);
    if (maxDim >= 1800) setZoom(0.32);
    else if (maxDim >= 1250) setZoom(0.42);
    else setZoom(0.5);
  }, [canvasWidth, canvasHeight]);

  const syncSelectionInspector = () => {
    const canvas = fabricRef.current;
    if (!canvas) return;
    const objs = canvas.getObjects();
    const active = canvas.getActiveObject();

    const meta: LayerMeta[] = objs
      .map((obj, idx) => {
        const t = obj.type || 'object';
        let label = t;
        if (obj instanceof IText || obj instanceof Textbox) {
          label = `Text: ${(obj.text || '').slice(0, 18) || 'Heading'}`;
        } else if (obj instanceof FabricImage) {
          label = 'Image Layer';
        } else if (obj instanceof Group) {
          label = `Group (${obj.getObjects().length})`;
        } else if (t === 'rect') label = 'Rectangle';
        else if (t === 'circle') label = 'Circle';
        else if (t === 'triangle') label = 'Triangle';
        else if (t === 'polygon') label = 'Star / Polygon';
        else if (t === 'line') label = 'Divider Line';
        return {
          index: idx,
          label,
          type: t,
          locked: Boolean(obj.lockMovementX),
          isActive: active === obj,
        };
      })
      .reverse();

    setLayers(meta);

    if (!active) {
      setActiveType(null);
      setActiveLocked(false);
      return;
    }

    setActiveType(active.type || 'object');
    setActiveLocked(Boolean(active.lockMovementX));
    setPropOpacity(typeof active.opacity === 'number' ? active.opacity : 1);
    setPropFill(typeof active.fill === 'string' ? active.fill : '#2563eb');
    setPropStroke(typeof active.stroke === 'string' ? active.stroke : '#0f172a');
    setPropStrokeWidth(Number(active.strokeWidth) || 0);
    if (active instanceof Rect) {
      setPropRadius(Number(active.rx) || 0);
    }
    const sh = active.shadow as Shadow | null;
    setPropShadowBlur(sh ? Number(sh.blur) || 0 : 0);
    setPropShadowColor(sh && typeof sh.color === 'string' ? sh.color : '#0f172a');

    if (active instanceof IText || active instanceof Textbox) {
      setPropFontFamily(active.fontFamily || 'Plus Jakarta Sans');
      setPropFontSize(Number(active.fontSize) || 48);
      setPropCharSpacing(Number(active.charSpacing) || 0);
    }
  };

  const pushUndoSnapshot = () => {
    const canvas = fabricRef.current;
    if (!canvas || isRestoringRef.current) return;
    try {
      const json = JSON.stringify(canvas.toJSON());
      const stack = undoStackRef.current;
      if (stack[stack.length - 1] !== json) {
        stack.push(json);
        if (stack.length > 30) stack.shift();
        redoStackRef.current = [];
      }
    } catch {
      // ignore serialization edge cases
    }
  };

  const populateDefaultPoster = (
    canvas: Canvas,
    opts: {
      bg: string;
      accent: string;
      badge?: string;
      headline: string;
      subheadline: string;
      cta?: string;
      w: number;
      h: number;
    }
  ) => {
    canvas.clear();
    canvas.backgroundColor = opts.bg;

    const isLight =
      opts.bg.toLowerCase() === '#ffffff' ||
      opts.bg.toLowerCase().startsWith('#fff') ||
      opts.bg.toLowerCase().startsWith('#eff') ||
      opts.bg.toLowerCase().startsWith('#ecfd') ||
      opts.bg.toLowerCase().startsWith('#f8f');
    const primaryText = isLight ? '#0f172a' : '#ffffff';
    const subText = isLight ? '#475569' : '#cbd5e1';

    // Decorative corner accent glow
    const glow = new Circle({
      left: opts.w * 0.68,
      top: -opts.h * 0.12,
      radius: Math.min(opts.w, opts.h) * 0.28,
      fill: opts.accent,
      opacity: 0.18,
    });
    canvas.add(glow);

    // Card Frame
    const frame = new Rect({
      left: opts.w * 0.08,
      top: opts.h * 0.1,
      width: opts.w * 0.84,
      height: opts.h * 0.8,
      rx: 28,
      ry: 28,
      fill: 'rgba(255,255,255,0.04)',
      stroke: opts.accent,
      strokeWidth: 3,
    });
    canvas.add(frame);

    if (opts.badge) {
      const badgeRect = new Rect({
        left: opts.w * 0.14,
        top: opts.h * 0.18,
        width: Math.min(opts.w * 0.48, opts.badge.length * 18 + 64),
        height: 52,
        rx: 26,
        ry: 26,
        fill: opts.accent,
      });
      const badgeLabel = new IText(opts.badge, {
        left: opts.w * 0.17,
        top: opts.h * 0.195,
        fontFamily: 'Space Grotesk',
        fontSize: 22,
        fontWeight: 'bold',
        fill: '#ffffff',
      });
      canvas.add(badgeRect, badgeLabel);
    }

    const headlineObj = new Textbox(opts.headline, {
      left: opts.w * 0.14,
      top: opts.h * 0.34,
      width: opts.w * 0.72,
      fontFamily: 'Montserrat',
      fontSize: Math.round(Math.min(opts.w, opts.h) * 0.068),
      fontWeight: '800',
      fill: primaryText,
      lineHeight: 1.15,
    });

    const subObj = new Textbox(opts.subheadline, {
      left: opts.w * 0.14,
      top: opts.h * 0.56,
      width: opts.w * 0.72,
      fontFamily: 'Plus Jakarta Sans',
      fontSize: Math.round(Math.min(opts.w, opts.h) * 0.03),
      fontWeight: '500',
      fill: subText,
      lineHeight: 1.4,
    });

    canvas.add(headlineObj, subObj);

    if (opts.cta) {
      const ctaBtn = new Rect({
        left: opts.w * 0.14,
        top: opts.h * 0.73,
        width: Math.min(opts.w * 0.5, opts.cta.length * 19 + 80),
        height: 68,
        rx: 16,
        ry: 16,
        fill: opts.accent,
        shadow: new Shadow({ color: 'rgba(0,0,0,0.28)', blur: 18, offsetX: 0, offsetY: 8 }),
      });
      const ctaText = new IText(opts.cta, {
        left: opts.w * 0.18,
        top: opts.h * 0.748,
        fontFamily: 'Poppins',
        fontSize: 26,
        fontWeight: 'bold',
        fill: '#ffffff',
      });
      canvas.add(ctaBtn, ctaText);
    }

    canvas.requestRenderAll();
    pushUndoSnapshot();
    syncSelectionInspector();
  };

  // Initialize Fabric Canvas
  useEffect(() => {
    if (!canvasElRef.current) return;
    const canvas = new Canvas(canvasElRef.current, {
      width: canvasWidth,
      height: canvasHeight,
      backgroundColor: pages[0]?.backgroundColor || '#ffffff',
      preserveObjectStacking: true,
    });
    fabricRef.current = canvas;

    const handleChange = () => {
      syncSelectionInspector();
      pushUndoSnapshot();
    };

    // Snap alignment guides to center
    const handleMoving = (e: any) => {
      if (!showGrid || !e?.target) return;
      const obj = e.target as FabricObject;
      const center = obj.getCenterPoint();
      const cw = canvas.getWidth() / 2;
      const ch = canvas.getHeight() / 2;
      if (Math.abs(center.x - cw) < 12) {
        obj.setPositionByOrigin({ x: cw, y: center.y } as any, 'center', 'center');
      }
      if (Math.abs(center.y - ch) < 12) {
        obj.setPositionByOrigin({ x: obj.getCenterPoint().x, y: ch } as any, 'center', 'center');
      }
    };

    canvas.on('selection:created', syncSelectionInspector);
    canvas.on('selection:updated', syncSelectionInspector);
    canvas.on('selection:cleared', syncSelectionInspector);
    canvas.on('object:modified', handleChange);
    canvas.on('object:added', syncSelectionInspector);
    canvas.on('object:removed', syncSelectionInspector);
    canvas.on('object:moving', handleMoving);

    // Load initial page or initial template/handoff
    const loadInitial = async () => {
      const handoff = store.consumeStudioHandoff('design');
      if (handoff) {
        setProjectTitle(handoff.title || 'Studio Design');
        if (handoff.kind === 'assistant-campaign' && handoff.meta) {
          const m = handoff.meta as any;
          populateDefaultPoster(canvas, {
            bg: m.colorBg || '#0f172a',
            accent: m.colorAccent || '#2563eb',
            badge: m.badgeText || 'FEATURED CAMPAIGN',
            headline: m.headline || handoff.title,
            subheadline: m.subheadline || m.adCopy || '',
            cta: m.ctaText || 'SHOP NOW',
            w: canvasWidth,
            h: canvasHeight,
          });
          if (handoff.url) {
            await addImageToCanvas(handoff.url, canvas);
          }
          showToast('AI Campaign loaded into Design Studio canvas!');
          return;
        }
        if (handoff.url) {
          await addImageToCanvas(handoff.url, canvas);
          showToast(`Imported "${handoff.title}" into Design Studio`);
          return;
        }
      }

      const firstPageJson = pages[0]?.canvasJson;
      if (firstPageJson && Object.keys(firstPageJson).length > 0) {
        isRestoringRef.current = true;
        await canvas.loadFromJSON(firstPageJson);
        canvas.requestRenderAll();
        isRestoringRef.current = false;
        pushUndoSnapshot();
        syncSelectionInspector();
      } else {
        const starterTpl = designTemplates[0] || DESIGN_TEMPLATES[0];
        populateDefaultPoster(canvas, {
          bg: starterTpl.backgroundColor,
          accent: starterTpl.accentColor,
          badge: starterTpl.badgeText,
          headline: starterTpl.headline,
          subheadline: starterTpl.subheadline,
          cta: starterTpl.ctaText,
          w: canvasWidth,
          h: canvasHeight,
        });
      }

      if (initialImageUrl) {
        await addImageToCanvas(initialImageUrl, canvas);
      }
    };

    void loadInitial();

    return () => {
      canvas.dispose();
      fabricRef.current = null;
    };
  }, []);

  // Listen for runtime handoffs while already mounted
  useEffect(() => {
    const onHandoff = async () => {
      const handoff = store.consumeStudioHandoff('design');
      const canvas = fabricRef.current;
      if (!handoff || !canvas) return;
      if (handoff.url) {
        await addImageToCanvas(handoff.url, canvas);
        showToast(`Inserted "${handoff.title}" into canvas`);
      }
    };
    window.addEventListener('vizora_studio_handoff', onHandoff);
    return () => window.removeEventListener('vizora_studio_handoff', onHandoff);
  }, []);

  // Update canvas dimensions cleanly when changed
  useEffect(() => {
    const canvas = fabricRef.current;
    if (!canvas) return;
    canvas.setDimensions({ width: canvasWidth, height: canvasHeight });
    canvas.requestRenderAll();
  }, [canvasWidth, canvasHeight]);

  // Autosave every 20s
  useEffect(() => {
    const timer = setInterval(() => {
      if (fabricRef.current && fabricRef.current.getObjects().length > 0) {
        saveDesignProject(true);
      }
    }, 20000);
    return () => clearInterval(timer);
  }, [projectId, projectTitle, pages, activePageIndex, canvasWidth, canvasHeight]);

  const addImageToCanvas = async (url: string, targetCanvas?: Canvas) => {
    const canvas = targetCanvas || fabricRef.current;
    if (!canvas || !url) return;
    try {
      const img = await FabricImage.fromURL(url, { crossOrigin: 'anonymous' });
      const maxW = canvas.getWidth() * 0.65;
      const maxH = canvas.getHeight() * 0.65;
      const scale = Math.min(maxW / (img.width || 400), maxH / (img.height || 400), 1);
      img.set({
        left: canvas.getWidth() * 0.18,
        top: canvas.getHeight() * 0.18,
        scaleX: scale,
        scaleY: scale,
      });
      canvas.add(img);
      canvas.setActiveObject(img);
      canvas.requestRenderAll();
      pushUndoSnapshot();
      syncSelectionInspector();
    } catch (err) {
      console.error('Image load error:', err);
      showToast('Could not load image onto canvas.');
    }
  };

  const applyTemplate = (tpl: DesignTemplate) => {
    const canvas = fabricRef.current;
    if (!canvas) return;
    setCategory(tpl.category);
    setCanvasWidth(tpl.width);
    setCanvasHeight(tpl.height);
    canvas.setDimensions({ width: tpl.width, height: tpl.height });
    populateDefaultPoster(canvas, {
      bg: tpl.backgroundColor,
      accent: tpl.accentColor,
      badge: tpl.badgeText,
      headline: tpl.headline,
      subheadline: tpl.subheadline,
      cta: tpl.ctaText,
      w: tpl.width,
      h: tpl.height,
    });
    showToast(`Applied template: ${tpl.title}`);
  };

  const addTextElement = (variant: 'heading' | 'subheading' | 'body') => {
    const canvas = fabricRef.current;
    if (!canvas) return;
    const config =
      variant === 'heading'
        ? { text: 'BOLD HEADLINE', size: 72, weight: '800', family: 'Montserrat' }
        : variant === 'subheading'
        ? { text: 'Compelling Subheadline Here', size: 42, weight: '600', family: 'Poppins' }
        : { text: 'Editable creative body paragraph for flyers, social posts & ads.', size: 28, weight: '400', family: 'Plus Jakarta Sans' };

    const tb = new Textbox(config.text, {
      left: canvas.getWidth() * 0.15,
      top: canvas.getHeight() * 0.4,
      width: canvas.getWidth() * 0.7,
      fontFamily: config.family,
      fontSize: config.size,
      fontWeight: config.weight,
      fill: '#1e293b',
    });
    canvas.add(tb);
    canvas.setActiveObject(tb);
    canvas.requestRenderAll();
    pushUndoSnapshot();
  };

  const applyTextEffect = (effect: 'shadow' | 'outline' | 'neon' | 'gradient') => {
    const canvas = fabricRef.current;
    const active = canvas?.getActiveObject();
    if (!canvas || !(active instanceof IText || active instanceof Textbox)) return;

    if (effect === 'shadow') {
      active.set({
        shadow: new Shadow({ color: 'rgba(15,23,42,0.45)', blur: 18, offsetX: 4, offsetY: 8 }),
        strokeWidth: 0,
      });
    } else if (effect === 'outline') {
      active.set({
        stroke: '#0f172a',
        strokeWidth: 3,
        shadow: null,
      });
    } else if (effect === 'neon') {
      active.set({
        fill: '#f0abfc',
        shadow: new Shadow({ color: '#a855f7', blur: 28, offsetX: 0, offsetY: 0 }),
      });
    } else if (effect === 'gradient') {
      active.set({
        fill: new Gradient({
          type: 'linear',
          coords: { x1: 0, y1: 0, x2: active.width || 300, y2: 0 },
          colorStops: [
            { offset: 0, color: '#2563eb' },
            { offset: 0.5, color: '#7c3aed' },
            { offset: 1, color: '#ec4899' },
          ],
        }),
      });
    }
    canvas.requestRenderAll();
    pushUndoSnapshot();
    syncSelectionInspector();
  };

  const addShape = (shape: 'rect' | 'rounded' | 'circle' | 'triangle' | 'star' | 'line' | 'photo-frame') => {
    const canvas = fabricRef.current;
    if (!canvas) return;
    const cx = canvas.getWidth() / 2 - 120;
    const cy = canvas.getHeight() / 2 - 120;
    let obj: FabricObject;

    if (shape === 'rect') {
      obj = new Rect({ left: cx, top: cy, width: 260, height: 180, fill: '#2563eb' });
    } else if (shape === 'rounded') {
      obj = new Rect({ left: cx, top: cy, width: 280, height: 180, rx: 32, ry: 32, fill: '#7c3aed' });
    } else if (shape === 'circle') {
      obj = new Circle({ left: cx, top: cy, radius: 110, fill: '#3b82f6' });
    } else if (shape === 'triangle') {
      obj = new Triangle({ left: cx, top: cy, width: 220, height: 200, fill: '#f59e0b' });
    } else if (shape === 'star') {
      const pts = [];
      const outer = 110;
      const inner = 48;
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? outer : inner;
        const a = (Math.PI / 5) * i - Math.PI / 2;
        pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
      }
      obj = new Polygon(pts, { left: cx, top: cy, fill: '#eab308' });
    } else if (shape === 'line') {
      obj = new Line([cx, cy + 80, cx + 320, cy + 80], {
        stroke: '#0f172a',
        strokeWidth: 8,
      });
    } else {
      obj = new Circle({
        left: cx,
        top: cy,
        radius: 150,
        fill: '#e2e8f0',
        stroke: '#2563eb',
        strokeWidth: 10,
      });
    }

    canvas.add(obj);
    canvas.setActiveObject(obj);
    canvas.requestRenderAll();
    pushUndoSnapshot();
  };

  const handleUploadImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      if (!dataUrl) return;
      store.addMediaItem({
        title: file.name,
        mediaType: 'image',
        sourceStudio: 'design',
        fileFormat: file.name.split('.').pop()?.toLowerCase() || 'png',
        url: dataUrl,
        thumbnailUrl: dataUrl,
        sizeMB: Math.round((file.size / (1024 * 1024)) * 100) / 100 || 0.2,
        tags: ['design-upload'],
      });
      await addImageToCanvas(dataUrl);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const applyImageFilters = (
    b = imgBrightness,
    c = imgContrast,
    s = imgSaturation,
    bl = imgBlur,
    gs = imgGrayscale,
    sp = imgSepia
  ) => {
    const canvas = fabricRef.current;
    const active = canvas?.getActiveObject();
    if (!canvas || !(active instanceof FabricImage)) return;

    const list: any[] = [];
    if (b !== 0) list.push(new filters.Brightness({ brightness: b }));
    if (c !== 0) list.push(new filters.Contrast({ contrast: c }));
    if (s !== 0) list.push(new filters.Saturation({ saturation: s }));
    if (bl > 0) list.push(new filters.Blur({ blur: bl }));
    if (gs) list.push(new filters.Grayscale());
    if (sp) list.push(new filters.Sepia());

    active.filters = list;
    active.applyFilters();
    canvas.requestRenderAll();
    pushUndoSnapshot();
  };

  const applyImageCrop = (preset: 'none' | 'square' | 'landscape' | 'portrait') => {
    const canvas = fabricRef.current;
    const active = canvas?.getActiveObject();
    if (!canvas || !(active instanceof FabricImage)) return;
    setCropPreset(preset);
    const origW = active.getElement()?.width || active.width || 600;
    const origH = active.getElement()?.height || active.height || 600;

    if (preset === 'none') {
      active.set({ cropX: 0, cropY: 0, width: origW, height: origH });
    } else if (preset === 'square') {
      const size = Math.min(origW, origH);
      active.set({
        cropX: Math.round((origW - size) / 2),
        cropY: Math.round((origH - size) / 2),
        width: size,
        height: size,
      });
    } else if (preset === 'landscape') {
      const targetW = origW;
      const targetH = Math.min(origH, Math.round((origW * 9) / 16));
      active.set({
        cropX: 0,
        cropY: Math.round((origH - targetH) / 2),
        width: targetW,
        height: targetH,
      });
    } else if (preset === 'portrait') {
      const targetH = origH;
      const targetW = Math.min(origW, Math.round((origH * 4) / 5));
      active.set({
        cropX: Math.round((origW - targetW) / 2),
        cropY: 0,
        width: targetW,
        height: targetH,
      });
    }
    canvas.requestRenderAll();
    pushUndoSnapshot();
  };

  const handleUndo = async () => {
    const canvas = fabricRef.current;
    if (!canvas || undoStackRef.current.length <= 1) return;
    const current = undoStackRef.current.pop()!;
    redoStackRef.current.push(current);
    const prev = undoStackRef.current[undoStackRef.current.length - 1];
    isRestoringRef.current = true;
    await canvas.loadFromJSON(JSON.parse(prev));
    canvas.requestRenderAll();
    isRestoringRef.current = false;
    syncSelectionInspector();
  };

  const handleRedo = async () => {
    const canvas = fabricRef.current;
    if (!canvas || redoStackRef.current.length === 0) return;
    const next = redoStackRef.current.pop()!;
    undoStackRef.current.push(next);
    isRestoringRef.current = true;
    await canvas.loadFromJSON(JSON.parse(next));
    canvas.requestRenderAll();
    isRestoringRef.current = false;
    syncSelectionInspector();
  };

  const handleCopy = async () => {
    const active = fabricRef.current?.getActiveObject();
    if (!active) return;
    clipboardRef.current = await active.clone();
    showToast('Layer copied');
  };

  const handlePaste = async () => {
    const canvas = fabricRef.current;
    if (!canvas || !clipboardRef.current) return;
    const cloned = await clipboardRef.current.clone();
    cloned.set({
      left: (cloned.left || 40) + 32,
      top: (cloned.top || 40) + 32,
    });
    canvas.add(cloned);
    canvas.setActiveObject(cloned);
    canvas.requestRenderAll();
    pushUndoSnapshot();
  };

  const handleGroupSelection = () => {
    const canvas = fabricRef.current;
    if (!canvas) return;
    const active = canvas.getActiveObject();
    if (!active) return;

    if (active instanceof ActiveSelection) {
      const objs = active.getObjects();
      canvas.discardActiveObject();
      objs.forEach((o) => canvas.remove(o));
      const grp = new Group(objs);
      canvas.add(grp);
      canvas.setActiveObject(grp);
      canvas.requestRenderAll();
      pushUndoSnapshot();
      syncSelectionInspector();
      showToast('Grouped selected layers');
    } else if (active instanceof Group) {
      const items = active.removeAll();
      canvas.remove(active);
      items.forEach((item) => canvas.add(item));
      canvas.requestRenderAll();
      pushUndoSnapshot();
      syncSelectionInspector();
      showToast('Ungrouped layers');
    }
  };

  const toggleLockActive = () => {
    const canvas = fabricRef.current;
    const active = canvas?.getActiveObject();
    if (!canvas || !active) return;
    const nextLocked = !Boolean(active.lockMovementX);
    active.set({
      lockMovementX: nextLocked,
      lockMovementY: nextLocked,
      lockScalingX: nextLocked,
      lockScalingY: nextLocked,
      lockRotation: nextLocked,
      hasControls: !nextLocked,
    });
    setActiveLocked(nextLocked);
    canvas.requestRenderAll();
    syncSelectionInspector();
  };

  const deleteActive = () => {
    const canvas = fabricRef.current;
    const active = canvas?.getActiveObject();
    if (!canvas || !active) return;
    if (active instanceof ActiveSelection) {
      active.getObjects().forEach((o) => canvas.remove(o));
    } else {
      canvas.remove(active);
    }
    canvas.discardActiveObject();
    canvas.requestRenderAll();
    pushUndoSnapshot();
    syncSelectionInspector();
  };

  const moveLayerOrder = (index: number, direction: 'up' | 'down') => {
    const canvas = fabricRef.current;
    if (!canvas) return;
    const objs = canvas.getObjects();
    const target = objs[index];
    if (!target) return;
    if (direction === 'up') canvas.bringObjectForward(target);
    else canvas.sendObjectBackwards(target);
    canvas.requestRenderAll();
    pushUndoSnapshot();
    syncSelectionInspector();
  };

  const selectLayerByIndex = (index: number) => {
    const canvas = fabricRef.current;
    if (!canvas) return;
    const target = canvas.getObjects()[index];
    if (target) {
      canvas.setActiveObject(target);
      canvas.requestRenderAll();
      syncSelectionInspector();
    }
  };

  // Multi-page management
  const snapshotActivePage = (): DesignPageData[] => {
    const canvas = fabricRef.current;
    const nextPages = [...pages];
    if (canvas && nextPages[activePageIndex]) {
      nextPages[activePageIndex] = {
        ...nextPages[activePageIndex],
        backgroundColor: typeof canvas.backgroundColor === 'string' ? canvas.backgroundColor : '#ffffff',
        canvasJson: canvas.toJSON(),
        thumbnailUrl: canvas.toDataURL({ format: 'png', multiplier: 0.25 }),
      };
    }
    return nextPages;
  };

  const switchPage = async (targetIdx: number) => {
    const canvas = fabricRef.current;
    if (!canvas || targetIdx === activePageIndex || !pages[targetIdx]) return;
    const updated = snapshotActivePage();
    setPages(updated);
    setActivePageIndex(targetIdx);

    const targetPage = updated[targetIdx];
    isRestoringRef.current = true;
    canvas.clear();
    canvas.backgroundColor = targetPage.backgroundColor || '#ffffff';
    if (targetPage.canvasJson && Object.keys(targetPage.canvasJson).length > 0) {
      await canvas.loadFromJSON(targetPage.canvasJson);
    }
    canvas.requestRenderAll();
    isRestoringRef.current = false;
    undoStackRef.current = [JSON.stringify(canvas.toJSON())];
    redoStackRef.current = [];
    syncSelectionInspector();
  };

  const addPage = async () => {
    const updated = snapshotActivePage();
    const newPage: DesignPageData = {
      id: `page_${Date.now()}`,
      name: `Page ${updated.length + 1}`,
      backgroundColor: '#ffffff',
      canvasJson: {},
    };
    const nextPages = [...updated, newPage];
    setPages(nextPages);
    const canvas = fabricRef.current;
    if (canvas) {
      setActivePageIndex(nextPages.length - 1);
      isRestoringRef.current = true;
      canvas.clear();
      canvas.backgroundColor = '#ffffff';
      canvas.requestRenderAll();
      isRestoringRef.current = false;
      syncSelectionInspector();
    }
  };

  const duplicateCurrentPage = async () => {
    const updated = snapshotActivePage();
    const cur = updated[activePageIndex];
    if (!cur) return;
    const clone: DesignPageData = {
      ...JSON.parse(JSON.stringify(cur)),
      id: `page_${Date.now()}`,
      name: `${cur.name} Copy`,
    };
    const nextPages = [...updated, clone];
    setPages(nextPages);
    setActivePageIndex(nextPages.length - 1);
    showToast('Page duplicated');
  };

  const deleteCurrentPage = async (idx: number) => {
    if (pages.length <= 1) return;
    const filtered = pages.filter((_, i) => i !== idx);
    const nextIdx = Math.max(0, Math.min(idx, filtered.length - 1));
    setPages(filtered);
    setActivePageIndex(nextIdx);
    const canvas = fabricRef.current;
    if (canvas && filtered[nextIdx]) {
      isRestoringRef.current = true;
      canvas.clear();
      canvas.backgroundColor = filtered[nextIdx].backgroundColor || '#ffffff';
      if (Object.keys(filtered[nextIdx].canvasJson || {}).length > 0) {
        await canvas.loadFromJSON(filtered[nextIdx].canvasJson);
      }
      canvas.requestRenderAll();
      isRestoringRef.current = false;
      syncSelectionInspector();
    }
  };

  const saveDesignProject = (silent = false) => {
    const updatedPages = snapshotActivePage();
    setPages(updatedPages);
    const thumb = updatedPages[0]?.thumbnailUrl || fabricRef.current?.toDataURL({ format: 'png', multiplier: 0.35 });

    const proj: DesignProject = {
      id: projectId,
      userId: user.id,
      title: projectTitle.trim() || 'Untitled Design',
      type: 'design',
      thumbnailUrl: thumb,
      createdAt: designInit?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      sizeMB: Number((updatedPages.length * 0.85).toFixed(2)),
      isDraft: false,
      data: {
        category,
        width: canvasWidth,
        height: canvasHeight,
        pages: updatedPages,
        activePageIndex,
      },
    };
    store.saveProject(proj);
    setLastSavedAt(new Date().toLocaleTimeString());
    if (!silent) {
      if (thumb) {
        store.addMediaItem({
          title: proj.title,
          mediaType: 'design',
          sourceStudio: 'design',
          fileFormat: 'png',
          url: thumb,
          thumbnailUrl: thumb,
          sizeMB: 0.5,
          width: canvasWidth,
          height: canvasHeight,
          tags: ['design', category],
        });
      }
      showToast('Design saved to My Projects & Shared Media Library (0 credits)');
    }
  };

  const handleRealExport = async () => {
    const canvas = fabricRef.current;
    if (!canvas) return;
    setIsExporting(true);
    try {
      const updatedPages = snapshotActivePage();
      setPages(updatedPages);

      if (exportFormat === 'pdf') {
        const orientation = canvasWidth >= canvasHeight ? 'landscape' : 'portrait';
        const pdf = new jsPDF({
          orientation,
          unit: 'px',
          format: [canvasWidth, canvasHeight],
        });

        const tempCanvasEl = document.createElement('canvas');
        const tempFabric = new Canvas(tempCanvasEl, { width: canvasWidth, height: canvasHeight });

        for (let i = 0; i < updatedPages.length; i++) {
          const p = updatedPages[i];
          if (i > 0) pdf.addPage([canvasWidth, canvasHeight], orientation);
          tempFabric.clear();
          tempFabric.backgroundColor = p.backgroundColor || '#ffffff';
          if (p.canvasJson && Object.keys(p.canvasJson).length > 0) {
            await tempFabric.loadFromJSON(p.canvasJson);
          }
          tempFabric.requestRenderAll();
          const imgData = tempFabric.toDataURL({
            format: 'jpeg',
            quality: 0.94,
            multiplier: exportMultiplier,
          });
          pdf.addImage(imgData, 'JPEG', 0, 0, canvasWidth, canvasHeight);
        }
        tempFabric.dispose();
        const filename = `${projectTitle.replace(/\s+/g, '_')}.pdf`;
        pdf.save(filename);
        store.addExport({
          id: `exp_${Date.now()}`,
          userId: user.id,
          projectId,
          title: filename,
          fileFormat: 'PDF',
          fileSizeMB: Number((updatedPages.length * 1.1).toFixed(2)),
          downloadUrl: updatedPages[0]?.thumbnailUrl || '',
          projectType: 'design',
          exportedAt: new Date().toISOString(),
          resolution: `${canvasWidth * exportMultiplier}x${canvasHeight * exportMultiplier}`,
        });
        showToast(`Multi-page PDF exported (${updatedPages.length} pages)`);
      } else {
        const origBg = canvas.backgroundColor;
        if (exportFormat === 'transparent-png') {
          canvas.backgroundColor = '';
          canvas.requestRenderAll();
        }

        const formatArg = exportFormat === 'jpg' ? 'jpeg' : 'png';
        const dataUrl = canvas.toDataURL({
          format: formatArg,
          quality: 0.96,
          multiplier: exportMultiplier,
        });

        if (exportFormat === 'transparent-png') {
          canvas.backgroundColor = origBg;
          canvas.requestRenderAll();
        }

        const ext = exportFormat === 'jpg' ? 'jpg' : 'png';
        const filename = `${projectTitle.replace(/\s+/g, '_')}.${ext}`;
        const link = document.createElement('a');
        link.href = dataUrl;
        link.download = filename;
        link.click();

        store.addExport({
          id: `exp_${Date.now()}`,
          userId: user.id,
          projectId,
          title: filename,
          fileFormat: exportFormat === 'transparent-png' ? 'PNG (Transparent)' : ext.toUpperCase(),
          fileSizeMB: 1.4,
          downloadUrl: dataUrl,
          projectType: 'design',
          exportedAt: new Date().toISOString(),
          resolution: `${canvasWidth * exportMultiplier}x${canvasHeight * exportMultiplier}`,
        });
        store.addMediaItem({
          title: filename,
          mediaType: 'export',
          sourceStudio: 'design',
          fileFormat: ext,
          url: dataUrl,
          thumbnailUrl: dataUrl,
          sizeMB: 1.4,
          width: canvasWidth * exportMultiplier,
          height: canvasHeight * exportMultiplier,
          tags: ['export', 'design'],
        });
        showToast(`Exported ${filename} (${canvasWidth * exportMultiplier}×${canvasHeight * exportMultiplier})`);
      }
      setExportModalOpen(false);
    } catch (err) {
      console.error('Export error:', err);
      showToast('Export failed cleanly. Check cross-origin image sources.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleSendToVideoStudio = () => {
    const canvas = fabricRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL({ format: 'png', multiplier: 2 });
    store.addMediaItem({
      title: `${projectTitle} Graphic`,
      mediaType: 'design',
      sourceStudio: 'design',
      fileFormat: 'png',
      url: dataUrl,
      thumbnailUrl: dataUrl,
      sizeMB: 1.2,
      width: canvasWidth * 2,
      height: canvasHeight * 2,
      tags: ['design-to-video'],
    });
    store.setStudioHandoff({
      targetStudio: 'video',
      kind: 'design-layer',
      title: `${projectTitle}`,
      url: dataUrl,
      thumbnailUrl: dataUrl,
    });
    onNavigate?.('video-editor');
  };

  const updateActiveProp = (key: string, value: any) => {
    const canvas = fabricRef.current;
    const active = canvas?.getActiveObject();
    if (!canvas || !active) return;
    active.set(key as any, value);
    canvas.requestRenderAll();
    pushUndoSnapshot();
  };

  const filteredTemplates = designTemplates.filter((t) => {
    const catMatch = selectedCategory === 'All' || t.category === selectedCategory;
    const q = templateSearch.trim().toLowerCase();
    const qMatch = !q || t.title.toLowerCase().includes(q) || t.category.toLowerCase().includes(q);
    return catMatch && qMatch;
  });

  return (
    <div className="min-h-[calc(100vh-72px)] bg-slate-100 flex flex-col">
      {/* Top Studio Bar */}
      <div className="bg-white border-b border-slate-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-purple-600 text-white flex items-center justify-center shadow-sm">
            <LayoutTemplate className="w-4 h-4" />
          </div>
          <div>
            <input
              type="text"
              value={projectTitle}
              onChange={(e) => setProjectTitle(e.target.value)}
              className="font-bold text-slate-900 bg-transparent border-b border-transparent hover:border-slate-300 focus:border-blue-600 focus:outline-none text-sm sm:text-base px-1"
            />
            <div className="flex items-center gap-2 text-[11px] text-slate-500 px-1">
              <span>{canvasWidth}×{canvasHeight}px</span>
              <span>•</span>
              <span>{pages.length} {pages.length === 1 ? 'Page' : 'Pages'}</span>
              {lastSavedAt && (
                <>
                  <span>•</span>
                  <span className="text-emerald-600 font-medium">Autosaved {lastSavedAt}</span>
                </>
              )}
            </div>
          </div>

          <select
            value={`${canvasWidth}x${canvasHeight}`}
            onChange={(e) => {
              const [w, h] = e.target.value.split('x').map(Number);
              if (w && h) {
                setCanvasWidth(w);
                setCanvasHeight(h);
              }
            }}
            className="text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-700"
          >
            {CANVAS_PRESETS.map((p) => (
              <option key={p.label} value={`${p.width}x${p.height}`}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            onClick={handleUndo}
            title="Undo"
            className="p-2 rounded-lg text-slate-600 hover:bg-slate-100"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            onClick={handleRedo}
            title="Redo"
            className="p-2 rounded-lg text-slate-600 hover:bg-slate-100"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          <button
            onClick={handleCopy}
            title="Copy Layer"
            className="p-2 rounded-lg text-slate-600 hover:bg-slate-100"
          >
            <Copy className="w-4 h-4" />
          </button>
          <button
            onClick={handlePaste}
            title="Paste Layer"
            className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-100 border border-slate-200"
          >
            Paste
          </button>
          <button
            onClick={() => setShowRulers((v) => !v)}
            className={`p-2 rounded-lg text-xs flex items-center gap-1 ${showRulers ? 'bg-blue-50 text-blue-600' : 'text-slate-600 hover:bg-slate-100'}`}
            title="Toggle Rulers"
          >
            <Ruler className="w-4 h-4" />
          </button>
          <button
            onClick={() => setShowGrid((v) => !v)}
            className={`p-2 rounded-lg text-xs flex items-center gap-1 ${showGrid ? 'bg-blue-50 text-blue-600' : 'text-slate-600 hover:bg-slate-100'}`}
            title="Toggle Grid & Snap Guides"
          >
            <Grid className="w-4 h-4" />
          </button>

          <button
            onClick={() => saveDesignProject(false)}
            className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" /> Save (Free)
          </button>
          <button
            onClick={handleSendToVideoStudio}
            className="px-3 py-1.5 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 text-xs font-semibold flex items-center gap-1.5"
          >
            <Film className="w-3.5 h-3.5" /> Send to Video Studio
          </button>
          <button
            onClick={() => setExportModalOpen(true)}
            className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 text-white text-xs font-bold shadow-sm hover:opacity-95 flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> Export PNG / JPG / PDF
          </button>
        </div>
      </div>

      {statusNotice && (
        <div className="bg-slate-900 text-white text-xs font-medium px-4 py-2 flex items-center justify-center gap-2">
          <Check className="w-3.5 h-3.5 text-emerald-400" />
          {statusNotice}
        </div>
      )}

      {/* Main 3-Column Studio Body */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
        {/* Left Navigation + Tool Drawer */}
        <div className="flex bg-white border-r border-slate-200 lg:w-[340px] shrink-0">
          <div className="w-16 bg-slate-900 text-slate-400 flex flex-col items-center py-3 gap-2 shrink-0">
            {[
              { id: 'templates', label: 'Templates', icon: LayoutTemplate },
              { id: 'text', label: 'Text', icon: TypeIcon },
              { id: 'elements', label: 'Elements', icon: Shapes },
              { id: 'uploads', label: 'Media', icon: Upload },
              { id: 'background', label: 'Backdrop', icon: Palette },
              { id: 'layers', label: 'Layers', icon: Layers },
            ].map((item) => {
              const Icon = item.icon;
              const active = leftTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setLeftTab(item.id as any)}
                  className={`w-12 py-2.5 rounded-xl flex flex-col items-center gap-1 text-[10px] font-semibold transition ${
                    active ? 'bg-blue-600 text-white' : 'hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex-1 p-3.5 overflow-y-auto max-h-[420px] lg:max-h-[calc(100vh-190px)]">
            {leftTab === 'templates' && (
              <div className="space-y-3">
                <input
                  type="text"
                  value={templateSearch}
                  onChange={(e) => setTemplateSearch(e.target.value)}
                  placeholder="Search templates..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50"
                />
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-medium rounded-xl border border-slate-200 bg-white"
                >
                  <option value="All">All 14 Template Categories</option>
                  {TEMPLATE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2.5">
                  {filteredTemplates.map((tpl) => (
                    <button
                      key={tpl.id}
                      onClick={() => applyTemplate(tpl)}
                      className="text-left rounded-xl border border-slate-200 overflow-hidden hover:border-blue-500 hover:shadow-md transition group"
                    >
                      <div
                        className="h-24 p-2.5 flex flex-col justify-between"
                        style={{ backgroundColor: tpl.backgroundColor }}
                      >
                        <span
                          className="inline-block px-1.5 py-0.5 rounded text-[8px] font-bold text-white w-fit"
                          style={{ backgroundColor: tpl.accentColor }}
                        >
                          {tpl.badgeText || tpl.category}
                        </span>
                        <div className="text-[11px] font-extrabold leading-tight truncate text-white mix-blend-difference">
                          {tpl.headline}
                        </div>
                      </div>
                      <div className="p-2 bg-white">
                        <div className="text-[11px] font-bold text-slate-800 truncate">{tpl.title}</div>
                        <div className="text-[10px] text-slate-500">{tpl.width}×{tpl.height}</div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {leftTab === 'text' && (
              <div className="space-y-3">
                <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">Add Text Layers</h3>
                <button
                  onClick={() => addTextElement('heading')}
                  className="w-full py-3 px-4 rounded-xl bg-slate-900 text-white font-extrabold text-base text-left hover:bg-slate-800"
                >
                  + Add Bold Heading
                </button>
                <button
                  onClick={() => addTextElement('subheading')}
                  className="w-full py-2.5 px-4 rounded-xl bg-slate-100 text-slate-900 font-bold text-sm text-left hover:bg-slate-200"
                >
                  + Add Subheading
                </button>
                <button
                  onClick={() => addTextElement('body')}
                  className="w-full py-2.5 px-4 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 text-xs text-left hover:bg-slate-100"
                >
                  + Add Body Paragraph
                </button>

                <div className="pt-3 border-t border-slate-200">
                  <h4 className="text-xs font-bold text-slate-700 mb-2">1-Click Text Effects (Select Text)</h4>
                  <div className="grid grid-cols-2 gap-2">
                    <button onClick={() => applyTextEffect('shadow')} className="p-2 rounded-xl border border-slate-200 text-xs font-semibold hover:bg-slate-50">
                      Drop Shadow
                    </button>
                    <button onClick={() => applyTextEffect('outline')} className="p-2 rounded-xl border border-slate-200 text-xs font-semibold hover:bg-slate-50">
                      Bold Outline
                    </button>
                    <button onClick={() => applyTextEffect('neon')} className="p-2 rounded-xl border border-purple-200 bg-purple-50 text-purple-700 text-xs font-semibold">
                      Neon Glow
                    </button>
                    <button onClick={() => applyTextEffect('gradient')} className="p-2 rounded-xl border border-blue-200 bg-gradient-to-r from-blue-600 to-purple-600 text-white text-xs font-semibold">
                      Gradient Fill
                    </button>
                  </div>
                </div>
              </div>
            )}

            {leftTab === 'elements' && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-2">Shapes & Frames</h3>
                  <div className="grid grid-cols-2 gap-2">
                    <button onClick={() => addShape('rect')} className="p-2.5 rounded-xl border border-slate-200 text-xs font-semibold hover:bg-blue-50">Rectangle</button>
                    <button onClick={() => addShape('rounded')} className="p-2.5 rounded-xl border border-slate-200 text-xs font-semibold hover:bg-blue-50">Rounded Card</button>
                    <button onClick={() => addShape('circle')} className="p-2.5 rounded-xl border border-slate-200 text-xs font-semibold hover:bg-blue-50">Circle</button>
                    <button onClick={() => addShape('triangle')} className="p-2.5 rounded-xl border border-slate-200 text-xs font-semibold hover:bg-blue-50">Triangle</button>
                    <button onClick={() => addShape('star')} className="p-2.5 rounded-xl border border-slate-200 text-xs font-semibold hover:bg-blue-50">Star Badge</button>
                    <button onClick={() => addShape('line')} className="p-2.5 rounded-xl border border-slate-200 text-xs font-semibold hover:bg-blue-50">Divider Line</button>
                    <button onClick={() => addShape('photo-frame')} className="col-span-2 p-2.5 rounded-xl border border-purple-200 bg-purple-50 text-purple-700 text-xs font-semibold">
                      + Circular Photo Frame
                    </button>
                  </div>
                </div>

                <div>
                  <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-2 flex items-center gap-1">
                    <Sticker className="w-3.5 h-3.5 text-purple-600" /> Promo Stickers & Badges
                  </h3>
                  <div className="grid grid-cols-2 gap-2">
                    {VIDEO_STICKER_ASSETS.map((stk) => (
                      <button
                        key={stk.id}
                        onClick={() => void addImageToCanvas(stk.url)}
                        className="p-1.5 rounded-xl border border-slate-200 hover:border-blue-500 bg-slate-50"
                      >
                        <img src={stk.url} alt={stk.label} className="w-full h-10 object-contain" />
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {leftTab === 'uploads' && (
              <div className="space-y-3">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleUploadImage}
                  className="hidden"
                />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full py-3 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-sm"
                >
                  <Upload className="w-4 h-4" /> Upload Image (PNG / JPG / WebP)
                </button>
                <div className="flex items-center justify-between pt-2">
                  <h4 className="text-xs font-bold text-slate-700 flex items-center gap-1">
                    <FolderOpen className="w-3.5 h-3.5" /> Shared Media Library
                  </h4>
                  <button
                    onClick={() => onNavigate?.('ai-tools')}
                    className="text-[11px] text-blue-600 font-semibold hover:underline flex items-center gap-0.5"
                  >
                    <Sparkles className="w-3 h-3" /> Generate AI
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {mediaLibrary
                    .filter((m) => m.mediaType === 'image' || m.mediaType === 'design' || m.mediaType === 'export')
                    .slice(0, 16)
                    .map((item) => (
                      <button
                        key={item.id}
                        onClick={() => void addImageToCanvas(item.url)}
                        className="rounded-xl border border-slate-200 overflow-hidden hover:border-blue-500 text-left bg-slate-50"
                      >
                        <img
                          src={item.thumbnailUrl || item.url}
                          alt={item.title}
                          className="w-full h-20 object-cover"
                        />
                        <div className="p-1.5 text-[10px] font-semibold text-slate-700 truncate">
                          {item.title}
                        </div>
                      </button>
                    ))}
                </div>
              </div>
            )}

            {leftTab === 'background' && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-2">Solid Colors</h3>
                  <div className="grid grid-cols-6 gap-2">
                    {BG_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        onClick={() => {
                          const c = fabricRef.current;
                          if (!c) return;
                          setTransparentMode(false);
                          c.backgroundColor = hex;
                          c.requestRenderAll();
                          pushUndoSnapshot();
                        }}
                        className="w-8 h-8 rounded-lg border border-slate-300 shadow-sm"
                        style={{ backgroundColor: hex }}
                        title={hex}
                      />
                    ))}
                  </div>
                </div>
                <div>
                  <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-2">Studio Gradients</h3>
                  <div className="space-y-2">
                    {GRADIENT_PRESETS.map((g) => (
                      <button
                        key={g.name}
                        onClick={() => {
                          const c = fabricRef.current;
                          if (!c) return;
                          setTransparentMode(false);
                          c.backgroundColor = new Gradient({
                            type: 'linear',
                            coords: { x1: 0, y1: 0, x2: c.getWidth(), y2: c.getHeight() },
                            colorStops: [
                              { offset: 0, color: g.c1 },
                              { offset: 1, color: g.c2 },
                            ],
                          });
                          c.requestRenderAll();
                          pushUndoSnapshot();
                        }}
                        className="w-full h-10 rounded-xl px-3 text-left text-xs font-bold text-white shadow-sm flex items-center"
                        style={{ background: `linear-gradient(135deg, ${g.c1}, ${g.c2})` }}
                      >
                        {g.name}
                      </button>
                    ))}
                  </div>
                </div>
                <button
                  onClick={() => {
                    const c = fabricRef.current;
                    if (!c) return;
                    setTransparentMode(true);
                    c.backgroundColor = '';
                    c.requestRenderAll();
                    showToast('Transparent background enabled for PNG export');
                  }}
                  className="w-full py-2.5 rounded-xl border border-dashed border-slate-400 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Enable Transparent Canvas
                </button>
              </div>
            )}

            {leftTab === 'layers' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between mb-1">
                  <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">Layer Stack</h3>
                  <button
                    onClick={handleGroupSelection}
                    className="text-[11px] font-semibold text-blue-600 hover:underline flex items-center gap-1"
                  >
                    <Ungroup className="w-3 h-3" /> Group/Ungroup
                  </button>
                </div>
                {layers.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center">No layers yet on this page.</p>
                ) : (
                  layers.map((l) => (
                    <div
                      key={`${l.index}-${l.label}`}
                      onClick={() => selectLayerByIndex(l.index)}
                      className={`p-2 rounded-xl border text-xs flex items-center justify-between gap-2 cursor-pointer ${
                        l.isActive ? 'border-blue-500 bg-blue-50' : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="truncate font-medium text-slate-800 flex items-center gap-1.5">
                        {l.locked && <Lock className="w-3 h-3 text-amber-600 shrink-0" />}
                        <span className="truncate">{l.label}</span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                        <button onClick={() => moveLayerOrder(l.index, 'up')} className="p-1 hover:bg-slate-200 rounded" title="Bring Forward">
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button onClick={() => moveLayerOrder(l.index, 'down')} className="p-1 hover:bg-slate-200 rounded" title="Send Backward">
                          <ArrowDown className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>

        {/* Center Canvas Viewport + Multi-Page Strip */}
        <div className="flex-1 flex flex-col bg-slate-200/80 overflow-hidden">
          <div className="flex-1 overflow-auto flex items-center justify-center p-8 relative">
            {/* Optional Rulers & Canvas Frame */}
            <div className="relative inline-block">
              {showRulers && (
                <div
                  className="h-5 bg-slate-800 text-[9px] font-mono text-slate-300 flex items-center justify-between px-2 rounded-t-md"
                  style={{ width: canvasWidth * zoom }}
                >
                  <span>0px</span>
                  <span>{Math.round(canvasWidth / 2)}px</span>
                  <span>{canvasWidth}px</span>
                </div>
              )}
              <div
                className={`relative shadow-2xl border border-slate-300 overflow-hidden ${
                  transparentMode ? 'bg-[conic-gradient(#e2e8f0_90deg,#ffffff_90deg_180deg,#e2e8f0_180deg_270deg,#ffffff_270deg)] bg-[length:20px_20px]' : 'bg-white'
                }`}
                style={{
                  width: canvasWidth * zoom,
                  height: canvasHeight * zoom,
                }}
              >
                <div
                  style={{
                    transform: `scale(${zoom})`,
                    transformOrigin: 'top left',
                    width: canvasWidth,
                    height: canvasHeight,
                  }}
                >
                  <canvas ref={canvasElRef} />
                </div>
                {showGrid && (
                  <div
                    className="pointer-events-none absolute inset-0"
                    style={{
                      backgroundImage:
                        'linear-gradient(to right, rgba(37,99,235,0.1) 1px, transparent 1px), linear-gradient(to bottom, rgba(37,99,235,0.1) 1px, transparent 1px)',
                      backgroundSize: `${(canvasWidth * zoom) / 8}px ${(canvasHeight * zoom) / 8}px`,
                    }}
                  />
                )}
              </div>
            </div>
          </div>

          {/* Multi-Page & Zoom Bottom Bar */}
          <div className="bg-white border-t border-slate-200 px-4 py-2 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 overflow-x-auto">
              {pages.map((p, idx) => (
                <div
                  key={p.id}
                  onClick={() => void switchPage(idx)}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-2 cursor-pointer shrink-0 ${
                    idx === activePageIndex
                      ? 'border-blue-600 bg-blue-50 text-blue-700'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <span>{p.name}</span>
                  {pages.length > 1 && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        void deleteCurrentPage(idx);
                      }}
                      className="text-slate-400 hover:text-red-500"
                      title="Delete Page"
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
              <button
                onClick={() => void addPage()}
                className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 flex items-center gap-1 shrink-0"
              >
                <FilePlus className="w-3.5 h-3.5" /> Add Page
              </button>
              <button
                onClick={() => void duplicateCurrentPage()}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-600 flex items-center gap-1 shrink-0"
              >
                <Plus className="w-3 h-3" /> Duplicate
              </button>
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-600">
              <button
                onClick={() => setZoom((z) => Math.max(0.2, Number((z - 0.08).toFixed(2))))}
                className="p-1.5 rounded-lg hover:bg-slate-100"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="font-mono w-12 text-center">{Math.round(zoom * 100)}%</span>
              <button
                onClick={() => setZoom((z) => Math.min(1.4, Number((z + 0.08).toFixed(2))))}
                className="p-1.5 rounded-lg hover:bg-slate-100"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Right Properties Inspector */}
        <div className="lg:w-72 bg-white border-l border-slate-200 p-4 overflow-y-auto shrink-0 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5 text-blue-600" />
              {activeType ? `${activeType} Properties` : 'Canvas Inspector'}
            </h3>
            {activeType && (
              <div className="flex items-center gap-1">
                <button
                  onClick={toggleLockActive}
                  className={`p-1.5 rounded-lg ${activeLocked ? 'bg-amber-100 text-amber-700' : 'hover:bg-slate-100 text-slate-600'}`}
                  title={activeLocked ? 'Unlock Layer' : 'Lock Layer'}
                >
                  {activeLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                </button>
                <button
                  onClick={deleteActive}
                  className="p-1.5 rounded-lg hover:bg-red-50 text-red-600"
                  title="Delete Layer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {!activeType ? (
            <div className="text-xs text-slate-500 space-y-3">
              <p>Click any text, image, sticker, or shape on the canvas to customize typography, filters, crop, borders, and shadows.</p>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="font-bold text-slate-700">Custom Dimensions</div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[11px]">
                    Width
                    <input
                      type="number"
                      value={canvasWidth}
                      onChange={(e) => setCanvasWidth(Math.max(200, Number(e.target.value) || 1080))}
                      className="w-full mt-1 px-2 py-1 rounded-lg border border-slate-200 bg-white"
                    />
                  </label>
                  <label className="text-[11px]">
                    Height
                    <input
                      type="number"
                      value={canvasHeight}
                      onChange={(e) => setCanvasHeight(Math.max(200, Number(e.target.value) || 1080))}
                      className="w-full mt-1 px-2 py-1 rounded-lg border border-slate-200 bg-white"
                    />
                  </label>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4 text-xs">
              {/* Typography Controls */}
              {(activeType === 'i-text' || activeType === 'textbox' || activeType === 'text') && (
                <div className="space-y-3 pb-3 border-b border-slate-200">
                  <label className="block font-semibold text-slate-700">
                    Font Family
                    <select
                      value={propFontFamily}
                      onChange={(e) => {
                        setPropFontFamily(e.target.value);
                        updateActiveProp('fontFamily', e.target.value);
                      }}
                      className="w-full mt-1 px-2.5 py-2 rounded-xl border border-slate-200 bg-slate-50"
                    >
                      {FONT_FAMILIES.map((f) => (
                        <option key={f} value={f}>{f}</option>
                      ))}
                    </select>
                  </label>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="font-semibold text-slate-700">
                      Font Size
                      <input
                        type="number"
                        min={10}
                        max={220}
                        value={propFontSize}
                        onChange={(e) => {
                          const v = Number(e.target.value) || 32;
                          setPropFontSize(v);
                          updateActiveProp('fontSize', v);
                        }}
                        className="w-full mt-1 px-2.5 py-1.5 rounded-xl border border-slate-200"
                      />
                    </label>
                    <label className="font-semibold text-slate-700">
                      Letter Spacing
                      <input
                        type="number"
                        value={propCharSpacing}
                        onChange={(e) => {
                          const v = Number(e.target.value) || 0;
                          setPropCharSpacing(v);
                          updateActiveProp('charSpacing', v);
                        }}
                        className="w-full mt-1 px-2.5 py-1.5 rounded-xl border border-slate-200"
                      />
                    </label>
                  </div>

                  <div className="flex items-center gap-1">
                    {(['left', 'center', 'right'] as const).map((al) => (
                      <button
                        key={al}
                        onClick={() => updateActiveProp('textAlign', al)}
                        className="flex-1 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 flex justify-center"
                      >
                        {al === 'left' ? <AlignLeft className="w-3.5 h-3.5" /> : al === 'center' ? <AlignCenter className="w-3.5 h-3.5" /> : <AlignRight className="w-3.5 h-3.5" />}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Image Crop & Filter Controls */}
              {activeType === 'image' && (
                <div className="space-y-3 pb-3 border-b border-slate-200">
                  <div className="font-bold text-slate-800 flex items-center gap-1">
                    <Crop className="w-3.5 h-3.5 text-blue-600" /> Image Crop Preset
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['none', 'square', 'landscape', 'portrait'] as const).map((p) => (
                      <button
                        key={p}
                        onClick={() => applyImageCrop(p)}
                        className={`py-1.5 rounded-lg border font-semibold capitalize ${
                          cropPreset === p ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-slate-200 text-slate-700'
                        }`}
                      >
                        {p === 'none' ? 'Original' : p}
                      </button>
                    ))}
                  </div>

                  <div className="font-bold text-slate-800 pt-1 flex items-center gap-1">
                    <ImageIcon className="w-3.5 h-3.5 text-purple-600" /> Image Filters
                  </div>
                  <label className="block">
                    Brightness ({Math.round(imgBrightness * 100)}%)
                    <input
                      type="range"
                      min={-0.6}
                      max={0.6}
                      step={0.05}
                      value={imgBrightness}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setImgBrightness(v);
                        applyImageFilters(v, imgContrast, imgSaturation, imgBlur, imgGrayscale, imgSepia);
                      }}
                      className="w-full"
                    />
                  </label>
                  <label className="block">
                    Contrast ({Math.round(imgContrast * 100)}%)
                    <input
                      type="range"
                      min={-0.6}
                      max={0.6}
                      step={0.05}
                      value={imgContrast}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setImgContrast(v);
                        applyImageFilters(imgBrightness, v, imgSaturation, imgBlur, imgGrayscale, imgSepia);
                      }}
                      className="w-full"
                    />
                  </label>
                  <label className="block">
                    Saturation ({Math.round(imgSaturation * 100)}%)
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.05}
                      value={imgSaturation}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setImgSaturation(v);
                        applyImageFilters(imgBrightness, imgContrast, v, imgBlur, imgGrayscale, imgSepia);
                      }}
                      className="w-full"
                    />
                  </label>
                  <label className="block">
                    Soft Blur ({Math.round(imgBlur * 100)}%)
                    <input
                      type="range"
                      min={0}
                      max={0.5}
                      step={0.02}
                      value={imgBlur}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setImgBlur(v);
                        applyImageFilters(imgBrightness, imgContrast, imgSaturation, v, imgGrayscale, imgSepia);
                      }}
                      className="w-full"
                    />
                  </label>
                  <div className="flex gap-2">
                    <button
                      onClick={() => {
                        const next = !imgGrayscale;
                        setImgGrayscale(next);
                        applyImageFilters(imgBrightness, imgContrast, imgSaturation, imgBlur, next, imgSepia);
                      }}
                      className={`flex-1 py-1.5 rounded-lg border font-semibold ${imgGrayscale ? 'bg-slate-900 text-white' : 'border-slate-200'}`}
                    >
                      B&W
                    </button>
                    <button
                      onClick={() => {
                        const next = !imgSepia;
                        setImgSepia(next);
                        applyImageFilters(imgBrightness, imgContrast, imgSaturation, imgBlur, imgGrayscale, next);
                      }}
                      className={`flex-1 py-1.5 rounded-lg border font-semibold ${imgSepia ? 'bg-amber-700 text-white' : 'border-slate-200'}`}
                    >
                      Sepia
                    </button>
                  </div>
                </div>
              )}

              {/* Color, Opacity, Border & Shadow */}
              {activeType !== 'image' && (
                <div className="grid grid-cols-2 gap-2">
                  <label className="font-semibold text-slate-700">
                    Fill Color
                    <input
                      type="color"
                      value={propFill.startsWith('#') ? propFill : '#2563eb'}
                      onChange={(e) => {
                        setPropFill(e.target.value);
                        updateActiveProp('fill', e.target.value);
                      }}
                      className="w-full h-9 mt-1 rounded-lg border border-slate-200 cursor-pointer"
                    />
                  </label>
                  <label className="font-semibold text-slate-700">
                    Border Color
                    <input
                      type="color"
                      value={propStroke.startsWith('#') ? propStroke : '#0f172a'}
                      onChange={(e) => {
                        setPropStroke(e.target.value);
                        updateActiveProp('stroke', e.target.value);
                      }}
                      className="w-full h-9 mt-1 rounded-lg border border-slate-200 cursor-pointer"
                    />
                  </label>
                </div>
              )}

              <label className="block font-semibold text-slate-700">
                Opacity ({Math.round(propOpacity * 100)}%)
                <input
                  type="range"
                  min={0.05}
                  max={1}
                  step={0.05}
                  value={propOpacity}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setPropOpacity(v);
                    updateActiveProp('opacity', v);
                  }}
                  className="w-full"
                />
              </label>

              <label className="block font-semibold text-slate-700">
                Border Width ({propStrokeWidth}px)
                <input
                  type="range"
                  min={0}
                  max={24}
                  step={1}
                  value={propStrokeWidth}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setPropStrokeWidth(v);
                    updateActiveProp('strokeWidth', v);
                  }}
                  className="w-full"
                />
              </label>

              {activeType === 'rect' && (
                <label className="block font-semibold text-slate-700">
                  Corner Radius ({propRadius}px)
                  <input
                    type="range"
                    min={0}
                    max={120}
                    step={2}
                    value={propRadius}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setPropRadius(v);
                      const active = fabricRef.current?.getActiveObject();
                      if (active instanceof Rect) {
                        active.set({ rx: v, ry: v });
                        fabricRef.current?.requestRenderAll();
                        pushUndoSnapshot();
                      }
                    }}
                    className="w-full"
                  />
                </label>
              )}

              <div className="space-y-2 pt-2 border-t border-slate-200">
                <label className="block font-semibold text-slate-700">
                  Drop Shadow Blur ({propShadowBlur}px)
                  <input
                    type="range"
                    min={0}
                    max={50}
                    step={2}
                    value={propShadowBlur}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setPropShadowBlur(v);
                      updateActiveProp(
                        'shadow',
                        v > 0
                          ? new Shadow({ color: propShadowColor, blur: v, offsetX: 4, offsetY: 6 })
                          : null
                      );
                    }}
                    className="w-full"
                  />
                </label>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Export Modal */}
      {exportModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Export Design (0 Credits)</h3>
              <button onClick={() => setExportModalOpen(false)} className="text-slate-400 hover:text-slate-700 text-xl font-bold">×</button>
            </div>

            <div className="space-y-3">
              <label className="block text-xs font-bold text-slate-700">
                File Format
                <select
                  value={exportFormat}
                  onChange={(e) => setExportFormat(e.target.value as any)}
                  className="w-full mt-1 px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-medium"
                >
                  <option value="png">PNG (High Quality)</option>
                  <option value="jpg">JPG (Compressed Social Media)</option>
                  <option value="transparent-png">Transparent PNG (No Background)</option>
                  <option value="pdf">Multi-Page PDF ({pages.length} {pages.length === 1 ? 'Page' : 'Pages'})</option>
                </select>
              </label>

              <label className="block text-xs font-bold text-slate-700">
                Resolution Multiplier
                <select
                  value={exportMultiplier}
                  onChange={(e) => setExportMultiplier(Number(e.target.value) as 1 | 2 | 3)}
                  className="w-full mt-1 px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-medium"
                >
                  <option value={1}>1× Standard ({canvasWidth}×{canvasHeight})</option>
                  <option value={2}>2× Ultra HD ({canvasWidth * 2}×{canvasHeight * 2})</option>
                  <option value={3}>3× Print Quality ({canvasWidth * 3}×{canvasHeight * 3})</option>
                </select>
              </label>
            </div>

            <button
              onClick={handleRealExport}
              disabled={isExporting}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 text-white font-bold text-sm hover:opacity-95 disabled:opacity-60"
            >
              {isExporting ? 'Rendering Design...' : `Download ${exportFormat.toUpperCase()}`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
