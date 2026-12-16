import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button, Container } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import { FaArrowRight, FaCartPlus, FaCheck, FaEye, FaInfoCircle } from 'react-icons/fa';
import { useLanguage, localizedCopy } from '../LanguageContext';
import { SCHOOL_LABEL_CATEGORIES, SCHOOL_LABEL_DESIGNS } from '../data/schoolLabelDesigns';
import { useCart } from '../CartContext';
import { useProductCatalog } from '../ProductCatalogContext';
import {
  SCHOOL_LABEL_PACKAGE_CONFIG,
  SCHOOL_LABEL_PACKAGE_TIERS,
  SCHOOL_LABEL_PACKAGE_TYPES,
  getSchoolLabelPackageProduct,
  schoolLabelPackageDescription,
  schoolLabelPackageTierByTotal,
  schoolLabelPackageTypes,
  validateSchoolLabelDistribution,
} from '../data/schoolLabelPackage';
import { buildSchoolLabelCustomization, buildSchoolLabelPackageCustomization } from '../utils/schoolLabelCustomization';
import { getProductUnitPrice } from '../utils/productPricing';
import './SchoolLabelsPreviewPage.css';

const SAMPLE_NAME = 'نور أحمد';
const SAMPLE_CLASS = 'الصف الثاني';
const DRAFT_KEY = 'laz2a_school_label_package_draft_v3';
const PREVIOUS_DRAFT_KEY = 'laz2a_school_label_package_draft_v2';
const LEGACY_DRAFT_KEY = 'laz2a_school_label_preview_draft_v1';
const PACKAGE_SLOTS = SCHOOL_LABEL_PACKAGE_TYPES;
const designById = (id) => SCHOOL_LABEL_DESIGNS.find((design) => design.id === id);
const firstDesignForSlot = (slot) => SCHOOL_LABEL_DESIGNS.find((design) => slot.categories.includes(design.category));
const slotForDesign = (design) => PACKAGE_SLOTS.find((slot) => slot.categories.includes(design?.category));
const clamp = (value, min, max) => Math.min(max, Math.max(min, Number(value) || 0));
const areaNumber = (area, key, fallback) => parseFloat(area?.[key]) || fallback;

// Long thin labels (animals + bees) fit one line only: two lines are too
// much for their short strip, so line breaks collapse into spaces.
const collapseToOneLine = (value) => String(value || '')
  .replace(/\r\n?/g, '\n')
  .split('\n')
  .map((line) => line.trim())
  .filter(Boolean)
  .join(' ');

// Measure one line of text at a given CSS font, for auto-fit. A shared
// off-screen canvas keeps it cheap; returns 0 when measurement is unavailable.
let measureCanvas = null;
function measureTextWidth(text, font) {
  try {
    if (typeof document === 'undefined') return 0;
    if (!measureCanvas) measureCanvas = document.createElement('canvas');
    const ctx = measureCanvas.getContext('2d');
    if (!ctx) return 0;
    ctx.font = font;
    return ctx.measureText(text || '').width;
  } catch (error) {
    return 0;
  }
}

function readDraft() {
  try {
    const draft = JSON.parse(localStorage.getItem(DRAFT_KEY) || '{}');
    if (draft && typeof draft === 'object' && draft.version === 3) return draft;
    const previous = JSON.parse(localStorage.getItem(PREVIOUS_DRAFT_KEY) || '{}');
    if (previous && typeof previous === 'object' && previous.version === 2) return previous;
    const legacy = JSON.parse(localStorage.getItem(LEGACY_DRAFT_KEY) || '{}');
    return legacy && typeof legacy === 'object' && legacy.version === 1 ? legacy : {};
  } catch (error) {
    return {};
  }
}

function initialSelections(draft) {
  const selections = {};
  PACKAGE_SLOTS.forEach((slot) => {
    const saved = designById(draft.selections?.[slot.key]);
    selections[slot.key] = saved && slot.categories.includes(saved.category)
      ? saved.id
      : firstDesignForSlot(slot)?.id;
  });
  const legacyDesign = designById(draft.selectedId);
  const legacySlot = slotForDesign(legacyDesign);
  if (legacySlot && !draft.selections) selections[legacySlot.key] = legacyDesign.id;
  return selections;
}

function initialStudentField(draft, field) {
  if (draft.version === 2 || draft.version === 3) return typeof draft[field] === 'string' ? draft[field] : '';
  const legacyDesign = designById(draft.selectedId);
  if (draft.isExample === false && legacyDesign?.mode === 'student' && typeof draft[field] === 'string') {
    return draft[field];
  }
  return '';
}

function initialTierTotal(draft) {
  if (draft.version === 3 && schoolLabelPackageTierByTotal(draft.tierTotal)) return Number(draft.tierTotal);
  // Default to the middle tier; the customer can switch freely.
  const middle = SCHOOL_LABEL_PACKAGE_TIERS[Math.floor(SCHOOL_LABEL_PACKAGE_TIERS.length / 2)];
  return middle ? Number(middle.total) : 0;
}

function initialDistribution(draft) {
  const distribution = {};
  PACKAGE_SLOTS.forEach((slot) => {
    const saved = draft.version === 3 ? Math.floor(Number(draft.distribution?.[slot.key])) : 0;
    distribution[slot.key] = Number.isFinite(saved) && saved > 0 ? saved : 0;
  });
  return distribution;
}

