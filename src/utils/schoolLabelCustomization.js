const clamp = (value, min, max) => Math.min(max, Math.max(min, Number(value) || 0));

export function buildSchoolLabelCustomization({
  design,
  text,
  layoutMode = 'all',
  groupLayout,
  lineLayouts = [],
  fields,
  rendering,
}) {
  const exactText = String(text ?? '');
  const individual = layoutMode === 'individual';
  const lines = exactText.split('\n').map((lineText, index) => {
    const source = individual ? (lineLayouts[index] || {}) : (groupLayout || {});
    return {
      index,
      text: lineText,
      sizeScale: clamp(source.sizeScale ?? 100, 50, 200),
      x: clamp(source.x ?? 50, 0, 100),
      y: clamp(source.y ?? 50, 0, 100),
      align: ['start', 'center', 'end'].includes(source.align) ? source.align : 'center',
    };
  });

  const customization = {
    type: 'school_label',
    version: 1,
    designId: design?.id || '',
    designTitleAr: design?.title_ar || '',
    designTitleEn: design?.title_en || '',
    text: exactText,
    layoutMode: individual ? 'individual' : 'all',
    lines,
  };

  if (individual) {
    customization.lineLayouts = lines.map(({ index, sizeScale, x, y, align }) => ({ index, sizeScale, x, y, align }));
  } else {
    const source = groupLayout || {};
    customization.groupLayout = {
      sizeScale: clamp(source.sizeScale ?? 100, 50, 200),
      x: clamp(source.x ?? 50, 0, 100),
      y: clamp(source.y ?? 50, 0, 100),
      align: ['start', 'center', 'end'].includes(source.align) ? source.align : 'center',
    };
  }

  if (fields) customization.fields = { name: String(fields.name ?? ''), className: String(fields.className ?? '') };
  if (rendering) customization.rendering = {
    referenceCanvasWidth: rendering.referenceCanvasWidth,
    fontFamily: rendering.fontFamily,
    fontWeight: rendering.fontWeight,
    color: rendering.color,
    area: { ...rendering.area },
    groupBaseFontSize: rendering.groupBaseFontSize,
    lineBaseFontSizes: [...(rendering.lineBaseFontSizes || [])],
    fit: rendering.fit,
  };
  return customization;
}

export function buildSchoolLabelPackageCustomization({
  config,
  totalLabels,
  price,
  selections,
  studentName,
  studentClass,
  slotCustomizations = {},
}) {
  const name = String(studentName ?? '').trim();
  const className = String(studentClass ?? '').trim();
  const slots = (config?.slots || []).map((slot) => {
    const design = selections?.[slot.key] || {};
    const detail = slotCustomizations?.[slot.key] || {};
    return {
      key: slot.key,
      quantity: Number(slot.quantity || 0),
      categories: [...(slot.categories || [])],
      sizeCm: { ...(slot.sizeCm || {}) },
      textMode: slot.textMode || 'name',
      designId: design.id || '',
      designTitleAr: design.title_ar || '',
      designTitleEn: design.title_en || '',
      designCategory: design.category || '',
      text: detail.text || (slot.textMode === 'student' ? `${name}\n${className}` : name),
      layoutMode: detail.layoutMode || 'all',
      lines: detail.lines || [],
      ...(detail.groupLayout ? { groupLayout: detail.groupLayout } : {}),
      ...(detail.lineLayouts ? { lineLayouts: detail.lineLayouts } : {}),
      ...(detail.rendering ? { rendering: detail.rendering } : {}),
    };
  });
  const composition = slots.map(({ key, quantity, sizeCm }) => ({ key, quantity, sizeCm }));
  const designSummaryAr = slots
    .map((slot) => `${slot.quantity} × ${slot.designTitleAr || slot.key}`)
    .join(' + ');
  const designSummaryEn = slots
    .map((slot) => `${slot.quantity} × ${slot.designTitleEn || slot.key}`)
    .join(' + ');

  return {
    type: 'school_label_package',
    version: 2,
    productId: config?.productId ?? null,
    packageNameAr: `باكدج ليبلات مدرسية مختلطة (${totalLabels} ليبل)`,
    packageNameEn: `Mixed school name labels package (${totalLabels} labels)`,
    price: Number(price ?? config?.price ?? 0),
    currency: config?.currency || 'EGP',
    totalLabels: Number(totalLabels || slots.reduce((sum, slot) => sum + slot.quantity, 0)),
    composition,
    slots,
    designIds: Object.fromEntries(slots.map((slot) => [slot.key, slot.designId])),
    // Backward-compatible summary fields used by cart/checkout renderers.
    designTitleAr: designSummaryAr,
    designTitleEn: designSummaryEn,
    text: [name, className].filter(Boolean).join('\n'),
    fields: { name, className },
  };
}
