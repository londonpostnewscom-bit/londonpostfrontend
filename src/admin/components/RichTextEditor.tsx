
import { useEffect, useRef, useState } from 'react';
import { sanitizeHtml } from '../utils/sanitize';
import { useAdminAuth } from '../context/AdminAuthContext';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const TOOLS = [
  { cmd: 'bold',                icon: '<b>B</b>',   title: 'Bold' },
  { cmd: 'italic',              icon: '<i>I</i>',   title: 'Italic' },
  { cmd: 'underline',           icon: '<u>U</u>',   title: 'Underline' },
  { cmd: 'h2',                  icon: 'H2',         title: 'Heading 2', isBlock: true },
  { cmd: 'h3',                  icon: 'H3',         title: 'Heading 3', isBlock: true },
  { cmd: 'insertUnorderedList', icon: '• List',     title: 'Bullet List' },
  { cmd: 'insertOrderedList',   icon: '1. List',    title: 'Numbered List' },
  { cmd: 'justifyLeft',         icon: '⬅ Left',     title: 'Align Left' },
  { cmd: 'justifyCenter',       icon: '⬛ Center',   title: 'Center' },
  { cmd: 'link',                icon: '🔗 Link',    title: 'Turn selected text into a link', isLink: true },
  { cmd: 'unlink',              icon: '⛓️‍💥 Unlink', title: 'Remove link',                    isUnlink: true },
  { cmd: 'removeFormat',        icon: '✕ Clear',    title: 'Clear Formatting' },
  { cmd: 'image',               icon: '🖼️ Image',   title: 'Insert an image into the article body', isImage: true },
  { cmd: 'dropcap',             icon: 'A<sub style="font-size:9px">a</sub>', title: 'Select a letter or word, then click this to make it a large drop cap (like a magazine intro)', isDropCap: true },
];

const HEADING_TAGS = new Set(['H1', 'H2', 'H3', 'H4', 'H5', 'H6']);
const BLOCK_TAGS = new Set(['DIV', 'P', 'SECTION', 'ARTICLE', 'TR', 'BLOCKQUOTE', 'FIGURE', 'FIGCAPTION', ...HEADING_TAGS]);

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function isSafeUrl(url: string): boolean {
  const trimmed = url.trim();
  return /^https?:\/\//i.test(trimmed) || /^mailto:/i.test(trimmed);
}

function isAcceptableImageSrc(src: string): boolean {
  const trimmed = src.trim();
  if (!trimmed) return false;
  return !/^(javascript|vbscript):/i.test(trimmed);
}

function normalizeImageSrc(src: string): string {
  const trimmed = src.trim();
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  return trimmed;
}

function firstFromSrcset(srcset: string): string {
  const first = (srcset.split(',')[0] || '').trim();
  return first.split(/\s+/)[0] || '';
}

function resolveImgSrc(el: HTMLElement): string {
  const candidates = [
    el.getAttribute('src'),
    el.getAttribute('data-src'),
    el.getAttribute('data-original'),
    el.getAttribute('data-lazy-src'),
    el.getAttribute('srcset') ? firstFromSrcset(el.getAttribute('srcset') || '') : null,
    el.getAttribute('data-srcset') ? firstFromSrcset(el.getAttribute('data-srcset') || '') : null,
  ];
  return (candidates.find(c => c && c.trim()) || '').trim();
}

function detectAlign(el: HTMLElement | null): 'left' | 'right' | 'center' {
  if (!el) return 'center';
  const style = el.getAttribute('style') || '';
  if (/float\s*:\s*left/i.test(style)) return 'left';
  if (/float\s*:\s*right/i.test(style)) return 'right';
  const cls = (el.getAttribute('class') || '').toLowerCase();
  if (/\balignleft\b/.test(cls) || /(?:^|\s)left(?:\s|$)/.test(cls)) return 'left';
  if (/\balignright\b/.test(cls) || /(?:^|\s)right(?:\s|$)/.test(cls)) return 'right';
  return 'center';
}

