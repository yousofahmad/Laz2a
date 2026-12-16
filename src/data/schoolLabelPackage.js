import packageConfig from './schoolLabelPackage.json';

// Single source of truth for the school-labels package offer.
// To change the offer, edit schoolLabelPackage.json only: the total is
// derived from the slot quantities, and the product/cart/checkout copy,
// seed SQL generation, and package customization all read from there.
export const SCHOOL_LABEL_PACKAGE_CONFIG = packageConfig;

export const SCHOOL_LABEL_PACKAGE_TOTAL = SCHOOL_LABEL_PACKAGE_CONFIG.slots
  .reduce((sum, slot) => sum + Number(slot.quantity || 0), 0);

function fillTotal(template) {
  return String(template || '').replace('{total}', String(SCHOOL_LABEL_PACKAGE_TOTAL));
}

export function formatSchoolLabelSize(slot, language = 'ar') {
  const width = Number(slot?.sizeCm?.width);
  const height = Number(slot?.sizeCm?.height);
  if (!Number.isFinite(width) || !Number.isFinite(height)) return '';
  return language === 'ar' ? `${width}×${height} سم` : `${width}×${height} cm`;
}

export function schoolLabelPackageComposition(language = 'ar') {
  return SCHOOL_LABEL_PACKAGE_CONFIG.slots.map((slot) => ({
    ...slot,
    title: language === 'ar' ? slot.titleAr : slot.titleEn,
    shortTitle: language === 'ar' ? slot.shortTitleAr : slot.shortTitleEn,
    sizeLabel: formatSchoolLabelSize(slot, language),
  }));
}

export function schoolLabelPackageDescription(language = 'ar') {
  const parts = schoolLabelPackageComposition(language)
    .map((slot) => language === 'ar'
      ? `${slot.quantity} ${slot.title} (${slot.sizeLabel})`
      : `${slot.quantity} ${slot.title.toLowerCase()} (${slot.sizeLabel})`)
    .join(language === 'ar' ? ' + ' : ' + ');
  return language === 'ar'
    ? `باكدج مختلطة من ${SCHOOL_LABEL_PACKAGE_TOTAL} ليبل بالاسم: ${parts}. اختار شكل لكل نوع واكتب اسم الطالب والفصل مرة واحدة.`
    : `A mixed package of ${SCHOOL_LABEL_PACKAGE_TOTAL} personalized labels: ${parts}. Choose one design for each type and enter the student name and class once.`;
}

export function getSchoolLabelPackageProduct(overrides = {}) {
  return {
    id: SCHOOL_LABEL_PACKAGE_CONFIG.productId,
    title: fillTotal(SCHOOL_LABEL_PACKAGE_CONFIG.titleAr),
    title_ar: fillTotal(SCHOOL_LABEL_PACKAGE_CONFIG.titleAr),
    title_en: fillTotal(SCHOOL_LABEL_PACKAGE_CONFIG.titleEn),
    title_original: fillTotal(SCHOOL_LABEL_PACKAGE_CONFIG.titleEn),
    category_name_ar: SCHOOL_LABEL_PACKAGE_CONFIG.categoryAr,
    category_name_en: SCHOOL_LABEL_PACKAGE_CONFIG.categoryEn,
    description_ar: schoolLabelPackageDescription('ar'),
    description_en: schoolLabelPackageDescription('en'),
    relative_path: SCHOOL_LABEL_PACKAGE_CONFIG.image,
    isCollection: true,
    price: SCHOOL_LABEL_PACKAGE_CONFIG.price,
    sticker_count: SCHOOL_LABEL_PACKAGE_TOTAL,
    hidden_from_catalog: true,
    requires_customization: true,
    customization_route: '/labels-preview',
    ...overrides,
  };
}

export const SCHOOL_LABEL_PACKAGE_PRODUCT = getSchoolLabelPackageProduct();
