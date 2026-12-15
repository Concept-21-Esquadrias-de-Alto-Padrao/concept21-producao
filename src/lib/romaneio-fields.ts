import { AcroFormCheckBox, AcroFormRadioButton, AcroFormTextField, type jsPDF } from "jspdf";

function box(doc: jsPDF, x: number, y: number, size: number) {
  // Keep the outline visible in print, including viewers that hide empty widgets.
  doc.saveGraphicsState();
  doc.setDrawColor("#505C5B").setLineWidth(0.85).rect(x, y, size, size);
  doc.restoreGraphicsState();
  return { x: x + 0.5, y: y + 0.5, width: size - 1, height: size - 1, showWhenPrinted: true };
}

export function check(doc: jsPDF, name: string, x: number, y: number, size: number) {
  const item = new AcroFormCheckBox();
  Object.assign(item, box(doc, x, y, size));
  item.fieldName = name;
  item.fontSize = item.maxFontSize = Math.floor(size * 0.8);
  item.appearanceState = "Off";
  item.value = "Off";
  doc.addField(item);
}

export function field(doc: jsPDF, name: string, x: number, y: number, w: number, h: number, max: number) {
  const text = new AcroFormTextField();
  Object.assign(text, { x, y, width: w, height: h });
  text.fieldName = name;
  text.value = "";
  text.fontSize = Math.min(11, h * 0.7);
  text.maxLength = max;
  text.doNotScroll = true;
  text.showWhenPrinted = true;
  doc.addField(text);
}

export function resultOptions(doc: jsPDF, x1: number, x2: number, y: number, size: number) {
  const group = new AcroFormRadioButton();
  group.fieldName = "resultado";
  group.value = "Off";
  group.noToggleToOff = true;
  doc.addField(group);
  Object.assign(group.createOption("sem"), box(doc, x1, y, size));
  Object.assign(group.createOption("com"), box(doc, x2, y, size));
  // jsPDF 4.2 expects an appearance object, despite its string declaration.
  const appearance = doc.AcroForm.Appearance as unknown as { RadioButton: { Cross: unknown } };
  (group.setAppearance as (style: unknown) => void)(appearance.RadioButton.Cross);
}