function computeFitScale(design, text, canvasWidth) {
  if (!design?.singleLine) return 1;
  const line = String(text || '').trim();
  if (!line || !canvasWidth) return 1;
  const areaWidth = areaNumber(design.area, 'width', 60);
  const areaHeight = areaNumber(design.area, 'height', 60);
  const basePx = previewFontSize(text, design.mode) * canvasWidth / 576;
  if (!basePx) return 1;
  const textWidth = measureTextWidth(line, `${design.style.weight} ${basePx}px ${design.style.fontFamily}`);
  if (!textWidth) return 1;
  const areaWidthPx = (areaWidth / 100) * canvasWidth;
  const canvasHeightPx = canvasWidth * design.height / design.width;
  const areaHeightPx = (areaHeight / 100) * canvasHeightPx;
  const widthScale = (areaWidthPx * 0.94) / textWidth;
  const heightScale = areaHeightPx / (basePx * 1.3);
  return clamp(Math.min(widthScale, heightScale), 0.5, 2.5);
}

function previewFontSize(value, mode) {
  return mode === 'student' ? 17 : 31;
}

function defaultGroupLayout(design) {
  const left = areaNumber(design.area, 'left', 20);
  const top = areaNumber(design.area, 'top', 20);
  const width = areaNumber(design.area, 'width', 60);
  const height = areaNumber(design.area, 'height', 60);
  return { sizeScale: 100, x: left + width / 2, y: top + height / 2, align: 'center' };
}

function defaultLineLayout(design, index, count) {
  const left = areaNumber(design.area, 'left', 20);
  const top = areaNumber(design.area, 'top', 20);
  const width = areaNumber(design.area, 'width', 60);
  const height = areaNumber(design.area, 'height', 60);
  const rowHeight = height / Math.max(1, count);
  return {
    sizeScale: 100,
    x: left + width / 2,
    y: top + rowHeight * (index + 0.5),
    align: 'center',
  };
}

function positionedBox(design, settings, boxHeight) {
  const width = areaNumber(design.area, 'width', 60);
  const height = Math.min(100, Math.max(6, boxHeight));
  const x = clamp(settings.x, width / 2, 100 - width / 2);
  const y = clamp(settings.y, height / 2, 100 - height / 2);
  return {
    position: 'absolute',
    left: `${x}%`,
    top: `${y}%`,
    width: `${width}%`,
    height: `${height}%`,
    transform: 'translate(-50%, -50%)',
  };
}

function PreviewLines({ value, style, className = '', onOverflowChange, overflowKey }) {
  const ref = useRef(null);
  const lines = String(value || '').split('\n');

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    let active = true;
    // A couple of px of slack: sub-pixel rounding (fractional font sizes,
    // line-height) can make scrollHeight/scrollWidth exceed the box by 1-2px
    // even when the text visibly fits, which flashed a false clip warning.
    const OVERFLOW_TOLERANCE_PX = 2;
    const measureOverflow = () => {
      if (!active || !node.clientWidth || !node.clientHeight) return;
      const children = Array.from(node.children);
      const height = children.reduce((sum, child) => sum + child.scrollHeight, 0);
      onOverflowChange(overflowKey, height > node.clientHeight + OVERFLOW_TOLERANCE_PX || children.some((child) => child.scrollWidth > child.clientWidth + OVERFLOW_TOLERANCE_PX));
    };
    measureOverflow();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measureOverflow);
    if (observer && node.parentElement) observer.observe(node.parentElement);
    if (document.fonts?.ready) document.fonts.ready.then(measureOverflow);
    return () => { active = false; if (observer) observer.disconnect(); };
  }, [value, style?.fontSize, style?.fontFamily, style?.fontWeight, className, onOverflowChange, overflowKey]);

  return (
    <div ref={ref} className={`school-label-preview-lines ${className}`} style={style}>
      {lines.map((line, index) => (
        <div key={index} dir="auto" className="school-label-preview-line" style={{ unicodeBidi: 'plaintext', textAlign: style?.textAlign || 'center' }}>
          {line || '\u00a0'}
        </div>
      ))}
    </div>
  );
}

