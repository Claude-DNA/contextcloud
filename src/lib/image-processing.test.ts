import { describe, expect, it } from 'vitest';
import sharp from 'sharp';

describe('native image processing used by Studio', () => {
  it('resizes a local reference to PNG, without stretching small images', async () => {
    const image = await sharp({ create: { width: 1000, height: 500, channels: 3, background: '#aabbcc' } }).jpeg().toBuffer();
    const reference = await sharp(image).resize({ width: 768, withoutEnlargement: true }).png().toBuffer();
    expect(await sharp(reference).metadata()).toMatchObject({ format: 'png', width: 768, height: 384 });
    const preview = await sharp(reference).resize({ width: 384, withoutEnlargement: true }).jpeg({ quality: 70 }).toBuffer();
    expect(await sharp(preview).metadata()).toMatchObject({ format: 'jpeg', width: 384, height: 192 });
  });
  it('encodes generated images as WebP and retains correct dimensions', async () => {
    const image = await sharp({ create: { width: 1500, height: 750, channels: 3, background: '#5b8396' } }).png().toBuffer();
    const bytes = await sharp(image).rotate().resize({ width: 1200, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
    expect(await sharp(bytes).metadata()).toMatchObject({ format: 'webp', width: 1200, height: 600 });
  });
});