function extractYouTubeId(url: string): string | null {
  try {
    const u = new URL(url, 'https://dummy-base.invalid');
    if (/(^|\.)youtube\.com$/i.test(u.hostname)) {
      if (u.pathname.startsWith('/embed/')) return u.pathname.split('/embed/')[1]?.split(/[/?]/)[0] || null;
      return u.searchParams.get('v');
    }
    if (/(^|\.)youtu\.be$/i.test(u.hostname)) return u.pathname.slice(1).split(/[/?]/)[0] || null;
  } catch {}
  return null;
}
function extractVimeoId(url: string): string | null {
  try {
    const u = new URL(url, 'https://dummy-base.invalid');
    if (/(^|\.)vimeo\.com$/i.test(u.hostname)) {
      const m = u.pathname.match(/(\d{4,12})/);
      return m ? m[1] : null;
    }
  } catch {}
  return null;
}

type Fmt = { bold: boolean; italic: boolean; underline: boolean };
type Line = { html: string; tag: 'p' | 'h2' | 'h3' | 'li-ul' | 'li-ol' | 'blockquote' };

function extractLines(root: Node): Line[] {
  const lines: Line[] = [];
  let current: string[] = [];

  function pushLine(tag: Line['tag']) {
    const html = current.join('').trim();
    current = [];
    if (html !== '') lines.push({ html, tag });
  }

  function walk(node: Node, fmt: Fmt) {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = (node.textContent || '').replace(/\u00A0/g, ' ');
      if (text === '') return;
      let escaped = escapeHtml(text);
      if (fmt.bold) escaped = `<b>${escaped}</b>`;
      if (fmt.italic) escaped = `<i>${escaped}</i>`;
      if (fmt.underline) escaped = `<u>${escaped}</u>`;
      current.push(escaped);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;

    const el = node as HTMLElement;
    const tag = el.tagName;

    if (tag === 'SCRIPT' || tag === 'STYLE') return;
    if (tag === 'BR') { current.push('<br>'); return; }

    if (tag === 'FIGURE') {
      const imgEl = el.querySelector('img');
      if (imgEl) {
        const rawSrc = resolveImgSrc(imgEl);
        if (rawSrc && isAcceptableImageSrc(rawSrc)) {
          const src = normalizeImageSrc(rawSrc);
          const alt = escapeHtml(imgEl.getAttribute('alt') || '');
          const ownAlign = detectAlign(imgEl);
          const align = ownAlign !== 'center' ? ownAlign : detectAlign(el);
          const alignClass = align === 'left' ? 'rte-img-left' : align === 'right' ? 'rte-img-right' : 'rte-img-center';
          const capEl = el.querySelector('figcaption');
          const captionText = capEl ? escapeHtml((capEl.textContent || '').trim()) : '';
          current.push(
            `<figure class="${alignClass}" contenteditable="false"><img src="${escapeHtml(src)}" alt="${alt}" class="rte-img-inner" /><figcaption class="rte-caption" contenteditable="true" data-placeholder="Add a caption (optional)">${captionText}</figcaption></figure>`
          );
          pushLine('p');
        }
      }
      return;
    }

    if (tag === 'IMG') {
      const rawSrc = resolveImgSrc(el);
      if (!rawSrc || !isAcceptableImageSrc(rawSrc)) return;
      const src = normalizeImageSrc(rawSrc);
      const alt = escapeHtml(el.getAttribute('alt') || '');
      const ownAlign = detectAlign(el);
      const align = ownAlign !== 'center' ? ownAlign : detectAlign(el.parentElement);
      const alignClass = align === 'left' ? 'rte-img-left' : align === 'right' ? 'rte-img-right' : 'rte-img-center';
      current.push(`<img src="${escapeHtml(src)}" alt="${alt}" class="${alignClass}" />`);
      pushLine('p');
      return;
    }

    if (tag === 'IFRAME' || tag === 'VIDEO') {
      const src = (
        el.getAttribute('src') ||
        el.querySelector('source')?.getAttribute('src') ||
        ''
      ).trim();
      const ytId = extractYouTubeId(src);
      const vimeoId = !ytId ? extractVimeoId(src) : null;
      if (ytId) {
        current.push(`<div class="rte-embed-youtube" data-video-id="${escapeHtml(ytId)}"></div>`);
        pushLine('p');
      } else if (vimeoId) {
        current.push(`<div class="rte-embed-vimeo" data-video-id="${escapeHtml(vimeoId)}"></div>`);
        pushLine('p');
      }
      return;
    }

    if (tag === 'UL' || tag === 'OL') {
      const liTag: Line['tag'] = tag === 'UL' ? 'li-ul' : 'li-ol';
      el.querySelectorAll(':scope > li').forEach(li => {
        (li.childNodes as any).forEach((child: Node) => walk(child, fmt));
        pushLine(liTag);
      });
      return;
    }

    if (tag === 'A') {
      const href = (el.getAttribute('href') || '').trim();
      const startLen = current.length;
      el.childNodes.forEach(child => walk(child, fmt));
      if (isSafeUrl(href)) {
        const inner = current.splice(startLen).join('');
        current.push(`<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${inner}</a>`);
      }
      return;
    }

    const isHeadingTag = HEADING_TAGS.has(tag);
    const style = el.getAttribute('style') || '';
    const styleBold = /font-weight\s*:\s*(bold|[6-9]\d\d)/i.test(style);
    const styleItalic = /font-style\s*:\s*italic/i.test(style);
    const styleUnderline = /text-decoration[^:;]*:[^;]*underline/i.test(style);
    const newFmt: Fmt = {
      bold: fmt.bold || tag === 'B' || tag === 'STRONG' || styleBold,
      italic: fmt.italic || tag === 'I' || tag === 'EM' || tag === 'FIGCAPTION' || styleItalic,
      underline: fmt.underline || tag === 'U' || styleUnderline,
    };
    const isBlock = BLOCK_TAGS.has(tag);

    el.childNodes.forEach(child => walk(child, newFmt));

    if (isBlock) {
      if (isHeadingTag) {
        pushLine(tag === 'H1' || tag === 'H2' ? 'h2' : 'h3');
      } else if (tag === 'BLOCKQUOTE') {
        pushLine('blockquote');
      } else {
        pushLine('p');
      }
    }
  }

  walk(root, { bold: false, italic: false, underline: false });
  pushLine('p');

  return lines;
}

