import {
  SCHOOL_LABEL_PACKAGE_CONFIG,
  SCHOOL_LABEL_PACKAGE_PRODUCT,
  SCHOOL_LABEL_PACKAGE_TOTAL,
  schoolLabelPackageDescription,
} from './schoolLabelPackage';

test('package total is derived from slot quantities', () => {
  expect(SCHOOL_LABEL_PACKAGE_TOTAL).toBe(
    SCHOOL_LABEL_PACKAGE_CONFIG.slots.reduce((sum, slot) => sum + slot.quantity, 0),
  );
  expect(SCHOOL_LABEL_PACKAGE_PRODUCT.price).toBe(SCHOOL_LABEL_PACKAGE_CONFIG.price);
  expect(SCHOOL_LABEL_PACKAGE_PRODUCT.sticker_count).toBe(SCHOOL_LABEL_PACKAGE_TOTAL);
});

test('package product requires customization and stays out of generic catalog listings', () => {
  expect(SCHOOL_LABEL_PACKAGE_PRODUCT.isCollection).toBe(true);
  expect(SCHOOL_LABEL_PACKAGE_PRODUCT.hidden_from_catalog).toBe(true);
  expect(SCHOOL_LABEL_PACKAGE_PRODUCT.requires_customization).toBe(true);
  expect(SCHOOL_LABEL_PACKAGE_PRODUCT.customization_route).toBe('/labels-preview');
});

test('description states composition and sizes from config', () => {
  const description = schoolLabelPackageDescription('ar');
  SCHOOL_LABEL_PACKAGE_CONFIG.slots.forEach((slot) => {
    expect(description).toContain(String(slot.quantity));
    expect(description).toContain(`${slot.sizeCm.width}×${slot.sizeCm.height} سم`);
  });
});