function LayoutControls({ language, title, settings, onChange, width, height }) {
  const t = (english, arabic) => localizedCopy(language, english, arabic);
  const xMin = Math.ceil(width / 2);
  const xMax = Math.floor(100 - width / 2);
  const yMin = Math.ceil(height / 2);
  const yMax = Math.floor(100 - height / 2);
  const alignments = [
    { id: 'start', en: 'Start', ar: 'بداية' },
    { id: 'center', en: 'Center', ar: 'وسط' },
    { id: 'end', en: 'End', ar: 'نهاية' },
  ];

  return (
    <fieldset className="school-label-layout-controls">
      <legend>{title}</legend>
      <label className="school-label-layout-range">
        <span><span>{t('Font size', 'حجم الخط')}</span><b>{Math.round(settings.sizeScale)}%</b></span>
        <input className="school-label-range-input" type="range" min="50" max="200" step="5" value={settings.sizeScale} onChange={(event) => onChange('sizeScale', Number(event.target.value))} aria-label={t('Font size', 'حجم الخط')} />
      </label>
      <label className="school-label-layout-range">
        <span><span>{t('Horizontal position', 'المكان الأفقي')}</span><b>{Math.round(settings.x)}%</b></span>
        <input className="school-label-range-input" type="range" min={xMin} max={xMax} step="1" value={clamp(settings.x, xMin, xMax)} onChange={(event) => onChange('x', Number(event.target.value))} aria-label={t('Horizontal position', 'المكان الأفقي')} />
      </label>
      <label className="school-label-layout-range">
        <span><span>{t('Vertical position', 'المكان الرأسي')}</span><b>{Math.round(settings.y)}%</b></span>
        <input className="school-label-range-input" type="range" min={yMin} max={yMax} step="1" value={clamp(settings.y, yMin, yMax)} onChange={(event) => onChange('y', Number(event.target.value))} aria-label={t('Vertical position', 'المكان الرأسي')} />
      </label>
      <div className="school-label-align-control">
        <span>{t('Text alignment', 'محاذاة الكتابة')}</span>
        <div role="group" aria-label={t('Text alignment', 'محاذاة الكتابة')} className="school-label-align-buttons">
          {alignments.map((alignment) => (
            <button key={alignment.id} type="button" className={settings.align === alignment.id ? 'is-active' : ''} aria-pressed={settings.align === alignment.id} onClick={() => onChange('align', alignment.id)}>
              {t(alignment.en, alignment.ar)}
            </button>
          ))}
        </div>
      </div>
    </fieldset>
  );
}

function LabelPreview({
  design,
  textLines,
  layoutMode,
  groupLayout,
  lineLayouts,
  language,
  overflowKeyPrefix,
  onOverflowChange,
}) {
  const canvasRef = useRef(null);
  const [canvasWidth, setCanvasWidth] = useState(576);
  const [fontsTick, setFontsTick] = useState(0);

  useEffect(() => {
    let active = true;
    if (document.fonts?.ready) {
      document.fonts.ready.then(() => { if (active) setFontsTick((tick) => tick + 1); });
    }
    return () => { active = false; };
  }, []);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const updateWidth = () => setCanvasWidth(canvas.clientWidth || 576);
    updateWidth();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(updateWidth);
    if (observer) observer.observe(canvas);
    else window.addEventListener('resize', updateWidth);
    return () => {
      if (observer) observer.disconnect();
      else window.removeEventListener('resize', updateWidth);
    };
  }, []);

  const text = textLines.map((line) => line.value).join('\n');
  const fitScale = (() => {
    void fontsTick;
    return computeFitScale(design, text, canvasWidth);
  })();
  const areaHeight = areaNumber(design.area, 'height', 60);
  const typography = {
    color: design.style.color,
    fontFamily: design.style.fontFamily,
    fontWeight: design.style.weight,
  };
  const effectiveLayoutMode = textLines.length > 1 ? layoutMode : 'all';
  const groupStyle = {
    ...positionedBox(design, groupLayout, areaHeight),
    ...typography,
    fontSize: `${previewFontSize(text, design.mode) * groupLayout.sizeScale / 100 * canvasWidth / 576 * fitScale}px`,
    textAlign: groupLayout.align,
    justifyContent: design.mode === 'student' ? 'space-evenly' : 'center',
    flexDirection: 'column',
    alignItems: groupLayout.align === 'start' ? 'flex-start' : (groupLayout.align === 'end' ? 'flex-end' : 'center'),
  };

  return (
    <span
      ref={canvasRef}
      className={`school-label-preview-canvas school-label-preview-canvas--${design.category}`}
      style={{ aspectRatio: `${design.width} / ${design.height}`, '--label-aspect-ratio': design.width / design.height }}
    >
      <img src={design.image} alt={localizedCopy(language, design.title_en, design.title_ar)} />
      {effectiveLayoutMode === 'all' ? (
        <PreviewLines
          value={text}
          overflowKey={`${overflowKeyPrefix}:group`}
          onOverflowChange={onOverflowChange}
          style={groupStyle}
        />
      ) : textLines.map((line, index) => {
        const settings = lineLayouts[index] || defaultLineLayout(design, index, textLines.length);
        const lineHeight = areaHeight / Math.max(1, textLines.length);
        const style = {
          ...positionedBox(design, settings, lineHeight),
          ...typography,
          fontSize: `${previewFontSize(line.value, design.mode) * settings.sizeScale / 100 * canvasWidth / 576 * fitScale}px`,
          textAlign: settings.align,
        };
        return (
          <PreviewLines
            key={line.key}
            value={line.value}
            style={style}
            overflowKey={`${overflowKeyPrefix}:${line.key}`}
            onOverflowChange={onOverflowChange}
          />
        );
      })}
    </span>
  );
}