function buildContent(lines: Line[]): string {
  const out: string[] = [];
  let listBuffer: { tag: 'li-ul' | 'li-ol'; items: string[] } | null = null;

  function flushList() {
    if (!listBuffer) return;
    const wrap = listBuffer.tag === 'li-ul' ? 'ul' : 'ol';
    out.push(`<${wrap}>${listBuffer.items.map(i => `<li>${i}</li>`).join('')}</${wrap}>`);
    listBuffer = null;
  }

  for (const line of lines) {
    if (line.tag === 'li-ul' || line.tag === 'li-ol') {
      if (!listBuffer || listBuffer.tag !== line.tag) { flushList(); listBuffer = { tag: line.tag, items: [] }; }
      listBuffer.items.push(line.html);
      continue;
    }
    flushList();
    if (line.tag === 'h2' || line.tag === 'h3') {
      out.push(`<${line.tag}>${line.html}</${line.tag}>`);
    } else if (line.tag === 'blockquote') {
      out.push(`<blockquote>${line.html}</blockquote>`);
    } else {
      out.push(`<p>${line.html}</p>`);
    }
  }
  flushList();
  return out.join('');
}

function cleanPastedHtml(html: string): string {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const lines = extractLines(parsed.body);
  return buildContent(lines);
}

function plainTextToParagraphs(text: string): string {
  const normalized = text.replace(/\r\n/g, '\n').replace(/\u00A0/g, ' ');
  const lines = normalized.split('\n').map(l => l.replace(/[ \t]+/g, ' ').trim());
  return lines.filter(l => l !== '').map(l => `<p>${escapeHtml(l)}</p>`).join('');
}

const MIN_W = 10;

// Every top-level image/figure in the editor (an <img> inside a <figure> is skipped).
function imageTargets(root: ParentNode): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>('figure, img'))
    .filter(el => !(el.tagName === 'IMG' && el.closest('figure')));
}

// Width is stored as a plain number in data-w (% of the article column),
// because the public page strips inline styles but reads data-w.
function setWidth(el: HTMLElement, pct: number) {
  el.style.width = `${pct}%`;
  el.style.maxWidth = '100%';
  el.setAttribute('data-w', String(pct));
}

const HANDLES: { k: string; dir: 1 | -1; x: 0 | 1; y: 0 | 1; cur: string }[] = [
  { k: 'nw', dir: -1, x: 0, y: 0, cur: 'nwse-resize' },
  { k: 'ne', dir: 1,  x: 1, y: 0, cur: 'nesw-resize' },
  { k: 'sw', dir: -1, x: 0, y: 1, cur: 'nesw-resize' },
  { k: 'se', dir: 1,  x: 1, y: 1, cur: 'nwse-resize' },
];
const PRESETS: [string, number][] = [['S', 30], ['M', 50], ['L', 75], ['Full', 100]];

