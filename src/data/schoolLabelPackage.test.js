import {
  SCHOOL_LABEL_PACKAGE_CONFIG,
  SCHOOL_LABEL_PACKAGE_PRODUCTS,
  SCHOOL_LABEL_PACKAGE_TIERS,
  SCHOOL_LABEL_PACKAGE_TYPES,
  getSchoolLabelPackageProduct,
  schoolLabelPackageDescription,
  schoolLabelPackageTierByProductId,
  schoolLabelPackageTierByTotal,
  validateSchoolLabelDistribution,
} from './schoolLabelPackage';

test('tiers are the approved totals and prices, one product per tier', () => {
  expect(SCHOOL_LABEL_PACKAGE_TIERS.map(({ total, price }) => ({ total, price }))).toEqual([
    { total: 15, price: 140 },
    { total: 20, price: 180 },
    { total: 30, price: 250 },
  ]);
  expect(SCHOOL_LABEL_PACKAGE_PRODUCTS).toHaveLength(SCHOOL_LABEL_PACKAGE_TIERS.length);
  SCHOOL_LABEL_PACKAGE_TIERS.forEach((tier) => {
    const product = getSchoolLabelPackageProduct(tier);
    expect(product.id).toBe(tier.productId);
    expect(product.price).toBe(tier.price);
    expect(product.sticker_count).toBe(tier.total);
    expect(schoolLabelPackageTierByTotal(tier.total)).toBe(tier);
    expect(schoolLabelPackageTierByProductId(tier.productId)).toBe(tier);
  });
  // The original 30-label product keeps its ID.
  expect(schoolLabelPackageTierByTotal(30).productId).toBe(9101);
});

test('types carry no fixed quantities — only the total matters', () => {
  expect(SCHOOL_LABEL_PACKAGE_TYPES.map((type) => type.key)).toEqual(['subject', 'stationery', 'strip']);
  SCHOOL_LABEL_PACKAGE_TYPES.forEach((type) => {
    expect(type.quantity).toBeUndefined();
  });
  expect(SCHOOL_LABEL_PACKAGE_CONFIG.slots).toBeUndefined();
});

test('every tier product requires customization and stays out of generic catalog listings', () => {
  SCHOOL_LABEL_PACKAGE_PRODUCTS.forEach((product) => {
    expect(product.isCollection).toBe(true);
    expect(product.hidden_from_catalog).toBe(true);
    expect(product.requires_customization).toBe(true);
    expect(product.customization_route).toBe('/labels-preview');
  });
});

test('free distribution: sum must equal the tier total, zeros allowed', () => {
  const tier30 = schoolLabelPackageTierByTotal(30);
  expect(validateSchoolLabelDistribution(tier30, { subject: 8, stationery: 8, strip: 14 }).valid).toBe(true);
  expect(validateSchoolLabelDistribution(tier30, { subject: 30, stationery: 0, strip: 0 }).valid).toBe(true);
  expect(validateSchoolLabelDistribution(tier30, { subject: 0, stationery: 0, strip: 30 }).valid).toBe(true);
  expect(validateSchoolLabelDistribution(tier30, { subject: 1, stationery: 2, strip: 3 })).toMatchObject({
    valid: false, distributed: 6, remaining: 24,
  });
  expect(validateSchoolLabelDistribution(tier30, { subject: 20, stationery: 20, strip: 0 })).toMatchObject({
    valid: false, distributed: 40, remaining: -10,
  });
  expect(validateSchoolLabelDistribution(tier30, {}).valid).toBe(false);
  expect(validateSchoolLabelDistribution(schoolLabelPackageTierByTotal(15), { subject: 5, stationery: 5, strip: 5 }).valid).toBe(true);
  expect(validateSchoolLabelDistribution(schoolLabelPackageTierByTotal(20), { subject: 5, stationery: 5, strip: 5 }).valid).toBe(false);
});

test('description states the total, free distribution and type sizes from config', () => {
  const description = schoolLabelPackageDescription('ar', schoolLabelPackageTierByTotal(20));
  expect(description).toContain('20');
  SCHOOL_LABEL_PACKAGE_TYPES.forEach((type) => {
    expect(description).toContain(`${type.sizeCm.width}×${type.sizeCm.height} سم`);
  });
});
