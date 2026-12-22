import sharp from "sharp";

/** Удаляем бумагу, сохраняя исходные размеры и полупрозрачные края штрихов. */
export async function transparentSignature(source: Buffer): Promise<Buffer> {
  const { data, info } = await sharp(source, { limitInputPixels: 16000000 })
    .rotate().toColourspace("srgb").ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const raw = { width: info.width, height: info.height, channels: 4 as const };
  // Сохраняем уже прозрачные изображения без повторного ослабления чернил.
  let clear = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] === 0) clear++;
  if (clear > raw.width * raw.height * 0.5) return sharp(data, { raw }).png().toBuffer();
  let visible = false;
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3];
    if (!alpha) continue;
    const min = Math.min(data[i], data[i + 1], data[i + 2]);
    // Мягкий переход от светлого фона к чернилам. Вычитаем белую подложку,
    // иначе по краям подписи поверх печати появляется светлый ореол.
    const opacity = Math.min(1, Math.max(0, (232 - min) / 160));
    data[i + 3] = Math.round(alpha * opacity);
    if (!data[i + 3]) continue;
    visible = true;
    if (opacity < 1) {
      for (let c = i; c < i + 3; c++) {
        data[c] = Math.max(0, Math.round(255 - (255 - data[c]) / opacity));
      }
    }
  }
  if (!visible) throw new Error("Подпись слишком светлая");
  return sharp(data, { raw }).png().toBuffer();
}