export function RichTextEditor({ value, onChange, placeholder }: {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
}) {
  const { admin } = useAdminAuth();
  const wrapRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const replaceImageInputRef = useRef<HTMLInputElement>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadingReplace, setUploadingReplace] = useState(false);

  const activeImgRef = useRef<HTMLImageElement | null>(null);
  const activeFigureRef = useRef<HTMLElement | null>(null);
  const dragRef = useRef<{ x: number; w: number; dir: 1 | -1; mult: number } | null>(null);
  const [imgBox, setImgBox] = useState<{ top: number; left: number; w: number; h: number } | null>(null);

  // Floating selection toolbar — appears above highlighted text.
  const [selToolbarPos, setSelToolbarPos] = useState<{ top: number; left: number } | null>(null);

  useEffect(() => {
    const ed = editorRef.current;
    if (ed && !ed.innerHTML && value) {
      // Remember saved image widths, then restore them after sanitizing.
      const widths = imageTargets(new DOMParser().parseFromString(value, 'text/html').body)
        .map(el => Number(el.getAttribute('data-w')) || 0);
      ed.innerHTML = sanitizeHtml(value);
      imageTargets(ed).forEach((el, i) => {
        const w = widths[i];
        if (w >= MIN_W && w <= 100) setWidth(el, w);
      });
    }
  }, []);

  const placeOverlay = () => {
    const target = activeFigureRef.current || activeImgRef.current;
    const ed = editorRef.current;
    if (!target || !ed || !ed.contains(target)) { setImgBox(null); return; }
    const r = target.getBoundingClientRect();
    const p = ed.getBoundingClientRect();
    setImgBox({ top: r.top - p.top, left: r.left - p.left, w: r.width, h: r.height });
  };

  const clearImgSelection = () => {
    activeFigureRef.current = null;
    activeImgRef.current = null;
    setImgBox(null);
  };

  useEffect(() => {
    const onResize = () => placeOverlay();
    const onDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) clearImgSelection();
    };
    window.addEventListener('resize', onResize);
    document.addEventListener('pointerdown', onDown);
    return () => {
      window.removeEventListener('resize', onResize);
      document.removeEventListener('pointerdown', onDown);
    };
  }, []);

  const saveSelection = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editorRef.current?.contains(sel.anchorNode)) {
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();
    }
  };

  const restoreSelection = () => {
    const range = savedRangeRef.current;
    if (!range) return;
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  };

  const updateSelectionToolbar = () => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0 || !editorRef.current) {
      setSelToolbarPos(null);
      return;
    }
    const anchorNode = sel.anchorNode;
    if (!anchorNode || !editorRef.current.contains(anchorNode)) {
      setSelToolbarPos(null);
      return;
    }
    const range = sel.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      setSelToolbarPos(null);
      return;
    }
    const parentRect = editorRef.current.getBoundingClientRect();
    setSelToolbarPos({
      top: rect.top - parentRect.top - 42,
      left: rect.left - parentRect.left + rect.width / 2,
    });
  };

  const exec = (cmd: string, isBlock = false) => {
    if (isBlock) {
      document.execCommand('formatBlock', false, cmd);
    } else {
      document.execCommand(cmd, false, undefined);
    }
    editorRef.current?.focus();
  };

  const handleLink = () => {
    restoreSelection();
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !editorRef.current?.contains(sel.anchorNode)) {
      window.alert('First select the text you want to turn into a link, then click Link.');
      return;
    }

    const url = window.prompt('Paste the link URL (must start with http:// or https://)', 'https://');
    if (!url) return;
    if (!isSafeUrl(url)) {
      window.alert('That link needs to start with http://, https://, or mailto:.');
      return;
    }

    document.execCommand('createLink', false, url.trim());

    editorRef.current?.querySelectorAll(`a[href="${url.trim()}"]`).forEach(a => {
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer');
    });

    editorRef.current?.focus();
    handleInput();
    setSelToolbarPos(null);
  };

  const handleUnlink = () => {
    restoreSelection();
    document.execCommand('unlink', false, undefined);
    editorRef.current?.focus();
    handleInput();
  };

  const handleDropCap = () => {
    restoreSelection();
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !editorRef.current?.contains(sel.anchorNode)) {
      window.alert('First select the letter or word you want to enlarge, then click this button.');
      return;
    }

    const range = sel.getRangeAt(0);
    const span = document.createElement('span');
    span.className = 'rte-dropcap';

    try {
      const contents = range.extractContents();
      span.appendChild(contents);
      range.insertNode(span);
    } catch {
      document.execCommand('insertHTML', false, `<span class="rte-dropcap">${escapeHtml(sel.toString())}</span>`);
    }

    sel.removeAllRanges();
    editorRef.current?.focus();
    handleInput();
  };

  const handleInput = () => {
    if (editorRef.current) {
      onChange(editorRef.current.innerHTML);
    }
  };

  const uploadImageFile = async (file: File): Promise<string> => {
    const fd = new FormData();
    fd.append('image', file);
    const res = await fetch(`${API_URL}/uploads/image`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${admin?.token || ''}` },
      body: fd,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Image upload failed');
    }
    const data = await res.json();
    if (!data.url || !isSafeUrl(data.url)) {
      throw new Error('Upload succeeded but returned no usable URL.');
    }
    return data.url;
  };

  const handleImageButtonClick = () => {
    saveSelection();
    imageInputRef.current?.click();
  };

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      window.alert('Please choose an image file.');
      return;
    }

    setUploadingImage(true);
    try {
      const url = await uploadImageFile(file);

      editorRef.current?.focus();
      restoreSelection();

      const alt = escapeHtml(file.name.replace(/\.[a-z0-9]+$/i, ''));
      document.execCommand(
        'insertHTML',
        false,
        `<figure class="rte-img-center" contenteditable="false"><img src="${escapeHtml(url)}" alt="${alt}" class="rte-img-inner" /><figcaption class="rte-caption" contenteditable="true" data-placeholder="Add a caption (optional)"></figcaption></figure><p><br></p>`
      );

      setTimeout(() => {
        const captions = editorRef.current?.querySelectorAll('figcaption.rte-caption');
        const last = captions && (captions[captions.length - 1] as HTMLElement | undefined);
        last?.focus();
      }, 0);

      handleInput();
    } catch (err: any) {
      window.alert(err.message || 'Could not upload that image. Please try again.');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleEditorClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const figure = target.closest('figure') as HTMLElement | null;

    if (figure && editorRef.current?.contains(figure)) {
      activeFigureRef.current = figure;
      activeImgRef.current = figure.querySelector('img');
      placeOverlay();
      return;
    }

    if (target.tagName === 'IMG') {
      activeFigureRef.current = null;
      activeImgRef.current = target as HTMLImageElement;
      placeOverlay();
    } else {
      clearImgSelection();
    }
  };

  /* ── Canva-style resize: drag a corner, or use S / M / L / Full ── */
  const applyWidth = (pct: number) => {
    const target = activeFigureRef.current || activeImgRef.current;
    if (!target) return;
    setWidth(target, Math.min(100, Math.max(MIN_W, Math.round(pct))));
    placeOverlay();
  };

  const presetWidth = (pct: number) => { applyWidth(pct); handleInput(); };

  const startResize = (e: React.PointerEvent, dir: 1 | -1) => {
    const target = activeFigureRef.current || activeImgRef.current;
    if (!target) return;
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const floated = target.classList.contains('rte-img-left') || target.classList.contains('rte-img-right');
    dragRef.current = { x: e.clientX, w: target.getBoundingClientRect().width, dir, mult: floated ? 1 : 2 };
  };

  const moveResize = (e: React.PointerEvent) => {
    const d = dragRef.current;
    const ed = editorRef.current;
    if (!d || !ed) return;
    const columnW = ed.clientWidth - 32; // editor has px-4 padding
    const px = d.w + (e.clientX - d.x) * d.dir * d.mult;
    applyWidth((px / columnW) * 100);
  };

  const endResize = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
    handleInput();
  };

  const handleReplaceClick = () => {
    replaceImageInputRef.current?.click();
  };

  const handleReplaceFileChosen = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeImgRef.current) return;

    if (!file.type.startsWith('image/')) {
      window.alert('Please choose an image file.');
      return;
    }

    setUploadingReplace(true);
    try {
      const url = await uploadImageFile(file);
      activeImgRef.current.src = url;
      handleInput();
    } catch (err: any) {
      window.alert(err.message || 'Could not upload that image. Please try again.');
    } finally {
      setUploadingReplace(false);
      clearImgSelection();
    }
  };

  const handleRemoveImage = () => {
    if (activeFigureRef.current) {
      activeFigureRef.current.remove();
    } else {
      activeImgRef.current?.remove();
    }
    clearImgSelection();
    handleInput();
  };

  const handleAlignImage = (align: 'left' | 'center' | 'right') => {
    const target: HTMLElement | null = activeFigureRef.current || activeImgRef.current;
    if (!target) return;
    target.classList.remove('rte-img-left', 'rte-img-center', 'rte-img-right');
    target.classList.add(align === 'left' ? 'rte-img-left' : align === 'right' ? 'rte-img-right' : 'rte-img-center');
    handleInput();
    placeOverlay();
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const active = document.activeElement as HTMLElement | null;
    if (!active || !active.classList.contains('rte-caption') || e.key !== 'Enter') return;

    e.preventDefault();
    const figure = active.closest('figure');
    let target = figure?.nextElementSibling as HTMLElement | null;

    if (!target) {
      target = document.createElement('p');
      target.innerHTML = '<br>';
      figure?.parentNode?.insertBefore(target, figure.nextSibling);
    }

    const range = document.createRange();
    range.selectNodeContents(target);
    range.collapse(true);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    editorRef.current?.focus();
    handleInput();
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();

    const html = e.clipboardData.getData('text/html');
    const plain = e.clipboardData.getData('text/plain');

    const rebuilt = html ? cleanPastedHtml(html) : plainTextToParagraphs(plain);
    const clean = sanitizeHtml(rebuilt);

    document.execCommand('insertHTML', false, clean);
    if (editorRef.current) {
      onChange(editorRef.current.innerHTML);
    }
  };

  return (
    <div ref={wrapRef} className="[overflow:clip] rounded-xl border border-gray-200 focus-within:border-red-400 focus-within:ring-1 focus-within:ring-red-400">
      {/* Sticky toolbar: stays pinned at the top of the visible area while you scroll through a long article */}
      <div className="sticky top-0 z-30 flex flex-wrap gap-0.5 rounded-t-xl border-b border-gray-200 bg-gray-50/95 p-1.5 shadow-sm backdrop-blur">
        {TOOLS.map((t) => (
          <button
            key={t.cmd}
            type="button"
            title={t.title}
            disabled={(t as any).isImage && uploadingImage}
            onMouseDown={(e) => {
              e.preventDefault();
              if ((t as any).isLink)   { handleLink();   return; }
              if ((t as any).isUnlink) { handleUnlink(); return; }
              if ((t as any).isImage)  { handleImageButtonClick(); return; }
              if ((t as any).isDropCap) { handleDropCap(); return; }
              exec(t.cmd, (t as any).isBlock);
            }}
            className="min-w-[36px] rounded-md px-2 py-1 text-xs font-medium text-gray-600 transition hover:bg-white hover:text-gray-900 hover:shadow-sm disabled:opacity-50"
            dangerouslySetInnerHTML={{
              __html: (t as any).isImage && uploadingImage ? '⏳ Uploading…' : t.icon,
            }}
          />
        ))}
        <input
          ref={imageInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleImageSelect}
        />
        <input
          ref={replaceImageInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleReplaceFileChosen}
        />
      </div>

      <div className="relative">
        <div
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          dir="auto"
          onInput={() => { clearImgSelection(); handleInput(); }}
          onBlur={() => { handleInput(); saveSelection(); setSelToolbarPos(null); }}
          onMouseUp={() => { saveSelection(); updateSelectionToolbar(); }}
          onKeyUp={() => { saveSelection(); updateSelectionToolbar(); }}
          onKeyDown={handleEditorKeyDown}
          onPaste={handlePaste}
          onClick={handleEditorClick}
          onScroll={() => setSelToolbarPos(null)}
          data-placeholder={placeholder || 'Write or paste article content here...'}
          style={{ resize: 'vertical', overflow: 'auto', minHeight: '220px' }}
          className="block w-full px-4 py-3 text-sm text-gray-800 outline-none
            [&_h2]:text-xl [&_h2]:font-bold [&_h2]:mt-3 [&_h2]:mb-1 [&_h2]:text-gray-900
            [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:mt-2 [&_h3]:mb-1 [&_h3]:text-gray-800
            [&_b]:font-bold [&_strong]:font-bold
            [&_i]:italic [&_em]:italic
            [&_a]:text-blue-600 [&_a]:underline [&_a]:decoration-blue-300 [&_a]:underline-offset-2
            [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:my-2
            [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:my-2
            [&_blockquote]:border-l-4 [&_blockquote]:border-gray-300 [&_blockquote]:pl-4 [&_blockquote]:my-3 [&_blockquote]:italic [&_blockquote]:text-gray-600
            [&_li]:mb-1 [&_p]:mb-2 [&_p]:leading-relaxed
            [&_img]:cursor-pointer
            [&_img:hover]:ring-2 [&_img:hover]:ring-indigo-300
            [&_img.rte-img-left]:float-left [&_img.rte-img-left]:mr-4 [&_img.rte-img-left]:mb-3 [&_img.rte-img-left]:max-w-[45%] [&_img.rte-img-left]:rounded-lg [&_img.rte-img-left]:h-auto
            [&_img.rte-img-right]:float-right [&_img.rte-img-right]:ml-4 [&_img.rte-img-right]:mb-3 [&_img.rte-img-right]:max-w-[45%] [&_img.rte-img-right]:rounded-lg [&_img.rte-img-right]:h-auto
            [&_img.rte-img-center]:block [&_img.rte-img-center]:mx-auto [&_img.rte-img-center]:my-3 [&_img.rte-img-center]:max-w-full [&_img.rte-img-center]:rounded-lg [&_img.rte-img-center]:h-auto
            [&_figure.rte-img-left]:float-left [&_figure.rte-img-left]:mr-4 [&_figure.rte-img-left]:mb-3 [&_figure.rte-img-left]:max-w-[45%]
            [&_figure.rte-img-right]:float-right [&_figure.rte-img-right]:ml-4 [&_figure.rte-img-right]:mb-3 [&_figure.rte-img-right]:max-w-[45%]
            [&_figure.rte-img-center]:block [&_figure.rte-img-center]:mx-auto [&_figure.rte-img-center]:my-3 [&_figure.rte-img-center]:max-w-full
            [&_figure_img]:block [&_figure_img]:w-full [&_figure_img]:rounded-lg [&_figure_img]:h-auto [&_figure_img]:cursor-pointer
            [&_figure_figcaption]:mt-1.5 [&_figure_figcaption]:block [&_figure_figcaption]:text-center [&_figure_figcaption]:text-xs [&_figure_figcaption]:italic [&_figure_figcaption]:text-gray-500 [&_figure_figcaption]:outline-none [&_figure_figcaption]:cursor-text
            [&_figure_figcaption]:empty:before:content-[attr(data-placeholder)] [&_figure_figcaption]:empty:before:text-gray-300
            [&_.rte-dropcap]:float-left [&_.rte-dropcap]:mr-2 [&_.rte-dropcap]:mt-1 [&_.rte-dropcap]:text-8xl [&_.rte-dropcap]:font-black [&_.rte-dropcap]:leading-[0.8] [&_.rte-dropcap]:text-gray-900
            [&_.rte-embed-youtube]:my-3 [&_.rte-embed-youtube]:flex [&_.rte-embed-youtube]:h-28 [&_.rte-embed-youtube]:items-center [&_.rte-embed-youtube]:justify-center [&_.rte-embed-youtube]:rounded-lg [&_.rte-embed-youtube]:border [&_.rte-embed-youtube]:border-red-200 [&_.rte-embed-youtube]:bg-red-50 [&_.rte-embed-youtube]:text-xs [&_.rte-embed-youtube]:font-semibold [&_.rte-embed-youtube]:text-red-500 [&_.rte-embed-youtube]:before:content-['▶_YouTube_video_attached']
            [&_.rte-embed-vimeo]:my-3 [&_.rte-embed-vimeo]:flex [&_.rte-embed-vimeo]:h-28 [&_.rte-embed-vimeo]:items-center [&_.rte-embed-vimeo]:justify-center [&_.rte-embed-vimeo]:rounded-lg [&_.rte-embed-vimeo]:border [&_.rte-embed-vimeo]:border-blue-200 [&_.rte-embed-vimeo]:bg-blue-50 [&_.rte-embed-vimeo]:text-xs [&_.rte-embed-vimeo]:font-semibold [&_.rte-embed-vimeo]:text-blue-500 [&_.rte-embed-vimeo]:before:content-['▶_Vimeo_video_attached']
            empty:before:content-[attr(data-placeholder)] empty:before:text-gray-400"
        />

        {selToolbarPos && (
          <div
            className="absolute z-20 flex -translate-x-1/2 items-center gap-0.5 rounded-lg bg-gray-900 px-1.5 py-1 shadow-lg"
            style={{ top: selToolbarPos.top, left: selToolbarPos.left }}
          >
            <button
              title="Bold"
              onMouseDown={(e) => { e.preventDefault(); exec('bold'); }}
              className="rounded px-2 py-1 text-xs font-bold text-white hover:bg-white/15"
            >
              B
            </button>
            <button
              title="Italic"
              onMouseDown={(e) => { e.preventDefault(); exec('italic'); }}
              className="rounded px-2 py-1 text-xs italic text-white hover:bg-white/15"
            >
              I
            </button>
            <button
              title="Underline"
              onMouseDown={(e) => { e.preventDefault(); exec('underline'); }}
              className="rounded px-2 py-1 text-xs text-white underline hover:bg-white/15"
            >
              U
            </button>
            <span className="mx-0.5 h-4 w-px bg-white/20" />
            <button
              title="Turn selected text into a link"
              onMouseDown={(e) => { e.preventDefault(); saveSelection(); handleLink(); }}
              className="rounded px-2 py-1 text-xs text-white hover:bg-white/15"
            >
              🔗
            </button>
          </div>
        )}

        {/* Selected image: outline + 4 drag handles (like Canva) */}
        {imgBox && (
          <>
            <div
              className="pointer-events-none absolute z-10 rounded-md ring-2 ring-indigo-500"
              style={{ top: imgBox.top, left: imgBox.left, width: imgBox.w, height: imgBox.h }}
            />
            {HANDLES.map(h => (
              <span
                key={h.k}
                onPointerDown={(e) => startResize(e, h.dir)}
                onPointerMove={moveResize}
                onPointerUp={endResize}
                onPointerCancel={endResize}
                className="absolute z-20 h-3.5 w-3.5 rounded-full border-2 border-indigo-500 bg-white shadow"
                style={{
                  top: imgBox.top + (h.y ? imgBox.h : 0) - 7,
                  left: imgBox.left + (h.x ? imgBox.w : 0) - 7,
                  cursor: h.cur,
                  touchAction: 'none',
                }}
              />
            ))}

            <div
              className="absolute z-20 flex flex-wrap items-center gap-1 rounded-lg border border-gray-200 bg-white px-1.5 py-1 shadow-md"
              style={{ top: Math.max(4, imgBox.top - 40), left: Math.max(0, imgBox.left) }}
            >
              <button onClick={() => handleAlignImage('left')} title="Align left — text wraps on the right"
                className="rounded px-2 py-1 text-xs font-semibold text-gray-600 hover:bg-gray-50">⬅ Left</button>
              <button onClick={() => handleAlignImage('center')} title="Center"
                className="rounded px-2 py-1 text-xs font-semibold text-gray-600 hover:bg-gray-50">⬛ Center</button>
              <button onClick={() => handleAlignImage('right')} title="Align right — text wraps on the left"
                className="rounded px-2 py-1 text-xs font-semibold text-gray-600 hover:bg-gray-50">Right ➡</button>
              <span className="mx-0.5 w-px self-stretch bg-gray-200" />
              {PRESETS.map(([label, pct]) => (
                <button key={label} onClick={() => presetWidth(pct)} title={`${pct}% of the article width`}
                  className="rounded px-2 py-1 text-xs font-semibold text-gray-600 hover:bg-indigo-50 hover:text-indigo-700">{label}</button>
              ))}
              <span className="mx-0.5 w-px self-stretch bg-gray-200" />
              <button onClick={handleReplaceClick} disabled={uploadingReplace}
                className="rounded px-2 py-1 text-xs font-semibold text-indigo-600 hover:bg-indigo-50 disabled:opacity-50">
                {uploadingReplace ? 'Uploading…' : 'Replace'}
              </button>
              <button onClick={handleRemoveImage} disabled={uploadingReplace}
                className="rounded px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50">
                Remove
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
