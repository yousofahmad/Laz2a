import {
  SCHOOL_LABEL_PACKAGE_CONFIG,
  schoolLabelPackageTierByTotal,
} from '../data/schoolLabelPackage';
import { buildSchoolLabelPackageCustomization } from './schoolLabelCustomization';

const selections = {
  subject: { id: 'subject-arabic', title_ar: 'اللغة العربية', title_en: 'Arabic', category: 'subjects' },
  stationery: { id: 'school-supplies-03', title_ar: 'قلم ودفتر ١', title_en: 'Pencil & notebook 1', category: 'stationery' },
  strip: { id: 'animal-bunny', title_ar: 'أرنب بنفسجي', title_en: 'Purple bunny', category: 'animals' },
};

test('package customization carries tier, distribution, designs, price, name and class', () => {
  const tier = schoolLabelPackageTierByTotal(20);
  const payload = buildSchoolLabelPackageCustomization({
    config: SCHOOL_LABEL_PACKAGE_CONFIG,
    tier,
    distribution: { subject: 6, stationery: 4, strip: 10 },
    price: tier.price,
    selections,
    studentName: 'نور أحمد',
    studentClass: 'الصف الثاني',
    slotCustomizations: {},
  });

  expect(payload.type).toBe('school_label_package');
  expect(payload.productId).toBe(tier.productId);
  expect(payload.tier).toEqual({ productId: tier.productId, total: 20, price: 180 });
  expect(payload.totalLabels).toBe(20);
  expect(payload.price).toBe(180);
  expect(payload.distribution).toEqual({ subject: 6, stationery: 4, strip: 10 });
  expect(payload.composition).toEqual([
    { key: 'subject', quantity: 6, sizeCm: { width: 5.5, height: 6.5 } },
    { key: 'stationery', quantity: 4, sizeCm: { width: 6, height: 4 } },
    { key: 'strip', quantity: 10, sizeCm: { width: 7, height: 2.2 } },
  ]);
  expect(payload.fields).toEqual({ name: 'نور أحمد', className: 'الصف الثاني' });
  expect(payload.designIds).toEqual({
    subject: 'subject-arabic',
    stationery: 'school-supplies-03',
    strip: 'animal-bunny',
  });
  expect(payload.slots.find((slot) => slot.key === 'subject').text).toBe('نور أحمد\nالصف الثاني');
  expect(payload.slots.find((slot) => slot.key === 'strip').text).toBe('نور أحمد');
});

test('zero-count types stay explicit in distribution but carry no design slot', () => {
  const tier = schoolLabelPackageTierByTotal(15);
  const payload = buildSchoolLabelPackageCustomization({
    config: SCHOOL_LABEL_PACKAGE_CONFIG,
    tier,
    distribution: { subject: 0, stationery: 0, strip: 15 },
    price: tier.price,
    selections,
    studentName: 'نور أحمد',
    studentClass: 'الصف الثاني',
    slotCustomizations: {},
  });

  expect(payload.totalLabels).toBe(15);
  expect(payload.price).toBe(140);
  expect(payload.distribution).toEqual({ subject: 0, stationery: 0, strip: 15 });
  expect(payload.slots.map((slot) => slot.key)).toEqual(['strip']);
  expect(payload.designIds).toEqual({ strip: 'animal-bunny' });
  expect(payload.composition.map((entry) => entry.quantity)).toEqual([0, 0, 15]);
});
