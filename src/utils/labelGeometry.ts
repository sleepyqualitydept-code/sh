/**
 * Pure label-layout domain helpers. Kept independent from Supabase so geometry
 * can be validated without a database client or browser runtime.
 */
export type DynamicFieldSource = 
  | 'brand' 
  | 'model' 
  | 'size' 
  | 'warranty' 
  | 'serial' 
  | 'batch' 
  | 'production_date';

export interface LabelElement {
  id: string;
  type: 'logo' | 'text' | 'brand' | 'model' | 'size' | 'warranty' | 'serial' | 'batch' | 'date' | 'qr' | 'barcode' | 'shape' | 'line' | 'rectangle' | 'image';
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize?: number;
  fontWeight?: string;
  textAlign?: 'left' | 'center' | 'right';
  visible: boolean;
  staticValue?: string;
  mapping?: DynamicFieldSource;
  rotation?: number;
}

// Official brand logo asset path in project
export const OFFICIAL_SLEEPEE_LOGO_PATH = '/src/assets/images/sleepee_brand_logo_1791210733150.jpg';

// Default element layout for NEW templates in the editor only.
// All coordinates and dimensions are millimeters relative to the saved canvas.
// The layout scales with the requested width/height and keeps every element inside it.
export const getDefaultElements = (size: string | { width: number; height: number }): LabelElement[] => {
  let width: number;
  let height: number;

  if (typeof size === 'string') {
    const match = size.toLowerCase().replace(/\s/g, '').match(/^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/);
    if (!match) throw new Error('TEMPLATE_VALIDATION_ERROR: Size must be provided as WIDTHxHEIGHT in millimeters.');
    width = Number(match[1]);
    height = Number(match[2]);
  } else {
    width = size.width;
    height = size.height;
  }

  assertValidLabelDimensions(width, height);

  const marginX = Math.min(4, width * 0.04);
  const marginY = Math.min(2, height * 0.04);
  const innerW = width - (2 * marginX);
  const innerH = height - (2 * marginY);
  const gapY = innerH * 0.008;
  const row = {
    header: innerH * 0.15,
    divider: innerH * 0.018,
    model: innerH * 0.13,
    size: innerH * 0.12,
    serial: innerH * 0.12,
    batch: innerH * 0.10,
    bottom: innerH * 0.24
  };
  const fontBase = Math.max(4, Math.min(14, Math.min(width, height) * 0.20));
  let y = marginY;
  const headerY = y; y += row.header + gapY;
  const dividerY = y; y += row.divider + gapY;
  const modelY = y; y += row.model + gapY;
  const sizeY = y; y += row.size + gapY;
  const serialY = y; y += row.serial + gapY;
  const batchY = y; y += row.batch + gapY;
  const bottomY = y;

  const halfGap = innerW * 0.03;
  const halfW = (innerW - halfGap) / 2;
  const qrSize = Math.max(Math.min(innerW * 0.22, row.bottom * 0.92), Math.min(innerW, row.bottom) * 0.05);
  const barcodeWidth = Math.max(innerW - qrSize - halfGap, innerW * 0.35);
  const fitFont = (factor: number, max = fontBase) => Math.max(3, Math.min(max, fontBase * factor));

  return [
    {
      id: 'el-logo', type: 'logo', name: 'Official Company Logo',
      x: marginX, y: headerY, width: innerW * 0.42, height: row.header * 0.9,
      visible: true, staticValue: OFFICIAL_SLEEPEE_LOGO_PATH
    },
    {
      id: 'el-brand', type: 'brand', name: 'Brand Name',
      x: marginX + innerW * 0.45, y: headerY, width: innerW * 0.55, height: row.header * 0.9,
      fontSize: fitFont(1.05), fontWeight: 'bold', textAlign: 'right', visible: true, mapping: 'brand'
    },
    {
      id: 'el-line-1', type: 'line', name: 'Header Divider',
      x: marginX, y: dividerY, width: innerW, height: Math.max(0.01, row.divider * 0.6), visible: true
    },
    {
      id: 'el-model', type: 'model', name: 'Product Model',
      x: marginX, y: modelY, width: innerW, height: row.model * 0.92,
      fontSize: fitFont(1), fontWeight: 'bold', textAlign: 'left', visible: true, mapping: 'model'
    },
    {
      id: 'el-size', type: 'size', name: 'Dimensions / Size',
      x: marginX, y: sizeY, width: halfW, height: row.size * 0.92,
      fontSize: fitFont(0.82), textAlign: 'left', visible: true, mapping: 'size'
    },
    {
      id: 'el-warranty', type: 'warranty', name: 'Warranty Coverage',
      x: marginX + halfW + halfGap, y: sizeY, width: halfW, height: row.size * 0.92,
      fontSize: fitFont(0.82), textAlign: 'right', visible: true, mapping: 'warranty'
    },
    {
      id: 'el-serial', type: 'serial', name: 'Serial Number Text',
      x: marginX, y: serialY, width: innerW, height: row.serial * 0.92,
      fontSize: fitFont(0.9), fontWeight: 'bold', textAlign: 'left', visible: true, mapping: 'serial'
    },
    {
      id: 'el-batch', type: 'batch', name: 'Batch Number',
      x: marginX, y: batchY, width: halfW, height: row.batch * 0.92,
      fontSize: fitFont(0.72), textAlign: 'left', visible: true, mapping: 'batch'
    },
    {
      id: 'el-date', type: 'date', name: 'Production Date',
      x: marginX + halfW + halfGap, y: batchY, width: halfW, height: row.batch * 0.92,
      fontSize: fitFont(0.72), textAlign: 'right', visible: true, mapping: 'production_date'
    },
    {
      id: 'el-barcode', type: 'barcode', name: 'Linear Barcode (Code128)',
      x: marginX, y: bottomY, width: Math.min(barcodeWidth, innerW), height: row.bottom * 0.9,
      visible: true, mapping: 'serial'
    },
    {
      id: 'el-qr', type: 'qr', name: 'Warranty QR Code',
      x: marginX + innerW - qrSize, y: bottomY, width: qrSize, height: Math.min(qrSize, row.bottom * 0.9),
      visible: true, mapping: 'serial'
    }
  ];
};

export function assertValidLabelDimensions(width: number, height: number): void {
  if (!Number.isFinite(width) || !Number.isFinite(height) || !Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new Error('TEMPLATE_VALIDATION_ERROR: Label width and height must be positive whole numbers in millimeters.');
  }
}

export function getLabelElementGeometryErrors(elements: LabelElement[], width: number, height: number): string[] {
  const errors: string[] = [];
  if (!Array.isArray(elements)) return ['Template elements must be an array.'];

  elements.forEach((element, index) => {
    const label = element?.name || element?.id || `Element ${index + 1}`;
    const numericFields: Array<keyof Pick<LabelElement, 'x' | 'y' | 'width' | 'height'>> = ['x', 'y', 'width', 'height'];
    if (!element || numericFields.some((key) => !Number.isFinite(element[key]))) {
      errors.push(`${label}: position and dimensions must be finite numbers.`);
      return;
    }
    if (element.x < 0 || element.y < 0) errors.push(`${label}: X and Y cannot be negative.`);
    if (element.width <= 0 || element.height <= 0) errors.push(`${label}: element width and height must be greater than zero.`);
    if (element.x + element.width > width + 0.0001) errors.push(`${label}: element extends beyond the ${width} mm canvas width.`);
    if (element.y + element.height > height + 0.0001) errors.push(`${label}: element extends beyond the ${height} mm canvas height.`);
  });
  return errors;
}