function formatPrice(value) {
  const number = Number(value) || 0;
  return Number.isInteger(number) ? String(number) : number.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

function SchoolLabelsPreviewPage() {
  const { language } = useLanguage();
  const isArabic = language === 'ar';
  const { addToCart } = useCart();
  const { products } = useProductCatalog();
  const [draft] = useState(readDraft);
  const [tierTotal, setTierTotal] = useState(() => initialTierTotal(draft));
  const [distribution, setDistribution] = useState(() => initialDistribution(draft));
  const [selections, setSelections] = useState(() => initialSelections(draft));
  const [activeSlotKey, setActiveSlotKey] = useState(() => (
    PACKAGE_SLOTS.some((slot) => slot.key === draft.activeSlotKey) ? draft.activeSlotKey : PACKAGE_SLOTS[0].key
  ));
  const [stripCategory, setStripCategory] = useState(() => {
    const stripDesign = designById(initialSelections(draft).strip);
    return stripDesign?.category === 'bees' ? 'bees' : 'animals';
  });
  const [studentName, setStudentName] = useState(() => initialStudentField(draft, 'studentName'));
  const [studentClass, setStudentClass] = useState(() => initialStudentField(draft, 'studentClass'));
  const [layoutMode, setLayoutMode] = useState(() => draft.layoutMode === 'individual' ? 'individual' : 'all');
  const [groupLayouts, setGroupLayouts] = useState(() => draft.groupLayouts && typeof draft.groupLayouts === 'object' ? draft.groupLayouts : {});
  const [lineLayouts, setLineLayouts] = useState(() => draft.lineLayouts && typeof draft.lineLayouts === 'object' ? draft.lineLayouts : {});
  const [overflowByKey, setOverflowByKey] = useState({});
  const [formError, setFormError] = useState('');
  const [addedSignature, setAddedSignature] = useState('');
  const studentNameRef = useRef(null);
  const studentClassRef = useRef(null);

  const onOverflowChange = useCallback((key, overflow) => {
    setOverflowByKey((current) => current[key] === overflow ? current : { ...current, [key]: overflow });
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({
        version: 3,
        tierTotal,
        distribution,
        selections,
        activeSlotKey,
        studentName,
        studentClass,
        layoutMode,
        groupLayouts,
        lineLayouts,
      }));
    } catch (error) {
      // Storage can be unavailable in private browsing; editing still works for this session.
    }
  }, [tierTotal, distribution, selections, activeSlotKey, studentName, studentClass, layoutMode, groupLayouts, lineLayouts]);

  const labelTypes = useMemo(() => schoolLabelPackageTypes(language), [language]);
  const activeSlot = PACKAGE_SLOTS.find((slot) => slot.key === activeSlotKey) || PACKAGE_SLOTS[0];
  const activeTypeInfo = labelTypes.find((slot) => slot.key === activeSlot.key);
  const selectedDesigns = useMemo(() => Object.fromEntries(
    PACKAGE_SLOTS.map((slot) => [slot.key, designById(selections[slot.key]) || firstDesignForSlot(slot)]),
  ), [selections]);
  const activeDesign = selectedDesigns[activeSlot.key];
  const designsInActiveSlot = useMemo(() => SCHOOL_LABEL_DESIGNS.filter((design) => (
    activeSlot.key === 'strip'
      ? design.category === stripCategory
      : activeSlot.categories.includes(design.category)
  )), [activeSlot, stripCategory]);

  const previewName = studentName.trim() ? studentName : SAMPLE_NAME;
  const previewClass = studentClass.trim() ? studentClass : SAMPLE_CLASS;
  const isExample = !studentName.trim() || !studentClass.trim();

  const textLinesForSlot = useCallback((slot) => {
    if (slot.textMode === 'student') {
      return [
        { key: 'student-name', title: localizedCopy(language, 'Student name', 'اسم الطالب'), value: previewName },
        { key: 'student-class', title: localizedCopy(language, 'Class / grade', 'الفصل / الصف'), value: previewClass },
      ];
    }
    return [{
      key: 'student-name',
      title: localizedCopy(language, 'Student name', 'اسم الطالب'),
      value: slot.key === 'strip' ? collapseToOneLine(previewName) : previewName,
    }];
  }, [language, previewClass, previewName]);

  const layoutsForDesign = useCallback((design, textLines) => ({
    groupLayout: groupLayouts[design.id] || defaultGroupLayout(design),
    lineLayouts: textLines.map((line, index) => (
      lineLayouts[`${design.id}:${line.key}`] || defaultLineLayout(design, index, textLines.length)
    )),
  }), [groupLayouts, lineLayouts]);

  const slotCustomizations = useMemo(() => Object.fromEntries(PACKAGE_SLOTS.map((slot) => {
    const design = selectedDesigns[slot.key];
    const textLines = textLinesForSlot(slot);
    const text = textLines.map((line) => line.value).join('\n');
    const effectiveLayoutMode = textLines.length > 1 ? layoutMode : 'all';
    const { groupLayout, lineLayouts: currentLineLayouts } = layoutsForDesign(design, textLines);
    const fitScale = computeFitScale(design, text, 576);
    return [slot.key, buildSchoolLabelCustomization({
      design,
      text,
      layoutMode: effectiveLayoutMode,
      groupLayout,
      lineLayouts: currentLineLayouts,
      rendering: {
        referenceCanvasWidth: 576,
        fontFamily: design.style.fontFamily,
        fontWeight: design.style.weight,
        color: design.style.color,
        area: design.area,
        groupBaseFontSize: previewFontSize(text, design.mode) * fitScale,
        lineBaseFontSizes: textLines.map((line) => previewFontSize(line.value, design.mode) * fitScale),
        fit: design.singleLine ? 'fill' : 'none',
      },
      fields: slot.textMode === 'student'
        ? { name: studentName.trim(), className: studentClass.trim() }
        : { name: studentName.trim(), className: '' },
    })];
  })), [layoutsForDesign, layoutMode, selectedDesigns, studentClass, studentName, textLinesForSlot]);

  const tier = schoolLabelPackageTierByTotal(tierTotal) || SCHOOL_LABEL_PACKAGE_TIERS[0];
  const distributionCheck = validateSchoolLabelDistribution(tier, distribution);
  const packageProduct = products.find((product) => String(product.id) === String(tier.productId))
    || getSchoolLabelPackageProduct(tier);
  const unitPrice = getProductUnitPrice(packageProduct);
  const customizationPayload = useMemo(() => buildSchoolLabelPackageCustomization({
    config: SCHOOL_LABEL_PACKAGE_CONFIG,
    tier,
    distribution,
    price: unitPrice,
    selections: selectedDesigns,
    studentName,
    studentClass,
    slotCustomizations,
  }), [distribution, selectedDesigns, slotCustomizations, studentClass, studentName, tier, unitPrice]);
  const missingDesign = PACKAGE_SLOTS.some((slot) => distribution[slot.key] > 0 && !selectedDesigns[slot.key]?.id);
  const canAddToCart = distributionCheck.valid && !missingDesign
    && Boolean(studentName.trim()) && Boolean(studentClass.trim());
  const customizationSignature = JSON.stringify(customizationPayload);
  const isAdded = addedSignature === customizationSignature;

  const activeTextLines = textLinesForSlot(activeSlot);
  const activeLayouts = layoutsForDesign(activeDesign, activeTextLines);
  const activeAreaWidth = areaNumber(activeDesign.area, 'width', 60);
  const activeAreaHeight = areaNumber(activeDesign.area, 'height', 60);
  const hasOverflow = PACKAGE_SLOTS
    .filter((slot) => distribution[slot.key] > 0)
    .some((slot) => Object.entries(overflowByKey).some(([key, overflow]) => overflow && key.startsWith(`${slot.key}:`)));

  function chooseSlot(slotKey) {
    setActiveSlotKey(slotKey);
    if (slotKey === 'strip') {
      const stripDesign = selectedDesigns.strip;
      setStripCategory(stripDesign?.category === 'bees' ? 'bees' : 'animals');
    }
  }

  function chooseStripCategory(categoryId) {
    setStripCategory(categoryId);
    const currentStrip = selectedDesigns.strip;
    if (currentStrip?.category !== categoryId) {
      const firstDesign = SCHOOL_LABEL_DESIGNS.find((design) => design.category === categoryId);
      if (firstDesign) chooseDesign(firstDesign);
    }
  }

  function chooseDesign(design) {
    const oldDesign = selectedDesigns[activeSlot.key];
    if (design.id !== oldDesign.id) {
      const newAreaWidth = areaNumber(design.area, 'width', 60);
      const newAreaHeight = areaNumber(design.area, 'height', 60);
      if (groupLayouts[oldDesign.id]) {
        const currentGroup = groupLayouts[oldDesign.id];
        const carriedGroup = {
          sizeScale: currentGroup.sizeScale,
          x: clamp(currentGroup.x, newAreaWidth / 2, 100 - newAreaWidth / 2),
          y: clamp(currentGroup.y, newAreaHeight / 2, 100 - newAreaHeight / 2),
          align: currentGroup.align,
        };
        setGroupLayouts((current) => (current[design.id] ? current : { ...current, [design.id]: carriedGroup }));
      }
      setLineLayouts((current) => {
        const next = { ...current };
        activeTextLines.forEach((line) => {
          const oldKey = `${oldDesign.id}:${line.key}`;
          const newKey = `${design.id}:${line.key}`;
          if (!next[newKey] && current[oldKey]) {
            const oldLine = current[oldKey];
            const lineHeight = newAreaHeight / Math.max(1, activeTextLines.length);
            next[newKey] = {
              sizeScale: oldLine.sizeScale,
              x: clamp(oldLine.x, newAreaWidth / 2, 100 - newAreaWidth / 2),
              y: clamp(oldLine.y, lineHeight / 2, 100 - lineHeight / 2),
              align: oldLine.align,
            };
          }
        });
        return next;
      });
    }
    setSelections((current) => ({ ...current, [activeSlot.key]: design.id }));
  }

  function updateGroupLayout(field, value) {
    setGroupLayouts((current) => ({
      ...current,
      [activeDesign.id]: { ...(current[activeDesign.id] || defaultGroupLayout(activeDesign)), [field]: value },
    }));
  }

  function updateLineLayout(line, index, field, value) {
    const key = `${activeDesign.id}:${line.key}`;
    setLineLayouts((current) => ({
      ...current,
      [key]: { ...(current[key] || defaultLineLayout(activeDesign, index, activeTextLines.length)), [field]: value },
    }));
  }

  function changeDistribution(slotKey, nextValue) {
    const value = Math.floor(Number(nextValue));
    setDistribution((current) => ({
      ...current,
      [slotKey]: Number.isFinite(value) ? clamp(value, 0, tier.total) : 0,
    }));
    setFormError('');
  }

  function handleAddToCart() {
    if (!distributionCheck.valid) {
      setFormError(distributionCheck.remaining > 0
        ? localizedCopy(language, `Distribute the remaining ${distributionCheck.remaining} labels across the types first.`, `وزّع الـ${distributionCheck.remaining} ليبل الباقيين على الأنواع الأول.`)
        : localizedCopy(language, `You distributed ${-distributionCheck.remaining} labels over the package total. Reduce a type first.`, `انت موزّع ${-distributionCheck.remaining} ليبل زيادة عن إجمالي الباكدج؛ قلّل نوع الأول.`));
      return;
    }
    if (!studentName.trim()) {
      setFormError(localizedCopy(language, 'Enter the student name before adding the package to the cart.', 'اكتب اسم الطالب قبل إضافة الباكدج للسلة.'));
      studentNameRef.current?.focus();
      return;
    }
    if (!studentClass.trim()) {
      setFormError(localizedCopy(language, 'Enter the class or grade before adding the package to the cart.', 'اكتب الفصل أو الصف قبل إضافة الباكدج للسلة.'));
      studentClassRef.current?.focus();
      return;
    }
    setFormError('');
    addToCart(packageProduct, null, customizationPayload);
    setAddedSignature(customizationSignature);
  }

  return (
    <main className="school-labels-preview-page" dir={isArabic ? 'rtl' : 'ltr'}>
      <Container fluid="xl">
        <Link to="/" className="school-labels-back-link">
          <FaArrowRight aria-hidden="true" />
          {localizedCopy(language, 'Back to store', 'ارجع للمتجر')}
        </Link>
        <header className="school-labels-hero">
          <span className="school-labels-eyebrow">{localizedCopy(language, 'Mixed package', 'باكدج مختلطة')}</span>
          <h1>{localizedCopy(language, 'School name labels', 'ليبلات مدرسية بالاسم')}</h1>
          <p>{schoolLabelPackageDescription(language)}</p>
          <p className="school-labels-package-price">
            {tier.total} {localizedCopy(language, 'labels', 'ليبل')} · {formatPrice(unitPrice)} {localizedCopy(language, 'EGP', 'جنيه')}
          </p>
        </header>

        <section className="school-labels-tier-picker" aria-label={localizedCopy(language, 'Package size', 'حجم الباكدج')}>
          <h2>{localizedCopy(language, '1. Choose the package size', '١. اختار حجم الباكدج')}</h2>
          <div className="school-labels-tier-options" role="group" aria-label={localizedCopy(language, 'Package size', 'حجم الباكدج')}>
            {SCHOOL_LABEL_PACKAGE_TIERS.map((option) => (
              <button
                type="button"
                key={option.productId}
                className={`school-labels-tier-option${option.total === tier.total ? ' is-active' : ''}`}
                aria-pressed={option.total === tier.total}
                onClick={() => { setTierTotal(Number(option.total)); setFormError(''); }}
              >
                <strong>{option.total} {localizedCopy(language, 'labels', 'ليبل')}</strong>
                <span>{formatPrice(option.price)} {localizedCopy(language, 'EGP', 'جنيه')}</span>
              </button>
            ))}
          </div>
          <h2>{localizedCopy(language, '2. Distribute them across the types', '٢. وزّعهم على الأنواع براحتك')}</h2>
          <p className="school-labels-distribution-status" role="status">
            {distributionCheck.remaining > 0
              ? localizedCopy(language, `Distributed ${distributionCheck.distributed} of ${tier.total} — ${distributionCheck.remaining} left to distribute.`, `وزّعت ${distributionCheck.distributed} من ${tier.total} — باقي ${distributionCheck.remaining} ليبل توزّعهم.`)
              : distributionCheck.remaining < 0
                ? localizedCopy(language, `${-distributionCheck.remaining} over the package total — reduce a type.`, `زيادة ${-distributionCheck.remaining} ليبل عن إجمالي الباكدج — قلّل نوع.`)
                : localizedCopy(language, `All ${tier.total} labels are distributed.`, `تمام، الـ${tier.total} ليبل اتوزّعوا كلهم.`)}
          </p>
          <div className="school-labels-distribution-grid">
            {labelTypes.map((slot) => (
              <div key={slot.key} className="school-labels-distribution-row">
                <span className="school-labels-distribution-copy">
                  <strong>{slot.title}</strong>
                  <small>{slot.sizeLabel}</small>
                </span>
                <span className="school-labels-stepper">
                  <button
                    type="button"
                    aria-label={localizedCopy(language, `Decrease ${slot.titleEn}`, `قلّل ${slot.titleAr}`)}
                    disabled={distribution[slot.key] <= 0}
                    onClick={() => changeDistribution(slot.key, distribution[slot.key] - 1)}
                  >−</button>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="0"
                    max={tier.total}
                    value={distribution[slot.key]}
                    aria-label={localizedCopy(language, `${slot.titleEn} count`, `عدد ${slot.titleAr}`)}
                    onChange={(event) => changeDistribution(slot.key, event.target.value)}
                  />
                  <button
                    type="button"
                    aria-label={localizedCopy(language, `Increase ${slot.titleEn}`, `زوّد ${slot.titleAr}`)}
                    disabled={distributionCheck.remaining <= 0}
                    onClick={() => changeDistribution(slot.key, distribution[slot.key] + 1)}
                  >+</button>
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="school-labels-slot-tabs" aria-label={localizedCopy(language, 'Label types', 'أنواع الليبلات')}>
          {labelTypes.map((slot) => {
            const design = selectedDesigns[slot.key];
            return (
              <button
                type="button"
                key={slot.key}
                className={`school-labels-slot-tab${activeSlotKey === slot.key ? ' is-active' : ''}`}
                aria-pressed={activeSlotKey === slot.key}
                onClick={() => chooseSlot(slot.key)}
              >
                <span className="school-labels-slot-thumb"><img src={design.image} alt="" loading="lazy" /></span>
                <span className="school-labels-slot-copy">
                  <strong>{distribution[slot.key]} × {slot.title}</strong>
                  <small>{slot.sizeLabel} · {localizedCopy(language, design.title_en, design.title_ar)}</small>
                </span>
              </button>
            );
          })}
        </section>

        <div className="school-labels-editor-grid">
          <section className="school-labels-designs-panel">
            <div className="school-labels-section-heading">
              <div>
                <h2>{localizedCopy(language, 'Choose a design', 'اختار الشكل')}</h2>
                <p>{distribution[activeSlot.key]} × {activeTypeInfo.title} · {activeTypeInfo.sizeLabel}</p>
              </div>
              <span>{localizedCopy(language, `${designsInActiveSlot.length} designs`, `${designsInActiveSlot.length} أشكال`)}</span>
            </div>

            {activeSlot.key === 'strip' && (
              <div className="school-labels-strip-categories" role="group" aria-label={localizedCopy(language, 'Strip design type', 'نوع شكل الشرايط')}>
                {SCHOOL_LABEL_CATEGORIES.filter((category) => activeSlot.categories.includes(category.id)).map((category) => (
                  <button
                    type="button"
                    key={category.id}
                    className={stripCategory === category.id ? 'is-active' : ''}
                    aria-pressed={stripCategory === category.id}
                    onClick={() => chooseStripCategory(category.id)}
                  >
                    {localizedCopy(language, category.title_en, category.title_ar)}
                  </button>
                ))}
              </div>
            )}

            <div className="school-labels-design-grid">
              {designsInActiveSlot.map((design) => (
                <button
                  type="button"
                  key={design.id}
                  className={`school-label-design-card${activeDesign.id === design.id ? ' is-selected' : ''}`}
                  aria-pressed={activeDesign.id === design.id}
                  onClick={() => chooseDesign(design)}
                >
                  <span className="school-label-design-image-wrap">
                    <img src={design.image} alt={localizedCopy(language, design.title_en, design.title_ar)} loading="lazy" />
                  </span>
                  <span className="school-label-design-name">{localizedCopy(language, design.title_en, design.title_ar)}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="school-labels-live-panel">
            <div className="school-labels-section-heading">
              <div>
                <h2><FaEye aria-hidden="true" /> {localizedCopy(language, 'Live package preview', 'معاينة الباكدج مباشرة')}</h2>
                <p>{localizedCopy(language, 'Tap a preview to change its design or text layout.', 'دوس على أي معاينة لتغيير شكلها أو ضبط كتابتها.')}</p>
              </div>
            </div>

            <div className="school-labels-package-previews">
              {labelTypes.map((slot) => {
                const design = selectedDesigns[slot.key];
                const textLines = textLinesForSlot(slot);
                const layouts = layoutsForDesign(design, textLines);
                return (
                  <button
                    type="button"
                    key={slot.key}
                    className={`school-labels-package-preview school-labels-package-preview--${slot.key}${activeSlotKey === slot.key ? ' is-active' : ''}${distribution[slot.key] === 0 ? ' is-zero' : ''}`}
                    aria-pressed={activeSlotKey === slot.key}
                    onClick={() => chooseSlot(slot.key)}
                  >
                    <span className="school-labels-package-preview-label">
                      {distribution[slot.key]} × {slot.shortTitle} · {slot.sizeLabel}
                    </span>
                    <LabelPreview
                      design={design}
                      textLines={textLines}
                      layoutMode={layoutMode}
                      groupLayout={layouts.groupLayout}
                      lineLayouts={layouts.lineLayouts}
                      language={language}
                      overflowKeyPrefix={slot.key}
                      onOverflowChange={onOverflowChange}
                    />
                  </button>
                );
              })}
            </div>

            {hasOverflow && (
              <div className="school-label-layout-warning" role="status">
                {localizedCopy(language, 'Some text may be clipped. Reduce the font size or shorten the name/class.', 'في جزء من الكتابة ممكن ما يظهرش؛ صغّر الخط أو قلّل الاسم/الفصل.')}
              </div>
            )}

            <div className="school-label-inputs-grid">
              <label className="school-label-input-field">
                <span>{localizedCopy(language, 'Student name', 'اسم الطالب')}</span>
                <input
                  ref={studentNameRef}
                  value={studentName}
                  maxLength={30}
                  onChange={(event) => { setStudentName(event.target.value); setFormError(''); }}
                  placeholder={localizedCopy(language, 'Type the student name', 'اكتب اسم الطالب')}
                  dir="auto"
                  autoComplete="off"
                />
              </label>
              <label className="school-label-input-field">
                <span>{localizedCopy(language, 'Class / grade', 'الفصل / الصف')}</span>
                <input
                  ref={studentClassRef}
                  value={studentClass}
                  maxLength={30}
                  onChange={(event) => { setStudentClass(event.target.value); setFormError(''); }}
                  placeholder={localizedCopy(language, 'Type the class or grade', 'اكتب الفصل أو الصف')}
                  dir="auto"
                  autoComplete="off"
                />
              </label>
            </div>

            <section className="school-label-layout-editor" aria-label={localizedCopy(language, 'Font size and position', 'حجم الخط ومكانه')}>
              <div className="school-label-layout-heading">
                <div>
                  <h3>{localizedCopy(language, 'Text size & position', 'حجم الكتابة ومكانها')} — {activeTypeInfo.shortTitle}</h3>
                  <p>{localizedCopy(language, 'These controls apply to the selected label type.', 'الضبط ده يخص نوع الليبل المختار حاليًا.')}</p>
                </div>
              </div>
              {activeTextLines.length > 1 && (
                <div className="school-label-layout-mode" role="group" aria-label={localizedCopy(language, 'Choose which lines to adjust', 'اختار السطور اللي هتتظبط')}>
                  <button type="button" className={layoutMode === 'all' ? 'is-active' : ''} aria-pressed={layoutMode === 'all'} onClick={() => setLayoutMode('all')}>
                    {localizedCopy(language, 'All lines together', 'كل السطور سوا')}
                  </button>
                  <button type="button" className={layoutMode === 'individual' ? 'is-active' : ''} aria-pressed={layoutMode === 'individual'} onClick={() => setLayoutMode('individual')}>
                    {localizedCopy(language, 'Each line separately', 'كل سطر لوحده')}
                  </button>
                </div>
              )}
              {activeTextLines.length === 1 || layoutMode === 'all' ? (
                <LayoutControls
                  language={language}
                  title={activeTextLines.length > 1
                    ? localizedCopy(language, 'All lines', 'كل السطور')
                    : localizedCopy(language, 'Student name', 'اسم الطالب')}
                  settings={activeLayouts.groupLayout}
                  onChange={updateGroupLayout}
                  width={activeAreaWidth}
                  height={activeAreaHeight}
                />
              ) : (
                <div className="school-label-line-controls">
                  {activeTextLines.map((line, index) => (
                    <LayoutControls
                      key={line.key}
                      language={language}
                      title={`${line.title}: ${line.value || localizedCopy(language, '(empty)', '(فارغ)')}`}
                      settings={activeLayouts.lineLayouts[index]}
                      onChange={(field, value) => updateLineLayout(line, index, field, value)}
                      width={activeAreaWidth}
                      height={activeAreaHeight / Math.max(1, activeTextLines.length)}
                    />
                  ))}
                </div>
              )}
            </section>

            <div className="school-labels-note">
              <FaInfoCircle aria-hidden="true" />
              <span>{isExample
                ? localizedCopy(language, 'Example name and class are shown. Enter the real details before ordering.', 'الاسم والفصل المعروضين مثال؛ اكتب البيانات الحقيقية قبل الطلب.')
                : localizedCopy(language, 'The same name is printed on every label; the class appears on the large subject labels.', 'نفس الاسم هيتطبع على كل الليبلات، والفصل هيظهر على ليبلات المواد الكبيرة.')}</span>
            </div>
          </section>
        </div>

        <section className="school-labels-order-summary" aria-label={localizedCopy(language, 'Package summary', 'ملخص الباكدج')}>
          <div className="school-labels-order-copy">
            <strong>{localizedCopy(language, `Mixed package — ${tier.total} labels`, `باكدج مختلطة — ${tier.total} ليبل`)}</strong>
            <ul>
              {labelTypes.filter((slot) => distribution[slot.key] > 0).map((slot) => (
                <li key={slot.key}>
                  {distribution[slot.key]} × {slot.title} ({slot.sizeLabel}) — {localizedCopy(language, selectedDesigns[slot.key].title_en, selectedDesigns[slot.key].title_ar)}
                </li>
              ))}
              {distributionCheck.distributed === 0 && (
                <li>{localizedCopy(language, 'Distribute the labels across the types above.', 'وزّع الليبلات على الأنواع من فوق.')}</li>
              )}
            </ul>
            <span className="school-labels-order-price">
              {localizedCopy(language, 'Package price:', 'سعر الباكدج:')} {formatPrice(unitPrice)} {localizedCopy(language, 'EGP', 'جنيه')}
            </span>
            {!canAddToCart && (
              <span className="school-labels-add-hint">
                {!distributionCheck.valid
                  ? localizedCopy(language, `Distribute all ${tier.total} labels across the types to continue.`, `وزّع الـ${tier.total} ليبل كلهم على الأنواع عشان تكمل.`)
                  : localizedCopy(language, 'Enter the student name and class to continue.', 'اكتب اسم الطالب والفصل عشان تكمل.')}
              </span>
            )}
            {formError && <span className="school-labels-form-error" role="alert">{formError}</span>}
            {isAdded && (
              <span className="school-labels-added" role="status">
                <FaCheck aria-hidden="true" /> {localizedCopy(language, 'Package added to your cart.', 'الباكدج اتضافت للسلة.')}{' '}
                <Link to="/checkout">{localizedCopy(language, 'Go to checkout', 'روح لإتمام الطلب')}</Link>
              </span>
            )}
          </div>
          <Button type="button" className="school-labels-add-cta" onClick={handleAddToCart} disabled={!canAddToCart}>
            <FaCartPlus aria-hidden="true" /> {localizedCopy(language, 'Add package to cart', 'أضف الباكدج للسلة')} — {formatPrice(unitPrice)} {localizedCopy(language, 'EGP', 'جنيه')}
          </Button>
        </section>
      </Container>
    </main>
  );
}

export default SchoolLabelsPreviewPage;
