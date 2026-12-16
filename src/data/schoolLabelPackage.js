import packageConfig from './schoolLabelPackage.json';

// Single source of truth for the school-labels package offer.
// To change the offer, edit schoolLabelPackage.json only: the tiers
// (total count + price per product), the label types and their sizes
// live there, and the builder/cart/checkout copy, seed SQL generation,
// and package customization all derive from it.
//
// The customer picks a tier by TOTAL count, then freely distributes
// that total across the label types (zeros allowed). There is no fixed
// composition: only the total matters.
export const SCHOOL_LABEL_PACKAGE_CONFIG = packageConfig;

export const SCHOOL_LABEL_PACKAGE_TIERS = [...(packageConfig.tiers || [])]
  .sort((a, b) => Number(a.total) - Number(b.total));

export const SCHOOL_LABEL_PACKAGE_TYPES = packageConfig.types || [];

export function schoolLabelPackageTierByTotal(total) {
  return SCHOOL_LABEL_PACKAGE_TIERS.find((tier) => Number(tier.total) === Number(total)) || null;
}

export function schoolLabelPackageTierByProductId(productId) {
  return SCHOOL_LABEL_PACKAGE_TIERS.find((tier) => String(tier.productId) === String(productId)) || null;
}

// Normalize a customer distribution ({ subject: n, stationery: n, strip: n })
// into clean non-negative integers for every configured type.
export function normalizeSchoolLabelDistribution(distribution) {
  const normalized = {};
  SCHOOL_LABEL_PACKAGE_TYPES.forEach((type) => {
    const value = Math.floor(Number(distribution?.[type.key]));
    normalized[type.key] = Number.isFinite(value) && value > 0 ? value : 0;
  });
  return normalized;
}

// A distribution is valid when it sums exactly to the tier total.
// Zeros are allowed; incomplete and over-distributed totals are not.
export function validateSchoolLabelDistribution(tier, distribution) {
  const total = Number(tier?.total || 0);
  const normalized = normalizeSchoolLabelDistribution(distribution);
  const distributed = Object.values(normalized).reduce((sum, count) => sum + count, 0);
  return {
    valid: total > 0 && distributed === total,
    total,
    distributed,
    remaining: total - distributed,
    distribution: normalized,
  };
}

function fillTotal(template, total) {
  return String(template || '').replace('{total}', String(total));
}

export function formatSchoolLabelSize(type, language = 'ar') {
  const width = Number(type?.sizeCm?.width);
  const height = Number(type?.sizeCm?.height);
  if (!Number.isFinite(width) || !Number.isFinite(height)) return '';
  return language === 'ar' ? `${width}×${height} سم` : `${width}×${height} cm`;
}

export function schoolLabelPackageTypes(language = 'ar') {
  return SCHOOL_LABEL_PACKAGE_TYPES.map((type) => ({
    ...type,
    title: language === 'ar' ? type.titleAr : type.titleEn,
    shortTitle: language === 'ar' ? type.shortTitleAr : type.shortTitleEn,
    sizeLabel: formatSchoolLabelSize(type, language),
  }));
}

export function schoolLabelPackageDescription(language = 'ar', tier = null) {
  const types = schoolLabelPackageTypes(language)
    .map((type) => `${type.title} (${type.sizeLabel})`)
    .join(language === 'ar' ? ' + ' : ' + ');
  if (language === 'ar') {
    return tier
      ? `باكدج مختلطة من ${tier.total} ليبل بالاسم. وزّع العدد براحتك على الأنواع: ${types}. اختار شكل لكل نوع واكتب اسم الطالب والفصل مرة واحدة.`
      : `باكدج ليبلات مختلطة بالاسم: ${types}. اختار العدد الكلي ووزّعه براحتك على الأنواع، واختار شكل لكل نوع واكتب اسم الطالب والفصل مرة واحدة.`;
  }
  return tier
    ? `A mixed package of ${tier.total} personalized labels. Distribute the total freely across the types: ${types}. Choose one design for each type and enter the student name and class once.`
    : `A mixed package of personalized labels: ${types}. Pick the total count, distribute it freely across the types, choose one design for each type, and enter the student name and class once.`;
}

export function getSchoolLabelPackageProduct(tier, overrides = {}) {
  const resolvedTier = tier && typeof tier === 'object' ? tier : schoolLabelPackageTierByTotal(tier);
  if (!resolvedTier) return null;
  return {
    id: resolvedTier.productId,
    title: fillTotal(SCHOOL_LABEL_PACKAGE_CONFIG.titleAr, resolvedTier.total),
    title_ar: fillTotal(SCHOOL_LABEL_PACKAGE_CONFIG.titleAr, resolvedTier.total),
    title_en: fillTotal(SCHOOL_LABEL_PACKAGE_CONFIG.titleEn, resolvedTier.total),
    title_original: fillTotal(SCHOOL_LABEL_PACKAGE_CONFIG.titleEn, resolvedTier.total),
    category_name_ar: SCHOOL_LABEL_PACKAGE_CONFIG.categoryAr,
    category_name_en: SCHOOL_LABEL_PACKAGE_CONFIG.categoryEn,
    description_ar: schoolLabelPackageDescription('ar', resolvedTier),
    description_en: schoolLabelPackageDescription('en', resolvedTier),
    relative_path: SCHOOL_LABEL_PACKAGE_CONFIG.image,
    isCollection: true,
    price: resolvedTier.price,
    sticker_count: resolvedTier.total,
    hidden_from_catalog: true,
    requires_customization: true,
    customization_route: '/labels-preview',
    ...overrides,
  };
}

export const SCHOOL_LABEL_PACKAGE_PRODUCTS = SCHOOL_LABEL_PACKAGE_TIERS
  .map((tier) => getSchoolLabelPackageProduct(tier))
  .filter(Boolean);
