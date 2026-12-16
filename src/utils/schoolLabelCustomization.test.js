import { SCHOOL_LABEL_PACKAGE_CONFIG, SCHOOL_LABEL_PACKAGE_TOTAL } from '../data/schoolLabelPackage';
import { buildSchoolLabelPackageCustomization } from './schoolLabelCustomization';

test('package customization carries designs, composition, price, name and class', () => {
  const selections = {
    subject: { id: 'subject-arabic', title_ar: 'اللغة العربية', title_en: 'Arabic', category: 'subjects' },
    stationery: { id: 'school-supplies-03', title_ar: 'قلم ودفتر ١', title_en: 'Pencil & notebook 1', category: 'stationery' },
    strip: { id: 'animal-bunny', title_ar: 'أرنب بنفسجي', title_en: 'Purple bunny', category: 'animals' },
  };
  const payload = buildSchoolLabelPackageCustomization({
    config: SCHOOL_LABEL_PACKAGE_CONFIG,
    totalLabels: SCHOOL_LABEL_PACKAGE_TOTAL,
    price: SCHOOL_LABEL_PACKAGE_CONFIG.price,
    selections,
    studentName: 'نور أحمد',
    studentClass: 'الصف الثاني',
    slotCustomizations: {},
  });

  expect(payload.type).toBe('school_label_package');
  expect(payload.totalLabels).toBe(SCHOOL_LABEL_PACKAGE_TOTAL);
  expect(payload.price).toBe(SCHOOL_LABEL_PACKAGE_CONFIG.price);
  expect(payload.fields).toEqual({ name: 'نور أحمد', className: 'الصف الثاني' });
  expect(payload.designIds).toEqual({
    subject: 'subject-arabic',
    stationery: 'school-supplies-03',
    strip: 'animal-bunny',
  });
  expect(payload.composition).toEqual(
    SCHOOL_LABEL_PACKAGE_CONFIG.slots.map(({ key, quantity, sizeCm }) => ({ key, quantity, sizeCm })),
  );
  expect(payload.slots.find((slot) => slot.key === 'subject').text).toBe('نور أحمد\nالصف الثاني');
  expect(payload.slots.find((slot) => slot.key === 'strip').text).toBe('نور أحمد');
});
