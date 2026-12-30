import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';

export const imageUpload = { limits: { fileSize: 8 * 1024 * 1024, files: 1, parts: 1 } };
export type UploadedImage = { buffer: Buffer };

@Injectable()
export class ImageStorage {
  private readonly root = resolve(process.env.MEDIA_DIR ?? 'media');
  private readonly logger = new Logger(ImageStorage.name);

  async store(file?: UploadedImage) {
    if (!file?.buffer?.length) throw new BadRequestException('Selecciona una imagen.');
    let image: Buffer;
    try {
      const input = sharp(file.buffer, { limitInputPixels: 24_000_000, failOn: 'warning' });
      const metadata = await input.metadata();
      if (!metadata.format || !['jpeg','png','webp'].includes(metadata.format) || (metadata.pages ?? 1) > 1) throw new Error();
      image = await input.rotate().resize(1800, 1800, { fit:'inside', withoutEnlargement: true }).webp({quality:82}).toBuffer();
    } catch {
      throw new BadRequestException('Usa una imagen JPEG, PNG o WebP válida, de hasta 24 megapíxeles.');
    }
    const key = randomUUID();
    await mkdir(this.root, {recursive:true, mode:0o700});
    await writeFile(this.path(key),image,{flag:'wx',mode:0o600});
    return {key, size:image.length};
  }

  async read(key: string) {
    try { return await readFile(this.path(key)); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new NotFoundException();
      throw error;
    }
  }

  async remove(key: string | null | undefined) {
    if (!key) return;
    try { await unlink(this.path(key)); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') this.logger.warn('No se pudo eliminar un archivo multimedia.');
    }
  }

  private path(key: string) {
    if (!/^[a-f0-9-]{36}$/.test(key)) throw new NotFoundException();
    return resolve(this.root, key + '.webp');
  }
}
